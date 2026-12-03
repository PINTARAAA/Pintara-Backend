-- AlterTable
ALTER TABLE "AttendanceRecord" ADD COLUMN     "clarificationAt" TIMESTAMP(3),
ADD COLUMN     "clarificationMessage" TEXT,
ADD COLUMN     "correctionId" TEXT;

-- AlterTable
ALTER TABLE "Registration" ADD COLUMN     "proposalAt" TIMESTAMP(3),
ADD COLUMN     "proposalDays" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "proposalDecisionAt" TIMESTAMP(3),
ADD COLUMN     "proposalDecisionNote" TEXT,
ADD COLUMN     "proposalNote" TEXT,
ADD COLUMN     "proposalStartTime" TEXT,
ADD COLUMN     "proposalStatus" TEXT;

-- AlterTable
ALTER TABLE "TutorOffer" ADD COLUMN     "answeredBy" TEXT,
ADD COLUMN     "expiresAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "avatarFileId" TEXT,
ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "AttendanceCorrection" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "tutorId" TEXT NOT NULL,
    "changes" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'menunggu',
    "note" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    "decidedById" TEXT,

    CONSTRAINT "AttendanceCorrection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StopRequest" (
    "id" TEXT NOT NULL,
    "pairId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "tutorId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "until" TIMESTAMP(3),
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'menunggu',
    "note" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    "decidedById" TEXT,

    CONSTRAINT "StopRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Consultation" (
    "id" TEXT NOT NULL,
    "parentName" TEXT NOT NULL,
    "whatsapp" TEXT NOT NULL,
    "email" TEXT,
    "studentLevel" TEXT,
    "subjects" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "district" TEXT,
    "message" TEXT,
    "status" TEXT NOT NULL DEFAULT 'baru',
    "note" TEXT,
    "studentId" TEXT,
    "accountId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Consultation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tariff" (
    "id" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "subject" TEXT,
    "pricePerSession" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tariff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HonorConfirmation" (
    "id" TEXT NOT NULL,
    "honorLineId" TEXT NOT NULL,
    "received" BOOLEAN NOT NULL,
    "note" TEXT,
    "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HonorConfirmation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AttendanceCorrection_sessionId_idx" ON "AttendanceCorrection"("sessionId");

-- CreateIndex
CREATE INDEX "AttendanceCorrection_status_submittedAt_idx" ON "AttendanceCorrection"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "StopRequest_pairId_idx" ON "StopRequest"("pairId");

-- CreateIndex
CREATE INDEX "StopRequest_status_submittedAt_idx" ON "StopRequest"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "Consultation_status_createdAt_idx" ON "Consultation"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Tariff_level_idx" ON "Tariff"("level");

-- CreateIndex
CREATE UNIQUE INDEX "Tariff_level_subject_key" ON "Tariff"("level", "subject");

-- CreateIndex
CREATE UNIQUE INDEX "HonorConfirmation_honorLineId_key" ON "HonorConfirmation"("honorLineId");

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceRecord_correctionId_key" ON "AttendanceRecord"("correctionId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_avatarFileId_fkey" FOREIGN KEY ("avatarFileId") REFERENCES "File"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_correctionId_fkey" FOREIGN KEY ("correctionId") REFERENCES "AttendanceCorrection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceCorrection" ADD CONSTRAINT "AttendanceCorrection_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "LessonSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceCorrection" ADD CONSTRAINT "AttendanceCorrection_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StopRequest" ADD CONSTRAINT "StopRequest_pairId_fkey" FOREIGN KEY ("pairId") REFERENCES "Pair"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StopRequest" ADD CONSTRAINT "StopRequest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StopRequest" ADD CONSTRAINT "StopRequest_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StopRequest" ADD CONSTRAINT "StopRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HonorConfirmation" ADD CONSTRAINT "HonorConfirmation_honorLineId_fkey" FOREIGN KEY ("honorLineId") REFERENCES "HonorLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

