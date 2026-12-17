import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { ScheduleService } from './schedule.service';
import {
  serializeChangeRequestForReview,
  serializePair,
} from './serializers';
import { ApiException } from '../../common/errors';
import { addMinutesToTime, dayName } from '../../common/utils';
import type { ConfirmChangeDto } from './schedule-change.dto';

type ChangeRole = 'wali' | 'tutor';

/**
 * Alur pengajuan perubahan jadwal:
 *
 *   pengaju -> ditinjau_pengelola
 *     -> pengelola tolak  -> ditolak
 *     -> pengelola setuju -> konfirmasi_tutor / konfirmasi_wali
 *          -> pihak lawan setuju -> jadwal diterapkan -> disetujui
 *          -> pihak lawan tolak  -> ditolak
 *
 * Pengaju otomatis dianggap setuju; hanya pihak lawan yang perlu konfirmasi.
 */
@Injectable()
export class ScheduleChangeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schedules: ScheduleService,
    private readonly notifications: NotificationsService,
  ) {}

  private include = {
    tutor: { include: { user: true } },
    student: { include: { parent: true } },
    pair: {
      include: {
        sessions: true,
        subjects: true,
        student: { include: { parent: true } },
        tutor: { include: { user: true } },
      },
    },
  } as const;

  async review(id: string) {
    const request = await this.prisma.scheduleChangeRequest.findUnique({
      where: { id },
      include: this.include,
    });
    if (!request) throw ApiException.notFound('Pengajuan tidak ditemukan');
    return this.buildReview(request);
  }

  async buildReview(request: any) {
    const pair = request.pair;
    const fromSession = {
      subject: request.subject,
      day: dayName(request.fromWeekday),
      start: request.fromStartTime,
      end: addMinutesToTime(request.fromStartTime, request.durationMinutes),
    };
    const toSession = {
      subject: request.subject,
      day: dayName(request.toWeekday),
      start: request.toStartTime,
      end: addMinutesToTime(request.toStartTime, request.durationMinutes),
    };
    const remaining = (pair?.sessions ?? []).filter(
      (session: any) =>
        !(
          session.day === fromSession.day &&
          session.startTime === fromSession.start
        ),
    );
    // Temuan #22: pakai pemeriksaan yang sama dengan PUT /pengelola/jadwal
    // supaya bentrok dengan pasangan lain (tutor/siswa) ikut terdeteksi,
    // bukan hanya bentrok antarsesi di pasangan ini.
    const conflict = await this.schedules.findConflict(
      {
        pairId: pair?.id,
        tutor: pair?.tutorId ? { id: pair.tutorId } : undefined,
        studentId: pair?.studentId ?? request.studentId,
        student: pair?.student
          ? { name: pair.student.name }
          : { name: request.student?.name },
      },
      [...remaining.map(toSchedule), toSession],
    );
    if (conflict) {
      conflict.index = 0;
    }
    return {
      request: serializeChangeRequestForReview(request),
      pair: pair ? serializePair(pair) : undefined,
      fromSession,
      toSession,
      conflict,
    };
  }

  /** Keputusan pengelola: tolak, atau teruskan ke konfirmasi pihak lawan. */
  async decide(id: string, dto: { approved: boolean }) {
    const request = await this.prisma.scheduleChangeRequest.findUnique({
      where: { id },
      include: this.include,
    });
    if (!request) throw ApiException.notFound('Pengajuan tidak ditemukan');
    if (request.status !== 'ditinjau_pengelola') {
      throw ApiException.conflict(
        'already_processed',
        'Pengajuan sudah diputuskan',
      );
    }
    const review = await this.buildReview(request);
    if (dto.approved && review.conflict) {
      throw ApiException.conflict(
        'schedule_conflict',
        'Jadwal bentrok.',
        { conflict: review.conflict },
      );
    }
    const now = new Date();
    if (!dto.approved) {
      const updated = await this.prisma.scheduleChangeRequest.update({
        where: { id },
        data: {
          status: 'ditolak',
          reviewedAt: now,
          decidedAt: now,
        },
        include: this.include,
      });
      await this.notifyRequester(
        updated,
        'Pengajuan perubahan jadwal ditolak',
      );
      return serializeChangeRequestForReview(updated);
    }

    const initiatedByRole = this.initiatedByRole(request);
    const counterpart: ChangeRole =
      initiatedByRole === 'wali' ? 'tutor' : 'wali';
    const counterpartConfirmedAt =
      counterpart === 'tutor'
        ? request.tutorConfirmedAt
        : request.waliConfirmedAt;

    // Kasus data lama/edge: pihak lawan sudah tercatat setuju. Langsung
    // terapkan tanpa menunggu konfirmasi lagi.
    if (counterpartConfirmedAt) {
      const updated = await this.applyApproved(request, now);
      await this.notifyApproved(updated);
      return serializeChangeRequestForReview(updated);
    }

    const status =
      counterpart === 'tutor' ? 'konfirmasi_tutor' : 'konfirmasi_wali';
    const updated = await this.prisma.scheduleChangeRequest.update({
      where: { id },
      data: { status, reviewedAt: now },
      include: this.include,
    });
    await this.notifyCounterpart(updated, counterpart);
    return serializeChangeRequestForReview(updated);
  }

  /** Konfirmasi pihak lawan pengaju (wali atau tutor). */
  async confirm(
    role: ChangeRole,
    userId: string,
    id: string,
    dto: ConfirmChangeDto,
  ) {
    const request = await this.prisma.scheduleChangeRequest.findUnique({
      where: { id },
      include: this.include,
    });
    if (!request) throw ApiException.notFound('Pengajuan tidak ditemukan');

    if (role === 'wali') {
      if (request.student.parentId !== userId) {
        throw ApiException.forbidden(
          'Anda tidak memiliki akses ke pengajuan ini',
        );
      }
    } else if (request.tutor.userId !== userId) {
      throw ApiException.forbidden(
        'Anda tidak memiliki akses ke pengajuan ini',
      );
    }

    if (this.initiatedByRole(request) === role) {
      throw ApiException.forbidden(
        'Pengaju tidak perlu mengonfirmasi pengajuannya sendiri',
      );
    }

    const expected =
      role === 'tutor' ? 'konfirmasi_tutor' : 'konfirmasi_wali';
    if (request.status !== expected) {
      throw ApiException.conflict(
        'already_processed',
        'Pengajuan tidak sedang menunggu konfirmasi Anda',
      );
    }

    const now = new Date();
    const confirmation =
      role === 'tutor'
        ? { tutorConfirmedAt: now }
        : { waliConfirmedAt: now };

    if (!dto.approved) {
      const updated = await this.prisma.scheduleChangeRequest.update({
        where: { id },
        data: {
          ...confirmation,
          status: 'ditolak',
          decisionNote: dto.note?.trim() || null,
          decidedAt: now,
        },
        include: this.include,
      });
      await this.notifyRequester(
        updated,
        'Perubahan jadwal ditolak',
        dto.note,
      );
      await this.notifyPengelola(
        updated,
        'Perubahan jadwal ditolak pihak terkait',
      );
      return serializeChangeRequestForReview(updated);
    }

    const review = await this.buildReview(request);
    if (review.conflict) {
      throw ApiException.conflict(
        'schedule_conflict',
        'Jadwal bentrok.',
        { conflict: review.conflict },
      );
    }

    const updated = await this.applyApproved(request, now, confirmation);
    await this.notifyApproved(updated);
    return serializeChangeRequestForReview(updated);
  }

  /**
   * Terapkan perubahan secara atomik. Guard status mencegah dua permintaan
   * konfirmasi bersamaan mengeksekusi perubahan dua kali.
   */
  private async applyApproved(
    request: any,
    now: Date,
    confirmation?: { waliConfirmedAt?: Date; tutorConfirmedAt?: Date },
  ) {
    await this.prisma.$transaction(async (tx) => {
      const guard = await tx.scheduleChangeRequest.updateMany({
        where: {
          id: request.id,
          status: {
            in: [
              'ditinjau_pengelola',
              'konfirmasi_tutor',
              'konfirmasi_wali',
            ],
          },
        },
        data: {
          ...(confirmation ?? {}),
          status: 'disetujui',
          decidedAt: now,
          ...(request.status === 'ditinjau_pengelola'
            ? { reviewedAt: now }
            : {}),
        },
      });
      if (guard.count === 0) {
        throw ApiException.conflict(
          'already_processed',
          'Pengajuan sudah diputuskan',
        );
      }
      await this.schedules.applyChange(request, tx);
    });
    const updated = await this.prisma.scheduleChangeRequest.findUnique({
      where: { id: request.id },
      include: this.include,
    });
    if (!updated) throw ApiException.notFound('Pengajuan tidak ditemukan');
    return updated;
  }

  private initiatedByRole(request: any): ChangeRole {
    return request.initiatedByRole === 'tutor' ? 'tutor' : 'wali';
  }

  private scheduleLabel(request: any) {
    return `${request.student?.name ?? ''} · ${dayName(request.toWeekday)} ${request.toStartTime}`;
  }

  private requesterUserId(request: any) {
    return this.initiatedByRole(request) === 'wali'
      ? request.student.parentId
      : request.tutor.userId;
  }

  private requesterPath(request: any) {
    return this.initiatedByRole(request) === 'wali'
      ? `/wali/jadwal/pengajuan/${request.id}`
      : '/tutor/jadwal';
  }

  private async notifyCounterpart(request: any, counterpart: ChangeRole) {
    const userId =
      counterpart === 'tutor'
        ? request.tutor.userId
        : request.student.parentId;
    await this.notifications.create(userId, {
      kind: 'jadwal',
      title: 'Konfirmasi perubahan jadwal',
      body: this.scheduleLabel(request),
      to:
        counterpart === 'tutor'
          ? '/tutor/jadwal'
          : `/wali/jadwal/pengajuan/${request.id}`,
    });
  }

  private async notifyRequester(
    request: any,
    title: string,
    note?: string,
  ) {
    await this.notifications.create(this.requesterUserId(request), {
      kind: 'jadwal',
      title,
      body: `${this.scheduleLabel(request)}${note?.trim() ? ` · ${note.trim()}` : ''}`,
      to: this.requesterPath(request),
    });
  }

  private async notifyApproved(request: any) {
    const label = this.scheduleLabel(request);
    await this.notifyRequester(
      request,
      'Perubahan jadwal disetujui',
    );
    const otherId =
      this.initiatedByRole(request) === 'wali'
        ? request.tutor.userId
        : request.student.parentId;
    await this.notifications.create(otherId, {
      kind: 'jadwal',
      title: 'Jadwal les diperbarui',
      body: label,
      to:
        this.initiatedByRole(request) === 'wali'
          ? '/tutor/jadwal'
          : '/wali/jadwal',
    });
    await this.notifyPengelola(request, 'Perubahan jadwal disetujui');
  }

  private async notifyPengelola(request: any, title: string) {
    await this.notifications.notifyRole('pengelola', {
      kind: 'perubahan-jadwal',
      title,
      body: this.scheduleLabel(request),
      to: `/pengelola/les/jadwal/pengajuan/${request.id}`,
    });
  }
}

function toSchedule(session: any) {
  return {
    day: session.day,
    start: session.start ?? session.startTime,
    end: session.end ?? session.endTime,
  };
}
