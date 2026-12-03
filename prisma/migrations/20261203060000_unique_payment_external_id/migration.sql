-- Temuan #33: nomor transaksi pembayaran harus unik agar GET /wali/pembayaran/:trxId
-- tidak bisa menampilkan transaksi lain. Baris tanpa nomor tetap boleh (NULL).
CREATE UNIQUE INDEX "PaymentTransaction_externalId_key" ON "PaymentTransaction"("externalId");
