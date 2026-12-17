# Menguji API PINTARA di Bruno

Panduan ini melengkapi collection di [`bruno/pintara-api`](../bruno/pintara-api).
Isinya bisa dipakai sebagai **collection Bruno** maupun **copy-paste cURL** ke
tool lain (Postman, Insomnia, terminal).

Collection memuat **257 request** dalam 11 folder:

| Folder | Isi |
| --- | --- |
| `00 Bootstrap` | 3 login + konteks ID yang dipakai folder lain |
| `00 Smoke` | Login mandiri + health + layar utama; aman Run All |
| `01 Auth & Health` | Login, profil, logout |
| `02 Publik` | Kirim konsultasi |
| `10 Wali` | 39 request modul wali |
| `20 Tutor` | 29 request modul tutor |
| `30 Pengelola` | 91 request modul pengelola |
| `50 Alur End-to-End` | Dua arah konfirmasi perubahan jadwal |
| `60 Payment Gateway (Mock)` | Pending, webhook sukses/gagal, idempotensi |
| `95 Manual` | Multipart, unduhan, SSE, ganti/lupa password |
| `99 Negatif` | Guard 403/404/409/422 |

## Mulai cepat

```bash
cd bruno/pintara-api

# Cek cepat, berdiri sendiri
npx -y @usebruno/cli@4.4.0 run "00 Smoke" --env Local

# Modul lengkap: Bootstrap dulu, lalu folder modul
npx -y @usebruno/cli@4.4.0 run "00 Bootstrap" "10 Wali" -r --env Local
npx -y @usebruno/cli@4.4.0 run "00 Bootstrap" "30 Pengelola" -r --env Local

# Payment gateway mock (webhook + idempotensi)
npx -y @usebruno/cli@4.4.0 run "00 Bootstrap" "60 Payment Gateway (Mock)" -r --env Local
```

Di GUI Bruno: buka collection, pilih environment **Local**, jalankan
**00 Bootstrap**, lalu folder modul. Detail urutan, batas laju login, dan
catatan `95 Manual` ada di
[`bruno/pintara-api/README.md`](../bruno/pintara-api/README.md).

## Uji cepat payment gateway (mock)

Dengan `PAYMENT_PROVIDER=mock` (default), buat transaksi `menunggu` lalu
selesaikan lewat webhook:

```bash
# ID tagihan pertama yang belum lunas
BILL=$(curl -s "$BASE/wali/tagihan" -H "Authorization: Bearer $WALI" \
  | jq -r '(.priority // .others[0]).id')

TRX=$(curl -s -X POST "$BASE/wali/tagihan/$BILL/bayar" \
  -H "Authorization: Bearer $WALI" -H 'Content-Type: application/json' \
  -d '{"nominal":1000,"simulatePending":true}' | jq -r .payment.id)

# Webhook sukses; ulangi perintah ini untuk memastikan idempotent
curl -s -X POST "$BASE/publik/pembayaran/mock" \
  -H 'Content-Type: application/json' \
  -d "{\"orderId\":\"$TRX\",\"amount\":1000,\"status\":\"berhasil\"}" | jq
```

Nominal webhook harus sama dengan nominal transaksi. Untuk mode Midtrans,
endpoint mock dinonaktifkan (`404`); gunakan webhook
`/publik/pembayaran/midtrans` dengan signature asli dari dashboard Midtrans.

## Alur konfirmasi perubahan jadwal

Bagian berikut mendokumentasikan alur dua arah secara rinci.

| Pengaju | Setelah pengelola setuju | Konfirmasi | Status akhir |
| --- | --- | --- | --- |
| Wali | `konfirmasi_tutor` | Tutor | `disetujui` |
| Tutor | `konfirmasi_wali` | Wali | `disetujui` |

Pengaju otomatis dianggap setuju. Hanya pihak lawan yang bisa mengonfirmasi.
Pengelola tetap meninjau lebih dulu.

## Prasyarat

```bash
npm install
npm run db:seed
npm run start:dev
```

Server default: `http://localhost:4000`.

Akun seed:

| Peran | Username | Password |
| --- | --- | --- |
| Wali | `sari.wulandari` | `pintara123` |
| Tutor | `budi.santoso` | `pintara123` |
| Pengelola | `ila` | `pintara123` |

