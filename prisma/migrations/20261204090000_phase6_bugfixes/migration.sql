-- BUG-04: kredensial lupa-password berlaku berdampingan dengan password lama.
ALTER TABLE "User"
  ADD COLUMN "temporaryPasswordHash" TEXT,
  ADD COLUMN "temporaryPasswordExpiresAt" TIMESTAMP(3);

-- BUG-07: tanggal berhenti efektif agar pasangan tidak ditutup terlalu dini.
ALTER TABLE "Pair" ADD COLUMN "endsAt" TIMESTAMP(3);

-- BUG-08: kunci kelompok tetap untuk dedupe ringkasan harian.
ALTER TABLE "Notification" ADD COLUMN "digestKey" TEXT;

CREATE INDEX "Notification_digestKey_createdAt_idx" ON "Notification"("digestKey", "createdAt");
