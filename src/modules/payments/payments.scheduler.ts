import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PaymentsService } from './payments.service';

/**
 * Job pemeliharaan transaksi gateway.
 *
 * - Menandai transaksi `menunggu` yang sudah lewat `expiresAt`.
 * - Mencoba rekonsiliasi transaksi yang webhook-nya tidak masuk (khusus
 *   provider nyata; mock melewati langkah ini).
 *
 * Dijalankan tiap 5 menit. Aman dijalankan berulang karena semua perubahan
 * status memakai kondisi `status = 'menunggu'`.
 */
@Injectable()
export class PaymentsScheduler {
  private readonly logger = new Logger(PaymentsScheduler.name);

  constructor(private readonly payments: PaymentsService) {}

  @Cron('*/5 * * * *')
  async handleCron() {
    try {
      const expired = await this.payments.expirePending();
      if (expired) {
        this.logger.log(`${expired} transaksi pembayaran kedaluwarsa`);
      }
      const reconciled = await this.payments.reconcilePending();
      if (reconciled) {
        this.logger.log(`${reconciled} transaksi direkonsiliasi`);
      }
    } catch (error) {
      this.logger.warn(
        `Job pembayaran gagal: ${error instanceof Error ? error.message : error}`,
      );
    }
  }
}
