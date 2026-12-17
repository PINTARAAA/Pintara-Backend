-- Payment gateway: kolom transaksi untuk charge hosted (Midtrans Snap),
-- status menunggu, dan rekonsiliasi webhook.
ALTER TABLE "PaymentTransaction"
  ADD COLUMN "provider" TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN "providerRef" TEXT,
  ADD COLUMN "channel" TEXT,
  ADD COLUMN "paymentUrl" TEXT,
  ADD COLUMN "snapToken" TEXT,
  ADD COLUMN "expiresAt" TIMESTAMP(3),
  ADD COLUMN "failureReason" TEXT;

CREATE INDEX "PaymentTransaction_status_expiresAt_idx"
  ON "PaymentTransaction"("status", "expiresAt");

CREATE INDEX "PaymentTransaction_providerRef_idx"
  ON "PaymentTransaction"("providerRef");

-- Satu tagihan hanya boleh punya satu transaksi gateway aktif. Indeks parsial
-- ini mencegah dua permintaan bayar bersamaan membuat dua charge penuh.
CREATE UNIQUE INDEX "PaymentTransaction_one_pending_per_bill"
  ON "PaymentTransaction"("billId")
  WHERE "status" = 'menunggu';
