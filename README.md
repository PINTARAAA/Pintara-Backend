# PINTARA Backend

REST API untuk **PINTARA — SIM LBB Jelajah Ilmu**, sistem informasi manajemen lembaga bimbingan belajar. Backend menangani autentikasi berbasis peran (`wali`, `tutor`, `pengelola`), pendaftaran siswa, pencocokan tutor, penawaran, penjadwalan, presensi, tagihan & pembayaran, honor tutor, notifikasi, dan pengunggahan berkas.

Kontrak API mengikuti tipe dan pemanggilan pada repo frontend PINTARA (`wali`, `tutor`, `pengelola`). Semua respons sukses mengembalikan objek/array apa adanya (tanpa pembungkus `data`), sedangkan error memakai bentuk `{ "error": { "code", "message", "details" } }`.

## Tech Stack

| Bagian | Teknologi |
| --- | --- |
| Runtime | Node.js 22+ |
| Bahasa | TypeScript (CommonJS build) |
| Framework | NestJS 11 |
| ORM | Prisma 6 |
| Database | PostgreSQL 16 |
| Cache & rate limit | Redis 7 (fallback memori bila Redis tidak tersedia) |
| Validasi | class-validator + class-transformer |
| Auth | JWT Bearer + bcrypt |
| Storage | Disk lokal (`uploads/`) atau S3-compatible (MinIO/R2/AWS S3) |
| Email | `nodemailer` + SMTP (transport simulasi bila SMTP kosong) |
| Payment | Midtrans Snap (sandbox/production) atau mock lokal/CI |
| Realtime | Server-Sent Events (`GET /events`) + Redis pub/sub opsional |
| Keamanan | Helmet, CORS, throttler global |
| Job terjadwal | `@nestjs/schedule` (pengingat jadwal/presensi, tagihan bulanan, ringkasan harian, kedaluwarsa & rekonsiliasi pembayaran) |

## Fitur per Peran

**Wali murid (`wali`)**
- Dashboard ringkasan, profil, dan akun (termasuk kontak LBB)
- Pendaftaran siswa baru, status pendaftaran, dan kontak LBB
- Jadwal les mingguan, detail jadwal rutin, pengajuan perubahan jadwal,
  pengajuan berhenti/cuti
- Jawaban atas usulan jadwal pengelola saat belum ada tutor yang cocok
- Presensi: daftar menunggu validasi, riwayat, setujui, keberatan, ulasan sesi
- Riwayat les per bulan dengan ringkasan per mapel
- Tagihan SPP, detail tagihan, pembayaran (Midtrans Snap atau mock lokal),
  riwayat & hasil pembayaran, unduh kuitansi
- Notifikasi (baca satu / baca semua)
- Ubah kontak akun & foto profil

**Tutor (`tutor`)**
- Dashboard ringkasan, akun & data pengajaran, ubah kontak/ketersediaan, foto profil
- Presensi: sesi yang harus diisi, status per bulan, detail sesi, kirim presensi,
  ajukan koreksi, klarifikasi keberatan wali
- Unggah dokumentasi sesi (multipart)
- Riwayat mengajar per bulan/siswa
- Jadwal mingguan (4 minggu), detail sesi, pengajuan perubahan jadwal
- Penawaran: lihat, terima, atau tolak langsung dari aplikasi
- Honor: lihat rincian per bulan dan konfirmasi diterima / laporkan selisih
- Notifikasi (baca satu / baca semua)

**Realtime**
- `GET /events` (SSE) mendorong notifikasi baru dan sinyal invalidasi data
  (jadwal, tagihan, dan sebagainya) tanpa polling.

**Pengingat otomatis & tagihan**
- Job tiap 10 menit: pengingat jadwal ke tutor, pengingat presensi yang belum
  diisi, rekap sesi menunggu validasi ke wali, rekap notifikasi gagal ke
  pengelola, plus ringkasan harian pengelola (tagihan lewat tempo, presensi
  siap final, presensi telat, penawaran menggantung, pendaftaran basi).
- Job bulanan tanggal 1 pukul 02.00 menerbitkan tagihan dari sesi terjadwal
  (snapshot tarif jenis sesi, idempoten per siswa + periode).
- Semua mengikuti menu Pengaturan Notifikasi.

