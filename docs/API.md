# PINTARA API Reference

REST API untuk **PINTARA — SIM LBB Jelajah Ilmu**. Dokumen ini menjelaskan seluruh
endpoint yang dipakai oleh aplikasi frontend (`wali`, `tutor`, `pengelola`),
bentuk request, dan bentuk respons.

- **Base URL:** `http://localhost:4000` — **tanpa prefix** `/api/v1`.
- **Format:** JSON (kecuali unggah berkas yang memakai `multipart/form-data`).
- **Autentikasi:** JWT Bearer. Semua endpoint selain `POST /auth/login`,
  `POST /auth/lupa-password`, `POST /publik/konsultasi`,
  `POST /publik/pembayaran/midtrans`, `POST /publik/pembayaran/mock`, dan
  `GET /health` memerlukan header:

  ```
  Authorization: Bearer <token>
  ```

- **Peran:** `wali`, `tutor`, `pengelola` (huruf kecil). Guard peran diterapkan
  per controller: `/wali/*` hanya `wali`, `/tutor/*` hanya `tutor`,
  `/pengelola/*` hanya `pengelola`.

---

## Format Respons

**Sukses** — objek/array dikembalikan apa adanya, tanpa pembungkus `data`:

```json
{
  "id": "reg-0118",
  "number": "REG-2026-0118",
  "studentName": "Nadia Salsabila",
  "stage": "menunggu_verifikasi"
}
```

