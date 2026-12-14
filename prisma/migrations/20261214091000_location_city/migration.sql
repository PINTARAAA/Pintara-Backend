-- Reverse geocoding: simpan distrik (kecamatan) & kota (kabupaten/kota) hasil
-- Nominatim. TutorProfile sudah punya district; User & Registration belum.
ALTER TABLE "User"
  ADD COLUMN "district" TEXT,
  ADD COLUMN "city" TEXT;

ALTER TABLE "TutorProfile"
  ADD COLUMN "city" TEXT;

ALTER TABLE "Student"
  ADD COLUMN "city" TEXT;

ALTER TABLE "Registration"
  ADD COLUMN "district" TEXT,
  ADD COLUMN "city" TEXT;