**Pengelola (`pengelola`)**
- Dashboard operasional & menu "Lainnya"
- Verifikasi / penolakan pendaftaran, usulan jadwal saat tidak ada tutor cocok
- Konsultasi calon wali (daftar, ubah status, buat akun wali)
- Pencocokan tutor (kandidat, skor, pemilihan tutor)
- Penawaran ke tutor: draf, kirim, terima, tolak
- Papan jadwal, draf jadwal per penawaran/pair, simpan jadwal (deteksi bentrok)
- Review pengajuan perubahan jadwal, pengajuan berhenti/cuti
- Rekap presensi, finalisasi presensi, review keberatan, putuskan koreksi presensi
- Rekap honor, kalkulasi honor, detail honor, pembayaran honor (dengan bukti)
- Tarif per jenjang, penerbitan tagihan bulanan
- Data master tutor & siswa, manajemen akun, rekap les, laporan keuangan
- Notifikasi (baca satu / baca semua)

## Struktur Proyek

```
prisma/
  schema.prisma          # model PostgreSQL
  seed.ts                # data demo (reset penuh)
  migrations/            # migrasi SQL
src/
  main.ts                # bootstrap NestJS, CORS, helmet, static uploads
  app.module.ts          # wiring modul, guard global, throttler
  common/                # DTO pipe, error filter, guard, decorator, util
  config/env.ts          # konfigurasi environment
  infrastructure/
    prisma/              # PrismaService
    redis/               # RedisService (cache + throttle + pub/sub, fallback memori)
    storage/             # StorageService (local / S3)
    mailer/              # MailerService (SMTP / transport simulasi)
    events/              # EventsService (registry SSE + Redis pub/sub)
  modules/
    auth/ health/ shared/ events/ payments/
    wali/ tutor/ pengelola/ publik/
scripts/smoke.mjs        # smoke test end-to-end (server harus aktif)
tests/                   # suite e2e berbasis node:test
bruno/pintara-api/       # collection Bruno seluruh endpoint + Smoke
bruno/generate-collection.mjs  # generator .bru dari manifest
docs/API.md              # referensi endpoint
docs/CONTRACT.md         # pemetaan kontrak frontend
docs/BRUNO.md            # panduan uji manual via Bruno/curl
```

## Menjalankan

### 1. Prasyarat

- Node.js 22+
- PostgreSQL 16 (wajib)
- Redis 7 (opsional; tanpa Redis aplikasi tetap berjalan memakai memori)
- MinIO/S3 (opsional; default storage disk lokal)

Cara cepat dengan Docker:

```bash
docker compose up -d postgres redis
# opsional, untuk storage S3:
docker compose --profile storage up -d minio
```

