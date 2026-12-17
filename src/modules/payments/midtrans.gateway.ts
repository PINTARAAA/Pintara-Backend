import { Injectable, Logger } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env';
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
 * Adapter Midtrans Snap.
 *
 * Snap dipilih karena satu integrasi sudah mencakup QRIS, VA, e-wallet, dan
 * kartu. Backend hanya membuat transaksi, lalu status final diterima lewat
 * webhook. Kredensial kosong tidak membuat aplikasi gagal boot; error baru
 * muncul saat ada wali yang mencoba membayar.
 */
@Injectable()
export class MidtransGateway implements PaymentGateway {
  readonly provider: PaymentProvider = 'midtrans';
  private readonly logger = new Logger(MidtransGateway.name);

  async createCharge(input: CreateChargeInput): Promise<CreateChargeResult> {
    const serverKey = env.payment.midtrans.serverKey;
    if (!serverKey) {
      throw new ApiException(
        503,
        'PAYMENT_NOT_CONFIGURED',
        'Payment gateway Midtrans belum dikonfigurasi.',
      );
    }

    const itemTotal = input.items.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    );
    const itemDetails =
      itemTotal === input.amount &&
      input.items.length > 0 &&
      input.items.every((item) => item.price > 0 && item.quantity > 0)
        ? input.items.map((item, index) => ({
            id: `item-${index + 1}`,
            name: item.name.slice(0, 50),
            price: item.price,
            quantity: item.quantity,
          }))
        : [
            {
              id: 'tagihan',
              name: 'Pembayaran tagihan',
              price: input.amount,
              quantity: 1,
            },
          ];

    const payload = {
      transaction_details: {
        order_id: input.orderId,
        gross_amount: input.amount,
      },
      item_details: itemDetails,
      customer_details: {
        first_name: input.customer.name.slice(0, 50),
        ...(input.customer.email ? { email: input.customer.email } : {}),
        ...(input.customer.phone ? { phone: input.customer.phone } : {}),
      },
      expiry: {
        start_time: midtransDateTime(new Date()),
        unit: 'minutes',
        duration: Math.max(
          1,
          Math.round((input.expiresAt.getTime() - Date.now()) / 60_000),
        ),
      },
      // Midtrans menambahkan `order_id`, `status_code`, dan
      // `transaction_status` ke URL ini. Halaman frontend tetap harus
      // memeriksa status ke backend; redirect bukan bukti pembayaran lunas.
      ...(input.returnUrl
        ? {
            callbacks: {
              finish: input.returnUrl,
              unfinish: input.returnUrl,
              error: input.returnUrl,
            },
          }
        : {}),
    };

