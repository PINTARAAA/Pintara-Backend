import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { ApiException } from '../../common/errors';
import { withSequentialNumber } from '../../common/sequential-number';
import { env } from '../../config/env';
import { monthEnd, monthKey, monthStart } from '../../common/utils';

/**
 * Temuan #42: tarif per sesi ke wali dan penerbitan tagihan bulanan.
 *
 * Jumlah sesi dihitung dari sesi yang benar-benar terjadwal pada bulan itu
 * (bukan perkiraan frekuensi), dikurangi sesi yang sudah tercatat batal,
 * sehingga wali hanya ditagih sesi yang dijadwalkan. Penerbitan idempoten
 * per siswa + periode agar job tanggal 1 aman dijalankan berulang.
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------------------------------------------------------------------
  // Penerbitan tagihan
  // ---------------------------------------------------------------------

  /** Terbitkan tagihan satu bulan; idempoten per siswa + periode. */
  async issue(monthInput?: string) {
    const month = monthInput ? parseMonthValue(monthInput) : monthStart(new Date());
    return this.issueFor(month);
  }

  private async issueFor(month: Date) {
    const key = monthKey(month);
    const pairs = await this.prisma.pair.findMany({
      where: { status: 'aktif' },
      include: {
        student: { include: { parent: true } },
        sessions: true,
      },
    });
    const skipped: { studentId: string; reason: string }[] = [];
    let created = 0;

    // BUG-05: kelompokkan semua pasangan aktif per siswa agar satu tagihan
    // memuat seluruh mapel siswa, bukan hanya pasangan pertama yang diproses.
    const pairsByStudent = new Map<string, typeof pairs>();
    for (const pair of pairs) {
      const list = pairsByStudent.get(pair.studentId) ?? [];
      list.push(pair);
      pairsByStudent.set(pair.studentId, list);
    }

    for (const [studentId, studentPairs] of pairsByStudent) {
      const student = studentPairs[0].student;
      const existing = await this.prisma.bill.findFirst({
        where: { studentId, period: month },
        select: { id: true },
      });
      if (existing) {
        skipped.push({ studentId, reason: 'sudah_ada' });
        continue;
      }

      const scheduled = await this.prisma.lessonSession.findMany({
        where: {
          pairId: { in: studentPairs.map((pair) => pair.id) },
          start: { gte: month, lte: monthEnd(month) },
          status: { not: 'dibatalkan' },
        },
        include: { attendance: { select: { held: true } } },
      });
      const held = scheduled.filter(
        (session) => session.attendance?.held !== false,
      );
      if (!held.length) {
        skipped.push({ studentId, reason: 'tidak_ada_sesi' });
        continue;
      }

      const perSubject = new Map<
        string,
        { subject: string; sessionTypeName: string; sessions: number; unitPrice: number }
      >();
      for (const session of held) {
        const key = `${session.subject}||${session.sessionTypeName}||${session.pricePerSession}`;
        const row =
          perSubject.get(key) ??
          {
            subject: session.subject,
            sessionTypeName: session.sessionTypeName,
            sessions: 0,
            unitPrice: session.pricePerSession,
          };
        row.sessions += 1;
        perSubject.set(key, row);
      }
      const items = [...perSubject.values()];
      const total = items.reduce(
        (sum, item) => sum + item.sessions * item.unitPrice,
        0,
      );
      if (total <= 0) {
        skipped.push({ studentId, reason: 'tarif_belum_diisi' });
        continue;
      }

      const dueDate = new Date(
        month.getFullYear(),
        month.getMonth(),
        env.billingDueDay,
      );
      // Nomor unik per tahun; dibuat bersama barisnya agar tidak ada baris
      // sementara yang perlu dibersihkan bila terjadi balapan.
      const prefix = `INV-${month.getFullYear()}-`;
      const bill = await withSequentialNumber(
        prefix,
        4,
        (value) =>
          this.prisma.bill
            .findFirst({
              where: { number: { startsWith: value } },
              orderBy: { number: 'desc' },
              select: { number: true },
            })
            .then((row) => (row?.number ? { number: row.number } : null)),
        (number) =>
          this.prisma.bill.create({
            data: {
              number,
              studentId: student.id,
              period: month,
              dueDate,
              total,
              status: 'belum_bayar',
              items: { create: items },
            },
          }),
      );
      created += 1;
      if (student.parentId) {
        await this.notifications.create(student.parentId, {
          kind: 'tagihan',
          title: `Tagihan ${monthLabel(month)} terbit`,
          body: `${student.name} · Rp${total.toLocaleString('id-ID')}`,
          to: `/wali/tagihan/${bill.id}`,
        });
      }
    }

    // BUG-09: `already_generated` hanya bila periode itu memang sudah pernah
    // diterbitkan untuk *semua* siswa (`sudah_ada`). Bila ada siswa yang
    // dilewati karena tidak ada sesi atau tarif, kembalikan 200 dengan alasan
    // di `skipped` agar FE bisa menampilkan penyebabnya, bukan klaim palsu
    // "sudah diterbitkan". `skipped.length > 0` menjaga kasus tanpa pasangan
    // aktif agar tidak dianggap sudah diterbitkan.
    if (
      created === 0 &&
      skipped.length > 0 &&
      skipped.every((row) => row.reason === 'sudah_ada')
    ) {
      throw ApiException.conflict(
        'already_generated',
        `Tagihan periode ${key} sudah pernah diterbitkan.`,
        { month: key, skipped },
      );
    }
    return { month: key, created, skipped, generatedAt: new Date() };
  }

  /** Job tanggal 1: terbitkan tagihan bulan berjalan tanpa menggagalkan boot. */
  @Cron('0 2 1 * *')
  async monthlyCron() {
    if (!env.remindersEnabled || this.running) return;
    this.running = true;
    try {
      const result = await this.issueFor(monthStart(new Date())).catch(
        (error) => {
          if (error instanceof ApiException) return null;
          throw error;
        },
      );
      if (result) {
        this.logger.log(
          `Tagihan ${result.month}: ${result.created} dibuat, ${result.skipped.length} dilewati`,
        );
      }
    } catch (error) {
      this.logger.warn(`Job tagihan gagal: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}

function parseMonthValue(value: string) {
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
}

const monthLabel = (date: Date) =>
  date.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
