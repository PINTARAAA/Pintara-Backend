import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { EventsService } from '../../infrastructure/events/events.service';
import { MailerService, isEmailAddress } from '../../infrastructure/mailer/mailer.service';
import { ApiException } from '../../common/errors';

/**
 * Jenis notifikasi dalam aplikasi. Union ini mencakup seluruh jenis yang
 * dipetakan ke ikon oleh frontend per peran:
 *   - wali      : validasi | tagihan | jadwal | pembayaran | les
 *   - tutor     : presensi | keberatan | pengingat | rekap | honor | penawaran
 *   - pengelola : pendaftaran | perubahan-jadwal | notifikasi-gagal |
 *                 keberatan | penawaran | pembayaran | tagihan |
 *                 presensi | ulasan | konsultasi
 */
export type NotificationKind =
  | 'validasi'
  | 'tagihan'
  | 'jadwal'
  | 'pembayaran'
  | 'les'
  | 'presensi'
  | 'keberatan'
  | 'pengingat'
  | 'rekap'
  | 'honor'
  | 'pendaftaran'
  | 'perubahan-jadwal'
  | 'notifikasi-gagal'
  | 'penawaran'
  | 'ulasan'
  | 'konsultasi'
  | 'akun';

export interface NotificationInput {
  kind: NotificationKind;
  title: string;
  body: string;
  to: string;
  status?: string;
  /** BUG-08: kunci kelompok tetap untuk dedupe ringkasan harian. */
  digestKey?: string;
}

export type LogNotificationKind =
  | 'pengingat-jadwal'
  | 'pengingat-presensi'
  | 'pendaftaran-baru'
  | 'hasil-verifikasi'
  | 'penawaran-tutor'
  | 'keberatan-presensi'
  | 'rekap-honor'
  | 'kredensial-akun';

export type NotificationChannel = 'whatsapp' | 'email' | 'aplikasi';
export type NotificationLogStatus = 'terkirim' | 'gagal';

export interface NotificationRecipient {
  name: string;
  role: 'tutor' | 'wali' | 'pengelola';
  contact: string;
  accountId?: string;
}

export interface NotificationLogInput {
  kind: LogNotificationKind;
  channel: NotificationChannel;
  recipients: NotificationRecipient[];
  message: string;
  /** Isi asli untuk penyedia bila `message` sengaja disamarkan (BUG-03). */
  deliveryMessage?: string;
  subject?: string;
  status?: NotificationLogStatus;
  attempts?: number;
  reason?: string;
  reasonShort?: string;
  permanent?: boolean;
  sentAt?: Date;
}