> Setiap alur mengubah data jadwal. Jalankan `npm run db:seed` sebelum
> mengulang skenario, lalu login ulang.

## 1. Login dan simpan token

Butuh `jq` untuk memotong token. Bila tidak ada, salin nilai `token` dari
respons secara manual.

```bash
export BASE=http://localhost:4000

export WALI=$(curl -s -X POST "$BASE/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"sari.wulandari","password":"pintara123"}' | jq -r .token)

export TUTOR=$(curl -s -X POST "$BASE/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"budi.santoso","password":"pintara123"}' | jq -r .token)

export PENGELOLA=$(curl -s -X POST "$BASE/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"ila","password":"pintara123"}' | jq -r .token)
```

`identifier` menerima username **atau** email.

## 2. Alur wali → konfirmasi tutor

### 2.1 Ambil jadwal dan pilih sesi rutin

```bash
curl -s "$BASE/wali/jadwal" \
  -H "Authorization: Bearer $WALI" | jq '{pendingRequests, routines}'
```

Pilih `routines[].id` yang **tidak** muncul di `pendingRequests[].routineId`.
Dengan data seed, biasanya:

```bash
export ROUTINE=ps-pr-aisyah-ipa
```

Nilai `ps-pr-aisyah-matematika` sudah dipakai pengajuan seed `cr-0001`, jadi
tidak bisa dipakai lagi.

### 2.2 Wali mengajukan perubahan

```bash
RESP=$(curl -s -X POST "$BASE/wali/pengajuan-jadwal" \
  -H "Authorization: Bearer $WALI" \
  -H 'Content-Type: application/json' \
  -d "{
    \"routineId\": \"$ROUTINE\",
    \"scope\": \"sekali\",
    \"day\": \"Minggu\",
    \"startTime\": \"08.00\",
    \"reason\": \"Tes alur konfirmasi dari Bruno\"
  }")

echo "$RESP" | jq
export ID=$(echo "$RESP" | jq -r .id)
```

Respons yang diharapkan:

```json
{
  "status": "ditinjau_pengelola",
  "initiatedByRole": "wali",
  "confirmations": { "wali": "...", "tutor": null }
}
```

### 2.3 Pengelola menyetujui

```bash
curl -s -X POST "$BASE/pengelola/pengajuan-jadwal/$ID" \
  -H "Authorization: Bearer $PENGELOLA" \
  -H 'Content-Type: application/json' \
  -d '{"approved":true}' | jq
```

Status berubah menjadi `konfirmasi_tutor`.

### 2.4 Tutor melihat detail

```bash
curl -s "$BASE/tutor/pengajuan-jadwal/$ID" \
  -H "Authorization: Bearer $TUTOR" | jq
```

### 2.5 Tutor mengonfirmasi

```bash
curl -s -X POST "$BASE/tutor/pengajuan-jadwal/$ID/konfirmasi" \
  -H "Authorization: Bearer $TUTOR" \
  -H 'Content-Type: application/json' \
  -d '{"approved":true,"note":"Jadwal baru cocok."}' | jq
```

Status akhir `disetujui`, `confirmations.tutor` terisi, dan jadwal diterapkan.

## 3. Alur tutor → konfirmasi wali

Setelah `npm run db:seed` dan login ulang.

### 3.1 Ambil jadwal tutor

```bash
curl -s "$BASE/tutor/jadwal" \
  -H "Authorization: Bearer $TUTOR" | jq '.days[].sessions[] | {routineId, subject, student: .student.name, start}'
```

Pilih sesi **Aisyah Putri / IPA** agar wali Sari punya akses untuk
mengonfirmasi. Dengan data seed:

```bash
export SESSION=ps-pr-aisyah-ipa
```

### 3.2 Tutor mengajukan perubahan

```bash
RESP=$(curl -s -X POST "$BASE/tutor/pengajuan-jadwal" \
  -H "Authorization: Bearer $TUTOR" \
  -H 'Content-Type: application/json' \
  -d "{
    \"sessionId\": \"$SESSION\",
    \"scope\": \"sekali\",
    \"day\": \"Minggu\",
    \"startTime\": \"10.00\",
    \"reason\": \"Tes alur konfirmasi dari Bruno\"
  }")

echo "$RESP" | jq
export ID=$(echo "$RESP" | jq -r .id)
```