Port host PostgreSQL dan Redis dapat diubah lewat `POSTGRES_PORT` / `REDIS_PORT`
di `.env` (default `5432` / `6379`), sehingga tidak bentrok dengan PostgreSQL
yang sudah terpasang di mesin (temuan #10).

### 2. Install & konfigurasi

```bash
npm install
cp .env.example .env
```

Sesuaikan `DATABASE_URL`, `JWT_SECRET`, dan `REDIS_URL` di `.env`. Bila port
host Docker diubah, sesuaikan juga port pada `DATABASE_URL`/`REDIS_URL`.

### 3. Migrasi & seed

```bash
npx prisma migrate dev      # buat/terapkan migrasi + generate client
npx prisma db seed          # isi data demo
```

Konfigurasi Prisma (lokasi skema, folder migrasi, perintah seed) berada di
`prisma.config.ts`, bukan lagi `package.json#prisma`, agar siap untuk Prisma 7
(temuan #12). Karena Prisma berhenti memuat `.env` otomatis ketika file config
ada, `prisma.config.ts` memuat `.env` sendiri.

Atau reset total:

```bash
npm run db:reset
```

### 4. Jalankan

```bash
npm run start:dev           # watch mode
# atau
npm run build && npm start
```

API tersedia di `http://localhost:4000` (tanpa prefix `/api/v1`). Health check: `GET /health`.

## Akun Demo

Semua akun demo hasil seed memakai password **`pintara123`**. (Akun yang dibuat
lewat API mendapat password sementara **acak** yang hanya dikirim ke email/WhatsApp
pengguna dan wajib diganti lewat `POST /auth/ganti-password`.)

| Peran | Username | Nama |
| --- | --- | --- |
| wali | `sari.wulandari` | Sari Wulandari |
| wali | `dewi.ananda` | Dewi Ananda |
| wali | `arif.pratama` | Arif Pratama |
| wali | `lina.marlina` | Lina Marlina |
| wali | `hendra.wijaya` | Hendra Wijaya |
| tutor | `budi.santoso` | Kak Budi Santoso |
| tutor | `dimas.arya` | Kak Dimas Arya |
| tutor | `laila.fitri` | Kak Laila Fitri |
| tutor | `nadia.safitri` | Kak Nadia Safitri |
| pengelola | `ila` | Nurul Laila (Kak Ila) |

Login juga menerima email (mis. `sari.wulandari@gmail.com`).

## Scripts

| Perintah | Fungsi |
| --- | --- |
| `npm run start:dev` | Server development (watch) |
| `npm run build` | Kompilasi TypeScript ke `dist/` |
| `npm start` | Jalankan hasil build |
| `npm run typecheck` | Cek tipe tanpa emit |
| `npm run prisma:generate` | Generate Prisma Client |
| `npm run db:migrate` | Buat/terapkan migrasi baru |
| `npm run db:seed` | Isi ulang data demo |
| `npm run db:reset` | Reset database + migrasi + seed |
| `npm run db:studio` | Prisma Studio |
| `npm test` | Suite e2e (`node:test`) terhadap server aktif |
| `npm run smoke` | Smoke test ringkas terhadap server aktif |

> Test e2e dan smoke membutuhkan server yang sudah berjalan dan database demo yang sudah di-seed. Beberapa pemeriksaan bersifat mutasi (mis. pembayaran tagihan); jalankan `npm run db:seed` untuk mengembalikan data demo.

## Environment

```env
NODE_ENV=development
PORT=4000

DATABASE_URL="postgresql://pintara:pintara@localhost:5432/pintara?schema=public"
REDIS_URL="redis://localhost:6379"

JWT_SECRET="ganti-dengan-string-acak-minimal-16-karakter"
JWT_EXPIRES_IN=7d

# Port host Docker (opsional, dipakai docker-compose.yml)
POSTGRES_PORT=5432
REDIS_PORT=6379

CORS_ORIGIN=http://localhost:5173,http://localhost:5174
THROTTLE_TTL=900          # detik
THROTTLE_LIMIT=300        # request per TTL per IP
AUTH_THROTTLE_LIMIT=20    # request login per TTL per IP
CACHE_TTL_SECONDS=60

# Job pengingat otomatis (temuan #37b) + ringkasan harian (temuan #53)
REMINDERS_ENABLED=true    # false = matikan seluruh job
REMINDERS_ON_START=true   # jalankan sekali saat server start

# Storage: local | s3
STORAGE_DRIVER=local
STORAGE_LOCAL_DIR=uploads

# S3-compatible (dipakai bila STORAGE_DRIVER=s3)
S3_ENDPOINT=
S3_REGION=us-east-1
S3_BUCKET=pintara
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_FORCE_PATH_STYLE=true
S3_PUBLIC_BASE_URL=

# Email nyata (temuan #39). Kosong → transport simulasi + log `simulated`.
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM="PINTARA <no-reply@pintara.id>"

# Password sementara acak (temuan #36)
TEMPORARY_PASSWORD_LENGTH=10

# Tagihan & tarif (temuan #42)
# Tarif & honor diatur pada master jenis sesi
BILLING_DUE_DAY=16           # tanggal jatuh tempo tagihan

# Payment gateway: mock | midtrans
# "mock" mempertahankan alur lama (langsung berhasil/kedaluwarsa) dan
# dipakai untuk lokal/CI. Isi kredensial Midtrans untuk menguji sandbox.
PAYMENT_PROVIDER=mock
PAYMENT_EXPIRY_MINUTES=60
# Opsional: halaman frontend setelah pembayaran Snap. Kosong = pakai
# Finish URL dari dashboard Midtrans.
PAYMENT_FINISH_URL=
MIDTRANS_SERVER_KEY=
MIDTRANS_CLIENT_KEY=
MIDTRANS_IS_PRODUCTION=false
# Opsional; default mengikuti MIDTRANS_IS_PRODUCTION.
MIDTRANS_SNAP_BASE_URL=
MIDTRANS_API_BASE_URL=

# SSE (temuan #51): interval ping detik
SSE_PING_INTERVAL=25
```

`CORS_ORIGIN` menerima beberapa origin dipisah koma. Default `.env.example`
**dan** fallback di `config/env.ts` sama-sama menyertakan `5174` karena Vite
otomatis pindah port bila `5173` terpakai (temuan #11).

### Payment gateway

Default `PAYMENT_PROVIDER=mock` membuat lokal, e2e, dan CI berjalan tanpa akun
Midtrans. Untuk sandbox Midtrans:

1. Isi `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, dan
   `MIDTRANS_IS_PRODUCTION=false` di `.env`.
2. Set `PAYMENT_PROVIDER=midtrans`, lalu restart server.
3. Daftarkan webhook `https://<domain-publik>/publik/pembayaran/midtrans` di
   dashboard Midtrans. Untuk lokal, gunakan ngrok/cloudflared.
4. Opsional: isi `PAYMENT_FINISH_URL` dengan halaman hasil pembayaran frontend,
   mis. `http://localhost:5173/wali/pembayaran/selesai`. Backend mengirimkannya
   sebagai `callbacks.finish`/`unfinish`/`error`; Midtrans menambahkan
   `order_id`, `status_code`, dan `transaction_status` ke URL itu.
5. Bayar lewat Snap; status final diterima dari webhook, bukan dari respons
   create charge atau redirect finish.

`Bill.paid` hanya bertambah setelah webhook `settlement`/`capture` yang
signature-nya sah. Transaksi `menunggu` yang lewat `PAYMENT_EXPIRY_MINUTES`
kedaluwarsa otomatis; job rekonsiliasi berjalan tiap 5 menit. Detail kontrak
dan contoh payload ada di [`docs/API.md`](docs/API.md#371-webhook-midtrans).

### Perilaku Redis

- Rate limit global dan login memakai Redis (`INCR` + `EXPIRE`) bila tersedia.
- Cache dashboard/daftar memakai Redis dengan TTL `CACHE_TTL_SECONDS`.
- Bila Redis tidak dapat dihubungi, aplikasi otomatis memakai implementasi memori dan `/health` melaporkan `"redis": "down"`. Tidak ada kegagalan startup.

### Storage

- `STORAGE_DRIVER=local` menyimpan berkas di `STORAGE_LOCAL_DIR` dan menyajikannya pada `/uploads/<file>`.
- `STORAGE_DRIVER=s3` mengunggah ke bucket S3-compatible dan mengembalikan URL publik (atau presigned URL bila `S3_PUBLIC_BASE_URL` kosong).

## Format Respons

**Sukses** — objek/array langsung sesuai tipe frontend:

```json
{
  "id": "reg-0100",
  "number": "REG-2026-0100",
  "studentName": "Aisyah Putri",
  "stage": "selesai"
}
```

**Error**:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [
      { "field": "identifier", "message": "identifier must be longer than or equal to 1 characters" }
    ]
  }
}
```

Kode status: `400` permintaan salah, `401` belum login/token tidak valid, `403` tidak punya akses, `404` data tidak ditemukan, `409` konflik (bentrok jadwal, duplikat, state tidak valid), `422` validasi, `429` rate limit, `500` error server.

Semua endpoint selain `POST /auth/login`, `POST /auth/lupa-password`,
`POST /publik/konsultasi`, dan `GET /health` memerlukan header:

```
Authorization: Bearer <token>
```

Guard peran diterapkan di level controller: `/wali/*` hanya untuk `wali`, `/tutor/*` hanya untuk `tutor`, `/pengelola/*` hanya untuk `pengelola`.

## Ringkasan Endpoint

Base URL: `http://localhost:4000` (tanpa prefix).

| Method | Endpoint | Akses |
| --- | --- | --- |
| GET | `/health` | Publik |
| POST | `/auth/login` | Publik |
| POST | `/auth/lupa-password` | Publik |
| POST | `/publik/konsultasi` | Publik (throttled) |
| GET | `/auth/me` | Semua login |
| POST | `/auth/logout` | Semua login (stateless) |
| POST | `/auth/ganti-password` | Semua login |
| PUT/DELETE | `/auth/me/foto` | Semua login (multipart `file`) |
| GET | `/events` | Semua login (SSE) |
| GET | `/wali/dashboard` | wali |
| GET | `/wali/profil`, `/wali/akun` | wali |
| PUT | `/wali/akun` | wali |
| GET | `/wali/pendaftaran/defaults`, `/wali/pendaftaran/terbaru`, `/wali/pendaftaran/:id` | wali |
| POST | `/wali/pendaftaran`, `/wali/pendaftaran/:id/usulan-jadwal/{terima,tolak}` | wali |
| GET | `/wali/jadwal`, `/wali/jadwal/:id`, `/wali/jadwal/rutin/:id` | wali |
| POST | `/wali/jadwal/:routineId/berhenti` | wali |
| POST | `/wali/pengajuan-jadwal` | wali |
| GET | `/wali/pengajuan-jadwal/:id` | wali |
| POST | `/wali/pengajuan-jadwal/:id/konfirmasi` | wali |
| GET | `/wali/presensi`, `/wali/presensi/:id` | wali |
| POST | `/wali/presensi/:id/setujui`, `/wali/presensi/:id/keberatan`, `/wali/presensi/:id/ulasan` | wali |
| GET | `/wali/riwayat-les` | wali |
| GET | `/wali/tagihan`, `/wali/tagihan/:id` | wali |
| POST | `/wali/tagihan/:id/bayar`, `/wali/tagihan/:id/pembayaran` | wali |
| GET | `/wali/pembayaran`, `/wali/pembayaran/:trxId`, `/wali/pembayaran/:trxId/kuitansi` | wali |
| GET | `/tutor/dashboard`, `/tutor/akun` | tutor |
| PUT | `/tutor/akun`, `/tutor/ketersediaan` | tutor |
| GET | `/tutor/presensi`, `/tutor/presensi/status`, `/tutor/presensi/:id` | tutor |
| POST | `/tutor/presensi/:id`, `/tutor/presensi/:id/koreksi`, `/tutor/presensi/:id/klarifikasi` | tutor |
| POST | `/tutor/dokumentasi` | tutor (multipart `file`) |
| GET | `/tutor/riwayat` | tutor |
| GET | `/tutor/jadwal`, `/tutor/jadwal/:id` | tutor |
| POST | `/tutor/pengajuan-jadwal` | tutor |
| GET | `/tutor/pengajuan-jadwal/:id` | tutor |
| POST | `/tutor/pengajuan-jadwal/:id/konfirmasi` | tutor |
| GET | `/tutor/penawaran`, `/tutor/penawaran/:id` | tutor |
| POST | `/tutor/penawaran/:id/terima`, `/tutor/penawaran/:id/tolak` | tutor |
| GET | `/tutor/honor`, `/tutor/honor/:bulan` | tutor |
| POST | `/tutor/honor/:bulan/konfirmasi` | tutor |
| GET | `/pengelola/dashboard`, `/pengelola/lainnya` | pengelola |
| GET | `/pengelola/pendaftaran`, `/pengelola/pendaftaran/:id` | pengelola |
| POST | `/pengelola/pendaftaran/:id/verifikasi`, `/pengelola/pendaftaran/:id/tolak`, `/pengelola/pendaftaran/:id/usulan-jadwal` | pengelola |
| GET/PATCH | `/pengelola/konsultasi`, `/pengelola/konsultasi/:id` | pengelola |
| POST | `/pengelola/konsultasi/:id/akun` | pengelola |
| GET | `/pengelola/pencocokan`, `/pengelola/pencocokan/:id` | pengelola |
| POST | `/pengelola/pencocokan/:id` | pengelola |
| GET | `/pengelola/penawaran`, `/pengelola/penawaran/draf/:registrationId`, `/pengelola/penawaran/:id` | pengelola |
| POST | `/pengelola/penawaran`, `/pengelola/penawaran/:id/diterima`, `/pengelola/penawaran/:id/ditolak` | pengelola |
| GET | `/pengelola/jadwal`, `/pengelola/jadwal/draf/:offerId`, `/pengelola/jadwal/:pairId` | pengelola |
| PUT | `/pengelola/jadwal` | pengelola |
| GET/POST | `/pengelola/pengajuan-jadwal/:id` | pengelola |
| GET | `/pengelola/presensi` | pengelola |
| POST | `/pengelola/presensi/final` | pengelola |
| GET/POST | `/pengelola/presensi/:id/keberatan` | pengelola |
| GET | `/pengelola/koreksi-presensi` | pengelola |
| POST | `/pengelola/koreksi-presensi/:id` | pengelola |
| GET | `/pengelola/pengajuan-berhenti` | pengelola |
| POST | `/pengelola/pengajuan-berhenti/:id` | pengelola |
| GET | `/pengelola/honor`, `/pengelola/honor/:bulan/:tutorId` | pengelola |
| POST | `/pengelola/honor/hitung`, `/pengelola/honor/:bulan/:tutorId/bayar` | pengelola |
| GET/POST | `/pengelola/tutor` | pengelola (data master) |
| GET/PUT | `/pengelola/tutor/:id` | pengelola |
| PUT | `/pengelola/tutor/:id/foto` | pengelola (multipart `file`) |
| PATCH | `/pengelola/tutor/:id/status` | pengelola (409 bila jadwal aktif) |
| GET | `/pengelola/siswa`, `/pengelola/siswa/:id` | pengelola |
| PATCH | `/pengelola/siswa/:id/status` | pengelola (409 bila jadwal aktif) |
| GET | `/pengelola/akun`, `/pengelola/akun/siswa`, `/pengelola/akun/:id` | pengelola |
| POST | `/pengelola/akun`, `/pengelola/akun/:id/reset-password` | pengelola |
| PUT | `/pengelola/akun/:id`, `/pengelola/akun/:id/siswa` | pengelola |
| PATCH | `/pengelola/akun/:id/status` | pengelola |
| GET | `/pengelola/riwayat-les` | pengelola |
| GET | `/pengelola/laporan-keuangan`, `/pengelola/tagihan`, `/pengelola/tagihan/:id` | pengelola |
| POST | `/pengelola/laporan-keuangan/unduh`, `/pengelola/tagihan/:id/pembayaran` | pengelola |
| GET/POST/PUT/DELETE | `/pengelola/mata-pelajaran`, `/pengelola/jenis-sesi` | pengelola |
| POST | `/pengelola/tagihan/terbitkan` | pengelola |
| GET | `/pengelola/pengaturan-notifikasi`, `/pengelola/pengaturan-notifikasi/:id` | pengelola |
| PUT | `/pengelola/pengaturan-notifikasi/:id` | pengelola (422 bila variabel tak dikenal) |
| GET | `/pengelola/riwayat-notifikasi`, `/pengelola/riwayat-notifikasi/:id` | pengelola |
| POST | `/pengelola/riwayat-notifikasi/:id/kirim-ulang`, `/pengelola/riwayat-notifikasi/kirim-ulang` | pengelola |
| POST | `/pengelola/pengingat/jalankan` | pengelola |
| GET | `/{wali,tutor,pengelola}/notifikasi` | peran masing-masing |
| POST | `/{wali,tutor,pengelola}/notifikasi/:id/dibaca`, `/notifikasi/dibaca-semua` | peran masing-masing |
| POST | `/{wali,tutor,pengelola}/notifikasi/:id/read`, `/notifikasi/read-all` | alias |

Detail payload, contoh `curl`, dan bentuk respons ada di [`docs/API.md`](docs/API.md). Pemetaan tipe frontend ada di [`docs/CONTRACT.md`](docs/CONTRACT.md).

Untuk menguji seluruh API dari satu tempat, buka collection
[`bruno/pintara-api`](bruno/pintara-api) di Bruno. Jalankan **00 Bootstrap**
lalu folder modul, atau **00 Smoke** untuk cek cepat yang aman diulang. Detail
urutan dan catatan endpoint manual ada di
[`bruno/pintara-api/README.md`](bruno/pintara-api/README.md); panduan cURL ada
di [`docs/BRUNO.md`](docs/BRUNO.md).

## Aturan Penting

- **Peran**: hanya `wali`, `tutor`, `pengelola` (lowercase). Tidak ada registrasi publik; akun dibuat lewat seed/operasional atau oleh pengelola. Satu-satunya endpoint publik non-auth adalah `POST /publik/konsultasi`.
- **Jadwal & presensi**: jadwal rutin (`PairSession`) dimaterialisasi menjadi sesi les (`LessonSession`) untuk 8 minggu ke depan. Sesi lampau tidak dibuat ulang; sesi yang sudah memiliki presensi tidak dihapus saat jadwal diubah.
- **Bentrok jadwal**: disimpan/ditolak jika tutor sudah mengajar pada hari dan jam yang beririsan (termasuk buffer 15 menit).
- **Pembayaran**: `PAYMENT_PROVIDER=mock` (default) memakai alur lama (`QRIS`, `Virtual Account BCA`, `GoPay`; status `berhasil`, `kedaluwarsa`, `gagal`; `simulateFailure: true`). `PAYMENT_PROVIDER=midtrans` memakai Snap: transaksi `menunggu`, `bill.paid` baru bertambah setelah webhook `settlement`/`capture` yang signature-nya sah, dan satu tagihan hanya punya satu transaksi aktif. Pembayaran manual pengelola masuk sebagai `source: "pengelola"` dengan nomor `TRX-YYYYMMDD-NNNN`, dan kuitansi dapat diunduh wali.
- **Honor**: dihitung dari sesi yang sudah difinalisasi pada bulan berjalan, memakai snapshot `tutorHonorPerSession` jenis sesi. Fee lembaga = `pricePerSession - tutorHonorPerSession`. Pembayaran honor bersifat cicilan (append-only). Tutor dapat melihat rincian dan mengonfirmasi honor sendiri.
- **Tagihan bulanan**: `POST /pengelola/tagihan/terbitkan` (dan job tanggal 1) menghitung sesi terjadwal yang tidak batal × snapshot tarif jenis sesi; idempoten per siswa + periode.
- **Data master**: tutor dan siswa tidak pernah dihapus, hanya dinonaktifkan. Penonaktifan ditolak `409 active_schedule` selama masih ada jadwal les aktif.
- **Akun**: pembuatan akun/tutor dan reset password memakai password sementara **acak** (temuan #36) yang dikirim lewat email/WhatsApp. Password tidak pernah dikembalikan API; `mustChangePassword` sampai pengguna menggantinya. Email/username duplikat → `409 duplicate_field`.
- **Foto profil**: `PUT /auth/me/foto` dan `PUT /pengelola/tutor/:id/foto` menerima JPG/PNG/WEBP ≤ 2 MB; `avatarUrl` ikut di semua respons terkait orang. Tanpa `sharp`, tidak ada crop server-side.
- **Realtime**: `GET /events` mengirim `notification` dan `invalidate` lewat SSE. Tanpa Redis pengiriman terbatas pada proses yang melayani koneksi; dengan Redis semua instance ikut.
- **Laporan**: `POST /pengelola/laporan-keuangan/unduh` menghasilkan berkas PDF (`pdfkit`) atau XLSX (`exceljs`) sungguhan yang disimpan lewat storage (lokal/S3).
- **Pengaturan notifikasi**: template memakai variabel `{nama}`; variabel tak dikenal ditolak `422 VALIDATION_ERROR` dengan `details.variables`.
- **Riwayat notifikasi**: log dicatat dari kejadian nyata. Email benar-benar dikirim lewat SMTP; WhatsApp masih `simulated` (belum ada penyedia). Log dengan kontak tidak valid tetap gagal (`permanent`, `409 resend_failed`).
- **Notifikasi**: setiap aksi penting (verifikasi, penawaran, jadwal, presensi, pembayaran, honor, ulasan) membuat notifikasi untuk peran terkait. Ringkasan harian pengelola dibuat maksimal sekali per hari.
- **Tanggal**: dikirim sebagai ISO-8601 UTC. Frontend menampilkan dalam zona Asia/Jakarta.
- **Uang**: integer rupiah tanpa desimal.
- **Password**: bcrypt (10 salt rounds), tidak pernah dikembalikan API.
- **Seed**: bersifat reset — seluruh data lama dihapus sebelum data demo dibuat.

## Catatan Pengembangan

- `package.json` memakai pemanggilan langsung `node node_modules/@nestjs/cli/bin/nest.js` agar tidak bergantung pada `node_modules/.bin` yang mungkin belum ter-link.
- Prisma Client di-generate lewat `postinstall` dan `npm run prisma:generate`.
- Untuk mengubah skema: edit `prisma/schema.prisma`, jalankan `npm run db:migrate`, lalu `npm run db:seed` bila perlu data demo baru.