**Error** — selalu berbentuk:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data yang dikirim tidak valid",
    "details": [
      { "field": "identifier", "message": "Email/username minimal 1 karakter" }
    ]
  }
}
```

`details` hanya ada pada error validasi.

| Status | Arti |
| --- | --- |
| `200` | Berhasil (GET/POST aksi) |
| `201` | Berhasil membuat resource (unggah berkas) |
| `400` | Permintaan salah (mis. nominal tidak valid) |
| `401` | Belum login atau token tidak valid (`UNAUTHORIZED`, `invalid_credentials`) |
| `403` | Tidak punya akses / akun nonaktif (`FORBIDDEN`, `account_inactive`) |
| `404` | Data tidak ditemukan (`NOT_FOUND`) |
| `409` | Konflik state/duplikat/bentrok (`schedule_conflict`, `already_registered`, …) |
| `422` | Validasi DTO gagal (`VALIDATION_ERROR`, berisi `details`) |
| `429` | Rate limit terlampaui (`THROTTLE`) |
| `502` | Gateway pembayaran menolak/tidak merespons (`PAYMENT_GATEWAY_ERROR`) |
| `503` | Midtrans belum dikonfigurasi (`PAYMENT_NOT_CONFIGURED`) |
| `500` | Kesalahan server (`INTERNAL_ERROR`) |

Kode domain yang sering muncul: `invalid_credentials`, `account_inactive`,
`already_registered`, `schedule_conflict`, `tutor_unavailable`, `already_sent`,
`no_match`, `already_filled`, `not_started`, `already_processed`,
`already_answered`, `active_schedule`, `duplicate_field`, `resend_failed`.

### Bentuk `details` per kode

Kode `snake_case` dipakai frontend untuk mengenali penyebab konflik; bentuk
`details`-nya tetap dan boleh dibaca langsung (temuan #5).

| `code` | `details` | Arti |
| --- | --- | --- |
| `VALIDATION_ERROR` | `[{ field, message }]` | Satu entri per field DTO yang gagal. `field` memakai nama field (nested: `timing.kind`), `message` berbahasa Indonesia (temuan #6). |
| `schedule_conflict` | `{ conflict: { with: "tutor" \| "wali", subject, name, day, start, end } }` | Sesi yang sudah terisi pada jam tujuan, termasuk bentrok dengan pasangan lain. |
| `tutor_unavailable` | `{ tutor: { id, name } }` | Slot tutor sudah terisi sebelum penawaran dikirim. |
| `already_sent` | `{ offerId }` | Penawaran untuk pendaftaran + tutor tersebut sudah ada dan belum ditolak. |
| `already_processed` | `{ requestId }` pada pengajuan jadwal; kosong pada presensi/pendaftaran | Aksi tidak boleh diulang pada status saat ini. |
| `schedule_template_invalid` | `{ variables }` | Variabel template notifikasi yang tidak dikenal. |
| `duplicate_field` | `{ field }` | Field unik (mis. `email`) sudah dipakai data lain. |
| `account_inactive` | kosong | Akun dinonaktifkan pengelola. |
| `no_match` | kosong | Belum ada tutor terpilih untuk pendaftaran. |
| `not_started` | kosong | Sesi belum dimulai sehingga belum bisa diisi/diubah. |
| `already_filled` | kosong | Presensi sesi tersebut sudah diisi, atau klarifikasi sudah dikirim. |
| `invalid_credentials` | kosong | Email/username atau kata sandi salah. |
| `invalid_password` | kosong | `currentPassword` pada ganti password salah (HTTP `400`). |
| `already_answered` | kosong | Penawaran sudah dijawab tutor/pengelola. |
| `proposal_pending` | kosong | Masih ada usulan jadwal #45 yang menunggu jawaban wali. |
| `request_pending` | `{ requestId }` | Masih ada pengajuan berhenti/cuti #49 yang menunggu keputusan. |
| `active_schedule` | `{ schedules }` (angka) saat ubah status; `{ schedules: [{ id, day, startTime, endTime, subject, studentName }] }` saat ubah ketersediaan | Masih ada jadwal les aktif yang bentrok / menghalangi penonaktifan. |
| `not_filled` | kosong | Presensi belum diisi sehingga belum bisa dikoreksi/diubah. |
| `correction_pending` | kosong | Masih ada pengajuan koreksi #46 yang menunggu keputusan. |
| `already_finalized` | kosong | Presensi sudah final sehingga tidak bisa dikoreksi. |
| `not_objected` | kosong | Sesi tidak sedang dalam keberatan wali (#47). |
| `not_paid` | kosong | Honor bulan itu belum dibayarkan sehingga belum bisa dikonfirmasi (#50). |
| `already_generated` | `{ month, skipped }` | Tagihan periode itu sudah pernah diterbitkan (#42). |
| `resend_failed` | `{ reason, permanent? }` | Kirim ulang notifikasi gagal (#39). |
| `payment_pending` | `{ payment }` | Masih ada transaksi gateway `menunggu` untuk tagihan itu dengan nominal berbeda. Selesaikan atau tunggu kedaluwarsa. |
| `payment_conflict` | kosong | Tagihan berubah saat pembayaran diproses; muat ulang lalu coba lagi. |
| `PAYMENT_NOT_CONFIGURED` | kosong | `PAYMENT_PROVIDER=midtrans` tetapi `MIDTRANS_SERVER_KEY` belum diisi (HTTP `503`). |
| `PAYMENT_GATEWAY_ERROR` | kosong | Charge ke Midtrans gagal (HTTP `502`). Tagihan tidak berubah. |
| `THROTTLE` | kosong | Lebih dari 20 percobaan login per 15 menit. Hanya berlaku pada `POST /auth/login`. |

**Tanggal** dikirim sebagai ISO-8601 UTC; frontend menampilkannya dalam zona
Asia/Jakarta. **Uang** berupa integer rupiah (tanpa desimal).

---

## 1. Auth

| Method | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| POST | `/auth/login` | Publik | Login dengan username **atau** email |
| GET | `/auth/me` | Semua login | Profil akun yang sedang login |
| POST | `/auth/logout` | Semua login | Logout (stateless) |
| POST | `/auth/ganti-password` | Semua login | Ganti password sendiri (#36) |
| POST | `/auth/lupa-password` | Publik | Kirim password sementara baru (#36) |
| PUT | `/auth/me/foto` | Semua login | Unggah foto profil (#52) |
| DELETE | `/auth/me/foto` | Semua login | Hapus foto profil (#52) |

### POST `/auth/login`

```json
{ "identifier": "sari.wulandari", "password": "pintara123" }
```

`identifier` menerima username atau email (tidak peka huruf besar/kecil).

**200**

```json
{
  "id": "u-sari",
  "name": "Sari Wulandari",
  "role": "wali",
  "username": "sari.wulandari",
  "email": "sari.wulandari@gmail.com",
  "whatsapp": "0812-3456-7890",
  "avatarUrl": "/uploads/avatars/u-sari.png",
  "mustChangePassword": false,
  "token": "eyJhbGciOiJIUzI1NiIs..."
}
```

`mustChangePassword` (temuan #36) bernilai `true` selama akun masih memakai
password sementara buatan sistem; frontend membuka layar Ganti Password sebelum
masuk ke aplikasi. `avatarUrl` (temuan #52) bernilai `null` bila belum ada foto.

Error: `401 invalid_credentials` (kredensial salah), `403 account_inactive`.

Batas percobaan login: 20 permintaan / 15 menit untuk `POST /auth/login`
(balas `429 rate_limited`). Batas ini **hanya** berlaku di login; route lain
mengikuti batas umum (`THROTTLE_LIMIT`, default 300 / 15 menit). `POST
/auth/lupa-password` memakai batas yang sama dengan login.

### GET `/auth/me`

```json
{
  "id": "u-budi",
  "name": "Kak Budi Santoso",
  "role": "tutor",
  "username": "budi.santoso",
  "email": "budi.santoso@gmail.com",
  "whatsapp": "0812-1111-2222",
  "avatarUrl": null,
  "mustChangePassword": false
}
```

### POST `/auth/ganti-password`

Body:

```json
{ "currentPassword": "pintara123", "newPassword": "RahasiaBaru123" }
```

**204** tanpa body. Setelah berhasil, `mustChangePassword` menjadi `false`.

Error:

- `400 invalid_password` — `currentPassword` salah.
- `422 VALIDATION_ERROR` — `newPassword` kurang dari 8 karakter atau sama
  dengan password lama (`details[0].field` = `newPassword`).

### POST `/auth/lupa-password`

Body: `{ "identifier": "sari.wulandari" }` (username **atau** email).

**204** tanpa body, **selalu** — akun yang tidak ada pun dijawab `204` agar
keberadaan akun tidak bisa ditebak. Bila akun ditemukan, password sementara
baru dibuat (acak, `TEMPORARY_PASSWORD_LENGTH` karakter), `mustChangePassword`
di-set `true`, dan kredensial dikirim lewat saluran notifikasi (#39).

### PUT `/auth/me/foto`

`multipart/form-data` dengan field `file`. Format **JPG/PNG/WEBP**, maksimal
**2 MB**.

**200** → `{ "avatarUrl": "/uploads/avatars/u-sari-ab12cd.png" }`. Foto lama
dihapus dari storage saat diganti. Berkas disimpan apa adanya (frontend
menampilkannya dengan `object-fit: cover`).

Error: `400` bila `file` tidak dikirim, `422 VALIDATION_ERROR` bila format bukan
JPG/PNG/WEBP atau ukuran melebihi 2 MB.

### DELETE `/auth/me/foto`

**204** tanpa body; `avatarUrl` kembali `null` dan berkas lama dihapus.

### POST `/auth/logout`

```json
{ "ok": true }
```

Token tidak disimpan di server, sehingga logout cukup menghapus token di klien.
Belum ada pencabutan token (temuan #9): token tetap sah sampai kedaluwarsa
(`JWT_EXPIRES_IN`, default `7d`).

Bila akun dinonaktifkan pengelola **setelah** login, setiap request dengan token
lamanya dibalas `403 account_inactive` — sama dengan kode saat login — sehingga
klien dapat langsung logout dan menampilkan banner (temuan #7).

---

## 2. Health

| Method | Path | Akses |
| --- | --- | --- |
| GET | `/health` | Publik |

```json
{
  "status": "ok",
  "database": "up",
  "redis": "down",
  "timestamp": "2026-11-26T14:03:16.802Z"
}
```

`status` menjadi `degraded` bila database tidak dapat dihubungi. `redis` bernilai
`down` bila Redis tidak tersedia (aplikasi tetap berjalan dengan fallback memori).

---

## 3. Wali Murid

Semua endpoint memerlukan role `wali`. Beberapa endpoint menerima query `?siswa=<studentId>`
untuk memilih anak saat wali memiliki lebih dari satu siswa.

### 3.1 Dashboard

| Method | Path |
| --- | --- |
| GET | `/wali/dashboard?siswa=<id>` |

```json
{
  "parent": { "name": "Sari Wulandari" },
  "students": [
    { "id": "s-aisyah", "name": "Aisyah Putri", "initials": "AP", "grade": "Kelas 8" }
  ],
  "activeStudentId": "s-aisyah",
  "nextSession": {
    "id": "cmwx3rvum000z...",
    "routineId": "ps-pr-aisyah-ipa",
    "subject": "IPA",
    "start": "2026-11-27T09:00:00.000Z",
    "end": "2026-11-27T10:30:00.000Z",
    "tutor": {
      "name": "Kak Budi Santoso",
      "initials": "BS",
      "specialty": "Tutor Matematika & IPA"
    }
  },
  "tasks": [
    {
      "id": "validasi",
      "icon": "clipboard",
      "title": "1 sesi perlu divalidasi",
      "description": "Matematika · Aisyah Putri",
      "count": 1,
      "actionLabel": "Validasi",
      "to": "/wali/absensi"
    },
    {
      "id": "tagihan",
      "icon": "wallet",
      "title": "Bayar tagihan",
      "description": "2 tagihan",
      "highlight": "1 lewat jatuh tempo",
      "urgent": true,
      "amount": 300000,
      "to": "/wali/tagihan"
    }
  ],
  "weekSchedule": [
    {
      "id": "cmwx3rvri000d...",
      "routineId": "ps-pr-aisyah-matematika",
      "subject": "Matematika",
      "start": "2026-11-26T09:00:00.000Z",
      "end": "2026-11-26T10:30:00.000Z",
      "tutorName": "Kak Budi Santoso"
    }
  ],
  "history": [
    {
      "id": "cmwx3rvri000d...",
      "subject": "Matematika",
      "date": "2026-11-25T09:00:00.000Z",
      "topic": "Persamaan linear satu variabel",
      "status": "keberatan"
    }
  ],
  "unreadNotifications": 3
}
```

`routineId` menunjuk ID sesi rutin (`PairSession`) untuk tautan "Ajukan
perubahan", juga saat sesi berikutnya di luar 7 hari. `nextSession` tidak
diulang di `weekSchedule` (temuan #40a/b). Tugas "Perlu tindakan" membawa
`actionLabel`, `highlight`, `urgent`, dan `primary` sesuai kebutuhan tampilan;
jumlah "lewat jatuh tempo" tidak lagi ditulis di `description` (temuan #40c).

### 3.2 Profil & Akun

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/wali/profil` | Data singkat untuk form pendaftaran (lihat catatan di bawah) |
| GET | `/wali/akun` | Layar Akun (W8) |
| PUT | `/wali/akun` | Perbarui kontak sendiri (#48) |

> **Status endpoint.** `GET /wali/profil` **dipertahankan sebagai alias** dari
> `GET /wali/pendaftaran/defaults` (temuan #2) dan akan dihapus pada versi
> berikutnya; gunakan `GET /wali/pendaftaran/defaults` untuk kode baru.

`GET /wali/profil`:

```json
{ "parentName": "Sari Wulandari", "parentPhone": "0812-3456-7890" }
```

`GET /wali/akun`:

```json
{
  "name": "Sari Wulandari",
  "initials": "SW",
  "role": "Wali Murid",
  "email": "sari.wulandari@gmail.com",
  "whatsapp": "0812-3456-7890",
  "username": "sari.wulandari",
  "avatarUrl": null,
  "students": [
    { "id": "s-aisyah", "name": "Aisyah Putri", "grade": "Kelas 8", "subjects": ["Matematika", "IPA"] }
  ],
  "lbbContact": {
    "name": "Kak Ila",
    "whatsapp": "6281234567890",
    "display": "0812-3456-7890"
  },
  "appVersion": "1.0.0"
}
```

`PUT /wali/akun` (temuan #48) — body `{ "whatsapp": "0812-3456-7890", "email":
"sari@contoh.id", "address": "Jl. Trunojoyo No. 12", "lat": -7.1566, "lng":
112.7286 }`; semua opsional. **200** → bentuk `GET /wali/akun` terbaru. Email
duplikat → `409 duplicate_field` dengan `details.field = "email"`.

### 3.3 Pendaftaran Siswa Baru

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/wali/pendaftaran/defaults` | Nilai awal form (nama & telepon wali) |
| POST | `/wali/pendaftaran` | Kirim pendaftaran |
| GET | `/wali/pendaftaran` | Daftar pendaftaran berjalan (**kontrak frontend**) |
| GET | `/wali/pendaftaran/terbaru` | Status pendaftaran terbaru |
| GET | `/wali/pendaftaran/:id` | Status pendaftaran tertentu (`404` bila tak dikenal) |

`POST /wali/pendaftaran` — body:

```json
{
  "parentName": "Sari Wulandari",
  "parentPhone": "0812-3456-7890",
  "studentName": "Aisyah Putri",
  "grade": "8",
  "school": "SMP Negeri 3 Bangkalan",
  "address": "Jl. Raya Tanjung Bumi No. 3",
  "lat": -6.9012,
  "lng": 112.7734,
  "subjectIds": ["sub-matematika", "sub-ipa"],
  "sessionTypeId": "st-bimbel-smp",
  "frequency": "2",
  "notes": "Lebih suka sore",
  "days": ["Rabu", "Jumat"],
  "startTime": "16.00"
}
```

**200** — ringkasan pendaftaran:

```json
{
  "id": "reg-0118",
  "registrationNumber": "REG-2026-0118",
  "submittedAt": "2026-11-26T08:06:46.429Z",
  "studentName": "Aisyah Putri"
}
```

Bila wali sudah punya pendaftaran aktif → `409 already_registered`.

`GET /wali/pendaftaran/terbaru` dan `GET /wali/pendaftaran/:id`:

```json
{
  "registration": {
    "id": "reg-0118",
    "number": "REG-2026-0118",
    "studentName": "Nadia Salsabila",
    "grade": "5 SD",
    "subjectIds": ["sub-matematika"],
    "subjects": ["Matematika"],
    "sessionType": {
      "id": "st-bimbel-sd",
      "name": "Bimbel SD",
      "durationMinutes": 90,
      "pricePerSession": 50000,
      "tutorHonorPerSession": 35000
    },
    "days": ["Rabu"],
    "startTime": "15.30",
    "stage": "menunggu_verifikasi",
    "submittedAt": "2026-11-25T05:19:27.876Z"
  },
  "contact": {
    "name": "Pengelola LBB Jelajah Ilmu",
    "whatsapp": "6281234567890",
    "display": "0812-3456-7890"
  }
}
```

`stage`: `menunggu_verifikasi` → `pencocokan_tutor` → `selesai`, atau `ditolak`.
`registration` bernilai `null` hanya pada `/terbaru` bila wali belum pernah
mendaftar. Bila `:id` dikirim tetapi tidak ditemukan (atau milik wali lain),
endpoint membalas `404 NOT_FOUND` (temuan #15).

Stage `selesai` menambahkan:

```json
{
  "match": { "tutorName": "Kak Budi Santoso", "matchedAt": "2026-11-26T…" },
  "firstSession": { "start": "2026-11-27T09:00:00.000Z", "confirmedAt": "2026-11-26T…" }
}
```

Stage `ditolak` menambahkan:

```json
{ "rejection": { "reason": "…", "rejectedAt": "2026-11-26T…" } }
```

**Usulan jadwal (temuan #45).** Saat tidak ada tutor yang cocok, pengelola
mengusulkan hari/jam lain. `registration` lalu memuat:

```json
{
  "scheduleProposal": {
    "days": ["Selasa", "Kamis"],
    "startTime": "16.00",
    "note": "Tutor tersedia sore",
    "status": "menunggu",
    "proposedAt": "2026-11-30T05:20:00.000Z",
    "decidedAt": "2026-12-01T05:20:00.000Z",
    "decisionNote": "…"
  }
}
```

`scheduleProposal.status`: `menunggu` | `diterima` | `ditolak`. Wali menjawab
lewat `POST /wali/pendaftaran/:id/usulan-jadwal/terima` atau `/tolak` (tanpa
path param tambahan; body `/tolak` boleh `{ "note": "…" }`).

- `terima` menyalin hari/jam usulan ke `registration.days`/`startTime`, mengosongkan
  tutor terpilih, dan mengembalikan pendaftaran ke antrean pencocokan.
- Usulan yang sudah dijawab → `409 already_processed`.
- `terima` ditolak `409 already_processed` bila pendaftaran sudah punya pasangan.

`GET /wali/pendaftaran?status=berjalan` — semua pendaftaran wali yang **belum
menjadi pasangan les**, terbaru dulu (dipakai kartu "Pendaftaran berjalan" di
Beranda wali):

```json
{
  "registrations": [
    {
      "id": "reg-0121",
      "number": "REG-2026-0121",
      "studentName": "Fajar Ramadhan",
      "grade": "Kelas 5",
      "subjects": ["Matematika"],
      "days": ["Senin"],
      "startTime": "16.00",
      "stage": "menunggu_verifikasi",
      "submittedAt": "2026-11-25T05:19:27.876Z"
    }
  ],
  "contact": { "name": "…", "whatsapp": "…", "display": "…" }
}
```

- Tanpa `status` atau `status=berjalan` → `menunggu_verifikasi` + `terverifikasi`
  yang belum punya pasangan (setara stage `menunggu_verifikasi` dan
  `pencocokan_tutor`).
- `status=` nilai lain (`menunggu_verifikasi`, `terverifikasi`, `ditolak`)
  memfilter satu status apa adanya.
- Bentuk tiap item sama dengan `registration` pada `GET /wali/pendaftaran/terbaru`.

### 3.4 Jadwal & Perubahan Jadwal

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/wali/jadwal?siswa=<id>` | Jadwal mingguan + rutin + pengajuan |
| GET | `/wali/jadwal/:id` | Detail jadwal rutin (**kontrak frontend**) |
| GET | `/wali/jadwal/rutin/:id` | Alias dari endpoint di atas |
| POST | `/wali/jadwal/:routineId/berhenti` | Ajukan berhenti/cuti les (#49) |
| POST | `/wali/pengajuan-jadwal` | Ajukan perubahan jadwal |
| GET | `/wali/pengajuan-jadwal/:id` | Detail pengajuan |
| POST | `/wali/pengajuan-jadwal/:id/konfirmasi` | Konfirmasi pengajuan dari tutor |

`POST /wali/jadwal/:routineId/berhenti` — `routineId` menerima ID sesi rutin
(`PairSession`) atau ID pasangan. Body:

```json
{
  "type": "cuti",
  "effectiveFrom": "2026-12-10",
  "until": "2026-12-24",
  "reason": "Ujian sekolah"
}
```

- `type`: `berhenti` (selesai permanen) | `cuti` (sementara).
- `until` wajib untuk `cuti` dan harus setelah `effectiveFrom`.
- `effectiveFrom` tidak boleh sebelum hari ini → `422 VALIDATION_ERROR`.
- **200** → `{ id, pairId, studentName, type, effectiveFrom, until, reason, status, submittedAt }`.
- Masih ada pengajuan `menunggu` untuk pasangan yang sama → `409 request_pending`
  dengan `details.requestId`.
- Jadwal sudah tidak aktif → `409 already_processed`.
- Sesi rutin milik wali lain → `404 NOT_FOUND`.

`GET /wali/jadwal`:

```json
{
  "students": [{ "id": "s-aisyah", "name": "Aisyah Putri", "initials": "AP", "grade": "Kelas 8" }],
  "activeStudentId": "s-aisyah",
  "pendingRequests": [],
  "week": {
    "from": "2026-11-25T17:00:00.000Z",
    "to": "2026-12-02T17:00:00.000Z",
    "sessions": [
      {
        "id": "cmwx3rvum000z...",
        "routineId": "ps-pr-aisyah-ipa",
        "subject": "IPA",
        "start": "2026-11-27T09:00:00.000Z",
        "end": "2026-11-27T10:30:00.000Z",
        "tutorName": "Kak Budi Santoso"
      }
    ]
  },
  "routines": [
    {
      "id": "ps-pr-aisyah-matematika",
      "studentId": "s-aisyah",
      "subject": "Matematika",
      "weekday": 3,
      "startTime": "16.00",
      "durationMinutes": 90,
      "tutor": { "name": "Kak Budi Santoso", "shortName": "Kak Budi" },
      "location": "Rumah",
      "since": "2026-11-07T05:19:27.876Z",
      "studentName": "Aisyah Putri",
      "nextSession": "2026-12-02T09:00:00.000Z",
      "pendingRequest": null
    }
  ],
  "unreadNotifications": 3
}
```

`GET /wali/jadwal/:id`:

```json
{
  "id": "ps-pr-aisyah-matematika",
  "studentId": "s-aisyah",
  "subject": "Matematika",
  "weekday": 3,
  "startTime": "16.00",
  "durationMinutes": 90,
  "tutor": { "name": "Kak Budi Santoso", "shortName": "Kak Budi" },
  "location": "Rumah",
  "since": "2026-11-07T05:19:27.876Z",
  "studentName": "Aisyah Putri",
  "nextSession": "2026-12-02T09:00:00.000Z",
  "pendingRequest": null
}
```

`pendingRequest` berisi pengajuan perubahan jadwal yang masih berjalan dan
selalu membawa `tutor: { name, shortName }` yang terisi (temuan #24), bentuknya
sama dengan objek pada `GET /wali/jadwal`.

`POST /wali/pengajuan-jadwal`:

```json
{
  "routineId": "ps-pr-aisyah-matematika",
  "scope": "sekali",
  "day": "Kamis",
  "startTime": "17.00",
  "reason": "Ada acara keluarga pada hari Rabu."
}
```

`scope`: `sekali` (satu sesi berikutnya) atau `selanjutnya` (berlaku seterusnya).

**200**:

```json
{
  "id": "cr-0001",
  "routineId": "ps-pr-aisyah-matematika",
  "studentId": "s-aisyah",
  "subject": "Matematika",
  "tutor": { "name": "Kak Budi Santoso", "shortName": "Kak Budi" },
  "durationMinutes": 90,
  "from": { "weekday": 3, "startTime": "16.00" },
  "to": { "weekday": 4, "startTime": "17.00" },
  "scope": "sekali",
  "effectiveDate": "2026-12-03T05:19:27.876Z",
  "reason": "Ada acara keluarga pada hari Rabu.",
  "initiatedByRole": "wali",
  "confirmations": {
    "wali": "2026-11-25T05:19:27.876Z",
    "tutor": null
  },
  "status": "ditinjau_pengelola",
  "submittedAt": "2026-11-25T05:19:27.876Z"
}
```

`POST /wali/pengajuan-jadwal/:id/konfirmasi` — dipakai wali untuk menjawab
pengajuan yang diajukan tutor:

```json
{ "approved": true, "note": "Sudah cocok." }
```

Hanya valid saat status `konfirmasi_wali`. `approved: true` menerapkan jadwal
baru dan mengubah status menjadi `disetujui`; `approved: false` mengubah status
menjadi `ditolak`. Konfirmasi ganda atau status yang tidak sesuai menghasilkan
`409 already_processed`, sedangkan bentrok jadwal menghasilkan
`409 schedule_conflict`.

### 3.5 Presensi

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/wali/presensi?siswa=<id>` | Sesi menunggu validasi + riwayat |
| GET | `/wali/presensi/:id` | Detail satu sesi |
| POST | `/wali/presensi/:id/setujui` | Setujui presensi |
| POST | `/wali/presensi/:id/keberatan` | Ajukan keberatan |
| POST | `/wali/presensi/:id/ulasan` | Kirim ulasan sesi |

`GET /wali/presensi`:

```json
{
  "pending": [ /* sesi presensi */ ],
  "history": [ /* sesi presensi */ ],
  "multipleStudents": false,
  "unreadNotifications": 3
}
```

Bentuk satu sesi presensi (`pending`/`history`/`GET /wali/presensi/:id`):

```json
{
  "id": "cmwx3rvri000d...",
  "studentId": "s-aisyah",
  "studentName": "Aisyah Putri",
  "subject": "Matematika",
  "start": "2026-11-25T09:00:00.000Z",
  "end": "2026-11-25T10:30:00.000Z",
  "tutor": { "name": "Kak Budi Santoso", "initials": "BS" },
  "tutorAttendance": "Hadir",
  "studentAttendance": "Hadir",
  "topic": "Persamaan linear satu variabel",
  "notes": "Lanjut latihan soal dan pembahasan.",
  "attachments": ["dokumentasi.pdf"],
  "attachment": {
    "name": "dokumentasi.pdf",
    "size": 12345,
    "url": "/uploads/139ad3a4-….pdf"
  },
  "status": "belum_divalidasi",
  "objection": { "reason": "…", "submittedAt": "…" },
  "review": { "rating": 5, "comment": "…", "submittedAt": "…" }
}
```

`status`: `belum_divalidasi` | `sudah_divalidasi` | `keberatan`.
Field `objection`/`review`/`validatedAt`/`cancelReason` hanya muncul bila relevan.

`attachment` berisi `{ name, size, url? }`. `url` hanya terisi bila berkas
tertaut ke `File` hasil `POST /tutor/dokumentasi`; record lama yang hanya
menyimpan nama + ukuran tetap tampil tanpa tautan. `attachments` dipertahankan
untuk kompatibilitas klien lama.

`POST /wali/presensi/:id/setujui` — tanpa body → mengembalikan sesi yang sudah divalidasi.

`POST /wali/presensi/:id/keberatan`:

```json
{ "reason": "Les hanya berlangsung 45 menit, bukan 90 menit." }
```

`POST /wali/presensi/:id/ulasan`:

```json
{ "rating": 5, "comment": "Tutor menjelaskan dengan jelas." }
```

`rating` integer 1–5.

Ketiga aksi memeriksa status presensi (temuan #28):

- `setujui`/`keberatan` hanya saat `belum_divalidasi`, selain itu `409 already_processed`.
- `ulasan` hanya saat `sudah_divalidasi` dan belum pernah diulas, selain itu `409 already_processed`.
- Keberatan baru mengosongkan hasil tinjauan lama (`objectionCorrected`/`objectionNote`/`validatedAt`).

`GET /wali/presensi/:id` mengembalikan `404 NOT_FOUND` bila sesi milik wali
lain (bukan `403`, agar keberadaan ID tidak terbuka) **dan** bila tutor belum
mengisi presensi untuk sesi itu, sehingga layar tidak menampilkan tombol
"Setujui Kehadiran" yang pasti gagal (temuan #29).

### 3.6 Riwayat Les

| Method | Path |
| --- | --- |
| GET | `/wali/riwayat-les?siswa=<id>&bulan=YYYY-MM` |

```json
{
  "students": [{ "id": "s-aisyah", "name": "Aisyah Putri" }],
  "studentId": "s-aisyah",
  "months": ["2026-11-30T17:00:00.000Z", "2026-10-31T17:00:00.000Z"],
  "month": "2026-10-31T17:00:00.000Z",
  "sessions": [
    {
      "id": "cmwx3rvum000z...",
      "studentId": "s-aisyah",
      "studentName": "Aisyah Putri",
      "subject": "IPA",
      "start": "2026-11-27T09:00:00.000Z",
      "end": "2026-11-27T10:30:00.000Z",
      "tutor": { "name": "Kak Budi Santoso", "initials": "BS" },
      "tutorAttendance": "Hadir",
      "studentAttendance": "Hadir",
      "topic": "",
      "notes": "",
      "attachments": [],
      "status": "belum_divalidasi"
    }
  ],
  "summary": {
    "held": 7,
    "cancelled": 0,
    "upcoming": 1,
    "bySubject": [
      { "subject": "Matematika", "count": 4 },
      { "subject": "IPA", "count": 3 }
    ]
  }
}
```

`months` = daftar bulan yang memiliki data (terbaru dulu). Bila `bulan` tidak
dikirim, default bulan berjalan.

Sesi yang tidak terlaksana selalu membawa `cancelReason` berupa teks (temuan
#30); bila tutor tidak mengisi alasan, backend memakai `"Tidak terlaksana"`
sehingga kartu riwayat tidak tampil kosong.

### 3.7 Tagihan & Pembayaran

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/wali/tagihan` | Tagihan prioritas + lainnya |
| GET | `/wali/tagihan/:id` | Detail tagihan |
| POST | `/wali/tagihan/:id/bayar` | Bayar (kontrak frontend) |
| POST | `/wali/tagihan/:id/pembayaran` | Alias dari endpoint di atas (deprecated) |
| GET | `/wali/pembayaran` | Riwayat transaksi |
| GET | `/wali/pembayaran/:trxId` | Hasil transaksi (id atau externalId) |
| GET | `/wali/pembayaran/:trxId/kuitansi` | Unduh kuitansi PDF (#54, opsional) |
| POST | `/publik/pembayaran/midtrans` | Webhook Midtrans (publik, signature wajib) |
| POST | `/publik/pembayaran/mock` | Webhook mock; hanya aktif bila `PAYMENT_PROVIDER=mock` |

**Dua mode gateway.** `PAYMENT_PROVIDER` menentukan perilaku
`POST /wali/tagihan/:id/bayar`:

| Mode | Perilaku |
| --- | --- |
| `mock` (default lokal/CI) | Charge langsung selesai. Tanpa `simulateFailure` transaksi `berhasil` dan `bill.paid` langsung bertambah; `simulateFailure: true` menghasilkan `kedaluwarsa`. `simulatePending: true` menahan transaksi di `menunggu` agar webhook bisa diuji. |
| `midtrans` | Charge Snap dibuat dengan status `menunggu`. `bill.paid` **tidak berubah** sampai webhook `settlement`/`capture` masuk. Frontend membuka `paymentUrl` atau memakai `token` Snap, lalu mem-poll `GET /wali/pembayaran/:trxId`. |

Satu tagihan hanya boleh punya satu transaksi gateway `menunggu`. Permintaan
bayar berulang dengan nominal sama mengembalikan transaksi yang masih aktif;
nominal berbeda menghasilkan `409 payment_pending` (dengan `details.payment`).

`GET /wali/tagihan`:

```json
{
  "priority": {
    "id": "bill-fikri-current",
    "number": "INV-2026-0104",
    "studentName": "Fikri Ramadhan",
    "period": "2026-10-31T17:00:00.000Z",
    "dueDate": "2026-11-15T17:00:00.000Z",
    "items": [
      { "subject": "Bahasa Inggris", "sessions": 4, "unitPrice": 75000 }
    ],
    "total": 300000,
    "paid": 0
  },
  "others": [ /* tagihan lain dengan bentuk sama */ ],
  "unreadNotifications": 3
}
```

`priority` bernilai `null` bila tidak ada tagihan mendesak.

`POST /wali/tagihan/:id/bayar` (JSON):

```json
{ "nominal": 300000, "simulateFailure": false, "simulatePending": false }
```

- `nominal` wajib, minimal 1 dan tidak boleh melebihi sisa tagihan.
- `simulateFailure` dan `simulatePending` hanya dipakai mode `mock`; keduanya
  diabaikan pada mode `midtrans`.
- Mode `mock` memilih metode `QRIS` untuk pelunasan dan `Virtual Account BCA`
  untuk pembayaran sebagian (perilaku lama). Mode `midtrans` memakai Snap
  sehingga kanal sebenarnya (`qris`, `bca_va`, `gopay`, dan sebagainya)
  ditentukan saat wali membayar.

**200 — mode mock (langsung berhasil)**:

```json
{
  "payment": {
    "id": "TRX-20261126-8845",
    "billId": "bill-fikri-current",
    "billPeriod": "2026-10-31T17:00:00.000Z",
    "amount": 300000,
    "method": "QRIS",
    "status": "berhasil",
    "provider": "mock",
    "channel": "qris",
    "createdAt": "2026-11-26T14:02:41.115Z"
  },
  "bill": {
    "id": "bill-fikri-current",
    "number": "INV-2026-0104",
    "studentName": "Fikri Ramadhan",
    "period": "2026-10-31T17:00:00.000Z",
    "dueDate": "2026-11-15T17:00:00.000Z",
    "items": [{ "subject": "Bahasa Inggris", "sessions": 4, "unitPrice": 75000 }],
    "total": 300000,
    "paid": 300000
  }
}
```

**200 — mode Midtrans (menunggu webhook)**:

```json
{
  "payment": {
    "id": "TRX-20261206-0001",
    "number": "TRX-20261206-0001",
    "billId": "bill-fikri-current",
    "billPeriod": "2026-10-31T17:00:00.000Z",
    "studentName": "Fikri Ramadhan",
    "amount": 300000,
    "method": "Midtrans",
    "status": "menunggu",
    "provider": "midtrans",
    "paymentUrl": "https://app.sandbox.midtrans.com/snap/v2/vtweb/…",
    "token": "66e4fa55-…",
    "expiresAt": "2026-12-06T09:00:00.000Z",
    "createdAt": "2026-12-06T08:00:00.000Z",
    "paidAt": null,
    "source": "aplikasi",
    "balanceAfter": 300000
  },
  "bill": { "paid": 0, "total": 300000 }
}
```

`payment.status`: `menunggu` | `berhasil` | `kedaluwarsa` | `gagal`.
`menunggu` berarti charge sudah dibuat tetapi dana belum diterima; frontend
harus menampilkan halaman pembayaran dan mem-poll status.
`bill.paid === bill.total` berarti lunas. Status tagihan turunan:
`belum_bayar` (paid 0), `sebagian` (0 < paid < total), `lunas` (paid ≥ total).
`bill.payments` (temuan #54) berisi riwayat transaksi tagihan itu dengan bentuk
item yang sama seperti `GET /wali/pembayaran` (termasuk `number`, `source`,
`balanceAfter`, `proof`), sehingga layar Detail Pembayaran bisa menampilkan
sisa setelah tiap transaksi tanpa panggilan tambahan.

`GET /wali/pembayaran` → array `Payment`:

```json
[
  {
    "id": "TRX-20261126-8845",
    "number": "TRX-20261126-8845",
    "billId": "bill-fikri-current",
    "billPeriod": "2026-10-31T17:00:00.000Z",
    "studentName": "Fikri Ramadhan",
    "amount": 300000,
    "method": "QRIS",
    "status": "berhasil",
    "provider": "mock",
    "channel": "qris",
    "createdAt": "2026-11-26T14:02:41.115Z",
    "paidAt": "2026-11-26T14:02:41.115Z",
    "source": "aplikasi",
    "balanceAfter": 0,
    "proof": { "name": "bukti.jpg", "size": 640000, "url": "/uploads/…" }
  }
]
```

Field `Payment` yang ditambahkan gateway (semua **opsional** bagi frontend;
transaksi manual/mock lama tidak berubah):

| Field | Arti |
| --- | --- |
| `number` | Nomor transaksi yang ditampilkan; sama dengan `id`, atau nomor stabil untuk data lama. |
| `studentName` | Nama siswa pemilik tagihan. |
| `paidAt` | Waktu pembayaran diterima (`null` bila belum). |
| `source` | `aplikasi` (dibayar wali) atau `pengelola` (dicatat manual pengelola). |
| `provider` | `mock` atau `midtrans`; tidak ada pada transaksi manual. |
| `channel` | Kanal gateway yang dipakai, mis. `qris`, `bca_va`, `gopay`. |
| `paymentUrl` | Halaman pembayaran hosted Midtrans Snap (mode `midtrans`). |
| `token` | Token Snap untuk popup/embed. |
| `expiresAt` | Batas waktu transaksi `menunggu`. |
| `failureReason` | Alasan transaksi `gagal`/`kedaluwarsa` (bila ada). |
| `balanceAfter` | Sisa tagihan setelah transaksi ini. |
| `proof` | Bukti pembayaran manual (`{ name, size, url? }`). |

### 3.7.1 Webhook Midtrans

Daftarkan URL berikut di dashboard Midtrans (Sandbox/Production):

```text
https://<domain-backend>/publik/pembayaran/midtrans
```

Payload notifikasi Midtrans diproses dengan aturan:

1. **Signature wajib valid.** Backend menghitung
   `SHA512(order_id + status_code + gross_amount + MIDTRANS_SERVER_KEY)` dan
   membandingkannya dengan `signature_key`. `gross_amount` memakai string mentah
   dari payload. Signature salah → `401 UNAUTHORIZED`, data tidak berubah.
2. **Order dikenal dan provider cocok.** `order_id` adalah `payment.id`
   (`TRX-YYYYMMDD-NNNN`). Order tak dikenal dibalas `200` dengan
   `{ received: true, ignored: true, reason: "unknown_order" }` agar Midtrans
   tidak retry tanpa akhir.
3. **Nominal harus sama** dengan nominal transaksi. Bila berbeda, notifikasi
   diabaikan (`reason: "amount_mismatch"`) dan status tidak berubah.
4. **Idempotent.** Notifikasi yang sama boleh datang berkali-kali. Begitu
   transaksi final (`berhasil`/`kedaluwarsa`/`gagal`), notifikasi berikutnya
   dibalas `200` tanpa menambah `bill.paid` lagi.
5. **`bill.paid` hanya berubah saat sukses.** Transaksi `menunggu` tidak
   mengubah tagihan. Webhook `settlement`/`capture` yang sah menambah
   `bill.paid` dan mengirim notifikasi ke wali + pengelola.

Pemetaan status Midtrans:

| `transaction_status` | Status internal |
| --- | --- |
| `settlement` | `berhasil` |
| `capture` + `fraud_status=accept` | `berhasil` |
| `capture` (fraud selain accept) / `pending` / `authorize` | `menunggu` |
| `expire` | `kedaluwarsa` |
| `deny` / `cancel` / `failure` | `gagal` |

Contoh payload:

```json
{
  "order_id": "TRX-20261206-0001",
  "status_code": "200",
  "gross_amount": "300000.00",
  "transaction_status": "settlement",
  "payment_type": "qris",
  "transaction_id": "b1e4…",
  "transaction_time": "2026-12-06T08:05:00+07:00",
  "signature_key": "<sha512 hex>"
}
```

`POST /publik/pembayaran/mock` menerima body yang lebih sederhana:

```json
{ "orderId": "TRX-20261206-0001", "amount": 300000, "status": "berhasil" }
```

Endpoint mock hanya aktif bila `PAYMENT_PROVIDER=mock` dan `NODE_ENV` bukan
`production`. Dipakai oleh e2e dan folder Bruno `60 Payment Gateway (Mock)`.

### 3.7.2 Redirect setelah pembayaran

Bila `PAYMENT_FINISH_URL` diisi, charge Snap menyertakan URL itu sebagai
`callbacks.finish`, `callbacks.unfinish`, dan `callbacks.error`. Setelah
pembayaran, Midtrans mengembalikan browser ke URL tersebut dan menambahkan
query parameter:

```text
?order_id=TRX-20261206-0001&status_code=200&transaction_status=settlement
```

Halaman frontend harus memakai `order_id` untuk memanggil
`GET /wali/pembayaran/:order_id`, lalu menampilkan `menunggu`, `berhasil`,
`kedaluwarsa`, atau `gagal`. **Redirect finish bukan bukti pembayaran lunas**:
`transaction_status` di URL bisa masih `pending` dan bisa dimanipulasi
pengguna. Hanya webhook yang boleh mengubah `bill.paid`. Bila
`PAYMENT_FINISH_URL` kosong, Midtrans memakai Finish URL dari dashboard.

Konfigurasi terkait:

```env
PAYMENT_PROVIDER=mock          # mock | midtrans
PAYMENT_EXPIRY_MINUTES=60
# Opsional; halaman frontend setelah pembayaran Snap.
PAYMENT_FINISH_URL=http://localhost:5173/wali/pembayaran/selesai
MIDTRANS_SERVER_KEY=
MIDTRANS_CLIENT_KEY=
MIDTRANS_IS_PRODUCTION=false
# Opsional; default mengikuti MIDTRANS_IS_PRODUCTION.
MIDTRANS_SNAP_BASE_URL=
MIDTRANS_API_BASE_URL=
```

Job terjadwal tiap 5 menit menandai transaksi `menunggu` yang lewat
`expiresAt` menjadi `kedaluwarsa` dan merekonsiliasi transaksi Midtrans yang
webhook-nya tidak masuk lewat `GET /v2/{order_id}/status`.

`GET /wali/pembayaran/:trxId` → `{ "payment": Payment, "bill": Bill }`, dengan
`bill.payments` berisi semua transaksi tagihan itu.

`GET /wali/pembayaran/:trxId/kuitansi` → `{ "name": "Kuitansi_TRX-….pdf",
"size": 1894, "url": "/uploads/….pdf" }` (berkas PDF sungguhan lewat storage,
bisa diunduh dari `url`). `404 NOT_FOUND` bila transaksi bukan milik wali.

### 3.8 Notifikasi (wali)

| Method | Path |
| --- | --- |
| GET | `/wali/notifikasi` |
| POST | `/wali/notifikasi/:id/dibaca` |
| POST | `/wali/notifikasi/dibaca-semua` |
| POST | `/wali/notifikasi/:id/read` (alias, deprecated) |
| POST | `/wali/notifikasi/read-all` (alias, deprecated) |

Path kanonik adalah `/:id/dibaca` dan `/dibaca-semua`; alias `read`/`read-all`
hanya dipertahankan demi kompatibilitas dan akan dihapus pada versi berikutnya
(temuan #3).

Lihat [Notifikasi](#6-notifikasi-semua-peran).

---

## 4. Tutor

Semua endpoint memerlukan role `tutor`.

### 4.1 Dashboard & Akun

| Method | Path |
| --- | --- |
| GET | `/tutor/dashboard` |
| GET | `/tutor/akun` |
| PUT | `/tutor/akun` |
| PUT | `/tutor/ketersediaan` |

`GET /tutor/dashboard`:

```json
{
  "tutor": { "name": "Kak Budi Santoso" },
  "nextSession": {
    "id": "cmwx3rvxs001l...",
    "routineId": "ps-pr-rizky-ipa",
    "subject": "IPA",
    "start": "2026-11-24T11:30:00.000Z",
    "end": "2026-11-24T13:00:00.000Z",
    "student": {
      "name": "Rizky Ananda",
      "initials": "RA",
      "grade": "Kelas 10",
      "avatarUrl": null
    },
    "address": "…"
  },
  "tasks": [
    {
      "id": "presensi",
      "icon": "clipboard",
      "title": "Isi presensi 1 sesi",
      "description": "IPA · Rizky Ananda · Jumat",
      "count": 1,
      "to": "/tutor/presensi"
    },
    {
      "id": "penawaran",
      "icon": "user-plus",
      "title": "1 penawaran menunggu jawaban",
      "description": "Matematika · Aisyah Putri",
      "count": 1,
      "to": "/tutor/penawaran",
      "actionLabel": "Lihat Penawaran"
    }
  ],
  "upcoming": [
    { "id": "…", "subject": "IPA", "studentName": "Rizky Ananda", "start": "…", "end": "…" }
  ],
  "recap": {
    "month": "November",
    "held": 17,
    "validated": 13,
    "waitingParent": 3,
    "disputed": 1
  }
}
```

Temuan #41 menambahkan tugas `penawaran` (`icon: "user-plus"`) yang hanya
muncul bila ada penawaran `menunggu_konfirmasi` untuk tutor itu.

`GET /tutor/akun`:

```json
{
  "name": "Kak Budi Santoso",
  "initials": "BS",
  "role": "Tutor",
  "email": "budi.santoso@gmail.com",
  "whatsapp": "0812-1111-2222",
  "username": "budi.santoso",
  "avatarUrl": null,
  "availability": {
    "days": ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"],
    "availableFrom": "15.00",
    "availableUntil": "21.00",
    "subjectIds": ["sub-matematika", "sub-ipa"],
    "subjects": ["Matematika", "IPA"],
    "levels": ["SMP", "SMA"]
  },
  "teaching": {
    "subjectIds": ["sub-matematika", "sub-ipa"],
    "subjects": ["Matematika", "IPA"],
    "levels": "SMP–SMA",
    "availability": "Senin–Sabtu, 15.00–21.00"
  },
  "lbbContact": { "name": "Kak Ila", "whatsapp": "6281234567890", "display": "0812-3456-7890" },
  "appVersion": "1.0.0"
}
```

`PUT /tutor/akun` (temuan #48) — body `{ "whatsapp": "…", "email": "…" }`, semua
opsional; **200** → `GET /tutor/akun` terbaru. Email duplikat →
`409 duplicate_field` (`details.field = "email"`).

`PUT /tutor/ketersediaan` (temuan #48):

```json
{
  "days": ["Senin", "Rabu", "Jumat"],
  "availableFrom": "15.00",
  "availableUntil": "21.00",
  "subjectIds": ["sub-matematika"],
  "levels": ["SMP", "SMA"]
}
```

Semua field opsional; yang tidak dikirim memakai nilai lama. **200** →
`GET /tutor/akun` terbaru.

- Hari tak dikenal / jam tidak valid → `422 VALIDATION_ERROR` (`details.field`
  = `days`/`availableFrom`/`availableUntil`).
- Ketersediaan baru membuat jadwal aktif tidak lagi bisa diajar →
  `409 active_schedule` dengan `details.schedules[]` =

  ```json
  [{ "id": "…", "day": "Sabtu", "startTime": "16.00", "endTime": "17.30",
     "subject": "Matematika", "studentName": "Aisyah Putri" }]
  ```

### 4.2 Presensi

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/tutor/presensi` | Sesi yang perlu diisi, nanti hari ini, sudah diisi |
| GET | `/tutor/presensi/status?bulan=YYYY-MM` | Rekap per bulan |
| GET | `/tutor/presensi/:id` | Detail sesi |
| POST | `/tutor/presensi/:id` | Kirim presensi |
| POST | `/tutor/presensi/:id/koreksi` | Ajukan koreksi presensi (#46) |
| POST | `/tutor/presensi/:id/klarifikasi` | Klarifikasi keberatan wali (#47) |

`GET /tutor/presensi`:

```json
{
  "toFill": [ /* sesi */ ],
  "laterToday": [ /* sesi */ ],
  "filled": [ /* sesi */ ]
}
```

Bentuk sesi tutor (`serializeTutorSession`):

```json
{
  "id": "cmwx3rvxs001l...",
  "subject": "IPA",
  "student": {
    "name": "Rizky Ananda",
    "parentName": "Dewi Ananda",
    "parentSalutation": "Ibu"
  },
  "start": "2026-11-24T11:30:00.000Z",
  "end": "2026-11-24T13:00:00.000Z",
  "record": null
}
```

`record` berisi presensi yang sudah dikirim:

```json
{
  "held": true,
  "actualStart": "16.00",
  "actualEnd": "17.30",
  "studentPresent": true,
  "topic": "Latihan soal",
  "notes": "…",
  "attachment": {
    "name": "dokumentasi.pdf",
    "size": 12345,
    "url": "/uploads/139ad3a4-….pdf"
  },
  "submittedAt": "2026-11-26T05:20:31.009Z",
  "validation": "belum_divalidasi",
  "objection": { "reason": "…", "at": "…" },
  "review": { "corrected": true, "note": "…", "at": "…" },
  "finalAt": "2026-11-30T…"
}
```

`validation`: `belum_divalidasi` | `sudah_divalidasi` | `keberatan`.
`review` muncul setelah pengelola meninjau keberatan.
`attachment.url` terisi bila berkas tertaut ke `File` hasil
`POST /tutor/dokumentasi` (temuan #27).

Temuan #46/#47 menambahkan field berikut pada `record` (hanya bila relevan):

```json
{
  "correction": { "id": "…", "reason": "…", "changes": { "topic": "…" }, "status": "menunggu", "submittedAt": "…", "decidedAt": "…", "note": "…" },
  "clarification": { "message": "…", "submittedAt": "…" }
}
```

`POST /tutor/presensi/:id/koreksi` (temuan #46) — tutor mengusulkan perbaikan
presensi sebelum difinalisasi:

```json
{ "changes": { "topic": "Persamaan linear", "actualEnd": "17.20" }, "reason": "Salah ketik topik" }
```

`changes` hanya menerima `held`, `actualStart`, `actualEnd`, `studentPresent`,
`topic`, `notes`, `cancelReason`; kunci lain diabaikan. **200** → sesi tutor
dengan `record.correction` terbaru.

- Sesi milik tutor lain → `404 NOT_FOUND`.
- Presensi belum diisi → `409 not_filled`.
- Presensi sudah final → `409 already_finalized`.
- Masih ada koreksi `menunggu` untuk sesi itu → `409 correction_pending`.
- `changes` kosong setelah difilter → `422 VALIDATION_ERROR` (`field: "changes"`).

`POST /tutor/presensi/:id/klarifikasi` (temuan #47) — jawaban tutor atas
keberatan wali:

```json
{ "message": "Sesi berlangsung penuh, bukti foto terlampir." }
```

**200** → sesi tutor dengan `record.clarification`. `message` wajib (min. 1
karakter).

- Sesi tidak sedang `keberatan` → `409 not_objected`.
- Keberatan sudah diputuskan pengelola → `409 already_processed`.
- Klarifikasi sudah pernah dikirim → `409 already_filled`.
- Sesi milik tutor lain → `404 NOT_FOUND`.
- Klarifikasi mengirim notifikasi ke pengelola.
`GET /tutor/presensi/status?bulan=YYYY-MM`:

```json
{
  "months": ["2026-11-30T17:00:00.000Z", "2026-10-31T17:00:00.000Z"],
  "month": "2026-10-31T17:00:00.000Z",
  "total": 18,
  "disputed": [ /* sesi */ ],
  "waiting": [ /* sesi */ ],
  "notCollected": [ /* sesi */ ],
  "verified": [ /* sesi */ ]
}
```

`POST /tutor/presensi/:id` (JSON):

```json
{
  "held": true,
  "actualStart": "16.00",
  "actualEnd": "17.30",
  "studentPresent": true,
  "topic": "Latihan soal",
  "notes": "Siswa aktif.",
  "attachment": { "name": "dokumentasi.pdf", "size": 12345, "url": "/uploads/139ad3a4-….pdf" },
  "cancelReason": null
}
```

`attachment` menerima hasil `POST /tutor/dokumentasi` (`name`, `size`, dan
`url` **atau** `id`); backend menautkannya ke `File` sehingga dapat dibuka
kembali (temuan #27).

Bila `held: false`, sertakan `cancelReason`. Mengirim ulang sesi yang sudah ada
akan memperbarui presensi (kecuali sudah difinalisasi).

### 4.3 Unggah Dokumentasi

| Method | Path |
| --- | --- |
| POST | `/tutor/dokumentasi` (multipart `file`) |

```bash
curl -X POST http://localhost:4000/tutor/dokumentasi \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@dokumentasi.pdf"
```

**201**:

```json
{
  "name": "dokumentasi.pdf",
  "size": 12345,
  "url": "/uploads/139ad3a4-8e77-494e-a378-c44f960d6a5f.pdf"
}
```

Dengan `STORAGE_DRIVER=s3`, `url` berupa URL publik/presigned.

### 4.4 Riwayat

| Method | Path |
| --- | --- |
| GET | `/tutor/riwayat?bulan=YYYY-MM&siswa=<nama siswa>` |

`students` adalah **array nama** (bukan objek `{ id, name }`) dan filter `siswa`
memakai nama tersebut, sama dengan yang dikirim server (temuan #26).
`months` hanya berisi bulan yang sudah berjalan (≤ bulan ini), sehingga bulan
depan yang masih kosong tidak ikut muncul.

```json
{
  "months": ["2026-11-30T17:00:00.000Z", "2026-10-31T17:00:00.000Z"],
  "month": "2026-10-31T17:00:00.000Z",
  "students": ["Aisyah Putri", "Dimas Pratama", "Rizky Ananda"],
  "student": null,
  "sessions": [ /* sesi tutor */ ],
  "summary": {
    "held": 17,
    "cancelled": 0,
    "studentCount": 3,
    "byStudent": [
      { "name": "Aisyah Putri", "count": 7 },
      { "name": "Rizky Ananda", "count": 6 },
      { "name": "Dimas Pratama", "count": 4 }
    ]
  }
}
```

### 4.5 Jadwal

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/tutor/jadwal?minggu=0` | Jadwal 4 minggu (0 = minggu ini) |
| GET | `/tutor/jadwal/:id` | Detail sesi |
| POST | `/tutor/pengajuan-jadwal` | Ajukan perubahan jadwal |
| GET | `/tutor/pengajuan-jadwal/:id` | Detail pengajuan milik tutor |
| POST | `/tutor/pengajuan-jadwal/:id/konfirmasi` | Konfirmasi pengajuan dari wali |

`GET /tutor/jadwal`:

```json
{
  "week": 0,
  "weeks": [
    { "from": "2026-11-26T17:00:00.000Z", "to": "2026-12-02T17:00:00.000Z" },
    { "from": "2026-12-03T17:00:00.000Z", "to": "2026-12-09T17:00:00.000Z" },
    { "from": "2026-12-10T17:00:00.000Z", "to": "2026-12-16T17:00:00.000Z" },
    { "from": "2026-12-17T17:00:00.000Z", "to": "2026-12-23T17:00:00.000Z" }
  ],
  "days": [
    {
      "date": "2026-11-26T17:00:00.000Z",
      "sessions": [
        {
          "id": "cmwx3rvum000z...",
          "routineId": "ps-pr-aisyah-ipa",
          "subject": "IPA",
          "start": "2026-11-27T09:00:00.000Z",
          "end": "2026-11-27T10:30:00.000Z",
          "student": { "name": "Aisyah Putri", "grade": "Kelas 8 SMP" },
          "address": "Jl. Trunojoyo No. 12, Bangkalan",
          "shortAddress": "Jl. Trunojoyo No. 12"
        }
      ]
    }
  ],
  "freeDays": []
}
```

`GET /tutor/jadwal/:id`:

```json
{
  "id": "cmwx3rvum000z...",
  "routineId": "ps-pr-aisyah-ipa",
  "subject": "IPA",
  "grade": "Kelas 8 SMP",
  "address": "Jl. Trunojoyo No. 12, Bangkalan",
  "shortAddress": "Jl. Trunojoyo No. 12",
  "student": { "name": "Aisyah Putri", "grade": "Kelas 8 SMP" },
  "start": "2026-11-27T09:00:00.000Z",
  "end": "2026-11-27T10:30:00.000Z",
  "record": null,
  "parent": { "name": "Sari Wulandari", "salutation": "Ibu", "whatsapp": "…" },
  "previous": null
}
```

`routineId` adalah ID sesi rutin (`PairSession`), bukan ID pasangan — sama
dengan item di `GET /tutor/jadwal` (temuan #23).

`POST /tutor/pengajuan-jadwal` — body sama dengan wali, tetapi menerima
`sessionId` (ID `PairSession`) **atau** `routineId` lama (ID pasangan, tetap
didukung). `effectiveDate` dihitung dari sesi asal berikutnya, bukan hari
tujuan, dan pengajuan ganda untuk sesi yang sama ditolak `409
already_processed` dengan `details.requestId` (temuan #25).

`GET /tutor/pengajuan-jadwal/:id` mengembalikan bentuk `ChangeRequest` milik
tutor, termasuk `initiatedByRole`, `confirmations`, `reviewedAt`, dan
`decisionNote` bila ada.

`POST /tutor/pengajuan-jadwal/:id/konfirmasi` — dipakai tutor untuk menjawab
pengajuan yang diajukan wali:

```json
{ "approved": true, "note": "Jadwal baru tidak bentrok." }
```

Hanya valid saat status `konfirmasi_tutor`. `approved: true` menerapkan jadwal
baru dan mengubah status menjadi `disetujui`; `approved: false` mengubah status
menjadi `ditolak`. Konfirmasi ganda atau status yang tidak sesuai menghasilkan
`409 already_processed`, sedangkan bentrok jadwal menghasilkan
`409 schedule_conflict`.

### 4.6 Penawaran (tutor)

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/tutor/penawaran` | `{ waiting, history }` |
| GET | `/tutor/penawaran/:id` | Detail penawaran milik tutor |
| POST | `/tutor/penawaran/:id/terima` | Terima penawaran |
| POST | `/tutor/penawaran/:id/tolak` | Tolak penawaran |

Temuan #41: tutor menjawab penawaran langsung di aplikasi. Efeknya **identik**
dengan pengelola yang mencatat jawaban lewat telepon — termasuk memperbarui
status pendaftaran dan mengirim notifikasi ke wali — dan `answeredBy` mencatat
siapa yang menjawab.

`GET /tutor/penawaran` → `{ waiting: Offer[], history: Offer[] }`, terbaru dulu.
Bentuk `Offer` sama dengan penawaran pengelola (bagian 5.4), ditambah:

```json
{
  "answeredBy": "tutor",
  "decline": { "reason": "jadwal_bentrok", "note": "…" }
}
```

`answeredBy` (`"tutor"` | `"pengelola"`) hanya muncul setelah dijawab.

`POST /tutor/penawaran/:id/terima` — tanpa body. **200** → `Offer` dengan
`status: "diterima"`, `answeredBy: "tutor"`.

`POST /tutor/penawaran/:id/tolak`:

```json
{ "reason": "jadwal_bentrok", "note": "Bentrok dengan jadwal lain." }
```

`reason` wajib salah satu `jadwal_bentrok` | `lokasi_jauh` | `tidak_menguasai` |
`lainnya`, selain itu `422 VALIDATION_ERROR` (`field: "reason"`). **200** →
`Offer` dengan `status: "ditolak"`. Penolakan mengosongkan tutor terpilih dan
memasukkan tutor ke `declinedTutorIds` pendaftaran agar kembali ke antrean
pencocokan.

Error untuk kedua aksi: `404 NOT_FOUND` bila penawaran bukan milik tutor,
`409 already_answered` bila sudah dijawab.

### 4.7 Honor (tutor)

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/tutor/honor` | Daftar honor per bulan |
| GET | `/tutor/honor/:bulan` | Rincian honor satu bulan (`YYYY-MM`) |
| POST | `/tutor/honor/:bulan/konfirmasi` | Konfirmasi honor diterima / laporkan selisih |

Temuan #50. Bentuk rincian sengaja **sama** dengan `GET
/pengelola/honor/:bulan/:tutorId` (tanpa data tutor lain) agar frontend memakai
tipe `HonorDetail` yang sama.

`GET /tutor/honor`:

```json
[
  {
    "month": "2026-11",
    "total": 3060000,
    "paidAmount": 3060000,
    "status": "lunas",
    "sessions": 51,
    "confirmedAt": "2026-11-25T17:00:00.000Z"
  }
]
```

`status`: `belum_bayar` | `sebagian` | `lunas`. `confirmedAt` bernilai `null`
bila tutor belum mengonfirmasi.

`GET /tutor/honor/:bulan`:

```json
{
  "tutorId": "tt-dimas",
  "name": "Kak Dimas Arya",
  "shortName": "Kak Dimas",
  "lines": [{ "rate": 60000, "amount": 1800000, "subject": "Fisika", "sessions": 30 }],
  "sessions": 51,
  "total": 3060000,
  "method": "transfer",
  "paidAmount": 3060000,
  "lastPaidAt": "2026-11-20T…",
  "payments": [{ "id": "…", "amount": 1500000, "method": "transfer", "paidAt": "…", "proof": { "name": "…", "size": 640000 } }],
  "month": "2026-11",
  "status": "lunas",
  "confirmation": { "received": true, "confirmedAt": "2026-11-25T…" },
  "sessionList": [ /* sesi tutor terfinalisasi bulan itu */ ]
}
```

`404 NOT_FOUND` bila bulan itu belum dihitung untuk tutor tersebut.

`POST /tutor/honor/:bulan/konfirmasi`:

```json
{ "received": true }
{ "received": false, "note": "Kurang Rp200.000 dari hitungan saya." }
```

**200** → `GET /tutor/honor/:bulan` terbaru dengan `confirmation` terisi.
Konfirmasi boleh diulang (menimpa jawaban sebelumnya).

- Belum ada pembayaran sama sekali → `409 not_paid`.
- `received: false` tanpa `note` → `422 VALIDATION_ERROR` (`field: "note"`).
- `received: false` mengirim notifikasi ke pengelola (`kind: "honor"`).

### 4.8 Notifikasi (tutor)

| Method | Path |
| --- | --- |
| GET | `/tutor/notifikasi` |
| POST | `/tutor/notifikasi/:id/dibaca` |
| POST | `/tutor/notifikasi/dibaca-semua` |
| POST | `/tutor/notifikasi/:id/read` (alias, deprecated) |
| POST | `/tutor/notifikasi/read-all` (alias, deprecated) |

---

## 5. Pengelola

Semua endpoint memerlukan role `pengelola`.

### 5.1 Dashboard & Menu

| Method | Path |
| --- | --- |
| GET | `/pengelola/dashboard` |
| GET | `/pengelola/lainnya` |

`GET /pengelola/dashboard`:

```json
{
  "admin": { "name": "Nurul Laila (Kak Ila)" },
  "today": {
    "date": "2026-11-26T14:03:47.941Z",
    "sessions": 2,
    "tutorsOnDuty": 2,
    "attendanceSubmitted": 0,
    "missingYesterday": 0
  },
  "tasks": [
    {
      "id": "verifikasi",
      "icon": "user-plus",
      "title": "Verifikasi pendaftaran",
      "description": "Pendaftaran menunggu verifikasi",
      "count": 3,
      "to": "/pengelola/pendaftaran"
    }
  ],
  "billing": {
    "month": "November",
    "paidAmount": 610000,
    "totalAmount": 900000,
    "invoices": 2,
    "dueDate": "2026-11-15T17:00:00.000Z",
    "lunas": 1,
    "sebagian": 1,
    "belumBayar": 0
  },
  "unreadNotifications": 2
}
```

`GET /pengelola/lainnya`:

```json
{
  "name": "Nurul Laila (Kak Ila)",
  "initials": "NL",
  "role": "Pengelola LBB",
  "email": "ila@jelajahilmu.id",
  "tutors": { "total": 4, "active": 4 },
  "students": { "total": 8, "active": 6 },
  "failedNotifications": 0
}
```

### 5.2 Pendaftaran

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/pengelola/pendaftaran?status=&q=&level=` | Daftar + hitungan per status, terbaru dulu |
| GET | `/pengelola/pendaftaran/:id` | Detail |
| PUT | `/pengelola/pendaftaran/:id` | Perbaiki data sebelum verifikasi (temuan #18) |
| POST | `/pengelola/pendaftaran/:id/verifikasi` | Verifikasi |
| POST | `/pengelola/pendaftaran/:id/tolak` | Tolak |
| POST | `/pengelola/pendaftaran/:id/usulan-jadwal` | Usulkan hari/jam lain (#45) |

`PUT /pengelola/pendaftaran/:id` hanya diterima saat status
`menunggu_verifikasi`; setelah diverifikasi data terkunci dan endpoint
mengembalikan `409 already_processed`. Semua field opsional, hanya yang dikirim
yang diubah (`studentName`, `grade` seperti `"6 SD"`, `school`, `address`,
`lat`, `lng`, `parentName`, `parentSalutation`, `parentPhone`, `subjectIds`,
`sessionTypeId`, `days`, `startTime`, `frequency`, `notes`). Respons sama dengan
`GET /pengelola/pendaftaran/:id`.

`parentSalutation` (`"Bapak"` / `"Ibu"`) mengoreksi sapaan secara eksplisit.
Tanpa field itu, mengubah `parentName` **tidak** menimpa sapaan yang sudah
tersimpan; backend hanya menebak dari nama bila pendaftaran belum punya sapaan
(temuan #17).

Urutan `items`: status `menunggu_verifikasi` memakai `submittedAt desc`;
`terverifikasi` memakai `verifiedAt desc`; `ditolak` memakai `rejectedAt desc`
(dengan `submittedAt desc` sebagai cadangan) sehingga cocok dengan label
"Diurutkan dari yang terbaru" (temuan #16).

`GET /pengelola/pendaftaran`:

```json
{
  "counts": { "menunggu_verifikasi": 3, "terverifikasi": 7, "ditolak": 1 },
  "items": [
    {
      "id": "reg-0118",
      "number": "REG-2026-0118",
      "student": {
        "name": "Nadia Salsabila",
        "grade": "5",
        "level": "SD",
        "school": "SD Negeri Kemayoran 1",
        "address": "Jl. Halim Perdana Kusuma No. 8, Bangkalan"
      },
      "parent": {
        "name": "Rina Kartika",
        "salutation": "Ibu",
        "whatsapp": "0812-7788-9900",
        "email": "rina.kartika@gmail.com"
      },
      "needs": {
        "subjects": ["Matematika"],
        "perWeek": 1,
        "days": ["Rabu"],
        "startTime": "15.30"
      },
      "submittedAt": "2026-11-25T05:19:27.876Z",
      "status": "menunggu_verifikasi"
    }
  ]
}
```

`status`: `menunggu_verifikasi` | `terverifikasi` | `ditolak`.
Item `terverifikasi` menambahkan `verifiedAt` dan (bila sudah) `match`:

```json
{ "match": { "tutorId": "tt-budi", "tutorName": "Kak Budi Santoso", "at": "…" } }
```

Item `ditolak` menambahkan:

```json
{ "rejection": { "reason": "lainnya", "message": "…", "at": "…" } }
```

`POST /pengelola/pendaftaran/:id/tolak`:

```json
{ "reason": "jarak_terlalu_jauh", "message": "Tutor terdekat di luar jangkauan." }
```

`POST …/verifikasi` tanpa body → mengembalikan pendaftaran berstatus `terverifikasi`.
Verifikasi juga membuat akun siswa dan menautkannya ke wali.

`POST /pengelola/pendaftaran/:id/usulan-jadwal` (temuan #45) — dipakai saat
tidak ada tutor yang cocok dengan hari/jam yang diminta wali:

```json
{ "days": ["Selasa", "Kamis"], "startTime": "16.00", "note": "Tutor tersedia sore" }
```

**200** → pendaftaran dengan `scheduleProposal` (`status: "menunggu"`). Wali
menerima notifikasi `kind: "les"`.

- Hari tidak dikenal → `422 VALIDATION_ERROR` (`field: "days"`).
- Sudah ada usulan `menunggu` → `409 proposal_pending`.
- Pendaftaran sudah punya pasangan → `409 already_processed`.

Item `terverifikasi` pada daftar/detail juga memuat `scheduleProposal` (bentuk
sama) sehingga pengelola melihat usulan yang menunggu jawaban wali.

### 5.2b Konsultasi Calon Wali

| Method | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| POST | `/publik/konsultasi` | Publik | Kirim formulir konsultasi (#44) |
| GET | `/pengelola/konsultasi?status=` | pengelola | Daftar permintaan konsultasi |
| PATCH | `/pengelola/konsultasi/:id` | pengelola | Ubah status / catatan |
| POST | `/pengelola/konsultasi/:id/akun` | pengelola | Buat akun wali dari konsultasi |

`POST /publik/konsultasi` (dibatasi 5 permintaan / 15 menit per IP):

```json
{
  "parentName": "Rahma Fitriani",
  "whatsapp": "0812-9090-1010",
  "email": "rahma.fitriani@contoh.id",
  "studentLevel": "SMP",
  "subjects": ["Matematika", "IPA"],
  "district": "Bangkalan",
  "message": "Anak kelas 8 butuh pendampingan dua kali seminggu."
}
```

`parentName` dan `whatsapp` wajib; sisanya opsional. **201** → `{ "id": "…" }`.
Notifikasi `kind: "pendaftaran"` dikirim ke pengelola.

`GET /pengelola/konsultasi` → array:

```json
[
  {
    "id": "konsul-0001",
    "parentName": "Rahma Fitriani",
    "whatsapp": "0812-9090-1010",
    "email": "rahma.fitriani@contoh.id",
    "studentLevel": "SMP",
    "subjects": ["Matematika", "IPA"],
    "district": "Bangkalan",
    "message": "…",
    "status": "baru",
    "note": "Sudah dihubungi 1 Des",
    "accountId": "u-rahma",
    "createdAt": "…",
    "updatedAt": "…"
  }
]
```

`status`: `baru` | `dihubungi` | `jadi_akun` | `ditutup`. `note`, `accountId`,
dan `studentName` (bila konsultasi sudah ditautkan ke siswa) hanya muncul bila
ada.

`PATCH /pengelola/konsultasi/:id` — body `{ "status": "dihubungi", "note": "…" }`,
keduanya opsional; **200** → item terbaru.

`POST /pengelola/konsultasi/:id/akun` — membuat akun wali (role `wali`) dari
data konsultasi, menautkan `accountId`, dan mengirim kredensial:

```json
{
  "id": "konsul-0001",
  "status": "jadi_akun",
  "accountId": "u-rahma",
  "account": { "id": "u-rahma", "username": "rahma.fitriani", "email": "…" },
  "credentialDelivery": { "channel": "email", "to": "…", "status": "terkirim", "logId": "…" }
}
```

- Email konsultasi kosong → `422 VALIDATION_ERROR` (`field: "email"`).
- Email sudah dipakai → `409 duplicate_field`.
- Akun untuk konsultasi ini sudah ada → `409 already_processed` (`details.accountId`).

### 5.3 Pencocokan Tutor

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/pengelola/pencocokan` | Antrean pendaftaran siap dicocokkan |
| GET | `/pengelola/pencocokan/:id` | Kandidat tutor + skor |
| POST | `/pengelola/pencocokan/:id` | Pilih tutor (boleh ganti sebelum penawaran) |
| DELETE | `/pengelola/pencocokan/:id` | Lepas tutor terpilih (**kontrak frontend**) |

`GET /pengelola/pencocokan` → array pendaftaran `terverifikasi` (bentuk sama
dengan item pendaftaran).

`GET /pengelola/pencocokan/:id`:

```json
{
  "registration": { /* … */ },
  "candidates": [
    {
      "tutorId": "tt-budi",
      "name": "Kak Budi Santoso",
      "shortName": "Kak Budi",
      "initials": "BS",
      "education": "S1 Pendidikan Matematika",
      "rating": 4.9,
      "activeStudents": 3,
      "criteria": [
        { "label": "Matematika & IPA SMP", "met": true },
        { "label": "Tersedia Rabu, 16.00", "met": true },
        { "label": "Jarak 2.4 km dari alamat les", "met": true }
      ],
      "score": 92,
      "fullMatch": true
    }
  ],
  "fullMatches": 1
}
```

Skor dihitung dari kecocokan mapel (40%), ketersediaan hari/jam (30%), jarak
(hingga 20 poin), dan rating tutor. Jarak memakai override per pendaftaran bila
ada; jika tidak, Haversine dihitung saat koordinat pendaftaran dan tutor
tersedia; jika masih tidak ada, memakai `defaultDistanceKm`. Batas jarak
diambil dari AppSetting `pencocokan_max_jarak_km` (default `5` km): tutor di
atas batas tetap tampil dengan `met: false` dan berada di bawah kandidat
`fullMatch`. Kandidat yang sama sekali tidak mengajar mapel diminta tidak
ditampilkan.
Hari yang jamnya sudah terisi pasangan aktif ditandai `met: false` dengan label
seperti `"Rabu 16.00 sudah terisi"`, dan tetap dihitung pada skor (temuan #19).

`POST /pengelola/pencocokan/:id`:

```json
{ "tutorId": "tt-budi" }
```

**200** → pendaftaran dengan `match` terisi.

`POST /pengelola/pencocokan/:id` boleh dipanggil lagi untuk **mengganti** tutor
selama belum ada penawaran aktif (status ≠ `ditolak`). Bila penawaran sudah
dikirim → `409 already_sent` + `details.offerId`; catat jawaban tutor lewat
`POST /pengelola/penawaran/:id/diterima|ditolak`.

`DELETE /pengelola/pencocokan/:id` — lepas tutor terpilih agar siswa kembali ke
antrean pencocokan. Tutor yang dilepas ditambahkan ke `declinedTutorIds`
sehingga tidak muncul lagi sebagai kandidat.

**200** → pendaftaran tanpa `match`. Bila belum ada tutor terpilih →
`409 no_match`. Bila penawaran sudah dikirim → `409 already_sent`.

### 5.4 Penawaran

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/pengelola/penawaran` | Belum dikirim, menunggu, riwayat |
| GET | `/pengelola/penawaran/draf/:registrationId` | Draf penawaran |
| POST | `/pengelola/penawaran` | Kirim penawaran |
| GET | `/pengelola/penawaran/:id` | Detail |
| POST | `/pengelola/penawaran/:id/diterima` | Tutor menerima |
| POST | `/pengelola/penawaran/:id/ditolak` | Tutor menolak |

`GET /pengelola/penawaran`:

```json
{
  "unsent": [
    { "registration": { /* … */ }, "tutorName": "Kak Budi Santoso" }
  ],
  "waiting": [ /* offer */ ],
  "history": [ /* offer */ ]
}
```

Bentuk `offer`:

```json
{
  "id": "cmwx3trg0000...",
  "registrationId": "reg-0115",
  "student": { "name": "Rafi Hidayat", "grade": "11", "level": "SMA" },
  "tutor": { "id": "tt-dimas", "name": "Kak Dimas Arya", "shortName": "Kak Dimas" },
  "subjects": ["Fisika", "Matematika"],
  "schedule": "Senin & Kamis, 19.00",
  "location": "Perum Griya Utama Blok C-7",
  "distanceKm": 4.2,
  "rate": 60000,
  "message": "Silakan konfirmasi",
  "sentAt": "2026-11-26T05:20:56.112Z",
  "status": "diterima",
  "answeredAt": "2026-11-26T05:20:56.151Z"
}
```

`status`: `menunggu_konfirmasi` | `diterima` | `ditolak`.
Penolakan menambahkan:

```json
{ "decline": { "reason": "jadwal_bentrok", "note": "…" } }
```

Setelah dijawab, `Offer` juga memuat `answeredBy` (`"tutor"` | `"pengelola"`)
— temuan #41: tutor bisa menjawab sendiri lewat bagian 4.6 dan efeknya sama
dengan pengelola yang mencatat jawaban.

`POST /pengelola/penawaran` menolak lebih awal bila pendaftaran belum punya
tutor terpilih (`409 no_match`) atau penawaran untuk pendaftaran + tutor yang
sama sudah ada dan belum ditolak (`409 already_sent` + `details.offerId`,
temuan #21). Slot tutor yang ternyata sudah terisi tetap ditolak `409
tutor_unavailable`.

`POST /pengelola/penawaran`:

```json
{ "registrationId": "reg-0115", "message": "Silakan konfirmasi" }
```

Bila penawaran untuk tutor yang sama sudah dikirim → `409 already_sent`.

`POST /pengelola/penawaran/:id/ditolak`:

```json
{ "reason": "jadwal_bentrok", "note": "Bentrok dengan jadwal lain." }
```

### 5.5 Jadwal

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/pengelola/jadwal` | Papan jadwal |
| GET | `/pengelola/jadwal/draf/:offerId` | Draf dari penawaran |
| GET | `/pengelola/jadwal/:pairId` | Draf pair aktif |
| PUT | `/pengelola/jadwal` | Simpan jadwal |

`GET /pengelola/jadwal`:

```json
{
  "toSchedule": [ /* penawaran diterima, belum dijadwalkan */ ],
  "requests": [ /* pengajuan perubahan jadwal */ ],
  "active": [
    {
      "id": "pr-aisyah",
      "student": { "name": "Aisyah Putri", "grade": "8", "level": "SMP" },
      "parentName": "Sari Wulandari",
      "tutor": { "id": "tt-budi", "name": "Kak Budi Santoso", "shortName": "Kak Budi" },
      "subjects": ["Matematika", "IPA"],
      "sessions": [
        { "subject": "Matematika", "day": "Rabu", "start": "16.00", "end": "17.30" },
        { "subject": "IPA", "day": "Jumat", "start": "16.00", "end": "17.30" }
      ],
      "effectiveFrom": "2026-11-07T05:19:27.876Z",
      "offerId": "pw-0001"
    }
  ]
}
```

`GET /pengelola/jadwal/:pairId` (draf pair aktif):

```json
{
  "pairId": "pr-aisyah",
  "offerId": "pw-0001",
  "student": { "name": "Aisyah Putri", "grade": "8", "level": "SMP" },
  "parentName": "Sari Wulandari",
  "tutor": { "id": "tt-budi", "name": "Kak Budi Santoso", "shortName": "Kak Budi" },
  "subjects": ["Matematika", "IPA"],
  "sessions": [
    { "subject": "Matematika", "day": "Rabu", "start": "16.00", "end": "17.30" },
    { "subject": "IPA", "day": "Jumat", "start": "16.00", "end": "17.30" }
  ],
  "effectiveFrom": "2026-11-07T05:19:27.876Z"
}
```

`GET /pengelola/jadwal/draf/:offerId` (draf dari penawaran yang diterima,
sebelum pair dibuat) menambahkan `requested`:

```json
{
  "offerId": "pw-0001",
  "student": { "name": "Rafi Hidayat", "grade": "11", "level": "SMA" },
  "parentName": "Hendra Wijaya",
  "tutor": { "id": "tt-dimas", "name": "Kak Dimas Arya", "shortName": "Kak Dimas" },
  "subjects": ["Fisika", "Matematika"],
  "requested": "Senin & Kamis, 19.00 · 2× per minggu",
  "sessions": [
    { "subject": "Fisika", "day": "Senin", "start": "19.00", "end": "20.30" },
    { "subject": "Matematika", "day": "Kamis", "start": "19.00", "end": "20.30" }
  ],
  "effectiveFrom": "2026-11-30T17:00:00.000Z"
}
```

`PUT /pengelola/jadwal`:

```json
{
  "draft": { "pairId": "pr-aisyah", "offerId": "pw-0001" },
  "sessions": [
    { "subject": "Matematika", "day": "Rabu", "start": "16.00", "end": "17.30" },
    { "subject": "IPA", "day": "Jumat", "start": "16.00", "end": "17.30" }
  ],
  "effectiveFrom": "2026-11-07"
}
```

Bila bentrok dengan jadwal tutor lain → `409 schedule_conflict`.
Endpoint ini membuat/memperbarui `PairSession` dan mematerialisasi sesi les ke depan.

Catatan: `draft` bebas berisi `pairId`/`offerId` (dan metadata lain dari draf);
`pairId` dipakai untuk memperbarui pair yang ada, `offerId` untuk membuat pair baru.

### 5.6 Pengajuan Perubahan Jadwal

| Method | Path |
| --- | --- |
| GET | `/pengelola/pengajuan-jadwal/:id` |
| POST | `/pengelola/pengajuan-jadwal/:id` |

`GET` mengembalikan bentuk `ChangeReview`:

```json
{
  "request": {
    "id": "cr-0001",
    "routineId": "ps-pr-aisyah-matematika",
    "studentId": "s-aisyah",
    "subject": "Matematika",
    "tutor": { "name": "Kak Budi Santoso", "shortName": "Kak Budi" },
    "durationMinutes": 90,
    "from": { "weekday": 3, "startTime": "16.00" },
    "to": { "weekday": 4, "startTime": "17.00" },
    "scope": "sekali",
    "effectiveDate": "2026-12-03T05:19:27.876Z",
    "reason": "Ada acara keluarga pada hari Rabu.",
    "initiatedByRole": "wali",
    "confirmations": {
      "wali": "2026-11-25T05:19:27.876Z",
      "tutor": null
    },
    "status": "ditinjau_pengelola",
    "submittedAt": "2026-11-25T05:19:27.876Z",
    "studentName": "Aisyah Putri",
    "parentName": "Sari Wulandari"
  },
  "pair": { /* Pair terkait, bila ada */ },
  "fromSession": { "subject": "Matematika", "day": "Rabu", "start": "16.00", "end": "17.30" },
  "toSession": { "subject": "Matematika", "day": "Kamis", "start": "17.00", "end": "18.30" },
  "conflict": null
}
```

`conflict` berisi detail bentrok bila jadwal baru beririsan dengan sesi lain,
**termasuk sesi pasangan lain yang memakai tutor atau siswa yang sama**
(pemeriksaan sama dengan `PUT /pengelola/jadwal`):

```json
{
  "index": 0,
  "with": "tutor",
  "other": {
    "subject": "IPA",
    "day": "Selasa",
    "start": "18.30",
    "end": "20.00",
    "studentName": "Rizky Ananda"
  }
}
```

`with`: `sesi` (antarsesi di pasangan ini), `tutor`, atau `siswa`.
`pair` hanya ada bila pengajuan terkait pair aktif.

`POST`:

```json
{ "approved": true }
```

- `approved: true` **belum** menerapkan perubahan. Pengajuan berpindah ke
  `konfirmasi_tutor` bila diajukan wali, atau `konfirmasi_wali` bila diajukan
  tutor, lalu pihak lawan menerima notifikasi untuk mengonfirmasi.
- Konfirmasi pihak lawan lewat `POST /wali/pengajuan-jadwal/:id/konfirmasi` atau
  `POST /tutor/pengajuan-jadwal/:id/konfirmasi` yang menerapkan perubahan dan
  mengubah status menjadi `disetujui`, atau menolaknya menjadi `ditolak`.
- `approved: false` menolak pengajuan dan memberi notifikasi ke pengaju.
- Bila jadwal baru bentrok, approval maupun konfirmasi ditolak
  `409 schedule_conflict`.

### 5.7 Presensi

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/pengelola/presensi?bulan=YYYY-MM` | Rekap presensi semua tutor |
| POST | `/pengelola/presensi/final` | Finalisasi presensi bulan |
| GET | `/pengelola/presensi/:id/keberatan` | Detail keberatan |
| POST | `/pengelola/presensi/:id/keberatan` | Tinjau keberatan |
| GET | `/pengelola/koreksi-presensi?status=` | Daftar koreksi dari tutor (#46) |
| POST | `/pengelola/koreksi-presensi/:id` | Putuskan koreksi (#46) |

`GET /pengelola/presensi`:

```json
{
  "months": ["2026-11-30T17:00:00.000Z", "2026-10-31T17:00:00.000Z"],
  "month": "2026-10-31T17:00:00.000Z",
  "total": 25,
  "final": 9,
  "ready": 10,
  "waiting": 3,
  "disputed": 1,
  "notCollected": 1,
  "objections": [ /* sesi tutor dengan record.validation = keberatan */ ],
  "readyByTutor": [
    { "tutor": "Kak Budi Santoso", "count": 6 },
    { "tutor": "Kak Nadia Safitri", "count": 2 }
  ]
}
```

Setiap item `objections` adalah bentuk sesi tutor (bagian 4.2) **plus**
`tutor: { name, initials }` dari `pair.tutor.user.name`, karena pengelola
melihat presensi semua tutor (temuan #31). Bentuk yang sama dipakai
`GET/POST /pengelola/presensi/:id/keberatan`.

`record.attachment` pada item `objections` dan endpoint keberatan memuat
`url` bila dokumentasi tertaut ke `File` (temuan #27), sehingga pengelola bisa
membuka berkas yang sama dengan wali.

`GET /pengelola/presensi/:id/keberatan` mengembalikan `404 NOT_FOUND` bila sesi
tersebut tidak sedang berstatus `keberatan` (temuan #32a).

`POST /pengelola/presensi/final`:

```json
{ "bulan": "2026-11" }
```

**200** — jumlah presensi yang difinalisasi:

```json
9
```

Hanya presensi `sudah_divalidasi` yang belum final yang diproses.

`POST /pengelola/presensi/:id/keberatan`:

```json
{
  "corrected": true,
  "actualStart": "16.00",
  "actualEnd": "16.45",
  "note": "Durasi dikoreksi sesuai keberatan wali."
}
```

`corrected` menentukan apakah presensi dikoreksi; `actualStart`/`actualEnd`
diisi bila dikoreksi.

`GET /pengelola/koreksi-presensi` (temuan #46) → array, `menunggu` lebih dulu:

```json
[
  {
    "id": "…",
    "sessionId": "…",
    "tutorId": "tt-budi",
    "tutorName": "Kak Budi Santoso",
    "studentName": "Rizky Ananda",
    "subject": "Matematika",
    "start": "2026-11-28T11:00:00.000Z",
    "changes": { "topic": "Koreksi topik" },
    "reason": "Salah ketik topik",
    "status": "menunggu",
    "submittedAt": "…",
    "current": { "held": true, "topic": "…", "notes": "…", "validation": "belum_divalidasi" }
  }
]
```

`POST /pengelola/koreksi-presensi/:id`:

```json
{ "decision": "setujui", "note": "Diperbaiki." }
```

- `setujui` menerapkan `changes` ke presensi dan mengembalikan validasi ke
  `belum_divalidasi` sehingga wali memvalidasi ulang.
- **200** → baris koreksi dengan `status` `disetujui`/`ditolak`; notifikasi
  dikirim ke tutor (dan wali bila disetujui).
- Sudah diputuskan → `409 already_processed`; presensi sudah final →
  `409 already_finalized`.

### 5.7b Pengajuan Berhenti / Cuti

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/pengelola/pengajuan-berhenti?status=` | Daftar pengajuan wali (#49) |
| POST | `/pengelola/pengajuan-berhenti/:id` | Putuskan pengajuan |

`GET /pengelola/pengajuan-berhenti` → array:

```json
[
  {
    "id": "…",
    "studentId": "s-aisyah",
    "studentName": "Aisyah Putri",
    "tutorName": "Kak Budi Santoso",
    "pairId": "pr-aisyah",
    "type": "cuti",
    "effectiveFrom": "2026-12-10T17:00:00.000Z",
    "until": "2026-12-24T17:00:00.000Z",
    "reason": "Ujian sekolah",
    "status": "menunggu",
    "submittedAt": "…"
  }
]
```

`status`: `menunggu` | `disetujui` | `ditolak`.

`POST /pengelola/pengajuan-berhenti/:id`:

```json
{ "decision": "setujui", "note": "Disetujui, semoga ujiannya lancar." }
```

- `setujui` + `type = "berhenti"`: pasangan menjadi `selesai` dan semua sesi
  terjadwal sejak `effectiveFrom` dibatalkan.
- `setujui` + `type = "cuti"`: sesi dalam rentang `effectiveFrom`–`until`
  dibatalkan (pasangan tetap aktif setelah cuti selesai).
- Kedua pihak (wali & tutor) menerima notifikasi `kind: "jadwal"`.
- **200** → baris pengajuan terbaru. Sudah diputuskan → `409 already_processed`.

### 5.8 Honor

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/pengelola/honor?bulan=YYYY-MM` | Rekap honor |
| POST | `/pengelola/honor/hitung` | Hitung honor bulan |
| GET | `/pengelola/honor/:bulan/:tutorId` | Detail honor tutor |
| POST | `/pengelola/honor/:bulan/:tutorId/bayar` | Catat pembayaran (multipart) |

`GET /pengelola/honor` memiliki dua bentuk tergantung `state`.

Bila **`state = "belum_dihitung"`** (bulan belum dihitung):

```json
{
  "state": "belum_dihitung",
  "months": ["2026-11-30T17:00:00.000Z", "2026-10-31T17:00:00.000Z"],
  "month": "2026-10-31T17:00:00.000Z",
  "final": 10,
  "total": 26,
  "tutorsWithoutRate": []
}
```

Bila **`state = "dihitung"`**:

```json
{
  "state": "dihitung",
  "months": ["2026-11-30T17:00:00.000Z", "2026-10-31T17:00:00.000Z"],
  "month": "2026-10-31T17:00:00.000Z",
  "calculatedAt": "2026-11-26T14:09:50.048Z",
  "total": 590000,
  "sessions": 10,
  "paid": { "amount": 0, "tutors": 0 },
  "unpaid": { "amount": 590000, "tutors": 3 },
  "unpaidHonors": [
    {
      "tutorId": "tt-budi",
      "name": "Kak Budi Santoso",
      "shortName": "Kak Budi",
      "lines": [
        { "rate": 60000, "amount": 180000, "subject": "Matematika", "sessions": 3 },
        { "rate": 60000, "amount": 300000, "subject": "IPA", "sessions": 5 }
      ],
      "sessions": 8,
      "total": 480000,
      "method": "tunai",
      "methodNote": "Diambil langsung tiap awal bulan"
    }
  ],
  "paidHonors": [ /* bentuk sama, ditambah data payment */ ],
  "skipped": []
}
```

`method`: `tunai` | `transfer` (mengikuti pengaturan tutor).
`POST /pengelola/honor/hitung` dengan body `{ "bulan": "2026-11" }` menghitung
honor dari sesi yang sudah difinalisasi. Tanpa `bulan`, memakai bulan berjalan.

**200**:

```json
{ "tutors": 3, "total": 590000 }
```

`GET /pengelola/honor/:bulan/:tutorId` mengembalikan detail honor satu tutor:

```json
{
  "tutorId": "tt-budi",
  "name": "Kak Budi Santoso",
  "shortName": "Kak Budi",
  "lines": [
    { "rate": 60000, "amount": 180000, "subject": "Matematika", "sessions": 3 }
  ],
  "sessions": 8,
  "total": 480000,
  "method": "tunai",
  "methodNote": "Diambil langsung tiap awal bulan",
  "month": "2026-11",
  "status": "belum_bayar",
  "sessionList": [ /* sesi tutor yang difinalisasi */ ]
}
```

`status`: `belum_bayar` | `sebagian` | `lunas`.

`GET /pengelola/honor/:bulan/:tutorId` dan item rekap honor membawa
`paidAmount`, `lastPaidAt`, dan `payments[]` (seluruh cicilan, terlama dulu):

```json
{
  "total": 3060000,
  "status": "lunas",
  "paidAmount": 3060000,
  "lastPaidAt": "2026-11-24T17:00:00.000Z",
  "payments": [
    {
      "id": "cmwx…",
      "amount": 1500000,
      "method": "transfer",
      "paidAt": "2026-11-18T17:00:00.000Z",
      "proof": {
        "name": "bukti_1.jpg",
        "size": 640000,
        "url": "/uploads/…jpg"
      },
      "recordedAt": "2026-11-18T17:00:00.000Z"
    }
  ],
  "payment": { "amount": 3060000, "method": "tunai", "paidAt": "…", "proof": { "…" }, "recordedAt": "…" }
}
```

`payment` tetap dikirim dengan bentuk lama (**kumulatif**) agar layar yang sudah
ada tidak perlu berubah; `payments[]` adalah riwayat cicilan sebenarnya
(temuan #34). Bukti kini punya `url` sehingga bisa dibuka kembali.

Temuan #50: detail honor (dan item rekap) juga membawa `confirmation` dari
konfirmasi tutor:

```json
{
  "confirmation": { "received": true, "note": "Sesuai", "confirmedAt": "2026-11-25T17:00:00.000Z" }
}
```

`confirmation` bernilai `null` bila tutor belum mengonfirmasi. Bila tutor
melaporkan `received: false`, muncul `kind: "honor"` pada notifikasi pengelola.

`POST /pengelola/honor/:bulan/:tutorId/bayar` — `multipart/form-data`:

| Field | Wajib | Keterangan |
| --- | --- | --- |
| `method` | ya | mis. `transfer` |
| `paidAt` | ya | tanggal `YYYY-MM-DD` |
| `amount` | ya | **total kumulatif** yang sudah dibayar (sudah dibayar + pembayaran baru), sama seperti frontend saat ini |
| `proof` | tidak | berkas bukti transfer |

**200**:

```json
{
  "status": "sebagian",
  "month": "2026-11",
  "paidAmount": 1500000,
  "payment": {
    "amount": 1500000,
    "method": "transfer",
    "paidAt": "2026-11-26T00:00:00.000Z",
    "proof": { "name": "bukti.pdf", "size": 10, "url": "/uploads/…pdf" },
    "recordedAt": "2026-11-26T08:06:53.859Z"
  },
  "payments": [ /* seluruh cicilan */ ]
}
```

Yang disimpan sebagai baris baru adalah selisih `amount` terhadap total yang
sudah dibayar, sehingga cicilan sebelumnya tidak tertimpa. `amount` ≤ total
terbayar atau melebihi sisa honor ditolak `400 BAD_REQUEST`. `status` menjadi
`sebagian` bila total terbayar < total honor.

`POST /pengelola/honor/hitung` membuat ulang baris honor bulan itu tetapi
**memindahkan seluruh riwayat pembayaran**, bukan hanya yang terakhir.

### 5.9 Notifikasi (pengelola)

| Method | Path |
| --- | --- |
| GET | `/pengelola/notifikasi` |
| POST | `/pengelola/notifikasi/:id/dibaca` |
| POST | `/pengelola/notifikasi/dibaca-semua` |
| POST | `/pengelola/notifikasi/:id/read` (alias, deprecated) |
| POST | `/pengelola/notifikasi/read-all` (alias, deprecated) |

### 5.10 Data Master · Tutor & Siswa

| Method | Path | Catatan |
| --- | --- | --- |
| GET | `/pengelola/tutor` | query `query`, `subject`, `district`, `city`, `status` |
| POST | `/pengelola/tutor` | buat tutor + akun login |
| GET | `/pengelola/tutor/:id` | detail tutor |
| PUT | `/pengelola/tutor/:id` | ubah tutor |
| PUT | `/pengelola/tutor/:id/foto` | unggah foto tutor (#52, multipart `file`) |
| PATCH | `/pengelola/tutor/:id/status` | body `{ "status": "aktif" | "nonaktif" }` |
| GET | `/pengelola/siswa` | query `query`, `subject`, `district`, `city`, `status` |
| GET | `/pengelola/siswa/:id` | detail siswa |
| PATCH | `/pengelola/siswa/:id/status` | body `{ "status": "aktif" | "nonaktif" }` |
| PATCH | `/pengelola/siswa/:id/lokasi` | body `{ "address"?, "lat"?, "lng"? }` |

`GET /pengelola/tutor` → array `TutorRow`:

```json
[
  {
    "id": "tt-budi",
    "name": "Kak Budi Santoso",
    "subjectIds": ["sub-matematika", "sub-ipa"],
    "subjects": ["Matematika", "IPA"],
    "levels": ["SMP", "SMA"],
    "district": "Bangkalan",
    "city": "Bangkalan",
    "status": "aktif"
  }
]
```

`GET /pengelola/tutor/:id` → `Tutor` (menambah `phone`, `email`, `education`,
`days`, `from`, `until`, `address`, `pickup`, `joinedAt`, `activeStudents`,
`activeSchedules`).

`POST`/`PUT` body `TutorInput`:

```json
{
  "name": "Budi Santoso",
  "phone": "0812-1111-2222",
  "email": "budi.santoso@gmail.com",
  "education": "S1 Pendidikan Matematika",
  "subjectIds": ["sub-matematika", "sub-ipa"],
  "levels": ["SMP"],
  "days": ["Senin", "Rabu"],
  "from": "15.00",
  "until": "21.00",
  "address": "Jl. Trunojoyo No. 10, Bangkalan",
  "lat": -7.1566,
  "lng": 112.7286
}
```

Membuat tutor sekaligus membuat akun login. Respons pembuatan memuat
`credentialDelivery` (temuan #36):

```json
{
  "id": "tt-baru",
  "credentialDelivery": {
    "channel": "email",
    "to": "budi.santoso@gmail.com",
    "status": "terkirim",
    "logId": "…"
  }
}
```

`channel`: `email` | `whatsapp`; `status`: `terkirim` | `gagal`. Tanpa SMTP
terkonfigurasi, pengiriman email ditandai `simulated` pada Riwayat Notifikasi
dan `status` tetap jujur (`gagal` bila benar-benar tidak terkirim).

`PUT /pengelola/tutor/:id/foto` (temuan #52) — `multipart/form-data` field
`file`, aturan sama dengan `PUT /auth/me/foto` (JPG/PNG/WEBP ≤ 2 MB). **200**
→ `{ "avatarUrl": "/uploads/avatars/…png" }`.

`GET /pengelola/siswa` → array `StudentRow`:

```json
[
  {
    "id": "s-aisyah",
    "name": "Aisyah Putri",
    "grade": "8 SMP",
    "subjects": ["Matematika", "IPA"],
    "status": "aktif",
    "tutorNames": ["Kak Budi Santoso"]
  }
]
```

`GET /pengelola/siswa/:id` → `Student`:

```json
{
  "id": "s-aisyah",
  "name": "Aisyah Putri",
  "grade": "8 SMP",
  "school": "SMP Negeri 1 Bangkalan",
  "address": "Jl. Trunojoyo No. 12, Bangkalan",
  "district": "Bangkalan",
  "city": "Bangkalan",
  "lat": -7.1566,
  "lng": 112.7286,
  "subjects": ["Matematika", "IPA"],
  "needs": "Persiapan ulangan",
  "guardian": {
    "name": "Sari Wulandari",
    "phone": "0812-3456-7890",
    "accountActive": true,
    "linkedStudents": 2
  },
  "lessons": [
    {
      "subject": "Matematika",
      "day": "Rabu",
      "from": "16.00",
      "until": "17.30",
      "tutorName": "Kak Budi Santoso"
    }
  ],
  "activeSchedules": 1,
  "status": "aktif"
}
```

`lessons` hanya berisi jadwal dari pasangan (**pair**) yang masih `aktif`, dan
`activeSchedules` adalah jumlahnya, sehingga angka "Jadwal Aktif" di layar
selalu konsisten dengan daftar yang ditampilkan (temuan #36b).

Aturan: tutor/siswa **tidak pernah dihapus**, hanya dinonaktifkan. Penonaktifan
ditolak `409 active_schedule` bila masih ada jadwal les aktif:

```json
{
  "error": {
    "code": "active_schedule",
    "message": "Masih ada 5 jadwal les aktif.",
    "details": { "schedules": 5 }
  }
}
```

`POST /pengelola/tutor` membuat akun login tutor dengan password sementara
**acak per akun** (temuan #36) yang **tidak pernah dikembalikan** API. `email`
wajib karena password sementara dikirim ke email tutor (temuan #8); body tanpa
`email` ditolak `422 VALIDATION_ERROR`. Respons pembuatan memuat
`credentialDelivery` (lihat 5.10).

**Nomor pendaftaran (#14) dan nomor transaksi (#33).** Nomor pendaftaran
dibentuk `REG-<tahun>-<urut>` dan nomor transaksi `TRX-<YYYYMMDD>-<urut>`,
selalu nomor berikutnya yang belum dipakai (bukan `count()`), sehingga aman
dari balapan maupun data seed. `PaymentTransaction.externalId` unik, jadi
`GET /wali/pembayaran/:trxId` hanya bisa menunjuk satu transaksi.

### 5.11 Manajemen Akun

| Method | Path | Catatan |
| --- | --- | --- |
| GET | `/pengelola/akun` | query `peran` (`wali`/`tutor`/`pengelola`), `q` |
| GET | `/pengelola/akun/siswa` | siswa aktif untuk pilihan tautan |
| POST | `/pengelola/akun` | buat akun |
| GET | `/pengelola/akun/:id` | detail akun |
| PUT | `/pengelola/akun/:id` | ubah akun |
| POST | `/pengelola/akun/:id/reset-password` | kirim password sementara |
| PATCH | `/pengelola/akun/:id/status` | body `{ "status": "aktif" | "nonaktif" }` |
| PUT | `/pengelola/akun/:id/siswa` | body `{ "siswaIds": ["s-aisyah"] }` |

`GET /pengelola/akun?peran=wali`:

```json
{
  "counts": { "wali": 9, "tutor": 6, "pengelola": 1 },
  "items": [
    {
      "id": "u-sari",
      "role": "wali",
      "name": "Sari Wulandari",
      "email": "sari.wulandari@gmail.com",
      "status": "aktif",
      "students": 2
    }
  ]
}
```

`GET /pengelola/akun/:id` → `AccountDetail`:

```json
{
  "id": "u-sari",
  "role": "wali",
  "name": "Sari Wulandari",
  "email": "sari.wulandari@gmail.com",
  "username": "sari.wulandari",
  "phone": "0812-3456-7890",
  "address": "Jl. Trunojoyo No. 12, Bangkalan",
  "district": "Bangkalan",
  "city": "Bangkalan",
  "lat": -7.1566,
  "lng": 112.7286,
  "createdAt": "2026-01-02T00:00:00.000Z",
  "lastLoginAt": "2026-11-26T08:00:00.000Z",
  "status": "aktif",
  "studentIds": ["s-aisyah", "s-fikri"],
  "students": [
    { "id": "s-aisyah", "name": "Aisyah Putri", "grade": "8 SMP", "status": "aktif" }
  ]
}
```

`POST`/`PUT` body `AccountInput`:

```json
{
  "role": "wali",
  "name": "Sari Wulandari",
  "email": "sari.wulandari@gmail.com",
  "username": "sari.wulandari",
  "phone": "0812-3456-7890",
  "address": "Jl. Trunojoyo No. 12, Bangkalan",
  "lat": -7.1566,
  "lng": 112.7286,
  "studentIds": ["s-aisyah"]
}
```

`address` untuk akun wali/pengelola. Tutor menyimpan lokasi di profil tutor
(`TutorProfile`) dan mengisinya lewat `PUT /tutor/akun` atau endpoint data
master. Koordinat divalidasi `lat` −90..90 dan `lng` −180..180.

Saat `lat`/`lng` dikirim, backend melakukan reverse geocoding (Nominatim/OSM)
dan mengisi `district` (kecamatan) & `city` (kabupaten/kota). `address` yang
diketik pengguna **diutamakan**; hasil geocoding hanya dipakai bila `address`
kosong. Bila Nominatim tidak dikonfigurasi atau gagal, koordinat tetap
disimpan dan field lain dibiarkan apa adanya. Catatan: kelengkapan
`district`/`city` bergantung data OSM; bila batas kecamatan tidak tersedia,
`district` dibiarkan kosong (tidak ditebak).

`GET /pengelola/akun/siswa` → `LinkedStudent[]`:

```json
[{ "id": "s-aisyah", "name": "Aisyah Putri", "grade": "8 SMP", "status": "aktif" }]
```

`POST /pengelola/akun/:id/reset-password` →

```json
{
  "email": "sari.wulandari@gmail.com",
  "credentialDelivery": { "channel": "email", "to": "sari.wulandari@gmail.com", "status": "terkirim", "logId": "…" }
}
```

Password sementara **acak per akun** (temuan #36), hanya dikirim ke email/WhatsApp
dan **tidak pernah** dikembalikan. `POST /pengelola/akun` juga mengembalikan
`credentialDelivery` dengan bentuk yang sama. Email/username duplikat →
`409 duplicate_field` dengan `details.field`.

### 5.12 Rekap & Riwayat Les

| Method | Path | Catatan |
| --- | --- | --- |
| GET | `/pengelola/riwayat-les` | query `bulan`, `tutorId`, `siswaId` |

`GET /pengelola/riwayat-les?bulan=2026-11` → `LessonRecap`:

```json
{
  "months": ["2026-10-31T17:00:00.000Z", "2026-09-30T17:00:00.000Z"],
  "month": "2026-10-31T17:00:00.000Z",
  "tutorOptions": [{ "id": "tt-budi", "name": "Kak Budi Santoso" }],
  "studentOptions": [{ "id": "s-aisyah", "name": "Aisyah Putri" }],
  "held": 14,
  "missed": 1,
  "pairs": 5,
  "byTutor": [
    { "id": "tt-budi", "name": "Kak Budi Santoso", "sessions": 8, "missed": 0, "students": 3 }
  ],
  "byStudent": [
    { "id": "s-aisyah", "name": "Aisyah Putri", "sessions": 4, "missed": 0, "tutors": ["Kak Budi Santoso"] }
  ],
  "sessions": [
    {
      "id": "cmwx...",
      "date": "2026-11-25T09:00:00.000Z",
      "subject": "Matematika",
      "topic": "Persamaan linear satu variabel",
      "tutorId": "tt-budi",
      "tutorName": "Kak Budi Santoso",
      "studentId": "s-aisyah",
      "studentName": "Aisyah Putri",
      "status": "sudah_divalidasi"
    }
  ]
}
```

`status` sesi: `belum_dikumpulkan`, `belum_divalidasi`, `sudah_divalidasi`,
`keberatan`, atau `tidak_terlaksana`.

### 5.13 Laporan Keuangan

| Method | Path | Catatan |
| --- | --- | --- |
| GET | `/pengelola/laporan-keuangan` | query `bulan` |
| GET | `/pengelola/tagihan` | query `bulan` / `periode` |
| GET | `/pengelola/tagihan/:id` | rincian tagihan |
| POST | `/pengelola/tagihan/:id/pembayaran` | catat pembayaran manual |
| POST | `/pengelola/tagihan/terbitkan` | terbitkan tagihan bulan (#42) |
| POST | `/pengelola/laporan-keuangan/unduh` | buat PDF/XLSX |

`GET /pengelola/laporan-keuangan` → `FinanceSummary`:

```json
{
  "state": "ada",
  "months": ["2026-11-30T17:00:00.000Z", "2026-10-31T17:00:00.000Z", "2026-09-30T17:00:00.000Z"],
  "month": "2026-10-31T17:00:00.000Z",
  "bills": { "total": 900000, "count": 2, "lunas": 0, "sebagian": 1, "belum": 1 },
  "payments": { "received": 450000, "transactions": 1, "pending": 0, "failed": 0 },
  "honor": { "total": 2400000, "sessions": 40, "tutors": 4, "calculated": false },
  "honorPaid": { "amount": 0, "tutors": 0 },
  "institutionShare": -1500000
}
```

Bila belum ada tagihan pada periode: `{ "state": "kosong", "months": [...], "month": "..." }`.
`payments.received` dan `transactions` hanya menghitung transaksi `berhasil`;
`pending` menghitung transaksi `menunggu`; `failed` menghitung `gagal` +
`kedaluwarsa`. Transaksi `menunggu` tidak lagi dihitung sebagai gagal.
Honor memakai rekap P7 bila sudah dihitung; bila belum, `calculated: false` dan
nilai diestimasi dari presensi final bulan itu.

`GET /pengelola/tagihan` → `StudentBillList`:

```json
{
  "months": ["...", "...", "..."],
  "month": "2026-10-31T17:00:00.000Z",
  "total": 900000,
  "paid": 450000,
  "remaining": 450000,
  "unpaid": [
    { "id": "bill-fikri-current", "studentName": "Fikri Ramadhan", "sessions": 4, "dueDate": "2026-11-15T17:00:00.000Z", "total": 300000, "remaining": 300000, "status": "belum_bayar" }
  ],
  "partial": [
    { "id": "bill-aisyah-current", "studentName": "Aisyah Putri", "sessions": 8, "dueDate": "2026-11-15T17:00:00.000Z", "total": 600000, "remaining": 150000, "status": "sebagian" }
  ],
  "paidOff": []
}
```

`GET /pengelola/tagihan/:id` → `StudentBill`:

```json
{
  "id": "bill-aisyah-current",
  "number": "INV-2026-0112",
  "studentName": "Aisyah Putri",
  "guardianName": "Sari Wulandari",
  "period": "2026-10-31T17:00:00.000Z",
  "dueDate": "2026-11-15T17:00:00.000Z",
  "items": [{ "subject": "Matematika", "sessions": 4, "unitPrice": 75000 }],
  "payments": [
    {
      "id": "TRX-SEED-0001",
      "amount": 450000,
      "method": "QRIS",
      "status": "berhasil",
      "createdAt": "2026-11-21T00:00:00.000Z"
    }
  ]
}
```

`POST /pengelola/tagihan/:id/pembayaran` — `multipart/form-data` (disarankan)
atau JSON:

| Field | Wajib | Keterangan |
| --- | --- | --- |
| `amount` | ya | nominal yang dibayar, `> 0` dan `<=` sisa tagihan |
| `paidAt` | ya | tanggal pembayaran (ISO-8601) |
| `method` | ya | `Tunai di LBB` \| `Transfer bank` |
| `proof` | tidak | berkas bukti (JPG/PNG/PDF, maks. 5 MB) — hanya saat multipart |
| `proofFileId` | tidak | id `File` hasil unggahan lain sebagai ganti berkas |
| `proof` (JSON) | tidak | bentuk lama `{ "name", "size" }`, tetap diterima |

```bash
curl -X POST http://localhost:4000/pengelola/tagihan/bill-aisyah-current/pembayaran \
  -H "Authorization: Bearer $TOKEN" \
  -F "amount=150000" \
  -F "paidAt=2026-11-26T00:00:00.000Z" \
  -F "method=Tunai di LBB" \
  -F "proof=@bukti.jpg"
```

Nominal tidak valid → `400 BAD_REQUEST` dengan `details: { remaining }`, sama
dengan endpoint bayar wali (temuan #35). Respons berupa `StudentBill` terbaru;
setiap `payments[]` membawa `manual.proof.{ name, size, url }` bila bukti
dilampirkan, dan `createdAt` diisi `paidAt` agar tanggal yang tampil adalah
tanggal pembayaran sebenarnya. Wali pemilik tagihan menerima notifikasi
`pembayaran`.

`POST /pengelola/laporan-keuangan/unduh` body `ReportInput`:

```json
{ "month": "2026-11-01", "type": "lengkap", "format": "pdf" }
```

`type`: `ringkasan` | `tagihan` | `honor` | `lengkap`; `format`: `pdf` | `xlsx`.
Respons `ReportFile`:

```json
{
  "name": "Laporan_Keuangan_Nov2026.pdf",
  "size": 2082,
  "url": "/uploads/92433ff1-...pdf"
}
```

Berkas benar-benar dibuat (PDF via `pdfkit`, XLSX via `exceljs`) dan disimpan
lewat `StorageService` (lokal atau S3).

`GET /pengelola/tagihan` juga memuat `generatedAt` (temuan #42) — waktu terakhir
tagihan periode itu diterbitkan, atau `null` bila belum pernah. `?periode=`
diterima sebagai alias `?bulan=`.

#### Mata pelajaran, jenis sesi & penerbitan tagihan

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/pengelola/mata-pelajaran` | daftar mapel (termasuk nonaktif), query `level` |
| POST | `/pengelola/mata-pelajaran` | buat mapel `{ name, levels, isActive?, sortOrder? }` |
| PUT | `/pengelola/mata-pelajaran/:id` | ubah mapel |
| DELETE | `/pengelola/mata-pelajaran/:id` | nonaktifkan mapel |
| GET | `/pengelola/jenis-sesi` | daftar jenis sesi (termasuk nonaktif) |
| POST | `/pengelola/jenis-sesi` | buat jenis sesi `{ name, durationMinutes?, pricePerSession, tutorHonorPerSession, isActive?, sortOrder? }` |
| PUT | `/pengelola/jenis-sesi/:id` | ubah jenis sesi |
| DELETE | `/pengelola/jenis-sesi/:id` | nonaktifkan jenis sesi |
| POST | `/pengelola/tagihan/terbitkan` | terbitkan tagihan satu bulan |

Daftar aktif untuk form tersedia di `GET /wali/mata-pelajaran`,
`GET /wali/jenis-sesi`, `GET /tutor/mata-pelajaran`, `GET /publik/mata-pelajaran`,
dan `GET /publik/jenis-sesi`.

```json
// Mata pelajaran
{ "id": "sub-matematika", "name": "Matematika", "levels": ["SD", "SMP", "SMA"], "isActive": true, "sortOrder": 1 }

// Jenis sesi
{
  "id": "st-bimbel-smp",
  "name": "Bimbel SMP",
  "durationMinutes": 90,
  "pricePerSession": 75000,
  "tutorHonorPerSession": 50000,
  "institutionFee": 25000,
  "isActive": true,
  "sortOrder": 2
}
```

`name` unik tanpa membedakan huruf besar/kecil (duplikat →
`409 duplicate_subject` / `409 duplicate_session_type`). `DELETE` hanya
menonaktifkan agar transaksi lama tetap valid. `tutorHonorPerSession` wajib
`0..pricePerSession`; `institutionFee` dihitung sebagai selisih. Harga sesi
yang sudah tergenerate disimpan sebagai snapshot pada pendaftaran/pasangan/sesi
les sehingga perubahan master tidak mengubah transaksi lama.

`POST /pengelola/tagihan/terbitkan` — body `{ "month": "2026-12" }` (opsional;
tanpa `month` memakai bulan berjalan):

```json
{
  "month": "2026-12",
  "created": 3,
  "skipped": [{ "studentId": "s-fikri", "reason": "sudah_ada" }],
  "generatedAt": "2026-12-01T02:00:00.000Z"
}
```

- Jumlah sesi dihitung dari sesi yang benar-benar terjadwal pada bulan itu dan
  tidak dibatalkan; sesi batal tidak ditagihkan.
- Penerbitan **idempoten per siswa + periode**: siswa yang tagihannya sudah ada
  masuk `skipped` (`sudah_ada`), bukan dibuat dobel. Alasan lain:
  `tidak_ada_sesi`, `tarif_belum_diisi`.
- Tidak ada satu pun tagihan baru → `409 already_generated` dengan
  `details.month` dan `details.skipped`.
- Job otomatis berjalan setiap tanggal 1 pukul 02.00 (`BILLING_DUE_DAY` untuk
  jatuh tempo, default tanggal 16) dan mengirim notifikasi `tagihan` ke wali.

### 5.14 Pengaturan Notifikasi

| Method | Path |
| --- | --- |
| GET | `/pengelola/pengaturan-notifikasi` |
| GET | `/pengelola/pengaturan-notifikasi/:id` |
| PUT | `/pengelola/pengaturan-notifikasi/:id` |

`GET` → array `NotificationSetting`:

```json
[
  {
    "id": "pengingat-jadwal",
    "group": "pengingat",
    "title": "Pengingat jadwal les",
    "screenTitle": "Pengingat jadwal",
    "recipient": "Wali murid",
    "trigger": "H-1 jadwal les",
    "activeNote": "Dikirim otomatis",
    "enabled": true,
    "channel": "whatsapp",
    "timing": { "kind": "sebelum_sesi", "hoursBefore": 24 },
    "template": "Halo {nama_wali}, ...",
    "variables": ["nama_wali", "nama_siswa"],
    "sample": { "nama_wali": "Sari", "nama_siswa": "Aisyah" },
    "previewNote": "Pratinjau"
  }
]
```

`PUT /pengelola/pengaturan-notifikasi/:id` body `SettingInput`:

```json
{
  "enabled": true,
  "channel": "email",
  "timing": { "kind": "sebelum_sesi", "hoursBefore": 3 },
  "template": "Halo {nama_wali}, sesi {nama_siswa} ..."
}
```

Template memakai `{variabel}`. Variabel yang tidak ada di `variables` ditolak
`422 VALIDATION_ERROR` dengan `details.variables`.

`channel`: `whatsapp` | `email` | `aplikasi`.
`timing` divalidasi per `kind` (temuan #39a) dan bentuk yang salah ditolak
`422 VALIDATION_ERROR`:

- `{ "kind": "sebelum_sesi", "hoursBefore": 1–72 }` — `hoursBefore` wajib.
- `{ "kind": "setelah_sesi", "daysAfter": 1–30, "time": "HH.mm", "maxRepeat": 1–10 }` — ketiganya wajib, `time` berformat `HH.mm` 24 jam.
- `{ "kind": "kejadian" }` — tanpa field tambahan.

### 5.14b Pengingat Otomatis

| Method | Path | Catatan |
| --- | --- | --- |
| POST | `/pengelola/pengingat/jalankan` | jalankan job pengingat sekarang |

Backend menjalankan job pengingat setiap 10 menit (dan sekali saat start)
mengikuti `NotificationSetting` (temuan #37b):

| Pengaturan | Penerima | Yang dibuat |
| --- | --- | --- |
| `pengingat-jadwal` | tutor | `kind: pengingat` untuk sesi yang dimulai dalam `hoursBefore` jam, `to` = `/tutor/jadwal/:id` |
| `pengingat-presensi` | tutor | `kind: presensi` untuk sesi yang sudah lewat `daysAfter` hari dan belum diisi, `to` = `/tutor/presensi/:id` |
| (otomatis) | wali | `kind: validasi` berisi jumlah sesi berstatus `belum_divalidasi`, sekali per hari |
| (otomatis) | pengelola | `kind: notifikasi-gagal` bila ada log `gagal`, sekali per hari |

Pengingat memakai `template` dari pengaturan (variabel diisi data sesi), dan
ditulis ke Riwayat Notifikasi sebagai `pengingat-jadwal`/`pengingat-presensi`.
Notifikasi yang sama tidak dibuat berulang untuk sesi yang sama. Mengubah
`enabled`/`hoursBefore`/`daysAfter` langsung berlaku pada job berikutnya.

**Ringkasan harian pengelola (temuan #53).** Job yang sama juga membuat satu
notifikasi ringkasan per kondisi — bukan satu per data — dan hanya sekali per
hari (judul sama tidak dikirim ulang pada hari yang sama):

| Kondisi | `kind` | Isi | `to` |
| --- | --- | --- | --- |
| Tagihan lewat jatuh tempo | `tagihan` | jumlah tagihan + sisa total | `/pengelola/laporan-keuangan/tagihan` |
| Presensi tervalidasi belum final | `presensi` | jumlah presensi | `/pengelola/presensi` |
| Presensi lewat > 2 hari belum diisi | `presensi` | jumlah + sebaran per tutor | `/pengelola/presensi` |
| Penawaran > 2 hari belum dijawab | `penawaran` | jumlah + penawaran terlama | `/pengelola/les/penawaran/:id` |
| Pendaftaran > 2 hari belum diverifikasi | `pendaftaran` | jumlah + nomor pendaftaran | `/pengelola/pendaftaran` |

Selain job, aksi nyata juga membuat notifikasi pengelola: pembayaran tagihan
berhasil (`kind: "pembayaran"`) dan ulasan wali dengan `rating ≤ 2`
(`kind: "ulasan"`).

`POST /pengelola/pengingat/jalankan` menjalankan seluruh job tanpa menunggu
cron (untuk uji/operasional):

```json
{
  "enabled": true,
  "schedule": 3,
  "attendance": 0,
  "validation": 1,
  "failing": 1,
  "disabled": [],
  "overdueBills": 2,
  "readyToFinalize": 1,
  "lateAttendance": 3,
  "pendingOffers": 0,
  "staleRegistrations": 1
}
```

`schedule`/`attendance`/`validation`/`failing` adalah jumlah pengingat lama;
`overdueBills`…`staleRegistrations` adalah jumlah ringkasan #53 yang dibuat
pada pemanggilan itu (`0` bila tidak ada kondisi atau sudah dikirim hari ini).
`disabled` berisi id pengaturan yang dimatikan sehingga job-nya dilewati.
Job dapat dimatikan menyeluruh lewat `REMINDERS_ENABLED=false`.

### 5.15 Riwayat Notifikasi

| Method | Path | Catatan |
| --- | --- | --- |
| GET | `/pengelola/riwayat-notifikasi` | query `status`, `jenis`, `periode` |
| GET | `/pengelola/riwayat-notifikasi/:id` | detail log |
| POST | `/pengelola/riwayat-notifikasi/:id/kirim-ulang` | kirim ulang satu |
| POST | `/pengelola/riwayat-notifikasi/kirim-ulang` | kirim ulang semua gagal |

`GET` → `LogList`:

```json
{
  "failed": [
    {
      "id": "log-1",
      "kind": "pengingat-jadwal",
      "channel": "whatsapp",
      "recipients": [
        { "name": "Sari Wulandari", "role": "wali", "contact": "6281234567890", "accountId": "u-sari" }
      ],
      "sentAt": "2026-11-26T01:00:00.000Z",
      "status": "gagal",
      "simulated": true,
      "message": "Halo Sari, ...",
      "attempts": 2,
      "lastAttemptAt": "2026-11-26T01:05:00.000Z",
      "reason": "Nomor WhatsApp tidak valid",
      "reasonShort": "Kontak tidak valid",
      "permanent": true
    }
  ],
  "sent": []
}
```

`status`: `terkirim` | `gagal`. `periode`: `hari-ini` | `7-hari` | `bulan-ini` | `bulan-lalu`.
`kind`: `pengingat-jadwal`, `pengingat-presensi`, `pendaftaran-baru`,
`hasil-verifikasi`, `penawaran-tutor`, `keberatan-presensi`, `rekap-honor`,
`kredensial-akun`.

**Pengiriman nyata (temuan #39).** Channel `email` benar-benar dikirim lewat
SMTP (`nodemailer`) memakai konfigurasi `SMTP_*`. Bila SMTP belum diatur,
pengiriman tetap dicoba dengan transport simulasi dan baris log ditandai
`simulated: true` sehingga Riwayat Notifikasi jujur. Channel `whatsapp`
selalu `simulated: true` karena belum ada penyedia; statusnya `terkirim`
(artinya "sudah diproses") dan frontend menampilkan label "Simulasi".

`POST /pengelola/riwayat-notifikasi/:id/kirim-ulang`:
- Log biasa → status diambil dari hasil pengiriman; bila berhasil menjadi
  `terkirim`, `resentAt` diisi, `attempts` bertambah.
- Log `permanent` (kontak tidak valid) → tetap gagal; `409 resend_failed`
  dengan `details.reason` dan `details.permanent: true`.
- Penyedia menolak pesan → tetap `409 resend_failed` (status log tersimpan
  `gagal` beserta alasannya, bukan diasumsikan berhasil).

`POST /pengelola/riwayat-notifikasi/kirim-ulang` body
`{ "jenis"?: "...", "periode"?: "bulan-ini" }` → `{ "sent": ["Sari Wulandari"], "stillFailed": 1 }`.

Penyaringan `periode` memakai `resentAt ?? sentAt`, sama dengan dasar periode
pada daftar (temuan #39c).

---

## 6. Notifikasi (semua peran)

Tersedia untuk `wali`, `tutor`, dan `pengelola` dengan prefix peran masing-masing.

### GET `/{peran}/notifikasi`

```json
{
  "unread": [
    {
      "id": "ntf-1",
      "kind": "tagihan",
      "title": "Tagihan baru",
      "body": "Tagihan November Rp300.000",
      "createdAt": "2026-11-26T05:20:56.000Z",
      "read": false,
      "to": "/wali/tagihan"
    }
  ],
  "read": [ /* notifikasi yang sudah dibaca */ ]
}
```

`kind`: `validasi` | `tagihan` | `jadwal` | `pembayaran` | `les`
(tutor juga memakai `presensi`, `keberatan`, `pengingat`, `rekap`, `honor`,
`penawaran`; pengelola memakai `pendaftaran`, `perubahan-jadwal`,
`notifikasi-gagal`, `keberatan`, `penawaran`, `pembayaran`, dan ringkasan
harian #53 `tagihan`, `presensi`, `ulasan`, `les`, `honor`, `konsultasi`).
Backend menyimpan `kind` sebagai string bebas; frontend menampilkan ikon
lonceng untuk jenis yang belum punya ikon khusus.
`to` adalah rute frontend tujuan saat notifikasi diketuk.

### POST `/{peran}/notifikasi/:id/dibaca`

```json
{ "ok": true }
```

ID yang tidak ada atau bukan milik pengguna yang sedang login dibalas
`404 NOT_FOUND` (temuan #38), sehingga klien tidak perlu menebak apakah aksi
benar-benar terjadi.

### POST `/{peran}/notifikasi/dibaca-semua`

```json
{ "ok": true }
```

Alias `/:id/read` dan `/read-all` berperilaku sama.

---

## 6b. Realtime · `GET /events` (SSE)

| Method | Path | Akses |
| --- | --- | --- |
| GET | `/events` | Semua login (header `Authorization`) |

Temuan #51: server mendorong notifikasi dan sinyal perubahan data tanpa polling.
Koneksi adalah **Server-Sent Events** (`Content-Type: text/event-stream`).
Frontend memakai `fetch` (bukan `EventSource`) agar header `Authorization`
tetap terkirim; tanpa token yang sah endpoint membalas `401 UNAUTHORIZED`.

Aliran:

```
: connected

event: notification
data: {"kind":"tagihan","title":"Tagihan Desember terbit","body":"Aisyah Putri · Rp600.000","to":"/wali/tagihan/bill-…","createdAt":"2026-12-01T02:00:00.000Z"}

: ping

event: invalidate
data: {"scope":"jadwal"}
```

- `event: notification` — notifikasi baru untuk pengguna tersebut. Frontend
  cukup me-refresh daftar notifikasi / menampilkan toast.
- `event: invalidate` — data berubah tanpa notifikasi (mis. jadwal, tagihan);
  `scope` adalah nama area yang perlu di-invalidate.
- `: ping` dikirim tiap `SSE_PING_INTERVAL` detik (default 25) agar koneksi
  tidak diputus proxy. Baris berawalan `:` adalah komentar SSE, bukan event.
- Satu pengguna boleh membuka beberapa tab; setiap event dikirim ke semuanya.
- Bila server berjalan lebih dari satu instance, event diteruskan lewat Redis
  pub/sub sehingga semua instance ikut mengirim. Tanpa Redis, pengiriman tetap
  berjalan dalam satu proses.

Klien wajib menyambung ulang saat koneksi terputus (lihat `retry` standar SSE).

---

## 6c. Lokasi (peta)

Endpoint pratinjau lokasi, tersedia untuk semua peran login. Tidak menyimpan
data; penyimpanan tetap lewat endpoint fitur masing-masing.

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/lokasi/reverse?lat=&lng=` | Koordinat → alamat/distrik/kota |
| GET | `/lokasi/search?q=&limit=` | Teks alamat → kandidat + koordinat |

`GET /lokasi/reverse` — `lat` −90..90 dan `lng` −180..180 wajib.

```json
{
  "address": "Kebun, Bangkalan, Jawa Timur, 69162, Indonesia",
  "district": null,
  "city": "Bangkalan",
  "lat": -7.1566,
  "lng": 112.7286
}
```

`GET /lokasi/search?q=Jl%20Trunojoyo%20Bangkalan&limit=5` — `q` minimal 3
karakter, `limit` 1..10 (default 5).

```json
[
  {
    "placeId": "29598328",
    "address": "Jalan Trunojoyo, Bangkalan, Jawa Timur, 69116, Indonesia",
    "district": null,
    "city": "Bangkalan",
    "lat": -7.0264063,
    "lng": 112.7530037
  }
]
```

Catatan:
- Memakai Nominatim (OSM) dengan cache Redis dan batas ~1 request/detik.
  `reverse` dibatasi 60/menit dan `search` 20/menit per pengguna.
- Bila geocoding tidak dikonfigurasi atau gagal, `reverse` mengembalikan field
  `null` dan `search` mengembalikan array kosong (status **200**).
- Kelengkapan `district`/`city` bergantung data OSM; `district` dibiarkan
  kosong bila batas kecamatan tidak tersedia (tidak ditebak).
- Nominatim tidak cocok untuk autocomplete tiap ketikan: debounce (±600 ms),
  minimal 3 karakter, dan manfaatkan cache.

---

## 7. Enum & Status

| Domain | Nilai |
| --- | --- |
| Peran | `wali`, `tutor`, `pengelola` |
| Status pendaftaran | `menunggu_verifikasi`, `terverifikasi`, `ditolak` |
| Stage pendaftaran (wali) | `menunggu_verifikasi`, `pencocokan_tutor`, `selesai`, `ditolak` |
| Status usulan jadwal (#45) | `menunggu`, `diterima`, `ditolak` |
| Status penawaran | `menunggu_konfirmasi`, `diterima`, `ditolak` |
| Yang menjawab penawaran (#41) | `tutor`, `pengelola` |
| Alasan penolakan penawaran | `jadwal_bentrok`, `lokasi_jauh`, `tidak_menguasai`, `lainnya` |
| Validasi presensi | `belum_divalidasi`, `sudah_divalidasi`, `keberatan` |
| Status koreksi presensi (#46) | `menunggu`, `disetujui`, `ditolak` |
| Status pengajuan berhenti/cuti (#49) | `menunggu`, `disetujui`, `ditolak` |
| Jenis pengajuan berhenti (#49) | `berhenti`, `cuti` |
| Status perubahan jadwal | `ditinjau_pengelola`, `konfirmasi_tutor`, `konfirmasi_wali`, `disetujui`, `ditolak` |
| Pengaju perubahan jadwal | `wali`, `tutor` |
| Status pembayaran | `berhasil`, `kedaluwarsa`, `gagal` |
| Sumber pembayaran (#54) | `aplikasi`, `pengelola` |
| Status tagihan (turunan) | `belum_bayar`, `sebagian`, `lunas` |
| Status honor | `belum_dihitung`, `dihitung` |
| Status honor per tutor | `belum_bayar`, `sebagian`, `lunas` |
| Status akun (tutor/siswa/akun) | `aktif`, `nonaktif` |
| Status konsultasi (#44) | `baru`, `dihubungi`, `jadi_akun`, `ditutup` |
| Status sesi rekap les | `belum_dikumpulkan`, `belum_divalidasi`, `sudah_divalidasi`, `keberatan`, `tidak_terlaksana` |
| Kanal notifikasi | `whatsapp`, `email`, `aplikasi` |
| Kanal kredensial (#36) | `email`, `whatsapp` |
| Status pengiriman kredensial | `terkirim`, `gagal` |
| Status log notifikasi | `terkirim`, `gagal` |
| Jenis log notifikasi | `pengingat-jadwal`, `pengingat-presensi`, `pendaftaran-baru`, `hasil-verifikasi`, `penawaran-tutor`, `keberatan-presensi`, `rekap-honor`, `kredensial-akun` |
| Jenis laporan | `ringkasan`, `tagihan`, `honor`, `lengkap` |
| Format laporan | `pdf`, `xlsx` |

---

## 8. Aturan Penting

- **Tidak ada registrasi publik.** Akun dibuat lewat seed/operasional atau oleh
  pengelola. Endpoint publik non-auth adalah `POST /publik/konsultasi`
  (formulir minat, bukan pembuatan akun), webhook pembayaran
  (`/publik/pembayaran/*`), dan `GET /health`.
- **Jadwal → sesi les.** `PairSession` dimaterialisasi menjadi `LessonSession`
  untuk minggu-minggu ke depan. Sesi lampau tidak dibuat ulang; sesi yang sudah
  memiliki presensi tidak dihapus saat jadwal diubah.
- **Bentrok jadwal.** Disimpan/ditolak bila tutor sudah mengajar pada hari dan
  jam yang beririsan (termasuk buffer 15 menit).
- **Presensi.** Hanya tutor pemilik sesi yang boleh mengisi. Wali dapat
  menyetujui, mengajukan keberatan, atau memberi ulasan. Pengelola memfinalisasi
  presensi tervalidasi dan meninjau keberatan.
- **Pembayaran.** Mode `PAYMENT_PROVIDER=mock` mempertahankan simulasi lama
  (`QRIS`/`Virtual Account BCA`, status langsung `berhasil`/`kedaluwarsa`).
  Mode `midtrans` membuat charge Snap `menunggu`; `bill.paid` baru bertambah
  setelah webhook `settlement`/`capture` yang signature-nya sah. Hanya satu
  transaksi `menunggu` aktif per tagihan. Pembayaran manual pengelola tetap
  mendapat `source: "pengelola"` dan nomor `TRX-YYYYMMDD-NNNN`.
- **Honor.** Dihitung dari sesi terfinalisasi pada bulan berjalan memakai snapshot
  `tutorHonorPerSession` dari jenis sesi. Tutor dapat melihat dan mengonfirmasi honor sendiri
  (`GET /tutor/honor`, `POST /tutor/honor/:bulan/konfirmasi`).
- **Data master.** Tutor dan siswa tidak pernah dihapus, hanya dinonaktifkan.
  Penonaktifan ditolak `409 active_schedule` selama masih ada jadwal les aktif.
  Membuat tutor juga membuat akun login dengan password sementara.
- **Akun.** Password tidak pernah dikembalikan API. Setiap akun baru dan setiap
  reset password memakai password sementara **acak** (temuan #36) yang dikirim
  lewat email/WhatsApp; `mustChangePassword` menjadi `true` sampai pengguna
  menggantinya lewat `POST /auth/ganti-password`. `POST /auth/lupa-password`
  selalu `204` dan mengirim password sementara baru bila akun ada. Email/username
  duplikat → `409 duplicate_field`.
- **Foto profil.** `PUT /auth/me/foto` dan `PUT /pengelola/tutor/:id/foto`
  menerima JPG/PNG/WEBP maks. 2 MB; `avatarUrl` ikut di semua respons yang
  menampilkan orang (tutor, wali, siswa) dan muncul di SSE bila berubah.
- **Realtime.** `GET /events` mengirim `notification` dan `invalidate` lewat SSE.
  Tanpa Redis pengiriman terbatas pada proses yang melayani koneksi; dengan
  Redis semua instance ikut meneruskan.
- **Laporan.** `POST /pengelola/laporan-keuangan/unduh` membuat berkas PDF/XLSX
  sungguhan dan menyimpannya lewat storage (lokal/S3), lalu mengembalikan URL.
- **Tagihan bulanan.** `POST /pengelola/tagihan/terbitkan` (dan job tanggal 1)
  menghitung sesi terjadwal yang tidak batal × snapshot `pricePerSession` jenis sesi; idempoten per
  siswa + periode dan menolak `409 already_generated` bila tidak ada tagihan baru.
- **Pengaturan notifikasi.** Template memakai variabel `{nama}`; variabel tak
  dikenal → `422 VALIDATION_ERROR` dengan `details.variables`.
- **Riwayat notifikasi.** Log dicatat dari kejadian nyata (pendaftaran,
  verifikasi, penawaran, keberatan, finalisasi presensi, rekap honor, kredensial
  akun). Email benar-benar dikirim lewat SMTP; WhatsApp masih `simulated`. Log
  gagal dapat dikirim ulang; log dengan kontak tidak valid tetap gagal
  (`permanent`, `409 resend_failed`).
- **Rate limit.** Global `THROTTLE_LIMIT` per `THROTTLE_TTL` detik per IP; login
  memakai `AUTH_THROTTLE_LIMIT`.
- **Cache.** Dashboard/daftar tertentu memakai Redis dengan TTL
  `CACHE_TTL_SECONDS`; tanpa Redis memakai memori.
- **Pengingat otomatis.** Job tiap 10 menit membuat pengingat jadwal, pengingat
  presensi, rekap validasi wali, dan rekap notifikasi gagal (bagian 5.14b).
  Semua mengikuti Pengaturan Notifikasi; matikan lewat `REMINDERS_ENABLED=false`.

### Keputusan yang disengaja

Beberapa temuan sengaja **tidak** diubah karena frontend sudah menyesuaikan
diri, sehingga perubahannya justru akan merusak kontrak:

- **`error.code` (#4).** Kode umum tetap `UPPER_CASE` (`VALIDATION_ERROR`,
  `NOT_FOUND`, `FORBIDDEN`, …) dan kode domain tetap `snake_case`
  (`schedule_conflict`, `already_processed`, …). Frontend memetakan error umum
  dari status HTTP, jadi penyeragaman ke `snake_case` tidak diperlukan.
- **Pencabutan token saat logout (#9).** Belum diterapkan; token JWT tetap sah
  sampai `JWT_EXPIRES_IN`. Bila dibutuhkan, tambahkan blacklist Redis atau
  access token pendek + refresh token.
- **Notifikasi yang sumbernya selesai (#37c).** Sifatnya opsional. Notifikasi
  lama tidak dihapus/ditandai otomatis, tetapi tidak dibuat ulang oleh job
  pengingat setelah sumbernya beres (tagihan lunas, presensi terisi, sesi
  sudah lewat), sehingga daftar tidak bertambah dan wali/tutor dapat menandai
  dibaca seperti biasa.
- **Pemotongan foto profil (#52).** Backend menyimpan berkas apa adanya (tanpa
  crop 256×256) karena `sharp` tidak dipasang; frontend sudah menampilkan
  avatar dengan `object-fit: cover`, sehingga hasil visual tetap persegi.
- **WhatsApp (#39).** Belum ada penyedia WhatsApp, jadi channel ini selalu
  ditandai `simulated`. Email sudah nyata lewat SMTP.

Akun demo dan cara menjalankan ada di [`README.md`](../README.md).
Pemetaan tipe frontend ada di [`CONTRACT.md`](./CONTRACT.md).