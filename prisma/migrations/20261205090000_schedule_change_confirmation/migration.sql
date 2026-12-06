-- Konfirmasi perubahan jadwal oleh pihak lawan pengaju.
-- Wali yang mengajukan cukup menunggu konfirmasi tutor, dan sebaliknya.
ALTER TABLE "ScheduleChangeRequest"
  ADD COLUMN "initiatedByRole" TEXT NOT NULL DEFAULT 'wali',
  ADD COLUMN "waliConfirmedAt" TIMESTAMP(3),
  ADD COLUMN "tutorConfirmedAt" TIMESTAMP(3),
  ADD COLUMN "decisionNote" TEXT,
  ADD COLUMN "reviewedAt" TIMESTAMP(3);

-- Data lama berasal dari alur wali (submit tutor baru ditambahkan belakangan),
-- jadi pengaju lama dianggap sudah menyetujui dan menunggu konfirmasi tutor.
UPDATE "ScheduleChangeRequest"
SET "waliConfirmedAt" = "submittedAt"
WHERE "waliConfirmedAt" IS NULL
  AND "tutorConfirmedAt" IS NULL;
