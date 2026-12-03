-- Temuan #34: HonorPayment menjadi riwayat (banyak baris per honor), bukan satu
-- baris yang ditimpa. Tidak ada data yang hilang: satu-satunya batasan yang
-- dihapus adalah indeks unik pada honorLineId.
DROP INDEX "HonorPayment_honorLineId_key";
CREATE INDEX "HonorPayment_honorLineId_idx" ON "HonorPayment"("honorLineId");
