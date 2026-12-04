import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { serializeTutorSession } from './serializers';
import { ApiException } from '../../common/errors';
import { monthEnd, monthKey, monthStart } from '../../common/utils';

const parseMonthValue = (value: string) => {
  if (/^\d{4}-\d{2}$/.test(value)) {
    const [year, month] = value.split('-').map(Number);
    return new Date(year, month - 1, 1);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw ApiException.unprocessable('Bulan tidak valid', [
      { field: 'month', message: 'Gunakan format YYYY-MM' },
    ]);
  }
  return monthStart(date);
};

const paidAmountOf = (line: any) =>
  (line.payments ?? []).reduce(
    (sum: number, payment: any) => sum + payment.amount,
    0,
  );

export const honorLineStatus = (line: any) => {
  const paid = paidAmountOf(line);
  if (!paid) return 'belum_bayar';
  return paid >= line.total ? 'lunas' : 'sebagian';
};

const serializePayment = (payment: any) => ({
  id: payment.id,
  amount: payment.amount,
  method: payment.method,
  paidAt: payment.paidAt,
  proof: {
    name: payment.proofName ?? '',
    size: payment.proofSize ?? 0,
    ...(payment.proofFile?.url ? { url: payment.proofFile.url } : {}),
  },
  recordedAt: payment.recordedAt,
});

export const serializeHonorConfirmation = (row: any) =>
  row
    ? {
        received: Boolean(row.received),
        ...(row.note ? { note: row.note } : {}),
        confirmedAt: row.confirmedAt,
      }
    : null;

/**
 * Temuan #50: tutor melihat dan mengonfirmasi honor sendiri.
 *
 * Bentuk rincian sengaja sama dengan `GET /pengelola/honor/:bulan/:tutorId`
 * (tanpa data tutor lain) agar layar pengelola dan tutor memakai tipe yang
 * sama di frontend.
 */
@Injectable()
export class HonorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Daftar honor satu tutor, terbaru lebih dulu. */
  async list(tutorId: string) {
    const lines = await this.prisma.honorLine.findMany({
      where: { tutorId },
      include: {
        payments: { orderBy: { paidAt: 'asc' }, include: { proofFile: true } },
        confirmation: true,
        recap: true,
      },
      orderBy: { recap: { month: 'desc' } },
    });
    return lines.map((line) => {
      const paidAmount = paidAmountOf(line);
      return {
        month: line.recap.month,
        total: line.total,
        paidAmount,
        status: honorLineStatus(line),
        sessions: line.sessions,
        confirmedAt: line.confirmation?.confirmedAt ?? null,
      };
    });
  }

  /** Rincian honor satu bulan; `404` bila bulan itu belum dihitung. */
  async detail(tutorId: string, monthParam: string) {
    const active = parseMonthValue(monthParam);
    const line = await this.prisma.honorLine.findFirst({
      where: { tutorId, recap: { month: monthKey(active) } },
      include: {
        payments: { orderBy: { paidAt: 'asc' }, include: { proofFile: true } },
        confirmation: true,
        recap: true,
      },
    });
    if (!line) throw ApiException.notFound('Rincian honor tidak ditemukan');

    const sessions = await this.prisma.lessonSession.findMany({
      where: {
        pair: { tutorId },
        start: { gte: active, lte: monthEnd(active) },
        attendance: { finalizedAt: { not: null } },
      },
      include: {
        attendance: { include: { attachment: true, correction: true } },
        pair: {
          include: {
            student: { include: { parent: true } },
            tutor: { include: { user: true } },
          },
        },
      },
      orderBy: { start: 'asc' },
    });

    const payments = (line.payments ?? []).map(serializePayment);
    const paidAmount = payments.reduce((sum, payment) => sum + payment.amount, 0);
    const last = payments[payments.length - 1];
    return {
      tutorId: line.tutorId,
      name: line.name,
      shortName: line.shortName,
      lines: Array.isArray(line.subjectLines) ? line.subjectLines : [],
      sessions: line.sessions,
      total: line.total,
      method: line.method,
      methodNote: line.methodNote ?? undefined,
      paidAmount,
      lastPaidAt: last?.paidAt,
      ...(last
        ? {
            payment: {
              amount: paidAmount,
              method: last.method,
              paidAt: last.paidAt,
              proof: last.proof,
              recordedAt: last.recordedAt,
            },
            payments,
          }
        : {}),
      month: line.recap.month,
      status: honorLineStatus(line),
      confirmation: serializeHonorConfirmation(line.confirmation),
      sessionList: sessions.map(serializeTutorSession),
    };
  }

  /**
   * Tutor mengonfirmasi honor diterima atau melaporkan selisih.
   * `409 not_paid` bila belum ada pembayaran sama sekali.
   */
  async confirm(
    tutorId: string,
    monthParam: string,
    dto: { received: boolean; note?: string },
  ) {
    const active = parseMonthValue(monthParam);
    const line = await this.prisma.honorLine.findFirst({
      where: { tutorId, recap: { month: monthKey(active) } },
      include: {
        tutor: { include: { user: true } },
        payments: true,
      },
    });
    if (!line) throw ApiException.notFound('Rincian honor tidak ditemukan');
    if (!(line.payments ?? []).length) {
      throw ApiException.conflict(
        'not_paid',
        'Honor bulan ini belum dibayarkan.',
      );
    }
    const note = dto.note?.trim() || null;
    if (!dto.received && !note) {
      throw ApiException.unprocessable(
        'Catatan wajib diisi bila honor belum diterima',
        [
          {
            field: 'note',
            message: 'Jelaskan selisih atau alasan honor belum diterima',
          },
        ],
      );
    }
    await this.prisma.honorConfirmation.upsert({
      where: { honorLineId: line.id },
      create: {
        honorLineId: line.id,
        received: dto.received,
        note,
      },
      update: {
        received: dto.received,
        note,
        confirmedAt: new Date(),
      },
    });
    if (!dto.received) {
      await this.notifications.notifyRole('pengelola', {
        kind: 'honor',
        title: 'Tutor melaporkan selisih honor',
        body: `${line.name} · ${monthLabel(active)}${note ? ` · ${note}` : ''}`,
        to: `/pengelola/keuangan/honor/${monthKey(active)}/${tutorId}`,
      });
    }
    return this.detail(tutorId, monthParam);
  }
}

const monthLabel = (date: Date) =>
  date.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