    const response = await fetch(
      `${env.payment.midtrans.snapBaseUrl}/snap/v1/transactions`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: basicAuth(serverKey),
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      },
    );
    const raw = await readJson(response);
    if (!response.ok || !raw?.token) {
      this.logger.error(
        `Midtrans Snap menolak transaksi ${input.orderId}: ${JSON.stringify(raw)}`,
      );
      throw new ApiException(
        502,
        'PAYMENT_GATEWAY_ERROR',
        'Gagal membuat transaksi pembayaran.',
        raw,
      );
    }

    return {
      provider: this.provider,
      status: 'menunggu',
      method: 'Midtrans',
      providerRef: raw.transaction_id ? String(raw.transaction_id) : undefined,
      paymentUrl: raw.redirect_url ? String(raw.redirect_url) : undefined,
      token: String(raw.token),
      expiresAt: input.expiresAt,
      raw,
    };
  }

  async parseWebhook(body: Record<string, any>): Promise<WebhookResult> {
    this.verifySignature(body);
    return this.toResult(body);
  }

  async getStatus(orderId: string): Promise<WebhookResult | null> {
    const serverKey = env.payment.midtrans.serverKey;
    if (!serverKey) return null;
    const response = await fetch(
      `${env.payment.midtrans.apiBaseUrl}/v2/${encodeURIComponent(orderId)}/status`,
      {
        headers: {
          Accept: 'application/json',
          Authorization: basicAuth(serverKey),
        },
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (response.status === 404) return null;
    const raw = await readJson(response);
    if (!response.ok) {
      this.logger.warn(
        `Gagal mengambil status Midtrans ${orderId}: ${JSON.stringify(raw)}`,
      );
      return null;
    }
    return this.toResult({
      ...raw,
      order_id: raw.order_id ?? orderId,
      gross_amount: raw.gross_amount ?? '0',
    });
  }

  private verifySignature(body: Record<string, any>) {
    const serverKey = env.payment.midtrans.serverKey;
    if (!serverKey) {
      throw new ApiException(
        503,
        'PAYMENT_NOT_CONFIGURED',
        'Payment gateway Midtrans belum dikonfigurasi.',
      );
    }
    const expected = createHash('sha512')
      .update(
        `${body.order_id ?? ''}${body.status_code ?? ''}${body.gross_amount ?? ''}${serverKey}`,
      )
      .digest();
    const received = /^[0-9a-f]{128}$/i.test(String(body.signature_key ?? ''))
      ? Buffer.from(String(body.signature_key), 'hex')
      : Buffer.alloc(0);
    if (
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      throw ApiException.unauthorized('Signature notifikasi Midtrans tidak valid');
    }
  }

  private toResult(body: Record<string, any>): WebhookResult {
    const orderId = String(body.order_id ?? '').trim();
    const amount = Math.round(Number(body.gross_amount));
    if (!orderId || !Number.isFinite(amount) || amount <= 0) {
      throw ApiException.badRequest('Payload notifikasi Midtrans tidak valid.');
    }
    const { method, channel } = methodFromPayload(body);
    return {
      provider: this.provider,
      orderId,
      status: mapStatus(body.transaction_status, body.fraud_status),
      amount,
      method,
      channel,
      providerRef: body.transaction_id ? String(body.transaction_id) : undefined,
      paidAt: paidAtFromPayload(body),
      raw: body,
    };
  }
}

function basicAuth(serverKey: string) {
  return `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;
}

async function readJson(response: Response): Promise<any> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

function mapStatus(
  transactionStatus: unknown,
  fraudStatus: unknown,
): GatewayPaymentStatus {
  switch (String(transactionStatus ?? '').toLowerCase()) {
    case 'capture':
      return String(fraudStatus ?? '').toLowerCase() === 'accept'
        ? 'berhasil'
        : 'menunggu';
    case 'settlement':
      return 'berhasil';
    case 'pending':
    case 'authorize':
      return 'menunggu';
    case 'expire':
      return 'kedaluwarsa';
    case 'deny':
    case 'cancel':
    case 'failure':
    case 'refund':
    case 'partial_refund':
      return 'gagal';
    default:
      return 'gagal';
  }
}

function methodFromPayload(body: Record<string, any>) {
  const type = String(body.payment_type ?? '').toLowerCase();
  const bank = String(
    body.va_numbers?.[0]?.bank ?? body.bank ?? body.store ?? '',
  ).toUpperCase();
  switch (type) {
    case 'qris':
      return { method: 'QRIS', channel: 'qris' };
    case 'bank_transfer':
      return {
        method: bank ? `Virtual Account ${bank}` : 'Virtual Account',
        channel: bank ? `${bank.toLowerCase()}_va` : 'bank_transfer',
      };
    case 'echannel':
      return { method: 'Mandiri Bill', channel: 'mandiri_bill' };
    case 'gopay':
      return { method: 'GoPay', channel: 'gopay' };
    case 'shopeepay':
      return { method: 'ShopeePay', channel: 'shopeepay' };
    case 'credit_card':
      return { method: 'Kartu Kredit', channel: 'credit_card' };
    case 'cstore':
      return { method: 'Gerai Retail', channel: 'cstore' };
    case 'akulaku':
      return { method: 'Akulaku', channel: 'akulaku' };
    case 'kredivo':
      return { method: 'Kredivo', channel: 'kredivo' };
    default:
      return {
        method: type ? type.replace(/_/g, ' ') : 'Midtrans',
        channel: type || 'midtrans',
      };
  }
}

function paidAtFromPayload(body: Record<string, any>) {
  const value = body.settlement_time ?? body.transaction_time;
  if (!value) return new Date();
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

/** Format tanggal yang diterima Snap: `YYYY-MM-DD HH:mm:ss +0700`. */
function midtransDateTime(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}:${map.second} +0700`;
}
