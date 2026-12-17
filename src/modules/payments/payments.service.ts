import { Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ApiException } from '../../common/errors';
import { env } from '../../config/env';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotificationsService } from '../shared/notifications.service';
import { serializeBill, serializePayment } from '../shared/serializers';
import {
  CreateChargeResult,
  PAYMENT_GATEWAY,
  PaymentGateway,
  WebhookResult,
} from './payment-gateway.interface';

export interface CreateBillPaymentInput {
  nominal: number;
  simulateFailure?: boolean;
  /** Hanya untuk MockGateway: buat transaksi `menunggu` agar webhook bisa diuji. */
  simulatePending?: boolean;
}

export interface WebhookOutcome {
  received: true;
  status?: string;
  ignored?: boolean;
  reason?: string;
}

class BillPaidChangedError extends Error {}

/**
 * Satu pintu untuk pembayaran tagihan wali.
 *
 * Tanggung jawabnya: membuat charge ke gateway, menyimpan transaksi
 * `menunggu`, dan menerapkan notifikasi pembayaran secara idempotent.
 * `Bill.paid` hanya berubah saat status benar-benar `berhasil`.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  async createBillPayment(
    userId: string,
    billId: string,
    input: CreateBillPaymentInput,
  ) {
    const now = new Date();
    const bill = await this.prisma.bill.findFirst({
      where: { id: billId, student: { parentId: userId } },
      include: {
        student: { include: { parent: true } },
        items: true,
      },
    });
    if (!bill) throw ApiException.notFound('Tagihan tidak ditemukan');

    const remaining = Math.max(0, bill.total - bill.paid);
    if (input.nominal <= 0 || input.nominal > remaining) {
      throw ApiException.badRequest('Nominal pembayaran tidak valid.', {
        remaining,
      });
    }

    // Transaksi yang sudah lewat masa berlaku tidak boleh menghalangi
    // pembayaran baru.
    await this.expirePendingForBill(billId);

    const pending = await this.findPendingForBill(billId);
    if (pending) return this.pendingResponse(pending, input.nominal);

    const expiresAt = new Date(
      now.getTime() + env.payment.expiryMinutes * 60_000,
    );
    const created = await this.createPendingTransaction(
      bill,
      input.nominal,
      expiresAt,
    );
    if (created.existing) {
      return this.pendingResponse(created.existing, input.nominal);
    }
    const payment = created.payment;

    let charge: CreateChargeResult;
    try {
      charge = await this.gateway.createCharge({
        orderId: payment.externalId!,
        amount: input.nominal,
        customer: {
          name: bill.student.parent?.name ?? bill.student.name,
          email: bill.student.parent?.email ?? null,
          phone: bill.student.parent?.whatsapp ?? null,
        },
        items: bill.items.map((item) => ({
          name: item.subject,
          price: item.unitPrice,
          quantity: item.sessions,
        })),
        expiresAt,
        returnUrl: env.payment.finishUrl || undefined,
        isFullPayment: input.nominal === remaining,
        simulateFailure: input.simulateFailure,
        simulatePending: input.simulatePending,
      });
    } catch (error) {
      this.logger.error(
        `Gagal membuat charge ${payment.externalId}: ${errorMessage(error)}`,
      );
      await this.prisma.paymentTransaction.update({
        where: { id: payment.id },
        data: {
          status: 'gagal',
          failureReason:
            error instanceof ApiException
              ? error.message
              : 'Gagal membuat transaksi pembayaran',
        },
      });
      if (error instanceof ApiException) throw error;
      throw new ApiException(
        502,
        'PAYMENT_GATEWAY_ERROR',
        'Gagal membuat transaksi pembayaran.',
      );
    }

    await this.prisma.paymentTransaction.update({
      where: { id: payment.id },
      data: {
        ...(charge.providerRef ? { providerRef: charge.providerRef } : {}),
        ...(charge.channel ? { channel: charge.channel } : {}),
        ...(charge.paymentUrl ? { paymentUrl: charge.paymentUrl } : {}),
        ...(charge.token ? { snapToken: charge.token } : {}),
        method: charge.method,
        ...(charge.expiresAt ? { expiresAt: charge.expiresAt } : {}),
        ...(jsonValue(charge.raw) !== undefined
          ? { raw: jsonValue(charge.raw) }
          : {}),
      },
    });

    if (charge.status === 'berhasil') {
      await this.settle(payment.id, {
        ...charge,
        orderId: payment.externalId!,
        amount: input.nominal,
        paidAt: now,
      } as WebhookResult);
    } else if (charge.status !== 'menunggu') {
      await this.prisma.paymentTransaction.update({
        where: { id: payment.id },
        data: {
          status: charge.status,
          failureReason: charge.failureReason ?? 'Pembayaran tidak berhasil',
        },
      });
    }

    return this.paymentResponse(payment.id);
  }

  async handleGatewayWebhook(
    body: Record<string, any>,
  ): Promise<WebhookOutcome> {
    const result = await this.gateway.parseWebhook(body);
    return this.handleWebhook(result);
  }

  async handleWebhook(result: WebhookResult): Promise<WebhookOutcome> {
    const payment = await this.prisma.paymentTransaction.findUnique({
      where: { externalId: result.orderId },
      include: {
        bill: {
          include: {
            student: { include: { parent: true } },
            items: true,
            payments: true,
          },
        },
      },
    });
    if (!payment) {
      this.logger.warn(
        `Webhook ${result.provider} untuk transaksi tidak dikenal: ${result.orderId}`,
      );
      return { received: true, ignored: true, reason: 'unknown_order' };
    }
    if (payment.provider !== result.provider) {
      this.logger.warn(
        `Provider webhook tidak cocok untuk ${result.orderId}: ${payment.provider} vs ${result.provider}`,
      );
      return { received: true, ignored: true, reason: 'provider_mismatch' };
    }
    if (payment.status !== 'menunggu') {
      // Midtrans dapat mengirim notifikasi yang sama lebih dari sekali.
      // Status final tidak boleh berubah dan `Bill.paid` tidak boleh ditambah.
      return { received: true, ignored: true, status: payment.status };
    }
    if (result.amount !== payment.amount) {
      this.logger.error(
        `Nominal webhook ${result.orderId} tidak cocok: ${result.amount} vs ${payment.amount}`,
      );
      return { received: true, ignored: true, reason: 'amount_mismatch' };
    }

    if (result.status === 'menunggu') {
      await this.prisma.paymentTransaction.update({
        where: { id: payment.id },
        data: {
          ...(result.method ? { method: result.method } : {}),
          ...(result.channel ? { channel: result.channel } : {}),
          ...(result.providerRef ? { providerRef: result.providerRef } : {}),
          ...(jsonValue(result.raw) !== undefined
            ? { raw: jsonValue(result.raw) }
            : {}),
        },
      });
      return { received: true, status: 'menunggu' };
    }

    if (result.status === 'berhasil') {
      const outcome = await this.settle(payment.id, result);
      return {
        received: true,
        status: outcome?.payment?.status ?? 'berhasil',
      };
    }

    await this.prisma.paymentTransaction.updateMany({
      where: { id: payment.id, status: 'menunggu' },
      data: {
        status: result.status,
        failureReason:
          result.status === 'kedaluwarsa'
            ? 'Transaksi kedaluwarsa'
            : 'Pembayaran gagal',
        ...(result.method ? { method: result.method } : {}),
        ...(result.channel ? { channel: result.channel } : {}),
        ...(result.providerRef ? { providerRef: result.providerRef } : {}),
        ...(jsonValue(result.raw) !== undefined
          ? { raw: jsonValue(result.raw) }
          : {}),
      },
    });
    return { received: true, status: result.status };
  }

  /**
   * Menerapkan pembayaran berhasil secara atomik dan idempotent.
   * Mengembalikan `transitioned: false` bila transaksi sudah final.
   */
  async settle(paymentId: string, result: WebhookResult) {
    let outcome:
      | {
          transitioned: boolean;
          payment: any;
          bill: any;
          overpaid?: boolean;
        }
      | null = null;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        outcome = await this.prisma.$transaction(async (tx) => {
          const payment = await tx.paymentTransaction.findUnique({
            where: { id: paymentId },
            include: {
              bill: {
                include: {
                  student: { include: { parent: true } },
                  items: true,
                  payments: true,
                },
              },
            },
          });
          if (!payment) {
            throw ApiException.notFound('Pembayaran tidak ditemukan');
          }
          if (payment.status !== 'menunggu') {
            return {
              transitioned: false,
              payment,
              bill: payment.bill,
            };
          }

          const remaining = Math.max(
            0,
            payment.bill.total - payment.bill.paid,
          );
          if (result.amount > remaining) {
            const updated = await tx.paymentTransaction.update({
              where: { id: payment.id },
              data: {
                status: 'gagal',
                failureReason: 'Nominal melebihi sisa tagihan',
                ...(jsonValue(result.raw) !== undefined
                  ? { raw: jsonValue(result.raw) }
                  : {}),
              },
            });
            return {
              transitioned: false,
              payment: updated,
              bill: payment.bill,
              overpaid: true,
            };
          }

          const changed = await tx.paymentTransaction.updateMany({
            where: { id: payment.id, status: 'menunggu' },
            data: {
              status: 'berhasil',
              paidAt: result.paidAt ?? new Date(),
              method: result.method ?? payment.method,
              ...(result.channel ? { channel: result.channel } : {}),
              ...(result.providerRef
                ? { providerRef: result.providerRef }
                : {}),
              ...(jsonValue(result.raw) !== undefined
                ? { raw: jsonValue(result.raw) }
                : {}),
            },
          });
          if (!changed.count) {
            return {
              transitioned: false,
              payment,
              bill: payment.bill,
            };
          }

          const newPaid = payment.bill.paid + result.amount;
          const billChanged = await tx.bill.updateMany({
            where: { id: payment.billId, paid: payment.bill.paid },
            data: {
              paid: newPaid,
              status: newPaid >= payment.bill.total ? 'lunas' : 'sebagian',
            },
          });
          if (!billChanged.count) throw new BillPaidChangedError();

          const bill = await tx.bill.findUnique({
            where: { id: payment.billId },
            include: {
              student: { include: { parent: true } },
              items: true,
              payments: true,
            },
          });
          const freshPayment = await tx.paymentTransaction.findUnique({
            where: { id: payment.id },
          });
          return {
            transitioned: true,
            payment: freshPayment,
            bill,
          };
        });
        break;
      } catch (error) {
        if (error instanceof BillPaidChangedError && attempt < 4) continue;
        throw error;
      }
    }

    if (!outcome) {
      throw ApiException.conflict(
        'payment_conflict',
        'Pembayaran sedang diproses. Muat ulang lalu coba lagi.',
      );
    }
    if (outcome.transitioned) {
      await this.notifyPaid(outcome.payment, outcome.bill, result.amount);
    } else if (outcome.overpaid) {
      await this.notifications.notifyRole('pengelola', {
        kind: 'pembayaran',
        title: 'Pembayaran perlu ditinjau',
        body: `Nominal transaksi melebihi sisa tagihan ${outcome.bill.number}.`,
        to: `/pengelola/laporan-keuangan/tagihan/${outcome.bill.id}`,
      });
    }
    return outcome;
  }

  async expirePending() {
    const result = await this.prisma.paymentTransaction.updateMany({
      where: {
        status: 'menunggu',
        OR: [{ expiresAt: { lte: new Date() } }, { expiresAt: null }],
      },
      data: {
        status: 'kedaluwarsa',
        failureReason: 'Transaksi kedaluwarsa',
      },
    });
    if (result.count) {
      this.logger.log(`${result.count} transaksi menunggu kedaluwarsa`);
    }
    return result.count;
  }

  /**
   * Melengkapi webhook yang tidak masuk. Dibatasi beberapa transaksi per
   * putaran agar tidak membanjiri API gateway.
   */
  async reconcilePending() {
    if (this.gateway.provider === 'mock') return 0;
    const now = new Date();
    const cutoff = new Date(now.getTime() - 2 * 60_000);
    const pending = await this.prisma.paymentTransaction.findMany({
      where: {
        provider: this.gateway.provider,
        status: 'menunggu',
        createdAt: { lt: cutoff },
        expiresAt: { gt: now },
        externalId: { not: null },
      },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });
    let updated = 0;
    for (const payment of pending) {
      try {
        const result = await this.gateway.getStatus(payment.externalId!);
        if (!result || result.status === 'menunggu') continue;
        const outcome = await this.handleWebhook(result);
        if (!outcome.ignored) updated += 1;
      } catch (error) {
        this.logger.warn(
          `Rekonsiliasi ${payment.externalId} gagal: ${errorMessage(error)}`,
        );
      }
    }
    return updated;
  }

  private async expirePendingForBill(billId: string) {
    await this.prisma.paymentTransaction.updateMany({
      where: {
        billId,
        status: 'menunggu',
        OR: [{ expiresAt: { lte: new Date() } }, { expiresAt: null }],
      },
      data: {
        status: 'kedaluwarsa',
        failureReason: 'Transaksi kedaluwarsa',
      },
    });
  }

  private findPendingForBill(billId: string) {
    return this.prisma.paymentTransaction.findFirst({
      where: { billId, status: 'menunggu' },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Membuat baris transaksi `menunggu`. Indeks unik parsial
   * `PaymentTransaction_one_pending_per_bill` menjamin satu tagihan hanya
   * punya satu transaksi aktif; bila permintaan balapan, baris yang sudah
   * menang dikembalikan sebagai `existing`.
   */
  private async createPendingTransaction(
    bill: any,
    amount: number,
    expiresAt: Date,
  ): Promise<{ payment?: any; existing?: any }> {
    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const prefix = `TRX-${ymd}-`;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const last = await this.prisma.paymentTransaction.findFirst({
        where: { externalId: { startsWith: prefix } },
        orderBy: { externalId: 'desc' },
        select: { externalId: true },
      });
      const next =
        (last?.externalId ? Number(last.externalId.slice(prefix.length)) : 0) +
        1;
      const externalId = `${prefix}${String(next).padStart(4, '0')}`;
      try {
        const payment = await this.prisma.paymentTransaction.create({
          data: {
            billId: bill.id,
            billPeriod: bill.period,
            amount,
            method: 'Midtrans',
            status: 'menunggu',
            externalId,
            provider: this.gateway.provider,
            expiresAt,
          },
        });
        return { payment };
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        // Bisa bentrok nomor transaksi atau kalah balapan transaksi pending.
        await this.expirePendingForBill(bill.id);
        const existing = await this.findPendingForBill(bill.id);
        if (existing) return { existing };
      }
    }

    throw ApiException.conflict(
      'payment_conflict',
      'Pembayaran sedang diproses. Muat ulang lalu coba lagi.',
    );
  }

  private pendingResponse(pending: any, nominal: number) {
    if (pending.amount === nominal) {
      return this.paymentResponse(pending.id);
    }
    throw ApiException.conflict(
      'payment_pending',
      'Masih ada pembayaran yang menunggu diselesaikan.',
      { payment: serializePayment(pending) },
    );
  }

  private async paymentResponse(paymentId: string) {
    const payment = await this.prisma.paymentTransaction.findUnique({
      where: { id: paymentId },
      include: {
        bill: {
          include: {
            student: true,
            items: true,
            payments: true,
          },
        },
      },
    });
    if (!payment) throw ApiException.notFound('Pembayaran tidak ditemukan');
    return {
      payment: serializePayment(payment),
      bill: serializeBill(payment.bill),
    };
  }

  private async notifyPaid(payment: any, bill: any, amount: number) {
    const settled = bill.paid >= bill.total;
    await this.notifications.create(bill.student.parentId, {
      kind: 'pembayaran',
      title: 'Pembayaran berhasil',
      body: `Tagihan ${bill.period.toLocaleDateString('id-ID', {
        month: 'long',
      })} Rp${amount.toLocaleString('id-ID')}`,
      to: '/wali/tagihan?tab=riwayat',
    });
    await this.notifications.notifyRole('pengelola', {
      kind: 'pembayaran',
      title: 'Pembayaran tagihan diterima',
      body: `${bill.student.name} · Rp${amount.toLocaleString('id-ID')} · ${
        settled ? 'Lunas' : 'Sebagian'
      }`,
      to: `/pengelola/laporan-keuangan/tagihan/${bill.id}`,
    });
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function jsonValue(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  return value as Prisma.InputJsonValue;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
