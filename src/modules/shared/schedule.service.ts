import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  addDays,
  addMinutesToTime,
  dateAtTime,
  dayName,
  nextDateForDay,
  overlaps,
  startOfDay,
} from '../../common/utils';

const BUFFER_MINUTES = 15;

/**
 * Logika jadwal yang dipakai bersama oleh pengelola, wali, dan tutor.
 *
 * Sebelumnya pemeriksaan bentrok, penerapan perubahan jadwal, dan pembuatan
 * ulang sesi hanya hidup di PengelolaService. Endpoint konfirmasi wali/tutor
 * membutuhkan logika yang sama, jadi bagian tersebut dipindahkan ke sini agar
 * perilakunya konsisten dan tidak diduplikasi.
 */
@Injectable()
export class ScheduleService {
  constructor(private readonly prisma: PrismaService) {}

  async findConflict(draft: any, sessions: any[]) {
    // BUG-26: cocokkan siswa berdasarkan ID, bukan nama. Draf baru mungkin
    // hanya membawa offer/pendaftaran, jadi ID-nya diturunkan di sini.
    const studentId =
      draft.studentId ??
      draft.student?.id ??
      (draft.pairId
        ? (
            await this.prisma.pair.findUnique({
              where: { id: draft.pairId },
              select: { studentId: true },
            })
          )?.studentId
        : null) ??
      (draft.registrationId
        ? (
            await this.prisma.registration.findUnique({
              where: { id: draft.registrationId },
              select: { studentId: true },
            })
          )?.studentId
        : null) ??
      (draft.offerId
        ? (
            await this.prisma.tutorOffer.findUnique({
              where: { id: draft.offerId },
              include: { registration: { select: { studentId: true } } },
            })
          )?.registration.studentId
        : null) ??
      null;
    for (let index = 0; index < sessions.length; index += 1) {
      const session = sessions[index];
      for (let prior = 0; prior < index; prior += 1) {
        if (overlaps(sessions[prior], session, BUFFER_MINUTES)) {
          return { index, with: 'sesi', other: sessions[prior] };
        }
      }
    }
    const others = await this.prisma.pair.findMany({
      where: {
        status: 'aktif',
        ...(draft.pairId ? { id: { not: draft.pairId } } : {}),
      },
      include: {
        sessions: true,
        student: true,
        tutor: { include: { user: true } },
      },
    });
    for (let index = 0; index < sessions.length; index += 1) {
      const session = sessions[index];
      for (const pair of others) {
        for (const existing of pair.sessions) {
          if (
            !overlaps(
              {
                start: existing.startTime,
                end: existing.endTime,
                ...{ day: existing.day },
              },
              session,
              BUFFER_MINUTES,
            )
          ) {
            continue;
          }
          if (pair.tutorId === draft.tutor?.id) {
            return {
              index,
              with: 'tutor',
              other: {
                subject: existing.subject,
                day: existing.day,
                start: existing.startTime,
                end: existing.endTime,
                studentName: pair.student.name,
              },
            };
          }
          if (studentId && pair.studentId === studentId) {
            return {
              index,
              with: 'siswa',
              other: {
                subject: existing.subject,
                day: existing.day,
                start: existing.startTime,
                end: existing.endTime,
                tutorName: pair.tutor.user.name,
              },
            };
          }
        }
      }
    }
    return null;
  }

