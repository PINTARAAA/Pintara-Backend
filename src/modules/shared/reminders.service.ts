import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import {
  addDays,
  dateAtTime,
  dayName,
  nextDateForDay,
  startOfDay,
} from '../../common/utils';
import { env } from '../../config/env';
import { subjectNames } from './master-data.service';

/**
 * Job pengingat otomatis (temuan #37b).
 *
 * Sebelumnya tiga pengingat hanya dihitung frontend / ditulis manual di seed:
 *   - pengingat jadwal ke tutor sebelum sesi dimulai
 *   - pengingat presensi ke tutor untuk sesi yang belum diisi
 *   - rekap "N sesi perlu divalidasi" ke wali dan "N notifikasi gagal" ke
 *     pengelola
 *
 * Semua dijalankan dari satu tempat, mengikuti `NotificationSetting`
 * (`pengingat-jadwal`, `pengingat-presensi`) sehingga perubahan `enabled`,
 * `channel`, `timing`, dan `template` di layar Pengaturan Notifikasi langsung
 * berlaku. Setiap pengingat punya kunci dedupe sederhana supaya job yang
 * berjalan tiap 10 menit tidak menumpuk notifikasi yang sama.
 */
export interface ReminderResult {
  /** Job aktif secara global (`REMINDERS_ENABLED`). */
  enabled: boolean;
  schedule: number;
  attendance: number;
  validation: number;
  failing: number;
  /** BUG-14: jumlah sesi baru dari perpanjangan otomatis. */
  extended: number;
  /** Temuan #53: ringkasan harian untuk pengelola. */
  overdueBills: number;
  readyToFinalize: number;
  lateAttendance: number;
  pendingOffers: number;
  staleRegistrations: number;
  /** Pengaturan yang dimatikan pengelola sehingga job-nya dilewati. */
  disabled: string[];
}

