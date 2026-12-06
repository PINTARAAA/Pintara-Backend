# Pintara API — Collection Bruno

Satu collection untuk **seluruh endpoint backend PINTARA**, ditambah folder
**Smoke** yang aman dijalankan berulang setelah seed.

- **257 request** dalam 11 folder.
- Token dan ID diambil otomatis lewat runtime variable; tidak ada token yang
  ditulis ke file environment.
- Folder per modul bisa dijalankan sendiri setelah **00 Bootstrap**.
- Endpoint berbahaya, unggahan multipart, unduhan berkas, dan SSE dipisahkan ke
  **95 Manual**.
- Folder **60 Payment Gateway (Mock)** membutuhkan `PAYMENT_PROVIDER=mock`
  (default) dan menguji alur `menunggu` → webhook → idempotensi.

## Peta folder

| Folder | Isi | Aman untuk Run All? |
| --- | --- | --- |
| `00 Bootstrap` | 3 login + 27 request konteks (ID siswa, sesi, tagihan, pendaftaran, dll.) | Ya |
| `00 Smoke` | Login mandiri + health + dashboard/jadwal/presensi/tagihan/notifikasi | **Ya, berdiri sendiri** |
| `01 Auth & Health` | Login, profil, logout | Ya (logout stateless) |
| `02 Publik` | Kirim konsultasi publik | Ya, tetapi membuat 1 data konsultasi |
| `10 Wali` | 39 request modul wali | Sebagian mengubah data |
| `20 Tutor` | 29 request modul tutor | Sebagian mengubah data |
| `30 Pengelola` | 91 request modul pengelola | Sebagian mengubah data |
| `50 Alur End-to-End` | Dua alur konfirmasi perubahan jadwal | Mengubah data; seed ulang per alur |
| `60 Payment Gateway (Mock)` | 12 request pending → webhook → idempotensi | Mengubah data tagihan; **butuh `PAYMENT_PROVIDER=mock`** |
| `95 Manual` | Multipart, unduhan, SSE, ganti/lupa password | **Jangan Run All**; pilih manual |
| `99 Negatif` | Guard 403/404/409/422 | Ya setelah seed baru; membuat satu pengajuan uji |

> **Smoke** adalah satu-satunya folder modul yang bisa langsung Run All tanpa
> Bootstrap karena melakukan login sendiri. Folder lain membutuhkan variabel
> dari **00 Bootstrap**.

## Prasyarat

```bash
# dari root repo backend
npm install
npm run db:seed
npm run start:dev
```

Server berjalan di `http://localhost:4000` sesuai `.env`.

Redis opsional. Bila Redis tidak tersedia, server memakai cache dan throttle
in-memory (health menampilkan `"redis":"down"`).

## Membuka di Bruno

1. Buka Bruno.
2. **Open Collection** → pilih folder `bruno/pintara-api`.
3. Pilih environment **Local** di kanan atas.

## Urutan menjalankan

### A. Cek cepat (disarankan)

Jalankan folder **00 Smoke** saja. Folder ini login sendiri, lalu memeriksa
health dan layar utama ketiga peran. Aman diulang setelah seed.

### B. Modul lengkap

1. Jalankan **00 Bootstrap** (3 login + konteks).
2. Jalankan folder modul yang diinginkan:
   - `10 Wali`
   - `20 Tutor`
   - `30 Pengelola`
   - `01 Auth & Health`
   - `02 Publik`
   - `99 Negatif`

`00 Bootstrap` mengisi `waliToken`, `tutorToken`, `pengelolaToken`, dan ID
seperti `waliRoutineId`, `waliBillId`, `pengelolaRegistrationId`, dan
`pengelolaBillId`. Nilai ini hanya hidup selama sesi Bruno/CLI berjalan.

### C. Alur end-to-end

Jalankan **satu alur saja** setelah seed baru:

- `50 Alur End-to-End/A. Wali ajukan -> Tutor konfirmasi`
- `50 Alur End-to-End/B. Tutor ajukan -> Wali konfirmasi`

Alur A memakai rutin IPA Aisyah; alur B memakai rutin IPA Aisyah yang sama.
Karena itu, seed ulang sebelum menjalankan alur berikutnya.

