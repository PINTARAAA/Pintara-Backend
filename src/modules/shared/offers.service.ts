import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { ApiException } from '../../common/errors';
import { serializeOffer } from './serializers';
import { dayName } from '../../common/utils';
import { subjectNames } from './master-data.service';

export interface DeclineInput {
  reason: string;
  note?: string;
}

export const DECLINE_REASONS = [
  'jadwal_bentrok',
  'lokasi_jauh',
  'tidak_menguasai',
  'lainnya',
] as const;

/**
 * Temuan #41: jawaban penawaran dipakai bersama oleh pengelola (mencatat
 * jawaban lewat telepon) dan tutor (menjawab langsung di aplikasi), sehingga
 * dampaknya identik dan `answeredBy` mencatat siapa yang menjawab.
 */
@Injectable()
export class OffersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  readonly include = {
    registration: { include: { student: true, parent: true } },
    tutor: { include: { user: true } },
    subjects: true,
  } as const;

  private async requireWaiting(id: string) {
    const offer = await this.prisma.tutorOffer.findUnique({
      where: { id },
      include: this.include,
    });
    if (!offer) throw ApiException.notFound('Penawaran tidak ditemukan');
    if (offer.status !== 'menunggu_konfirmasi') {
      throw ApiException.conflict(
        'already_answered',
        'Penawaran sudah dijawab.',
      );
    }
    return offer;
  }

  async accept(id: string, answeredBy: 'tutor' | 'pengelola') {
    const offer = await this.requireWaiting(id);
    const updated = await this.prisma.tutorOffer.update({
      where: { id },
      data: { status: 'diterima', answeredAt: new Date(), answeredBy },
      include: this.include,
    });
    await this.notifications.create(updated.registration.parentId, {
      kind: 'les',
      title: 'Tutor menerima penawaran',
      body: `${updated.studentName} · ${updated.tutor.user.name}`,
      to: '/wali/pendaftaran/status',
    });
    if (answeredBy === 'tutor') {
      await this.notifications.notifyRole('pengelola', {
        kind: 'penawaran',
        title: `${updated.tutor.shortName} menerima penawaran`,
        body: `${updated.studentName} · ${updated.schedule}`,
        to: `/pengelola/les/penawaran/${updated.id}`,
      });
    }
    return serializeOffer(updated);
  }

  async decline(
    id: string,
    answeredBy: 'tutor' | 'pengelola',
    dto: DeclineInput,
  ) {
    const offer = await this.requireWaiting(id);
    const reason = (dto.reason ?? '').trim();
    if (!DECLINE_REASONS.includes(reason as (typeof DECLINE_REASONS)[number])) {
      throw ApiException.unprocessable('Alasan penolakan tidak dikenal', [
        {
          field: 'reason',
          message: `Alasan harus salah satu dari: ${DECLINE_REASONS.join(', ')}`,
        },
      ]);
    }
    const updated = await this.prisma.tutorOffer.update({
      where: { id },
      data: {
        status: 'ditolak',
        answeredAt: new Date(),
        answeredBy,
        declineReason: reason,
        declineNote: dto.note?.trim() || null,
      },
      include: this.include,
    });
    await this.prisma.registration.update({
      where: { id: offer.registrationId },
      data: {
        matchedTutorId: null,
        matchedAt: null,
        declinedTutorIds: { push: offer.tutorId },
      },
    });
    if (answeredBy === 'tutor') {
      await this.notifications.notifyRole('pengelola', {
        kind: 'penawaran',
        title: `${updated.tutor.shortName} menolak penawaran`,
        body: `${updated.studentName} · ${updated.schedule} · ${reasonLabel(reason)}`,
        to: `/pengelola/les/penawaran/${updated.id}`,
      });
    }
    return serializeOffer(updated);
  }

  /** Daftar penawaran milik satu tutor. */
  async tutorOffers(tutorId: string) {
    const offers = await this.prisma.tutorOffer.findMany({
      where: { tutorId },
      include: this.include,
      orderBy: { sentAt: 'desc' },
    });
    return {
      waiting: offers
        .filter((offer) => offer.status === 'menunggu_konfirmasi')
        .sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime())
        .map(serializeOffer),
      history: offers
        .filter((offer) => offer.status !== 'menunggu_konfirmasi')
        .sort(
          (a, b) =>
            (b.answeredAt ?? b.sentAt).getTime() -
            (a.answeredAt ?? a.sentAt).getTime(),
        )
        .map(serializeOffer),
    };
  }

  /** Detail satu penawaran; milik tutor lain dianggap tidak ada (404). */
  async tutorOffer(tutorId: string, id: string) {
    const offer = await this.prisma.tutorOffer.findFirst({
      where: { id, tutorId },
      include: this.include,
    });
    if (!offer) throw ApiException.notFound('Penawaran tidak ditemukan');
    return serializeOffer(offer);
  }

  async teacherOwned(tutorId: string, id: string) {
    const offer = await this.prisma.tutorOffer.findFirst({
      where: { id, tutorId },
      select: { id: true },
    });
    if (!offer) throw ApiException.notFound('Penawaran tidak ditemukan');
  }

  /** Tugas Beranda tutor (temuan #41). */
  async dashboardTask(tutorId: string) {
    const waiting = await this.prisma.tutorOffer.count({
      where: { tutorId, status: 'menunggu_konfirmasi' },
    });
    if (!waiting) return null;
    const first = await this.prisma.tutorOffer.findFirst({
      where: { tutorId, status: 'menunggu_konfirmasi' },
      include: { subjects: true },
      orderBy: { sentAt: 'desc' },
    });
    return {
      id: 'penawaran',
      icon: 'user-plus',
      title: `${waiting} penawaran menunggu jawaban`,
      description: first
        ? `${subjectNames(first.subjects).join(', ')} · ${first.studentName}`
        : '',
      count: waiting,
      to: '/tutor/penawaran',
      actionLabel: 'Lihat Penawaran',
    };
  }
}

const reasonLabel = (reason: string) =>
  ({
    jadwal_bentrok: 'Jadwal bentrok',
    lokasi_jauh: 'Lokasi jauh',
    tidak_menguasai: 'Tidak menguasai mapel',
    lainnya: 'Lainnya',
  })[reason] ?? reason;

export const scheduleLabel = (days: number[], startTime: string) =>
  days.map((day) => dayName(day)).join(', ') + `, ${startTime}`;