@Injectable()
export class RemindersService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RemindersService.name);
  private current: Promise<ReminderResult> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async onApplicationBootstrap() {
    if (!env.remindersOnStart) {
      // BUG-14: server yang baru menyala tetap memperpanjang sesi walau
      // pengingat otomatis saat start dimatikan.
      if (!env.remindersEnabled) return;
      await this.extendLessons(new Date()).catch((error) => {
        this.logger.warn(
          `Perpanjang sesi awal gagal: ${error?.message ?? error}`,
        );
      });
      return;
    }
    // Dijalankan sekali saat start agar pengingat tidak menunggu 10 menit
    // pertama; kegagalan job tidak boleh menggagalkan bootstrap API.
    await this.run().catch((error) => {
      this.logger.warn(`Pengingat awal gagal: ${error?.message ?? error}`);
    });
  }

  @Cron('*/10 * * * *')
  async handleCron() {
    await this.run().catch((error) => {
      this.logger.warn(`Pengingat berkala gagal: ${error?.message ?? error}`);
    });
  }

  /**
   * BUG-14: jaga sesi setiap pasangan aktif selalu tersedia minimal 8 minggu
   * ke depan. Dijadwalkan 01:00, sebelum job tagihan tanggal 1 (`0 2 1 * *`),
   * agar tagihan bulan berikutnya tidak kosong karena `tidak_ada_sesi`.
   *
   * Berbeda dengan `syncLessons` milik pengelola, job ini tidak pernah
   * menghapus/menimpa sesi: hanya menambah tanggal yang belum punya sesi.
   * Tanggal cuti (`dibatalkan`) dan sesi "sekali" yang sudah dipindah
   * dideteksi per pasangan + minggu (ISO/Senin) maupun per tanggal.
   */
  @Cron('0 1 * * *')
  async extendCron() {
    if (!env.remindersEnabled) return;
    try {
      const created = await this.extendLessons(new Date());
      this.logger.log(`Perpanjang sesi: ${created} sesi baru`);
    } catch (error) {
      this.logger.warn(
        `Job perpanjang sesi gagal: ${(error as Error).message}`,
      );
    }
  }

  /** Inti BUG-14; dipisah agar bisa dipanggil manual/uji. */
  async extendLessons(now = new Date()): Promise<number> {
    const today = startOfDay(now);
    const horizon = addDays(today, 8 * 7);
    const pairs = await this.prisma.pair.findMany({
      where: {
        status: 'aktif',
        OR: [{ endsAt: null }, { endsAt: { gt: today } }],
      },
      include: { sessions: true },
    });
    // BUG-14: sesi "sekali" yang sudah disetujui berpindah ke tanggal lain,
    // meninggalkan tanggal asal kosong. Tanggal asal itu harus dianggap sudah
    // terisi agar tidak dibuat ulang oleh job ini.
    const moved = await this.prisma.scheduleChangeRequest.findMany({
      where: {
        pairId: { in: pairs.map((pair) => pair.id) },
        scope: 'sekali',
        status: 'disetujui',
        effectiveDate: { gte: addDays(today, -7), lte: addDays(horizon, 7) },
      },
      select: { pairId: true, effectiveDate: true },
    });
    const movedByPair = new Map<string, Set<number>>();
    for (const request of moved) {
      const days = movedByPair.get(request.pairId) ?? new Set<number>();
      days.add(startOfDay(request.effectiveDate).getTime());
      movedByPair.set(request.pairId, days);
    }
    let createdTotal = 0;

    for (const pair of pairs) {
      if (!pair.sessions.length) continue;
      const existing = await this.prisma.lessonSession.findMany({
        where: {
          pairId: pair.id,
          start: { gte: addDays(today, -7), lte: addDays(horizon, 7) },
        },
        select: { start: true },
      });
      const exactDays = new Set(
        existing.map((session) => startOfDay(session.start).getTime()),
      );
      for (const day of movedByPair.get(pair.id) ?? []) {
        exactDays.add(day);
      }
      const perWeek = new Map<number, number>();
      for (const session of existing) {
        const key = mondayOf(session.start).getTime();
        perWeek.set(key, (perWeek.get(key) ?? 0) + 1);
      }
      const expectedPerWeek = pair.sessions.length;

      for (const routine of pair.sessions) {
        const first = nextDateForDay(routine.dayOfWeek, addDays(today, -1));
        for (let week = 0; week < 8; week += 1) {
          const date = addDays(first, week * 7);
          const start = dateAtTime(date, routine.startTime);
          if (start <= now) continue;
          if (start < pair.effectiveFrom) continue;
          if (pair.endsAt && start > pair.endsAt) continue;
          if (start > horizon) continue;
          const dayKey = startOfDay(date).getTime();
          if (exactDays.has(dayKey)) continue;
          const weekKey = mondayOf(date).getTime();
          if ((perWeek.get(weekKey) ?? 0) >= expectedPerWeek) continue;
          await this.prisma.lessonSession.create({
            data: {
              pairId: pair.id,
              subjectId: routine.subjectId,
              subject: routine.subject,
              sessionTypeId: pair.sessionTypeId,
              sessionTypeName: pair.sessionTypeName,
              durationMinutes: pair.durationMinutes,
              pricePerSession: pair.pricePerSession,
              tutorHonorPerSession: pair.tutorHonorPerSession,
              start,
              end: dateAtTime(date, routine.endTime),
            },
          });
          exactDays.add(dayKey);
          perWeek.set(weekKey, (perWeek.get(weekKey) ?? 0) + 1);
          createdTotal += 1;
        }
      }
    }
    return createdTotal;
  }

  /** Dijalankan juga lewat `POST /pengelola/pengingat/jalankan`. */
  async run(): Promise<ReminderResult> {
    if (!env.remindersEnabled) {
      return {
        enabled: false,
        schedule: 0,
        attendance: 0,
        validation: 0,
        failing: 0,
        extended: 0,
        overdueBills: 0,
        readyToFinalize: 0,
        lateAttendance: 0,
        pendingOffers: 0,
        staleRegistrations: 0,
        disabled: [],
      };
    }
    // Cron dan permintaan manual bisa bertabrakan. Tunggu job yang sedang
    // berjalan lalu jalankan sekali lagi agar pemanggil selalu mendapat hasil
    // dari eksekusi yang benar-benar baru (dedupe menjaga tidak ada duplikat).
    if (this.current) {
      await this.current.catch(() => undefined);
    }
    const task = this.execute();
    this.current = task;
    try {
      return await task;
    } finally {
      if (this.current === task) this.current = null;
    }
  }

  private async execute(): Promise<ReminderResult> {
    const settings = await this.prisma.notificationSetting.findMany({
      where: { id: { in: ['pengingat-jadwal', 'pengingat-presensi'] } },
      select: { id: true, enabled: true },
    });
    const off = settings.filter((row) => !row.enabled).map((row) => row.id);
    const schedule = await this.remindUpcomingSessions();
    const attendance = await this.remindMissingAttendance();
    const validation = await this.remindValidation();
    const failing = await this.remindFailedNotifications();
    // Temuan #53: ringkasan pekerjaan pengelola, sekali per hari per kelompok.
    const overdueBills = await this.remindOverdueBills();
    const readyToFinalize = await this.remindReadyToFinalize();
    const lateAttendance = await this.remindLateAttendance();
    const pendingOffers = await this.remindPendingOffers();
    const staleRegistrations = await this.remindStaleRegistrations();
    // BUG-07: tutup pasangan yang tanggal berhentinya sudah tiba.
    await this.closeEndedPairs();
    // BUG-14: job ini idempoten (hanya menambah tanggal kosong), jadi aman
    // ikut dijalankan dari cron, bootstrap, dan tombol jalankan manual.
    const extended = await this.extendLessons(new Date());
    return {
      enabled: true,
      schedule,
      attendance,
      validation,
      failing,
      extended,
      overdueBills,
      readyToFinalize,
      lateAttendance,
      pendingOffers,
      staleRegistrations,
      disabled: off,
    };
  }

  // ---------- Pengingat jadwal (sebelum sesi) ----------

  private async remindUpcomingSessions() {
    const setting = await this.setting('pengingat-jadwal');
    if (!setting) return 0;
    const timing = (setting.timing ?? {}) as Record<string, unknown>;
    const hoursBefore = Number(timing.hoursBefore ?? 2);
    if (!Number.isFinite(hoursBefore) || hoursBefore <= 0) return 0;

    const now = new Date();
    const horizon = new Date(now.getTime() + hoursBefore * 3_600_000);
    const sessions = await this.prisma.lessonSession.findMany({
      where: {
        start: { gt: now, lte: horizon },
        pair: { status: 'aktif' },
        // BUG-16: jangan ingatkan sesi cuti/berhenti yang dibatalkan.
        status: { not: 'dibatalkan' },
      },
      include: {
        pair: {
          include: {
            student: true,
            tutor: { include: { user: true } },
          },
        },
      },
      orderBy: { start: 'asc' },
      take: 200,
    });
    if (!sessions.length) return 0;

    const paths = sessions.map((session) => `/tutor/jadwal/${session.id}`);
    const existing = await this.prisma.notification.findMany({
      where: {
        kind: 'pengingat',
        to: { in: paths },
        createdAt: { gte: addDays(now, -2) },
      },
      select: { to: true, createdAt: true },
    });

    let created = 0;
    for (const session of sessions) {
      const tutor = session.pair?.tutor;
      const user = tutor?.user;
      if (!user?.isActive) continue;
      // Sekali per sesi: kiriman lama dianggap sudah mewakili pengingat ini.
      if (existing.some((item) => item.to === `/tutor/jadwal/${session.id}`)) {
        continue;
      }
      const start = new Date(session.start);
      const variables = {
        nama_tutor: user.name,
        nama_siswa: session.pair.student.name,
        mapel: session.subject,
        jam: this.timeLabel(start),
        tanggal: `${dayName(start.getDay())}, ${this.dateLabel(start)}`,
        alamat: session.pair.student.address ?? '-',
      };
      const body = this.render(setting.template, variables);
      await this.notifications.create(user.id, {
        kind: 'pengingat',
        title: 'Pengingat jadwal les',
        body,
        to: `/tutor/jadwal/${session.id}`,
      });
      await this.notifications.logEvent({
        kind: 'pengingat-jadwal',
        channel: setting.channel as any,
        recipients: [
          {
            name: user.name,
            role: 'tutor',
            contact: user.whatsapp ?? user.email ?? '',
            accountId: user.id,
          },
        ],
        message: body,
      });
      created += 1;
    }
    return created;
  }

  // ---------- Pengingat presensi belum diisi ----------

  private async remindMissingAttendance() {
    const setting = await this.setting('pengingat-presensi');
    if (!setting) return 0;
    const timing = (setting.timing ?? {}) as Record<string, unknown>;
    const daysAfter = Number(timing.daysAfter ?? 1);
    const maxRepeat = Number(timing.maxRepeat ?? 3);
    const now = new Date();
    const earliest = addDays(now, -(Math.max(maxRepeat, 0) + 1));

    const sessions = await this.prisma.lessonSession.findMany({
      where: {
        end: { lt: now, gte: earliest },
        attendance: null,
        pair: { status: 'aktif' },
        // BUG-16: jangan ingatkan sesi cuti/berhenti yang dibatalkan.
        status: { not: 'dibatalkan' },
      },
      include: {
        pair: {
          include: {
            student: true,
            tutor: { include: { user: true } },
          },
        },
      },
      orderBy: { start: 'asc' },
      take: 200,
    });
    if (!sessions.length) return 0;

    const paths = sessions.map((session) => `/tutor/presensi/${session.id}`);
    const existing = await this.prisma.notification.findMany({
      where: {
        kind: 'presensi',
        to: { in: paths },
        createdAt: { gte: startOfDay(now) },
      },
      select: { to: true },
    });
    const seen = new Set(existing.map((item) => item.to));

    let created = 0;
    for (const session of sessions) {
      const tutor = session.pair?.tutor;
      const user = tutor?.user;
      if (!user?.isActive) continue;
      const end = new Date(session.end);
      const daysLate = Math.floor((now.getTime() - end.getTime()) / 86_400_000);
      // `daysAfter` = jeda sebelum pengingat pertama, `maxRepeat` = berapa hari
      // pengingat boleh diulang.
      if (daysLate < daysAfter - 1) continue;
      const to = `/tutor/presensi/${session.id}`;
      if (seen.has(to)) continue;
      const variables = {
        nama_tutor: user.name,
        nama_siswa: session.pair.student.name,
        mapel: session.subject,
        tanggal: `${dayName(end.getDay())}, ${this.dateLabel(end)}`,
        jam: this.timeLabel(new Date(session.start)),
      };
      const body = this.render(setting.template, variables);
      await this.notifications.create(user.id, {
        kind: 'presensi',
        title: 'Isi presensi yang terlewat',
        body,
        to,
      });
      seen.add(to);
      created += 1;
    }
    return created;
  }

  // ---------- Rekap sesi menunggu validasi (wali) ----------

  private async remindValidation() {
    const now = new Date();
    const lessons = await this.prisma.lessonSession.findMany({
      where: {
        start: { lte: now },
        attendance: { validation: 'belum_divalidasi' },
        pair: { status: 'aktif' },
        // BUG-16: jangan minta validasi sesi cuti/berhenti yang dibatalkan.
        status: { not: 'dibatalkan' },
      },
      include: {
        pair: {
          include: {
            student: { include: { parent: true } },
          },
        },
      },
      orderBy: { start: 'desc' },
    });
    if (!lessons.length) return 0;

    const byParent = new Map<string, typeof lessons>();
    for (const lesson of lessons) {
      const parentId = lesson.pair?.student?.parentId;
      if (!parentId) continue;
      const list = byParent.get(parentId) ?? [];
      list.push(lesson);
      byParent.set(parentId, list);
    }

    const parentIds = [...byParent.keys()];
    const existing = await this.prisma.notification.findMany({
      where: {
        userId: { in: parentIds },
        kind: 'validasi',
        createdAt: { gte: startOfDay(now) },
      },
      select: { userId: true, title: true },
    });

    let created = 0;
    for (const [parentId, list] of byParent) {
      const title = `${list.length} sesi perlu divalidasi`;
      // Dedupe harian: jangan ulangi judul yang sama pada hari yang sama.
      if (existing.some((item) => item.userId === parentId && item.title === title)) {
        continue;
      }
      const body = [
        ...new Set(
          list.map(
            (lesson) => `${lesson.subject} · ${lesson.pair.student.name}`,
          ),
        ),
      ]
        .slice(0, 3)
        .join(', ');
      await this.notifications.create(parentId, {
        kind: 'validasi',
        title,
        body,
        to: '/wali/absensi',
      });
      created += 1;
    }
    return created;
  }

  // ---------- Rekap notifikasi gagal (pengelola) ----------

  private async remindFailedNotifications() {
    const failing = await this.notifications.failedCount();
    if (!failing) return 0;
    const now = new Date();
    const existing = await this.prisma.notification.findFirst({
      where: {
        kind: 'notifikasi-gagal',
        createdAt: { gte: startOfDay(now) },
      },
      select: { id: true },
    });
    if (existing) return 0;
    await this.notifications.notifyRole('pengelola', {
      kind: 'notifikasi-gagal',
      title: `${failing} notifikasi gagal terkirim`,
      body: 'Periksa Riwayat Notifikasi untuk mengirim ulang.',
      to: '/pengelola/riwayat-notifikasi',
    });
    return 1;
  }

  // ---------- Ringkasan harian pengelola (temuan #53) ----------

  /**
   * Tagihan lewat jatuh tempo. Satu notifikasi per hari berisi jumlah dan
   * sisa total, bukan satu notifikasi per tagihan.
   */
  private async remindOverdueBills() {
    const now = new Date();
    const bills = await this.prisma.bill.findMany({
      where: { dueDate: { lt: startOfDay(now) }, status: { not: 'lunas' } },
      select: { total: true, paid: true },
    });
    if (!bills.length) return 0;
    const remaining = bills.reduce(
      (sum, bill) => sum + Math.max(0, bill.total - bill.paid),
      0,
    );
    const title = `${bills.length} tagihan lewat jatuh tempo`;
    if (await this.alreadySentToday('tagihan', 'tagihan-lewat-tempo')) return 0;
    await this.notifications.notifyRole('pengelola', {
      kind: 'tagihan',
      title,
      digestKey: 'tagihan-lewat-tempo',
      body: `Sisa total Rp${remaining.toLocaleString('id-ID')}`,
      to: '/pengelola/laporan-keuangan/tagihan',
    });
    return 1;
  }

  /** Presensi yang sudah divalidasi wali tetapi belum difinalisasi. */
  private async remindReadyToFinalize() {
    const now = new Date();
    const ready = await this.prisma.lessonSession.count({
      where: {
        start: { lte: now },
        attendance: { validation: 'sudah_divalidasi', finalizedAt: null },
      },
    });
    if (!ready) return 0;
    const title = `${ready} presensi siap difinalisasi`;
    if (await this.alreadySentToday('presensi', 'presensi-siap-final')) return 0;
    await this.notifications.notifyRole('pengelola', {
      kind: 'presensi',
      title,
      digestKey: 'presensi-siap-final',
      body: now.toLocaleDateString('id-ID', {
        month: 'long',
        year: 'numeric',
      }),
      to: '/pengelola/presensi',
    });
    return 1;
  }

  /** Sesi lewat lebih dari 2 hari yang presensinya belum diisi tutor. */
  private async remindLateAttendance() {
    const now = new Date();
    const sessions = await this.prisma.lessonSession.findMany({
      where: {
        end: { lt: addDays(now, -2) },
        attendance: null,
        pair: { status: 'aktif' },
        // BUG-16: sesi cuti/berhenti yang dibatalkan bukan presensi terlewat.
        status: { not: 'dibatalkan' },
      },
      include: { pair: { include: { tutor: { include: { user: true } } } } },
    });
    if (!sessions.length) return 0;
    const perTutor = new Map<string, number>();
    for (const session of sessions) {
      const name = session.pair?.tutor?.user?.name;
      if (!name) continue;
      perTutor.set(name, (perTutor.get(name) ?? 0) + 1);
    }
    const title = `${sessions.length} presensi belum diisi tutor`;
    if (await this.alreadySentToday('presensi', 'presensi-belum-diisi')) return 0;
    const body =
      [...perTutor]
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => `${name} (${count})`)
        .join(', ') || 'Periksa daftar presensi';
    await this.notifications.notifyRole('pengelola', {
      kind: 'presensi',
      title,
      digestKey: 'presensi-belum-diisi',
      body,
      to: '/pengelola/presensi',
    });
    return 1;
  }

  /** Penawaran yang belum dijawab lebih dari 2 hari. */
  private async remindPendingOffers() {
    const offers = await this.prisma.tutorOffer.findMany({
      where: {
        status: 'menunggu_konfirmasi',
        sentAt: { lt: addDays(new Date(), -2) },
      },
      include: { tutor: { include: { user: true } }, subjects: true },
      orderBy: { sentAt: 'asc' },
    });
    if (!offers.length) return 0;
    const title = `${offers.length} penawaran belum dijawab`;
    if (await this.alreadySentToday('penawaran', 'penawaran-belum-dijawab')) return 0;
    const first = offers[0];
    await this.notifications.notifyRole('pengelola', {
      kind: 'penawaran',
      title,
      digestKey: 'penawaran-belum-dijawab',
      body: `${first.tutor?.user?.name ?? 'Tutor'} · ${subjectNames(first.subjects).join(', ')} · ${first.studentName}`,
      to: `/pengelola/les/penawaran/${first.id}`,
    });
    return 1;
  }

  /** Pendaftaran yang menunggu verifikasi lebih dari 2 hari. */
  private async remindStaleRegistrations() {
    const rows = await this.prisma.registration.findMany({
      where: {
        status: 'menunggu_verifikasi',
        submittedAt: { lt: addDays(new Date(), -2) },
      },
      orderBy: { submittedAt: 'asc' },
      select: { number: true },
      take: 5,
    });
    if (!rows.length) return 0;
    const title = `${rows.length} pendaftaran menunggu lebih dari 2 hari`;
    if (await this.alreadySentToday('pendaftaran', 'pendaftaran-menunggu')) return 0;
    await this.notifications.notifyRole('pengelola', {
      kind: 'pendaftaran',
      title,
      digestKey: 'pendaftaran-menunggu',
      body: rows.map((row) => row.number).join(', '),
      to: '/pengelola/pendaftaran',
    });
    return 1;
  }

  /**
   * BUG-08: dedupe harian berdasarkan kunci kelompok tetap yang disimpan di
   * `Notification.digestKey`, bukan `title` yang memuat angka dan berubah
   * setiap kali jumlahnya bergerak.
   */
  private async alreadySentToday(kind: string, digestKey: string) {
    const row = await this.prisma.notification.findFirst({
      where: {
        kind,
        digestKey,
        user: { role: 'pengelola' },
        createdAt: { gte: startOfDay(new Date()) },
      },
      select: { id: true },
    });
    return Boolean(row);
  }

  /**
   * BUG-07: tutup pasangan yang tanggal berhenti efektifnya sudah tiba.
   * Dipanggil dari job harian agar persetujuan berhenti di masa depan tidak
   * memutus sesi/tagihan sebelum waktunya.
   */
  private async closeEndedPairs() {
    const now = startOfDay(new Date());
    await this.prisma.pair.updateMany({
      where: { status: 'aktif', endsAt: { lte: now } },
      data: { status: 'selesai' },
    });
  }

  // ---------- Util ----------

  private setting(id: string) {
    return this.prisma.notificationSetting
      .findUnique({ where: { id } })
      .then((row) => (row?.enabled ? row : null));
  }

  private render(template: string, variables: Record<string, string>) {
    return template.replace(/\{([a-z_]+)\}/gi, (match, key: string) =>
      variables[key] !== undefined ? variables[key] : match,
    );
  }

  private timeLabel(date: Date) {
    return `${String(date.getHours()).padStart(2, '0')}.${String(
      date.getMinutes(),
    ).padStart(2, '0')}`;
  }

  private dateLabel(date: Date) {
    return `${date.getDate()} ${monthLabel(date)}`;
  }
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function monthLabel(date: Date) {
  return MONTHS[date.getMonth()] ?? '';
}

/** Awal minggu (Senin) untuk deteksi "sudah ada sesi minggu ini". */
function mondayOf(date: Date) {
  const base = startOfDay(date);
  const offset = (base.getDay() + 6) % 7;
  return addDays(base, -offset);
}