Respons yang diharapkan:

```json
{
  "status": "ditinjau_pengelola",
  "initiatedByRole": "tutor",
  "confirmations": { "wali": null, "tutor": "..." }
}
```

### 3.3 Pengelola menyetujui

```bash
curl -s -X POST "$BASE/pengelola/pengajuan-jadwal/$ID" \
  -H "Authorization: Bearer $PENGELOLA" \
  -H 'Content-Type: application/json' \
  -d '{"approved":true}' | jq
```

Status berubah menjadi `konfirmasi_wali`.

### 3.4 Wali melihat detail

```bash
curl -s "$BASE/wali/pengajuan-jadwal/$ID" \
  -H "Authorization: Bearer $WALI" | jq
```

### 3.5 Wali mengonfirmasi

```bash
curl -s -X POST "$BASE/wali/pengajuan-jadwal/$ID/konfirmasi" \
  -H "Authorization: Bearer $WALI" \
  -H 'Content-Type: application/json' \
  -d '{"approved":true,"note":"Jadwal baru cocok."}' | jq
```

Status akhir `disetujui`.

## 4. Body siap copy

### Ajukan perubahan (wali)

```json
{
  "routineId": "ps-pr-aisyah-ipa",
  "scope": "sekali",
  "day": "Minggu",
  "startTime": "08.00",
  "reason": "Tes alur konfirmasi dari Bruno"
}
```

### Ajukan perubahan (tutor)

```json
{
  "sessionId": "ps-pr-aisyah-ipa",
  "scope": "sekali",
  "day": "Minggu",
  "startTime": "10.00",
  "reason": "Tes alur konfirmasi dari Bruno"
}
```

### Keputusan pengelola

```json
{ "approved": true }
```

### Konfirmasi pihak lawan (wali/tutor)

```json
{
  "approved": true,
  "note": "Jadwal baru cocok."
}
```

## 5. Status dan guard

Status pengajuan:

```text
ditinjau_pengelola
  ├─ ditolak                 (pengelola menolak)
  ├─ konfirmasi_tutor        (pengaju wali, menunggu tutor)
  └─ konfirmasi_wali         (pengaju tutor, menunggu wali)
        ├─ ditolak           (pihak lawan menolak)
        └─ disetujui         (pihak lawan setuju, jadwal diterapkan)
```

Guard yang bisa diuji:

| Aksi | Respons |
| --- | --- |
| Pengaju mengonfirmasi pengajuannya sendiri | `403 FORBIDDEN` |
| Konfirmasi ulang setelah selesai | `409 already_processed` |
| Konfirmasi saat status belum menunggu pihak tersebut | `409 already_processed` |
| Jadwal tujuan bentrok | `409 schedule_conflict` |
| Pengajuan ganda untuk sesi yang sama | `409 already_processed` |

## 6. Troubleshooting

- **401 / token kosong** — jalankan login lebih dulu.
- **429 `RATE_LIMITED`** — login dibatasi 20 permintaan / 15 menit per IP;
  tunggu, restart server (throttle in-memory), atau naikkan
  `AUTH_THROTTLE_LIMIT` sementara.
- **“Tidak ada sesi rutin tanpa pengajuan berjalan”** — seed ulang.
- **“Sesi Aisyah Putri tidak ditemukan”** — seed ulang; sesi mungkin sudah
  dipindahkan skenario sebelumnya.
- **409 `schedule_conflict`** — ganti `day`/`startTime` atau seed ulang.
- **403 saat wali konfirmasi** — pastikan sesi milik anak wali yang login
  (Aisyah/Fikri), bukan siswa lain. Pengaju juga tidak boleh mengonfirmasi
  pengajuannya sendiri.
- **SSE `/events` menggantung** — memang streaming; hentikan dengan `Ctrl+C`.
  Jangan jalankan lewat Run All.
- **`95 Manual` gagal karena berkas** — pastikan menjalankan dari root
  collection agar `@file(./fixtures/...)` ditemukan.