  /**
   * Terapkan perubahan jadwal yang sudah disetujui.
   *
   * `tx` opsional dipakai endpoint konfirmasi agar update status dan
   * penerapan jadwal berada dalam satu transaksi.
   */
  async applyChange(request: any, tx?: Prisma.TransactionClient) {
    const db = tx ?? this.prisma;
    const endTime = addMinutesToTime(
      request.toStartTime,
      request.durationMinutes,
    );
    if (request.scope === 'seterusnya') {
      const routine =
        (request.routineId
          ? await db.pairSession.findUnique({
              where: { id: request.routineId },
            })
          : null) ??
        (await db.pairSession.findFirst({
          where: {
            pairId: request.pairId,
            dayOfWeek: request.fromWeekday,
            startTime: request.fromStartTime,
          },
        }));
      if (routine) {
        await db.pairSession.update({
          where: { id: routine.id },
          data: {
            day: dayName(request.toWeekday),
            dayOfWeek: request.toWeekday,
            startTime: request.toStartTime,
            endTime,
          },
        });
      }
      await this.syncLessons(request.pairId, request.effectiveDate, tx);
      return;
    }

    // BUG-17: untuk perubahan "sekali", hari tujuan dihitung dari minggu
    // `effectiveDate` memakai `toWeekday` (sebelumnya hari diabaikan).
    const base = startOfDay(request.effectiveDate);
    const diff = (request.toWeekday - base.getDay() + 7) % 7;
    const targetDate = addDays(base, diff);
    const target = dateAtTime(targetDate, request.toStartTime);
    const targetEnd = dateAtTime(targetDate, endTime);
    // Pindahkan sesi asal pada tanggal efektif, bukan menimpa sesi rutin
    // yang kebetulan sudah ada di hari tujuan.
    const source = await db.lessonSession.findFirst({
      where: {
        pairId: request.pairId,
        start: {
          gte: startOfDay(request.effectiveDate),
          lt: addDays(startOfDay(request.effectiveDate), 1),
        },
        status: { not: 'dibatalkan' },
      },
      orderBy: { start: 'asc' },
    });
    if (source) {
      await db.lessonSession.update({
        where: { id: source.id },
        data: { start: target, end: targetEnd },
      });
      return;
    }
    const pairSnapshot = await db.pair.findUnique({
      where: { id: request.pairId },
    });
    await db.lessonSession.create({
      data: {
        pairId: request.pairId,
        subjectId: request.subjectId,
        subject: request.subject,
        sessionTypeId: pairSnapshot?.sessionTypeId ?? '',
        sessionTypeName: pairSnapshot?.sessionTypeName ?? '',
        durationMinutes:
          pairSnapshot?.durationMinutes ?? request.durationMinutes,
        pricePerSession: pairSnapshot?.pricePerSession ?? 0,
        tutorHonorPerSession: pairSnapshot?.tutorHonorPerSession ?? 0,
        start: target,
        end: targetEnd,
      },
    });
  }

  /**
   * BUG-16/BUG-17: buat ulang sesi masa depan dari rutin pasangan.
   *
   * - Hanya sesi `terjadwal` tanpa presensi yang dihapus; sesi `dibatalkan`
   *   (cuti/berhenti) tetap utuh.
   * - Tanggal yang sudah punya sesi `dibatalkan` tidak dibuatkan sesi baru.
   * - `fromDate` opsional membatasi pembuatan ulang mulai tanggal efektif
   *   (dipakai perubahan jadwal "seterusnya"), tanpa mengubah perilaku
   *   pembuatan pasangan baru.
   */
  async syncLessons(
    pairId: string,
    fromDate?: Date,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    const pair = await db.pair.findUnique({
      where: { id: pairId },
      include: { sessions: true },
    });
    if (!pair) return;
    const now = new Date();
    const base = fromDate ? startOfDay(fromDate) : startOfDay(now);
    const deleteFrom = base > now ? base : now;
    await db.lessonSession.deleteMany({
      where: {
        pairId,
        start: { gte: deleteFrom },
        attendance: null,
        status: 'terjadwal',
      },
    });
    const lower =
      pair.effectiveFrom > deleteFrom
        ? startOfDay(pair.effectiveFrom)
        : deleteFrom;
    // Tanggal yang sudah dibatalkan (cuti/berhenti) tidak dibuat ulang.
    const cancelled = await db.lessonSession.findMany({
      where: {
        pairId,
        start: { gte: lower },
        status: 'dibatalkan',
      },
      select: { start: true },
    });
    const blockedDays = new Set(
      cancelled.map((session) => startOfDay(session.start).getTime()),
    );
    const seenStarts = new Set<number>();
    const rows: any[] = [];
    for (const session of pair.sessions) {
      const first = nextDateForDay(session.dayOfWeek, addDays(lower, -1));
      for (let week = 0; week < 8; week += 1) {
        const date = addDays(first, week * 7);
        const start = dateAtTime(date, session.startTime);
        if (start <= now || start < pair.effectiveFrom) continue;
        if (fromDate && start < fromDate) continue;
        if (blockedDays.has(startOfDay(start).getTime())) continue;
        if (seenStarts.has(start.getTime())) continue;
        seenStarts.add(start.getTime());
        rows.push({
          pairId,
          subjectId: session.subjectId,
          subject: session.subject,
          sessionTypeId: pair.sessionTypeId,
          sessionTypeName: pair.sessionTypeName,
          durationMinutes: pair.durationMinutes,
          pricePerSession: pair.pricePerSession,
          tutorHonorPerSession: pair.tutorHonorPerSession,
          start,
          end: dateAtTime(date, session.endTime),
        });
      }
    }
    if (rows.length) {
      await db.lessonSession.createMany({ data: rows });
    }
  }
}