### D. Payment gateway (mock)

Folder ini menguji alur gateway tanpa akun Midtrans. Pastikan server memakai
`PAYMENT_PROVIDER=mock` (default), lalu:

```bash
cd bruno/pintara-api
npx -y @usebruno/cli@4.4.0 run "00 Bootstrap" "60 Payment Gateway (Mock)" -r --env Local
```

Urutannya: membuat transaksi `menunggu` (`simulatePending: true`), memastikan
`bill.paid` belum berubah, mengirim webhook nominal salah, webhook sukses,
webhook sukses ganda, lalu transaksi `kedaluwarsa`. Seed ulang sebelum
mengulang karena saldo tagihan ikut berubah.

Untuk Midtrans sandbox, ubah `.env`:

```env
PAYMENT_PROVIDER=midtrans
MIDTRANS_SERVER_KEY=...
MIDTRANS_CLIENT_KEY=...
MIDTRANS_IS_PRODUCTION=false
```

lalu daftarkan `https://<domain-publik>/publik/pembayaran/midtrans` sebagai
notification URL di dashboard Midtrans (gunakan ngrok/cloudflared untuk lokal).
Pada mode ini folder mock mengembalikan `404` (memang dinonaktifkan).

## Menjalankan lewat CLI

Dari folder collection:

```bash
cd bruno/pintara-api

# Smoke mandiri
npx -y @usebruno/cli@4.4.0 run "00 Smoke" --env Local

# Bootstrap + satu modul (flag -r wajib untuk subfolder)
npx -y @usebruno/cli@4.4.0 run "00 Bootstrap" "10 Wali" -r --env Local
npx -y @usebruno/cli@4.4.0 run "00 Bootstrap" "20 Tutor" -r --env Local
npx -y @usebruno/cli@4.4.0 run "00 Bootstrap" "30 Pengelola" -r --env Local

# Alur end-to-end
npx -y @usebruno/cli@4.4.0 run "00 Bootstrap" "50 Alur End-to-End/A. Wali ajukan -> Tutor konfirmasi" -r --env Local

# Payment gateway mock (webhook + idempotensi)
npx -y @usebruno/cli@4.4.0 run "00 Bootstrap" "60 Payment Gateway (Mock)" -r --env Local
```

Beberapa folder bisa digabung dalam satu perintah agar login hanya sekali:

```bash
npx -y @usebruno/cli@4.4.0 run "00 Bootstrap" "10 Wali" "20 Tutor" "30 Pengelola" -r --env Local
```

## Batas laju login

`POST /auth/login` dibatasi **20 permintaan / 15 menit per IP**
(`AUTH_THROTTLE_LIMIT`). Setiap run Bootstrap memakai 3 login; Smoke memakai 3
login. Bila muncul `429 RATE_LIMITED`, tunggu 15 menit, naikkan
`AUTH_THROTTLE_LIMIT` sementara, atau restart server (throttle in-memory ikut
reset bila Redis tidak dipakai).

## Seed dan pengulangan

```bash
npm run db:seed
```

Seed ulang sebelum mengulang skenario yang mengubah data, terutama:

- `50 Alur End-to-End` (kedua alur memakai sesi yang sama),
- `10 Wali/03 Jadwal & Perubahan`,
- `60 Payment Gateway (Mock)` (mengubah `bill.paid`),
- `99 Negatif` (butuh `cr-0001` dan sesi IPA tanpa pengajuan),
- pembayaran tagihan/honor dan penerbitan tagihan.

Token lama tetap sah setelah seed, tetapi ID yang dipegang bisa berubah. Login
ulang lewat Bootstrap adalah cara paling aman.

## Variabel runtime utama