export interface DeliveryResult {
  channel: NotificationChannel;
  to: string;
  status: NotificationLogStatus;
  simulated: boolean;
  reason?: string;
  permanent?: boolean;
  logId: string;
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    private readonly events: EventsService,
  ) {}

  async create(userId: string, input: NotificationInput) {
    const notification = await this.prisma.notification.create({
      data: {
        userId,
        kind: input.kind,
        title: input.title,
        body: input.body,
        to: input.to,
        status: input.status ?? null,
        digestKey: input.digestKey ?? null,
      },
    });
    // Temuan #51: beri tahu tab yang tersambung lewat SSE.
    this.events.emit(userId, {
      event: 'notification',
      data: {
        id: notification.id,
        kind: notification.kind,
        title: notification.title,
        body: notification.body,
        to: notification.to,
        createdAt: notification.createdAt,
      },
    });
    return notification;
  }

  async notifyRole(role: string, input: NotificationInput) {
    const users = await this.prisma.user.findMany({
      where: { role, isActive: true },
      select: { id: true },
    });
    if (!users.length) return;
    // Dibuat satu per satu agar event SSE membawa `id` seperti event lain
    // (BUG-12/contract: event dari notifyRole sebelumnya tanpa id).
    for (const user of users) {
      const notification = await this.prisma.notification.create({
        data: {
          userId: user.id,
          kind: input.kind,
          title: input.title,
          body: input.body,
          to: input.to,
          status: input.status ?? null,
          digestKey: input.digestKey ?? null,
        },
      });
      this.events.emit(user.id, {
        event: 'notification',
        data: {
          id: notification.id,
          kind: notification.kind,
          title: notification.title,
          body: notification.body,
          to: notification.to,
          createdAt: notification.createdAt,
        },
      });
    }
  }

  /** Temuan #51: perubahan data tanpa notifikasi (mis. jadwal). */
  invalidate(userIds: string | string[], scope: string) {
    const ids = Array.isArray(userIds) ? userIds : [userIds];
    for (const id of ids) {
      this.events.emit(id, { event: 'invalidate', data: { scope } });
    }
  }

  /**
   * Catat riwayat pengiriman (P13) untuk sebuah kejadian notifikasi.
   *
   * Temuan #39: pesan benar-benar dikirim lewat SMTP untuk channel `email`.
   * Channel `whatsapp` masih simulasi karena belum ada penyedia, sehingga
   * baris log ditandai `simulated`.
   */
  async logEvent(input: NotificationLogInput) {
    const now = new Date();
    const text = input.deliveryMessage ?? input.message;

    if (input.channel === 'email') {
      const recipients = input.recipients.filter((item) =>
        isEmailAddress(item.contact),
      );
      if (!recipients.length) {
        return this.prisma.notificationLog.create({
          data: {
            kind: input.kind,
            channel: input.channel,
            recipients: input.recipients as any,
            message: input.message,
            status: 'gagal',
            simulated: false,
            attempts: input.attempts ?? 1,
            sentAt: input.sentAt ?? now,
            lastAttemptAt: input.sentAt ?? now,
            reason: 'Tidak ada alamat email penerima',
            reasonShort: 'email kosong',
            permanent: true,
          },
        });
      }
      const results = await Promise.all(
        recipients.map((recipient) =>
          this.mailer.send({
            to: recipient.contact,
            subject: input.subject ?? defaultSubject(input.kind),
            text,
          }),
        ),
      );
      const failed = results.find((result) => result.status === 'gagal');
      const simulated = results.some((result) => result.simulated);
      return this.prisma.notificationLog.create({
        data: {
          kind: input.kind,
          channel: input.channel,
          recipients: input.recipients as any,
          message: input.message,
          status: failed ? 'gagal' : 'terkirim',
          simulated,
          attempts: input.attempts ?? 1,
          sentAt: input.sentAt ?? now,
          lastAttemptAt: input.sentAt ?? now,
          reason: failed?.reason ?? input.reason ?? null,
          reasonShort: failed?.reasonShort ?? input.reasonShort ?? null,
          permanent: failed?.permanent ?? input.permanent ?? false,
        },
      });
    }

    // WhatsApp belum punya penyedia: jujur ditandai simulasi.
    return this.prisma.notificationLog.create({
      data: {
        kind: input.kind,
        channel: input.channel,
        recipients: input.recipients as any,
        message: input.message,
        status: input.status ?? 'terkirim',
        simulated: input.channel === 'whatsapp',
        attempts: input.attempts ?? 1,
        sentAt: input.sentAt ?? now,
        lastAttemptAt: input.sentAt ?? now,
        reason: input.reason ?? null,
        reasonShort: input.reasonShort ?? null,
        permanent: input.permanent ?? false,
      },
    });
  }

  /**
   * Kirim ulang satu baris log lewat saluran aslinya (temuan #39).
   * Mengembalikan hasil pengiriman agar pemanggil bisa menaikkan `attempts`.
   */
  async deliverLog(row: {
    id: string;
    channel: string;
    recipients: unknown;
    message: string;
    kind: string;
  }): Promise<{ status: NotificationLogStatus; simulated: boolean; reason?: string; reasonShort?: string; permanent?: boolean }> {
    const recipients = Array.isArray(row.recipients)
      ? (row.recipients as NotificationRecipient[])
      : [];
    if (row.channel === 'email') {
      const targets = recipients.filter((item) => isEmailAddress(item.contact));
      if (!targets.length) {
        return {
          status: 'gagal',
          simulated: false,
          reason: 'Tidak ada alamat email penerima',
          reasonShort: 'email kosong',
          permanent: true,
        };
      }
      const results = await Promise.all(
        targets.map((recipient) =>
          this.mailer.send({
            to: recipient.contact,
            subject: defaultSubject(row.kind as LogNotificationKind),
            text: row.message,
          }),
        ),
      );
      const failed = results.find((result) => result.status === 'gagal');
      return {
        status: failed ? 'gagal' : 'terkirim',
        simulated: results.some((result) => result.simulated),
        ...(failed
          ? {
              reason: failed.reason,
              reasonShort: failed.reasonShort,
              permanent: failed.permanent,
            }
          : {}),
      };
    }
    return {
      status: 'terkirim',
      simulated: row.channel === 'whatsapp',
    };
  }

  async failedCount() {
    return this.prisma.notificationLog.count({ where: { status: 'gagal' } });
  }

  async list(userId: string) {
    const items = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const mapped = items.map((item) => ({
      id: item.id,
      kind: item.kind,
      title: item.title,
      body: item.body,
      createdAt: item.createdAt,
      read: Boolean(item.readAt),
      to: item.to,
      ...(item.status ? { status: item.status } : {}),
    }));
    return {
      unread: mapped.filter((item) => !item.read),
      read: mapped.filter((item) => item.read),
    };
  }

  async unreadCount(userId: string) {
    return this.prisma.notification.count({
      where: { userId, readAt: null },
    });
  }

  async markRead(userId: string, id: string) {
    // Temuan #38: notifikasi milik pengguna lain / ID salah harus 404, bukan
    // diam-diam sukses, agar frontend bisa menampilkan state error.
    const owned = await this.prisma.notification.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!owned) throw ApiException.notFound('Notifikasi tidak ditemukan');
    await this.prisma.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: true };
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: true };
  }
}

function defaultSubject(kind: LogNotificationKind) {
  switch (kind) {
    case 'kredensial-akun':
      return 'Informasi akun PINTARA';
    case 'pengingat-jadwal':
      return 'Pengingat jadwal les PINTARA';
    case 'pengingat-presensi':
      return 'Pengingat pengisian presensi PINTARA';
    case 'hasil-verifikasi':
      return 'Hasil verifikasi pendaftaran PINTARA';
    case 'penawaran-tutor':
      return 'Penawaran mengajar baru PINTARA';
    case 'keberatan-presensi':
      return 'Keberatan presensi PINTARA';
    case 'rekap-honor':
      return 'Rekap honor PINTARA';
    case 'pendaftaran-baru':
    default:
      return 'Pemberitahuan PINTARA';
  }
}
