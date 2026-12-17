import { Injectable } from '@nestjs/common';
import { ApiException } from '../../common/errors';
import {
  CreateChargeInput,
  CreateChargeResult,
  GatewayPaymentStatus,
  PaymentGateway,
  PaymentProvider,
  WebhookResult,
} from './payment-gateway.interface';

/**
 * Gateway lokal untuk development, e2e, dan CI.
 *
 * Perilaku default sengaja sama dengan implementasi lama: pembayaran langsung
 * berhasil, sedangkan `simulateFailure` menghasilkan transaksi kedaluwarsa.
 * Dengan begitu aplikasi dan test lama tidak bergantung pada kredensial
 * Midtrans. Alur asynchronous tetap bisa diuji lewat endpoint mock webhook.
 */
@Injectable()
export class MockGateway implements PaymentGateway {
  readonly provider: PaymentProvider = 'mock';

  async createCharge(input: CreateChargeInput): Promise<CreateChargeResult> {
    const status: GatewayPaymentStatus = input.simulateFailure
      ? 'kedaluwarsa'
      : input.simulatePending
        ? 'menunggu'
        : 'berhasil';
    return {
      provider: this.provider,
      status,
      method: input.isFullPayment ? 'QRIS' : 'Virtual Account BCA',
      channel: input.isFullPayment ? 'qris' : 'bca_va',
      providerRef: `MOCK-${input.orderId}`,
      expiresAt: input.expiresAt,
      failureReason: input.simulateFailure
        ? 'Pembayaran disimulasikan gagal'
        : undefined,
      raw: {
        mock: true,
        orderId: input.orderId,
        amount: input.amount,
        status,
      },
    };
  }

  async parseWebhook(body: Record<string, any>): Promise<WebhookResult> {
    const orderId = String(body.orderId ?? body.order_id ?? '').trim();
    const amount = Number(body.amount ?? body.gross_amount);
    if (!orderId || !Number.isFinite(amount) || amount <= 0) {
      throw ApiException.badRequest('Payload webhook mock tidak valid.');
    }
    return {
      provider: this.provider,
      orderId,
      status: this.normalizeStatus(body.status ?? body.transaction_status),
      amount,
      method: body.method ? String(body.method) : undefined,
      channel: body.channel ? String(body.channel) : undefined,
      providerRef: body.providerRef ? String(body.providerRef) : undefined,
      paidAt: new Date(),
      raw: body,
    };
  }

  async getStatus(): Promise<WebhookResult | null> {
    // Rekonsiliasi otomatis tidak berlaku untuk mock.
    return null;
  }

  private normalizeStatus(raw: unknown): GatewayPaymentStatus {
    switch (String(raw ?? 'berhasil').toLowerCase()) {
      case 'berhasil':
      case 'settlement':
      case 'capture':
        return 'berhasil';
      case 'menunggu':
      case 'pending':
        return 'menunggu';
      case 'kedaluwarsa':
      case 'expire':
      case 'expired':
        return 'kedaluwarsa';
      default:
        return 'gagal';
    }
  }
}
