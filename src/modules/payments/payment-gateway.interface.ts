export const PAYMENT_GATEWAY = 'PAYMENT_GATEWAY';

export type PaymentProvider = 'mock' | 'midtrans';
export type GatewayPaymentStatus =
  | 'menunggu'
  | 'berhasil'
  | 'kedaluwarsa'
  | 'gagal';

export interface GatewayCustomer {
  name: string;
  email?: string | null;
  phone?: string | null;
}

export interface GatewayItem {
  name: string;
  price: number;
  quantity: number;
}

export interface CreateChargeInput {
  /** Nomor transaksi internal, juga dipakai sebagai order_id gateway. */
  orderId: string;
  amount: number;
  customer: GatewayCustomer;
  items: GatewayItem[];
  expiresAt: Date;
  /** Halaman frontend setelah pembayaran selesai (opsional). */
  returnUrl?: string;
  /** True bila nominal menutup seluruh sisa tagihan. */
  isFullPayment: boolean;
  /** Hanya dipakai MockGateway untuk mereproduksi simulateFailure lama. */
  simulateFailure?: boolean;
  /** Hanya dipakai MockGateway: biarkan transaksi `menunggu` untuk uji webhook. */
  simulatePending?: boolean;
}

export interface CreateChargeResult {
  provider: PaymentProvider;
  status: GatewayPaymentStatus;
  method: string;
  channel?: string;
  providerRef?: string;
  paymentUrl?: string;
  token?: string;
  expiresAt?: Date;
  failureReason?: string;
  raw?: unknown;
}

export interface WebhookResult {
  provider: PaymentProvider;
  orderId: string;
  status: GatewayPaymentStatus;
  amount: number;
  method?: string;
  channel?: string;
  providerRef?: string;
  paidAt?: Date;
  raw: unknown;
}

export interface PaymentGateway {
  readonly provider: PaymentProvider;

  createCharge(input: CreateChargeInput): Promise<CreateChargeResult>;

  /**
   * Memverifikasi payload webhook dan memetakannya ke status internal.
   * Implementasi gateway wajib menolak signature/token yang tidak valid.
   */
  parseWebhook(body: Record<string, any>): Promise<WebhookResult>;

  /** Rekonsiliasi transaksi yang webhook-nya tidak masuk. */
  getStatus(orderId: string): Promise<WebhookResult | null>;
}
