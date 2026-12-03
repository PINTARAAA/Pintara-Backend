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
  reason?: string;
  logId?: string;
}

/**
 * Temuan #36: setiap akun mendapat password sementara acak yang benar-benar
 * dikirim ke pengguna, dan wajib diganti saat pertama masuk.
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
  async issue(user: {
    id: string;
    name: string;
    role: string;
    email?: string | null;
    whatsapp?: string | null;
    username?: string | null;
  }): Promise<CredentialDelivery> {
    const password = this.generatePassword();
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await this.hash(password),
        mustChangePassword: true,
      },
    });

    const hasEmail = Boolean(user.email);
    const channel: 'email' | 'whatsapp' = hasEmail ? 'email' : 'whatsapp';
    const to = (hasEmail ? user.email : user.whatsapp) ?? '';
    const message = this.message(user, password);

    const log = await this.notifications.logEvent({
      kind: 'kredensial-akun',
      channel,
      recipients: [
        {
          name: user.name,
          role: user.role as 'tutor' | 'wali' | 'pengelola',
          contact: to,
          accountId: user.id,
        },
      ],
      message,
      subject: 'Informasi akun PINTARA',
    });

    return {
      channel,
      to,
      status: log.status as 'terkirim' | 'gagal',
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
  ) {
    const identifier = user.username ?? user.email ?? '-';
    return [
      `Halo ${user.name}, akun PINTARA Anda sudah dibuat.`,
      `Username: ${identifier}`,
      `Password sementara: ${password}`,
      'Silakan masuk lalu ganti password Anda. Jangan bagikan password ini kepada siapa pun.',
    ].join('\n');
  }
}
