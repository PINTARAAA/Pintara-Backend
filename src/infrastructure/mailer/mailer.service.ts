import { Injectable, Logger } from '@nestjs/common';
import nodemailer, { Transporter } from 'nodemailer';
import { env } from '../../config/env';

export interface MailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface MailResult {
  /** true bila tidak ada SMTP terkonfigurasi dan pesan hanya disimulasikan. */
  simulated: boolean;
  status: 'terkirim' | 'gagal';
  reason?: string;
  reasonShort?: string;
  /** true bila kegagalan tidak akan berubah walau dicoba ulang. */
  permanent?: boolean;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isEmailAddress = (value?: string | null) =>
  Boolean(value && EMAIL_PATTERN.test(value.trim()));

/**
 * Temuan #39: pengiriman email nyata lewat SMTP.
 *
 * Bila SMTP belum dikonfigurasi (lingkungan pengembangan/uji), pengiriman
 * ditandai `simulated` supaya Riwayat Notifikasi bisa menandainya "Simulasi"
 * alih-alih mengklaim pesan benar-benar sampai.
 */
@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);
  private transporter: Transporter | null = null;

  constructor() {
    if (this.configured) {
      this.transporter = nodemailer.createTransport({
        host: env.smtp.host,
        port: env.smtp.port,
        secure: env.smtp.secure,
        ...(env.smtp.user && env.smtp.password
          ? { auth: { user: env.smtp.user, pass: env.smtp.password } }
          : {}),
      });
    }
  }

  get configured() {
    return Boolean(env.smtp.host);
  }

  async send(input: MailInput): Promise<MailResult> {
    if (!isEmailAddress(input.to)) {
      return {
        simulated: false,
        status: 'gagal',
        reason: 'Alamat email tidak valid',
        reasonShort: 'Email tidak valid',
        permanent: true,
      };
    }
    if (!this.transporter) {
      this.logger.debug(`SMTP belum dikonfigurasi, email ke ${input.to} disimulasikan`);
      return { simulated: true, status: 'terkirim' };
    }
    try {
      await this.transporter.sendMail({
        from: env.smtp.from,
        to: input.to,
        subject: input.subject,
        text: input.text,
        ...(input.html ? { html: input.html } : {}),
      });
      return { simulated: false, status: 'terkirim' };
    } catch (error) {
      const err = error as Error & { code?: string; responseCode?: number };
      const permanent = [550, 551, 553, 554].includes(
        Number(err.responseCode ?? 0),
      );
      return {
        simulated: false,
        status: 'gagal',
        reason: err.message || 'Penyedia email menolak pesan',
        reasonShort: err.code ?? 'SMTP_ERROR',
        permanent,
      };
    }
  }
}
