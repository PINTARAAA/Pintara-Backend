-- Lokasi akun (admin/pengelola & wali): alamat teks + koordinat peta.
ALTER TABLE "User"
  ADD COLUMN "address" TEXT,
  ADD COLUMN "lat" DOUBLE PRECISION,
  ADD COLUMN "lng" DOUBLE PRECISION;

-- Lokasi murid. Tutor memakai kolom lat/lng yang sudah ada di TutorProfile.
ALTER TABLE "Student"
  ADD COLUMN "lat" DOUBLE PRECISION,
  ADD COLUMN "lng" DOUBLE PRECISION;

-- Koordinat pendaftaran agar ikut tersalin ke Student saat verifikasi.
ALTER TABLE "Registration"
  ADD COLUMN "lat" DOUBLE PRECISION,
  ADD COLUMN "lng" DOUBLE PRECISION;
