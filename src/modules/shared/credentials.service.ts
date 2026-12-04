import { Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { env } from '../../config/env';

export interface CredentialDelivery {
  channel: 'email' | 'whatsapp';
  to: string;
  status: 'terkirim' | 'gagal';
  /** BUG-06: true bila pesan hanya disimulasikan (penyedia belum dikonfigurasi). */
  simulated: boolean;
  reason?: string;
  logId?: string;
}

/** Konteks pesan agar teks email tidak salah menyebut "akun sudah dibuat". */
export type CredentialContext = 'dibuat' | 'direset' | 'lupa-password';

type CredentialUser = {
  id: string;
  name: string;
  role: string;
  email?: string | null;
  whatsapp?: string | null;
  username?: string | null;
};

/**
 * Temuan #36: setiap akun mendapat password sementara acak yang benar-benar
 * dikirim ke pengguna, dan wajib diganti saat pertama masuk.
 *
 * BUG-03: password sementara tidak boleh tersimpan plaintext di Riwayat
 * Notifikasi. Isi log yang disimpan sudah disamarkan; isi asli hanya dikirim
 * ke penyedia lewat parameter `message` di bawah.
 */
@Injectable()
export class CredentialsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Password acak yang mudah diketik ulang: tanpa karakter mirip
   * (`0/O`, `1/l/I`) supaya aman dibacakan lewat telepon bila perlu.
   */
  generatePassword(length = env.temporaryPasswordLength) {
    const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const size = Math.max(length, 8);
    let password = '';
    for (let index = 0; index < size; index += 1) {
      password += alphabet[randomInt(alphabet.length)];
    }
    // Pastikan ada huruf dan angka agar lolos kebijakan minimum.
    if (!/[a-zA-Z]/.test(password)) password = `a${password.slice(1)}`;
    if (!/[0-9]/.test(password)) password = `${password.slice(0, -1)}7`;
    return password;
  }

  async hash(password: string) {
    return bcrypt.hash(password, 10);
  }

  /**
   * Simpan password sementara baru + tandai wajib ganti, lalu kirim lewat
   * email (utama) atau WhatsApp (cadangan). Kegagalan kirim bukan error HTTP:
   * akun tetap dibuat dan hasilnya dilaporkan apa adanya.
   */
  async issue(
    user: CredentialUser,
    context: CredentialContext = 'dibuat',
  ): Promise<CredentialDelivery> {
    const password = this.generatePassword();
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await this.hash(password),
        mustChangePassword: true,
      },
    });
    return this.send(user, password, context, 'kredensial-akun');
  }

  /**
   * BUG-04: terbitkan password sementara untuk lupa-password yang berlaku
   * *berdampingan* dengan password lama (tidak menimpa). Password lama tetap
   * berlaku sampai pemilik memakai kredensial sementara atau masa berlakunya
   * habis, sehingga orang lain tidak bisa mengunci akun pemilik.
   */
  async issueTemporary(
    user: CredentialUser,
    context: CredentialContext = 'lupa-password',
  ): Promise<CredentialDelivery> {
    const password = this.generatePassword();
    const ttlMs = env.passwordResetTtlMinutes * 60 * 1000;
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        temporaryPasswordHash: await this.hash(password),
        temporaryPasswordExpiresAt: new Date(Date.now() + ttlMs),
        // BUG-04/BUG-28: jangan set `mustChangePassword` di sini. Flag itu
        // hanya di-set saat login berhasil memakai password sementara, agar
        // orang lain tidak bisa memaksa pemilik ke layar Ganti Password.
      },
    });
    return this.send(user, password, context, 'kredensial-akun');
  }

  private async send(
    user: CredentialUser,
    password: string,
    context: CredentialContext,
    kind: 'kredensial-akun',
  ): Promise<CredentialDelivery> {
    const hasEmail = Boolean(user.email);
    const channel: 'email' | 'whatsapp' = hasEmail ? 'email' : 'whatsapp';
    const to = (hasEmail ? user.email : user.whatsapp) ?? '';
    const message = this.message(user, password, context);
    // BUG-03: baris Riwayat Notifikasi hanya menyimpan pesan tersamarkan.
    const storedMessage = this.message(user, '••••••••', context);

    const log = await this.notifications.logEvent({
      kind,
      channel,
      recipients: [
        {
          name: user.name,
          role: user.role as 'tutor' | 'wali' | 'pengelola',
          contact: to,
          accountId: user.id,
        },
      ],
      message: storedMessage,
      // Isi asli hanya untuk penyedia, tidak pernah disimpan.
      deliveryMessage: message,
      subject:
        context === 'lupa-password'
          ? 'Setel ulang password PINTARA'
          : 'Informasi akun PINTARA',
    });

    return {
      channel,
      to,
      status: log.status as 'terkirim' | 'gagal',
      simulated: Boolean((log as { simulated?: boolean }).simulated),
      ...(log.status === 'gagal'
        ? { reason: log.reason ?? 'Pengiriman gagal' }
        : {}),
      logId: log.id,
    };
  }

  private message(
    user: {
      name: string;
      role: string;
      username?: string | null;
      email?: string | null;
    },
    password: string,
    context: CredentialContext,
  ) {
    const identifier = user.username ?? user.email ?? '-';
    const opening =
      context === 'dibuat'
        ? `Halo ${user.name}, akun PINTARA Anda sudah dibuat.`
        : context === 'direset'
          ? `Halo ${user.name}, password akun PINTARA Anda telah direset oleh pengelola.`
          : `Halo ${user.name}, kami menerima permintaan lupa password untuk akun PINTARA Anda.`;
    return [
      opening,
      `Username: ${identifier}`,
      `Password sementara: ${password}`,
      context === 'lupa-password'
        ? 'Silakan masuk memakai password sementara ini lalu segera ganti password Anda. Bila Anda tidak meminta reset, abaikan pesan ini; password lama Anda tetap berlaku sampai masa berlaku kredensial ini habis.'
        : 'Silakan masuk lalu ganti password Anda. Jangan bagikan password ini kepada siapa pun.',
    ].join('\n');
  }

  /**
   * BUG-03: kirim ulang log kredensial-akun memakai password baru, bukan
   * memutar ulang isi pesan lama yang mungkin sudah tidak berlaku.
   */
  async resendCredential(userId: string, context: CredentialContext = 'direset') {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) return null;
    return this.issue(user, context);
  }
}