| Variabel | Dibuat oleh | Dipakai untuk |
| --- | --- | --- |
| `waliToken`, `tutorToken`, `pengelolaToken` | Login di Bootstrap/Smoke | Authorization |
| `waliStudentId`, `waliRoutineId`, `waliSessionId` | Bootstrap 10 | Dashboard, jadwal, presensi |
| `waliPendingLessonId`, `waliValidatedLessonId` | Bootstrap 11 | Aksi presensi |
| `waliBillId`, `waliTrxId` | Bootstrap 12–13 | Tagihan, pembayaran, kuitansi |
| `waliRegistrationId` | Bootstrap 14 | Detail pendaftaran |
| `tutorSessionId`, `tutorFillLessonId`, `tutorOfferId` | Bootstrap 20–22 | Presensi, penawaran |
| `pengelolaRegistrationId` | Bootstrap 30 | Verifikasi/edit pendaftaran |
| `pengelolaMatchRegistrationId` | Bootstrap 31 | Pencocokan tutor |
| `pengelolaOfferId`, `pengelolaDraftOfferId` | Bootstrap 32–33 | Penawaran & jadwal |
| `pengelolaChangeRequestId`, `pengelolaMonth` | Bootstrap 33–34 | Review perubahan & presensi |
| `pengelolaHonorMonth`, `pengelolaHonorTutorId` | Bootstrap 37 | Honor |
| `pengelolaBillId` | Bootstrap 42 | Tagihan & pembayaran manual |
| `gwBillId`, `gwOrderId`, `gwOrderId2` | Folder 60 | Uji pembayaran gateway mock |
| `gwAmount`, `gwAmount2`, `gwBillPaidBefore`, `gwBillPaidAfter` | Folder 60 | Nominal & saldo tagihan saat uji webhook |
| `pengelolaSettingId`, `pengelolaLogId` | Bootstrap 43–44 | Pengaturan & riwayat notifikasi |

Lihat nilainya lewat menu **Variables** di Bruno setelah request dijalankan.

## Akun seed

| Peran | Username | Password |
| --- | --- | --- |
| Wali | `sari.wulandari` | `pintara123` |
| Tutor | `budi.santoso` | `pintara123` |
| Pengelola | `ila` | `pintara123` |

`identifier` pada login menerima username **atau** email.

## 95 Manual — jalankan satu per satu

| Request | Catatan |
| --- | --- |
| Unggah/hapus foto profil | Memakai `fixtures/sample.png` |
| Unggah dokumentasi tutor | Memakai `fixtures/sample.pdf` |
| Unggah foto tutor | Butuh `pengelolaTutorId` dari Bootstrap |
| Bayar honor (multipart) | `amount` contoh 1000; sesuaikan sisa honor |
| Catat pembayaran tagihan (multipart) | Melunasi sisa tagihan dengan bukti |
| Unduh kuitansi / laporan | Membuat berkas PDF/XLSX |
| SSE `/events` | Koneksi tidak ditutup; uji dengan `curl -N`, jangan lewat Run All |
| Ganti password | **Mengubah password akun seed**; kembalikan atau seed ulang |
| Lupa password | Memakai akun `dewi.ananda`, bukan akun uji utama |

Fixture ada di `fixtures/` dan dipakai relatif dari root collection
(`@file(./fixtures/...)`).

## Troubleshooting

- **401 / token kosong** → jalankan `00 Bootstrap` sebelum folder modul.
- **429 RATE_LIMITED** → batas login; lihat bagian batas laju.
- **“Tidak ada rutin tanpa pengajuan berjalan”** → `npm run db:seed`, lalu
  ulangi alur dari awal.
- **409 `already_processed` / `schedule_conflict`** → data sudah berubah atau
  jadwal bentrok; seed ulang.
- **404 pada detail koreksi/pengajuan berhenti** → belum ada data; jalankan
  request penyiapan di folder yang sama atau alur terkait.
- **SSE menggantung** → memang streaming; hentikan dengan `Ctrl+C`.

## Regenerasi collection

File `.bru` dihasilkan dari manifest di
[`bruno/generate-collection.mjs`](../generate-collection.mjs). Untuk mengubah
banyak request sekaligus, edit manifest lalu jalankan dari root repo:

```bash
node bruno/generate-collection.mjs
```

Generator tidak menghapus `bruno.json`, `environments/`, `README.md`, dan
`fixtures/`.

## Dokumentasi terkait

- [`docs/BRUNO.md`](../../docs/BRUNO.md) — panduan cURL dan alur konfirmasi.
- [`docs/API.md`](../../docs/API.md) — referensi seluruh endpoint.
- [`docs/CONTRACT.md`](../../docs/CONTRACT.md) — kontrak status dan error.
