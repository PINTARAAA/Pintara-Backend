# Kontrak Frontend ↔ Backend

Dokumen ini memetakan **tipe dan endpoint frontend PINTARA** ke implementasi
backend. Frontend adalah sumber kebenaran kontrak: nama field, nilai status,
dan bentuk respons harus cocok dengan tipe di aplikasi frontend.

## Sumber Kontrak

Kontrak diambil dari **gabungan** seluruh branch frontend yang relevan:

- `origin/develop`
- `origin/ui/wali-murid`
- `origin/ui/tutor`
- `origin/ui/pengelola-lbb`

Modul API frontend saat ini masih berupa *mock* dengan komentar `TODO(backend)`.
Komentar itulah yang mendefinisikan path yang diharapkan. Backend menerapkan
**union** dari semua path tersebut dan mengembalikan objek/array apa adanya.

## Aturan Umum

| Aspek | Kontrak |
| --- | --- |
| Base URL | `http://localhost:4000` — tanpa prefix `/api/v1` |
| Auth | `Authorization: Bearer <token>` |
| Sukses | objek/array langsung (tanpa pembungkus `data`) |
| Error | `{ "error": { "code", "message", "details"? } }` |
| Tanggal | ISO-8601 UTC (ditampilkan Asia/Jakarta oleh frontend) |
| Uang | integer rupiah |
| Peran | `wali`, `tutor`, `pengelola` |

## Paritas Endpoint

Seluruh endpoint yang dirujuk komentar frontend tersedia. Kolom **Alias** adalah
path tambahan agar sesuai persis dengan komentar frontend.

| Peran | Path frontend | Backend | Catatan |
| --- | --- | --- | --- |
| auth | `POST /auth/login` | ✅ | body `{ identifier, password }` |
| auth | `POST /auth/logout` | ✅ | `{ ok: true }` |
| auth | `GET /auth/me` | ✅ | tambahan backend |
| auth | `POST /auth/ganti-password` | ✅ | #36 |
| auth | `POST /auth/lupa-password` | ✅ | #36, publik, selalu `204` |
| auth | `PUT /auth/me/foto` | ✅ | #52, multipart `file` |
| auth | `DELETE /auth/me/foto` | ✅ | #52 |
| publik | `POST /publik/konsultasi` | ✅ | #44, tanpa token |
| health | `GET /health` | ✅ | tambahan backend |
| realtime | `GET /events` | ✅ | #51, SSE |
| wali | `GET /wali/dashboard` | ✅ | |
| wali | `GET /wali/profil` | ✅ | alias dari `/wali/pendaftaran/defaults` (#2, deprecated) |
| wali | `GET /wali/akun` | ✅ | |
| wali | `PUT /wali/akun` | ✅ | #48 |
| wali | `POST /wali/pendaftaran` | ✅ | |
| wali | `GET /wali/pendaftaran/terbaru` | ✅ | |
| wali | `GET /wali/pendaftaran` | ✅ | daftar pendaftaran berjalan (#1) |
| wali | `GET /wali/pendaftaran/:id` | ✅ | memuat `scheduleProposal` (#45) |
| wali | `POST /wali/pendaftaran/:id/usulan-jadwal/terima` | ✅ | #45 |
| wali | `POST /wali/pendaftaran/:id/usulan-jadwal/tolak` | ✅ | #45 |
| wali | `GET /wali/pendaftaran/defaults` | ✅ | tambahan backend |
| wali | `GET /wali/jadwal` | ✅ | |
| wali | `GET /wali/jadwal/${id}` | ✅ **alias** | kanonik: `/wali/jadwal/rutin/:id` |
| wali | `POST /wali/jadwal/:routineId/berhenti` | ✅ | #49 |
| wali | `POST /wali/pengajuan-jadwal` | ✅ | |
| wali | `GET /wali/pengajuan-jadwal/${id}` | ✅ | |
| wali | `POST /wali/pengajuan-jadwal/${id}/konfirmasi` | ✅ | konfirmasi pengajuan tutor |
| wali | `GET /wali/presensi` | ✅ | |
| wali | `GET /wali/presensi/${id}` | ✅ | |
| wali | `POST /wali/presensi/${id}/setujui` | ✅ | |
| wali | `POST /wali/presensi/${id}/keberatan` | ✅ | |
| wali | `POST /wali/presensi/${id}/ulasan` | ✅ | |
| wali | `GET /wali/riwayat-les` | ✅ | |
| wali | `GET /wali/tagihan` | ✅ | |
| wali | `GET /wali/tagihan/${id}` | ✅ | |
| wali | `POST /wali/tagihan/${id}/bayar` | ✅ **alias** | kanonik: `/wali/tagihan/:id/pembayaran` (#3) |
| wali | `GET /wali/pembayaran` | ✅ | |
| wali | `GET /wali/pembayaran/${trxId}` | ✅ | terima `id` atau `externalId` |
| wali | `GET /wali/pembayaran/${trxId}/kuitansi` | ✅ | #54, PDF opsional |
| wali | `GET /wali/notifikasi` | ✅ | |
| wali | `POST /wali/notifikasi/${id}/dibaca` | ✅ | |
| wali | `POST /wali/notifikasi/dibaca-semua` | ✅ | |
| tutor | `GET /tutor/dashboard` | ✅ | tugas `penawaran` (#41) |
| tutor | `GET /tutor/akun` | ✅ | + `whatsapp`, `username`, `avatarUrl`, `availability` (#48/#52) |
| tutor | `PUT /tutor/akun` | ✅ | #48 |
| tutor | `PUT /tutor/ketersediaan` | ✅ | #48, `409 active_schedule` |
| tutor | `GET /tutor/presensi` | ✅ | |
| tutor | `GET /tutor/presensi/status` | ✅ | |
| tutor | `GET /tutor/presensi/${id}` | ✅ | |
| tutor | `POST /tutor/presensi/${id}` | ✅ | |
| tutor | `POST /tutor/presensi/${id}/koreksi` | ✅ | #46 |
| tutor | `POST /tutor/presensi/${id}/klarifikasi` | ✅ | #47 |
| tutor | `POST /tutor/dokumentasi` | ✅ | multipart `file` |
| tutor | `GET /tutor/riwayat` | ✅ | `siswa` = nama siswa, `students` array nama (#26) |
| tutor | `GET /tutor/jadwal` | ✅ | query `?minggu=` |
| tutor | `GET /tutor/jadwal/${id}` | ✅ | |
| tutor | `POST /tutor/pengajuan-jadwal` | ✅ | tambahan backend |
| tutor | `GET /tutor/pengajuan-jadwal/${id}` | ✅ | detail pengajuan milik tutor |
| tutor | `POST /tutor/pengajuan-jadwal/${id}/konfirmasi` | ✅ | konfirmasi pengajuan wali |
| tutor | `GET /tutor/penawaran` | ✅ | #41, `{ waiting, history }` |
| tutor | `GET /tutor/penawaran/${id}` | ✅ | #41 |
| tutor | `POST /tutor/penawaran/${id}/terima` | ✅ | #41 |
| tutor | `POST /tutor/penawaran/${id}/tolak` | ✅ | #41 |
| tutor | `GET /tutor/honor` | ✅ | #50 |
| tutor | `GET /tutor/honor/${bulan}` | ✅ | #50 |
| tutor | `POST /tutor/honor/${bulan}/konfirmasi` | ✅ | #50 |
| tutor | `GET /tutor/notifikasi` | ✅ | |
| tutor | `POST /tutor/notifikasi/${id}/dibaca` | ✅ | |
| tutor | `POST /tutor/notifikasi/dibaca-semua` | ✅ | |
| pengelola | `GET /pengelola/dashboard` | ✅ | |
| pengelola | `GET /pengelola/lainnya` | ✅ | |
| pengelola | `GET /pengelola/pendaftaran` | ✅ | query `status`, `q`, `level` |
| pengelola | `GET /pengelola/pendaftaran/${id}` | ✅ | |
| pengelola | `PUT /pengelola/pendaftaran/${id}` | ✅ | perbaiki sebelum verifikasi (#18) |
| pengelola | `POST /pengelola/pendaftaran/${id}/verifikasi` | ✅ | |
| pengelola | `POST /pengelola/pendaftaran/${id}/tolak` | ✅ | |
| pengelola | `POST /pengelola/pendaftaran/:id/usulan-jadwal` | ✅ | #45 |
| pengelola | `GET /pengelola/pengajuan-berhenti` | ✅ | #49 |
| pengelola | `POST /pengelola/pengajuan-berhenti/:id` | ✅ | #49 |
| pengelola | `GET /pengelola/konsultasi` | ✅ | #44 |
| pengelola | `PATCH /pengelola/konsultasi/:id` | ✅ | #44 |
| pengelola | `POST /pengelola/konsultasi/:id/akun` | ✅ | #44 |
| pengelola | `GET /pengelola/pencocokan` | ✅ | |
| pengelola | `GET /pengelola/pencocokan/${id}` | ✅ | |
| pengelola | `POST /pengelola/pencocokan/${id}` | ✅ | boleh ganti sebelum penawaran (#20) |
| pengelola | `DELETE /pengelola/pencocokan/${id}` | ✅ | lepas tutor terpilih (#20) |
| pengelola | `GET /pengelola/penawaran` | ✅ | |
| pengelola | `GET /pengelola/penawaran/draf/${regId}` | ✅ | |
| pengelola | `POST /pengelola/penawaran` | ✅ | |
| pengelola | `GET /pengelola/penawaran/${id}` | ✅ | |
| pengelola | `POST /pengelola/penawaran/${id}/diterima` | ✅ | |
| pengelola | `POST /pengelola/penawaran/${id}/ditolak` | ✅ | |
| pengelola | `GET /pengelola/jadwal` | ✅ | |
| pengelola | `GET /pengelola/jadwal/draf/${offerId}` | ✅ | |
| pengelola | `GET /pengelola/jadwal/${pairId}` | ✅ | |
| pengelola | `PUT /pengelola/jadwal` | ✅ | deteksi bentrok |
| pengelola | `GET /pengelola/pengajuan-jadwal/${id}` | ✅ | |
| pengelola | `POST /pengelola/pengajuan-jadwal/${id}` | ✅ | |
| pengelola | `GET /pengelola/presensi` | ✅ | |
| pengelola | `POST /pengelola/presensi/final` | ✅ | |
| pengelola | `GET /pengelola/presensi/${id}/keberatan` | ✅ | |
| pengelola | `POST /pengelola/presensi/${id}/keberatan` | ✅ | |
| pengelola | `GET /pengelola/koreksi-presensi` | ✅ | #46 |
| pengelola | `POST /pengelola/koreksi-presensi/:id` | ✅ | #46 |
| pengelola | `GET /pengelola/honor` | ✅ | |
| pengelola | `POST /pengelola/honor/hitung` | ✅ | |
| pengelola | `GET /pengelola/honor/${bulan}/${tutorId}` | ✅ | |
| pengelola | `POST /pengelola/honor/${bulan}/${id}/bayar` | ✅ | multipart, field `proof` |
| pengelola | `GET /pengelola/notifikasi` | ✅ | tambahan backend |
| pengelola | `GET /pengelola/tutor` | ✅ | query `query`, `subject`, `district`, `status` |
| pengelola | `POST /pengelola/tutor` | ✅ | body `TutorInput` |
| pengelola | `GET /pengelola/tutor/:id` | ✅ | |
| pengelola | `PUT /pengelola/tutor/:id` | ✅ | |
| pengelola | `PUT /pengelola/tutor/:id/foto` | ✅ | #52 |
| pengelola | `PATCH /pengelola/tutor/:id/status` | ✅ | `409` bila jadwal aktif |
| pengelola | `GET /pengelola/siswa` | ✅ | query `query`, `subject`, `district`, `status` |
| pengelola | `GET /pengelola/siswa/:id` | ✅ | `lessons` hanya pasangan aktif (#36b) |
| pengelola | `PATCH /pengelola/siswa/:id/status` | ✅ | `409` bila jadwal aktif |
| pengelola | `GET /pengelola/akun` | ✅ | query `peran`, `q` |
| pengelola | `GET /pengelola/akun/siswa` | ✅ | siswa aktif untuk tautan |
| pengelola | `POST /pengelola/akun` | ✅ | body `AccountInput` |
| pengelola | `GET /pengelola/akun/:id` | ✅ | |
| pengelola | `PUT /pengelola/akun/:id` | ✅ | |
| pengelola | `POST /pengelola/akun/:id/reset-password` | ✅ | `{ email, credentialDelivery }`, password tidak dikembalikan |
| pengelola | `PATCH /pengelola/akun/:id/status` | ✅ | |
| pengelola | `PUT /pengelola/akun/:id/siswa` | ✅ | body `{ siswaIds }` |
| pengelola | `GET /pengelola/riwayat-les` | ✅ | query `bulan`, `tutorId`, `siswaId` |
| pengelola | `GET /pengelola/laporan-keuangan` | ✅ | query `bulan` |
| pengelola | `GET /pengelola/tagihan` | ✅ | query `bulan`/`periode`, ada `generatedAt` (#42) |
| pengelola | `GET /pengelola/tagihan/:id` | ✅ | |
| pengelola | `POST /pengelola/tagihan/:id/pembayaran` | ✅ | JSON atau multipart `proof` (#35) |
| pengelola | `GET/POST/PUT/DELETE /pengelola/mata-pelajaran` | ✅ | master mapel + jenjang |
| pengelola | `GET/POST/PUT/DELETE /pengelola/jenis-sesi` | ✅ | master jenis sesi + tarif/honor |
| publik/wali/tutor | `GET /…/mata-pelajaran`, `/…/jenis-sesi` | ✅ | daftar aktif untuk form |
| pengelola | `POST /pengelola/tagihan/terbitkan` | ✅ | #42, idempoten |
| pengelola | `POST /pengelola/laporan-keuangan/unduh` | ✅ | PDF/XLSX nyata |
| pengelola | `GET /pengelola/pengaturan-notifikasi` | ✅ | |
| pengelola | `GET /pengelola/pengaturan-notifikasi/:id` | ✅ | |
| pengelola | `PUT /pengelola/pengaturan-notifikasi/:id` | ✅ | `422` bila variabel tak dikenal |
| pengelola | `GET /pengelola/riwayat-notifikasi` | ✅ | query `status`, `jenis`, `periode` |
| pengelola | `GET /pengelola/riwayat-notifikasi/:id` | ✅ | |
| pengelola | `POST /pengelola/riwayat-notifikasi/:id/kirim-ulang` | ✅ | `409 resend_failed` bila tetap gagal |
| pengelola | `POST /pengelola/riwayat-notifikasi/kirim-ulang` | ✅ | kirim ulang semua gagal |
| pengelola | `POST /pengelola/pengingat/jalankan` | ✅ | jalankan job pengingat (#37b/#53) |

Alias notifikasi: `POST .../notifikasi/:id/read` dan
`POST .../notifikasi/read-all` juga tersedia untuk ketiga peran, tetapi
**deprecated** (temuan #3). Path kanonik tetap `/:id/dibaca` dan
`/dibaca-semua`. `GET /wali/profil`, `POST /wali/tagihan/:id/pembayaran`,
`GET /wali/jadwal/:id`, dan `GET /wali/jadwal/rutin/:id` juga dipertahankan
sebagai alias kanonik ganda; keduanya belum dihapus agar frontend tidak perlu
berubah.

## Pemetaan Tipe

### Wali Murid

| Tipe frontend | Endpoint | Bentuk backend |
| --- | --- | --- |
| `WaliDashboard` | `GET /wali/dashboard` | `{ parent, students, activeStudentId, nextSession, tasks, weekSchedule, history, unreadNotifications }` |
| `WaliStudent` | di dalam `students` | `{ id, name, initials, grade }` |
| `DashboardTask` | di dalam `tasks` | `{ id, icon, title, description, count, to }` |
| `Routine` | `GET /wali/jadwal` → `routines[]` | `{ id, studentId, subject, weekday, startTime, durationMinutes, tutor, location, since, studentName, nextSession, pendingRequest }` |
| `RoutineDetail` | `GET /wali/jadwal/:id` | bentuk `Routine` |
| `WaliSchedule` | `GET /wali/jadwal` | `{ students, activeStudentId, pendingRequests, week, routines, unreadNotifications }` |
| `ChangeRequest` | `POST/GET /wali/pengajuan-jadwal…` | `{ id, routineId, studentId, subject, tutor, durationMinutes, from, to, scope, effectiveDate, reason, initiatedByRole, confirmations: { wali, tutor }, status, submittedAt, reviewedAt?, decisionNote? }` |
| `AttendanceSession` | `GET /wali/presensi`, `/wali/presensi/:id` | `{ id, studentId, studentName, subject, start, end, tutor, tutorAttendance, studentAttendance, topic, notes, attachments, attachment?:{name,size,url?}, status, … }` |
| `AttendanceOverview` | `GET /wali/presensi` | `{ pending, history, multipleStudents, unreadNotifications }` |
| `LessonHistory` | `GET /wali/riwayat-les` | `{ students, studentId, months, month, sessions, summary }` |
| `BillsOverview` | `GET /wali/tagihan` | `{ priority, others, unreadNotifications }` |
| `Bill` / `BillItem` | `GET /wali/tagihan`, `/wali/tagihan/:id` | `{ id, number, studentName, period, dueDate, items:[{subject,sessionType,sessions,unitPrice}], total, paid }` |
| `PaymentResult` | `POST /wali/tagihan/:id/bayar` | `{ payment, bill }` |
| `Payment` | `GET /wali/pembayaran`, `/wali/pembayaran/:trxId` | `{ id, number, billId, billPeriod, studentName?, amount, method, status, createdAt, paidAt, source, provider?, channel?, paymentUrl?, token?, expiresAt?, failureReason?, balanceAfter?, proof? }` |
| `WaliAccount` | `GET /wali/akun` | `{ name, initials, role, email, whatsapp, username, avatarUrl, students, lbbContact, appVersion }` |
| `RegistrationStatus` | `GET /wali/pendaftaran/…` | `{ registration, contact }` |
| `NotificationList` | `GET /wali/notifikasi` | `{ unread, read }` |
| `AppNotification` | di dalam notifikasi | `{ id, kind, title, body, createdAt, read, to }` |

Turunan status wali:

| Nama | Sumber | Nilai |
| --- | --- | --- |
| `RegistrationStage` | `GET /wali/pendaftaran/…` | `menunggu_verifikasi` \| `pencocokan_tutor` \| `selesai` \| `ditolak` |
| `ScheduleProposal` (#45) | `registration.scheduleProposal` | `{ days, startTime, note?, status, proposedAt, decidedAt?, decisionNote? }` |
| `BillStatus` | diturunkan dari `paid`/`total` | `belum_bayar` \| `sebagian` \| `lunas` |
| `PaymentStatus` | `payment.status` | `menunggu` \| `berhasil` \| `kedaluwarsa` \| `gagal` |

### Tutor

| Tipe frontend | Endpoint | Bentuk backend |
| --- | --- | --- |
| `TutorDashboard` | `GET /tutor/dashboard` | `{ tutor, nextSession, tasks, upcoming, recap }` |
| `TutorAccount` | `GET /tutor/akun` | `{ name, initials, role, email, whatsapp, username, avatarUrl, availability, teaching, lbbContact, appVersion }` |
| `TutorAccountInput` | `PUT /tutor/akun` | `{ whatsapp?, email? }` (#48) |
| `TutorAvailabilityInput` | `PUT /tutor/ketersediaan` | `{ days?, availableFrom?, availableUntil?, subjectIds?, levels? }` (#48) |
| `TutorSession` | `/tutor/presensi*`, `/tutor/jadwal/:id` | `{ id, subject, student:{name,parentName,parentSalutation}, start, end, record, tutor?:{name,initials} }` |
| `TutorSessionList` | `GET /tutor/presensi` | `{ toFill, laterToday, filled }` |
| `AttendanceStatusOverview` | `GET /tutor/presensi/status` | `{ months, month, total, disputed, waiting, notCollected, verified }` |
| `AttendanceRecord` | di dalam `record` | `{ held, actualStart, actualEnd, studentPresent, topic, notes, attachment, submittedAt, validation, correction?, clarification?, … }` |
| `AttendanceCorrection` | `record.correction` | `{ id, status, changes, reason, submittedAt, decidedAt?, note? }` (#46) |
| `TutorOfferList` | `GET /tutor/penawaran` | `{ waiting: Offer[], history: Offer[] }` (#41) |
| `TutorHonorList` | `GET /tutor/honor` | `{ month, total, paidAmount, status, sessions, confirmedAt }[]` (#50) |
| `HonorDetail` (tutor) | `GET /tutor/honor/:bulan` | sama dengan pengelola + `confirmation` (#50) |
| `AttendanceInput` | `POST /tutor/presensi/:id` | body `AttendanceDto` |
| `TutorHistory` | `GET /tutor/riwayat` | `{ months, month, students: string[], student, sessions, summary }` |
| `TutorSchedule` | `GET /tutor/jadwal` | `{ week, weeks, days, freeDays }` |
| `TutorScheduleDay` | di dalam `days` | `{ date, sessions }` |
| `TutorScheduleSession` | di dalam `sessions` | `{ id, routineId, subject, start, end, student:{name,grade}, address, shortAddress }` |
| `TutorScheduleDetail` | `GET /tutor/jadwal/:id` | `{ id, routineId, subject, grade, address, shortAddress, student, start, end, record, parent, previous }` |
| `TutorNotification` / `TutorNotificationKind` | `GET /tutor/notifikasi` | bentuk `AppNotification`, `kind` string |

`ValidationStatus`: `belum_divalidasi` | `sudah_divalidasi` | `keberatan`.
`Student.parentSalutation` bernilai `Ibu`/`Bapak` (bukan `Bapak/Ibu`) untuk data valid.

### Pengelola

| Tipe frontend | Endpoint | Bentuk backend |
| --- | --- | --- |
| `PengelolaDashboard` | `GET /pengelola/dashboard` | `{ admin, today, tasks, billing, unreadNotifications }` |
| `PengelolaMenu` | `GET /pengelola/lainnya` | `{ name, initials, role, email, tutors, students, failedNotifications }` |
| `RegistrationList` | `GET /pengelola/pendaftaran` | `{ counts, items }` |
| `PengelolaRegistration` | daftar/detail/pencocokan | `{ id, number, student, parent, needs, submittedAt, status, verifiedAt?, match?, rejection?, declinedTutorIds? }` |
| `MatchingCandidates` | `GET /pengelola/pencocokan/:id` | `{ registration, candidates, fullMatches }` |
| `Candidate` | di dalam `candidates` | `{ tutorId, name, shortName, initials, education, rating, activeStudents, criteria, score, fullMatch }` |
| `Criterion` | di dalam `criteria` | `{ label, met }` |
| `OfferList` | `GET /pengelola/penawaran` | `{ unsent, waiting, history }` |
| `Offer` / `OfferSummary` | `/pengelola/penawaran…` | `{ id, registrationId, student, tutor, subjectIds, subjects, sessionType, schedule, location, distanceKm, message?, sentAt, status, answeredAt?, answeredBy?, decline? }` |
| `OfferDraft` | `GET /pengelola/penawaran/draf/:regId` | `{ registration, tutorName, … }` |
| `ScheduleBoard` | `GET /pengelola/jadwal` | `{ toSchedule, requests, active }` |
| `Pair` | di dalam `active` | `{ id, student, parentName, tutor, subjectIds, subjects, sessionType, sessions, effectiveFrom, offerId? }` |
| `ScheduleDraft` | `GET /pengelola/jadwal/draf/:offerId`, `/:pairId` | `{ pairId?/offerId?, student, parentName, tutor, subjectIds, subjects, sessionType, sessions, effectiveFrom, requested? }` |
| `ScheduleSession` | di dalam `sessions` | `{ subjectId, subject, day, start, end }` |
| `SaveScheduleInput` | `PUT /pengelola/jadwal` | `{ draft, sessions, effectiveFrom }` |
| `ChangeReview` | `GET /pengelola/pengajuan-jadwal/:id` | `{ request, pair?, fromSession, toSession, conflict }` |
| `ChangeRequestForReview` | `request` di dalam `ChangeReview` | `{ …ChangeRequest, studentName, parentName }` |
| Keputusan review | `POST /pengelola/pengajuan-jadwal/:id` | body `{ approved }` |
| `FinalOverview` | `GET /pengelola/presensi` | `{ months, month, total, final, ready, waiting, disputed, notCollected, objections, readyByTutor }` — item `objections` memakai `TutorSession` dan memuat `record.attachment.url` bila tertaut |
| `ObjectionResolution` | `POST /pengelola/presensi/:id/keberatan` | `{ corrected, actualStart?, actualEnd?, note? }` |
| `HonorRecap` | `GET /pengelola/honor` | `{ state, months, month, calculatedAt, total, sessions, paid, unpaid, unpaidHonors, paidHonors, skipped }` |
| `TutorHonor` | di dalam `unpaidHonors` | `{ tutorId, name, shortName, lines, sessions, total, method }` |
| `HonorLine` | di dalam `lines` | `{ rate, amount, subject, sessionType, sessions }` |
| `HonorDetail` | `GET /pengelola/honor/:bulan/:tutorId` | detail honor + sesi + `confirmation` (#50) |
| `HonorPaymentInput` | `POST /pengelola/honor/:bulan/:tutorId/bayar` | multipart `{ method, paidAt, amount, proof? }` |
| `HonorPayment` | hasil pembayaran | `{ amount, method, paidAt, proof?, recordedAt }` |
| `CorrectionRow` | `GET /pengelola/koreksi-presensi` | `{ id, sessionId, tutorId, tutorName, studentName, subject, start, changes, reason, status, submittedAt, current? }` (#46) |
| `StopRequestRow` | `GET /pengelola/pengajuan-berhenti` | `{ id, studentId, studentName, tutorName, pairId, type, effectiveFrom, until?, reason, status, submittedAt }` (#49) |
| `Consultation` | `GET /pengelola/konsultasi` | `{ id, parentName, whatsapp, email?, studentLevel?, subjectIds, subjects, district?, message?, status, note?, accountId?, studentName?, createdAt, updatedAt }` (#44) |
| `Subject` | `/pengelola/mata-pelajaran` | `{ id, name, levels, isActive, sortOrder }` |
| `SessionType` | `/pengelola/jenis-sesi` | `{ id, name, durationMinutes, pricePerSession, tutorHonorPerSession, institutionFee, isActive, sortOrder }` |
| `IssueBillsResult` | `POST /pengelola/tagihan/terbitkan` | `{ month, created, skipped, generatedAt }` (#42) |

`OfferStatus`: `menunggu_konfirmasi` | `diterima` | `ditolak`.
`ChangeRequestStatus`: `ditinjau_pengelola` | `konfirmasi_tutor` | `konfirmasi_wali` | `disetujui` | `ditolak`.
Pengaju otomatis dianggap setuju; hanya pihak lawan yang mengonfirmasi (wali → tutor, tutor → wali).
`RegistrationStatus`: `menunggu_verifikasi` | `terverifikasi` | `ditolak`.

### Pengelola · Data Master, Akun, Rekap, Laporan & Notifikasi

| Tipe frontend | Endpoint | Bentuk backend |
| --- | --- | --- |
| `TutorRow` | `GET /pengelola/tutor` | `{ id, name, subjectIds, subjects, levels, district, status }` |
| `Tutor` | `GET /pengelola/tutor/:id` | `TutorRow` + `phone, email, education, days, from, until, address, pickup, joinedAt, activeStudents, activeSchedules` |
| `TutorInput` | `POST/PUT /pengelola/tutor` | `{ name, phone?, email?, education?, subjectIds, levels, days, from, until, address? }` |
| `StudentRow` | `GET /pengelola/siswa` | `{ id, name, grade, subjects, status, endedAt?, tutorNames }` |
| `Student` | `GET /pengelola/siswa/:id` | `{ id, name, grade, school, address, district, subjects, needs, guardian, lessons, activeSchedules, status, endedAt? }` |
| `AccountList` | `GET /pengelola/akun` | `{ counts: { wali, tutor, pengelola }, items: AccountRow[] }` |
| `AccountRow` | di dalam `items` | `{ id, role, name, email, status, students }` |
| `AccountDetail` | `GET /pengelola/akun/:id` | `Account` + `students: LinkedStudent[]` |
| `Account` | detail | `{ id, role, name, email, username, phone, createdAt, lastLoginAt, status, studentIds }` |
| `LinkedStudent` | `GET /pengelola/akun/siswa`, detail akun | `{ id, name, grade, status }` |
| `AccountInput` | `POST/PUT /pengelola/akun` | `{ role, name, email, username, phone, studentIds }` |
| `LessonRecap` | `GET /pengelola/riwayat-les` | `{ months, month, tutorOptions, studentOptions, held, missed, pairs, byTutor, byStudent, sessions }` |
| `RecapSession` | di dalam `sessions` | `{ id, date, subject, topic, tutorId, tutorName, studentId, studentName, status }` |
| `TutorSummary` | di dalam `byTutor` | `{ id, name, sessions, missed, students }` |
| `StudentSummary` | di dalam `byStudent` | `{ id, name, sessions, missed, tutors }` |
| `FinanceSummary` | `GET /pengelola/laporan-keuangan` | `{ state, months, month, bills, payments, honor, honorPaid, institutionShare }` |
| `StudentBillList` | `GET /pengelola/tagihan` | `{ months, month, total, paid, remaining, unpaid, partial, paidOff }` |
| `StudentBillRow` | di dalam daftar | `{ id, studentName, sessions, dueDate, total, remaining, status }` |
| `StudentBill` | `GET /pengelola/tagihan/:id` | `{ id, number, studentName, guardianName, period, dueDate, items, payments }` |
| `BillPayment` | di dalam `payments` | `{ id, number?, amount, method, status, createdAt, paidAt, source?, provider?, channel?, paymentUrl?, expiresAt?, balanceAfter?, proof?, manual? }` — `createdAt` = tanggal bayar (#35), `number`/`source`/`balanceAfter` #54 |
| `ManualPaymentInput` | `POST /pengelola/tagihan/:id/pembayaran` | `{ amount, paidAt, method, proof? }`; `proof` boleh berkas multipart, `proofFileId`, atau objek `{ name, size }` lama |
| `ReportInput` / `ReportFile` | `POST /pengelola/laporan-keuangan/unduh` | `{ month, type, format }` → `{ name, size, url }` |
| `NotificationSetting` | `GET/PUT /pengelola/pengaturan-notifikasi` | `{ id, group, title, screenTitle, recipient, trigger, activeNote, enabled, channel, timing, template, variables, sample, previewNote }` |
| `SettingInput` | `PUT /pengelola/pengaturan-notifikasi/:id` | `{ enabled?, channel?, timing?, template? }` |
| `LogList` | `GET /pengelola/riwayat-notifikasi` | `{ failed, sent }` |
| `NotificationLog` | list/detail | `{ id, kind, channel, recipients, sentAt, status, message, attempts, lastAttemptAt, reason?, reasonShort?, permanent?, resentAt? }` |
| `Recipient` | di dalam `recipients` | `{ name, role, contact, accountId? }` |
| Kirim ulang semua | `POST /pengelola/riwayat-notifikasi/kirim-ulang` | `{ sent: string[], stillFailed: number }` |

Status sesi rekap: `belum_dikumpulkan` | `belum_divalidasi` |
`sudah_divalidasi` | `keberatan` | `tidak_terlaksana`.
Status akun: `aktif` | `nonaktif`. Status log: `terkirim` | `gagal`.

## Perbedaan & Keputusan

1. **Path alias.** Dua path frontend berbeda dari penamaan internal backend;
   backend menyediakan keduanya agar tidak ada perubahan di frontend:
   - `GET /wali/jadwal/:id` ↔ `GET /wali/jadwal/rutin/:id`
   - `POST /wali/tagihan/:id/bayar` ↔ `POST /wali/tagihan/:id/pembayaran`
2. **Bentuk pembayaran.** Frontend memanggil `createPayment(id, nominal)` dengan
   body `{ nominal }` dan mengharapkan `PaymentResult = { payment, bill }`.
   Backend mengikuti bentuk itu. Pada mode `mock` (default), respons tetap
   sinkron: `berhasil`, atau `kedaluwarsa` bila `simulateFailure: true`. Pada
   mode `midtrans`, `payment.status` menjadi `menunggu` dan frontend perlu
   membuka `paymentUrl`/`token` lalu mem-poll `GET /wali/pembayaran/:trxId`
   sampai final. `bill.paid` tidak berubah saat transaksi masih `menunggu`.
   Bila backend mengisi `PAYMENT_FINISH_URL`, Midtrans mengembalikan browser
   ke halaman itu dengan query `order_id`, `status_code`, dan
   `transaction_status`; halaman frontend tetap wajib mem-poll status dan
   tidak boleh menganggap redirect sebagai bukti lunas.
3. **Metode pembayaran.** Mode `mock` memilih `QRIS` untuk pelunasan dan
   `Virtual Account BCA` untuk pembayaran sebagian, sama seperti mock frontend.
   Mode `midtrans` memakai Snap; `method`/`channel` mengikuti kanal yang benar-
   benar dipakai wali (`qris`, `bca_va`, `gopay`, …). Tipe `GoPay` tetap
   didukung pada level data.
4. **Notifikasi.** Backend menyimpan `kind` sebagai string sehingga dapat
   memuat seluruh nilai yang dipakai tiap layar: wali (`validasi`, `tagihan`,
   `pembayaran`, `les`, `jadwal`), tutor (`presensi`, `keberatan`, `pengingat`,
   `rekap`, `honor`, `penawaran`, `jadwal`), dan pengelola (`pendaftaran`,
   `perubahan-jadwal`, `notifikasi-gagal`, `keberatan`, `penawaran`,
   `pembayaran`, plus ringkasan harian #53 `tagihan`, `presensi`, `ulasan`,
   `les`, `honor`, `konsultasi`). Frontend memakai ikon lonceng untuk `kind`
   yang belum punya ikon khusus.
5. **Registrasi.** Frontend memakai `PendaftaranResult` ringkas setelah submit;
   backend mengembalikan `{ id, registrationNumber, submittedAt, studentName }`.
6. **`?hasil=gagal`.** Frontend menambahkan parameter ini saat development untuk
   mensimulasikan kegagalan. Backend tidak membaca query tersebut; gunakan
   `simulateFailure: true` pada body pembayaran. Untuk menguji transaksi
   `menunggu` dan webhook di mode mock, gunakan `simulatePending: true`
   (khusus mock; diabaikan pada mode Midtrans).
7. **Data mock vs nyata.** Beberapa layar frontend masih memakai data contoh
   (mis. `PengelolaMenu.failedNotifications`). Backend menghitung nilai nyata
   dari database dan mengembalikan tipe yang sama.
8. **Data master tanpa hapus.** Tutor/siswa hanya bisa dinonaktifkan. Penonaktifan
   mengembalikan `409 active_schedule` (dengan `details.schedules`) selama masih
   ada jadwal les aktif. Endpoint `GET` mendukung filter `query`, `subject`,
   `district`, dan `status`.
9. **Akun & password.** Membuat akun/tutor dan reset password memakai password
   sementara **acak per akun** (temuan #36) yang dikirim lewat email (SMTP) atau
   WhatsApp, dan `mustChangePassword` menjadi `true` sampai diganti lewat
   `POST /auth/ganti-password`. Password tidak pernah dikembalikan; respons
   membuat akun/reset memuat `credentialDelivery`. Email/username duplikat →
   `409 duplicate_field`.
10. **Laporan.** `POST /pengelola/laporan-keuangan/unduh` menghasilkan PDF
    (`pdfkit`) atau XLSX (`exceljs`) sungguhan, disimpan lewat `StorageService`,
    lalu mengembalikan `{ name, size, url }`.
11. **Pengaturan notifikasi.** Template divalidasi terhadap daftar `variables`
    milik pengaturan; variabel tak dikenal → `422 VALIDATION_ERROR` dengan
    `details.variables`.
12. **Riwayat notifikasi.** Setiap kejadian penting menulis `NotificationLog`
    (pendaftaran, verifikasi, penawaran, keberatan, finalisasi presensi, rekap
    honor). Log gagal dapat dikirim ulang; log `permanent` tetap gagal sampai
    kontak penerima diperbarui.
13. **Rate limit.** Throttler bernama `auth` (20 req/15 menit) hanya berlaku di
    `POST /auth/login`; route lain mengikuti `default` (`THROTTLE_LIMIT`).
14. **Pendaftaran berjalan.** `GET /wali/pendaftaran` mengembalikan semua
    pendaftaran milik wali yang belum menjadi pasangan les (`menunggu_verifikasi`
    atau `pencocokan_tutor`), terbaru dulu. Frontend hanya perlu mengganti
    `queryFn`; bentuk item sama dengan `GET /wali/pendaftaran/terbaru`.
15. **Pencocokan ulang.** `POST /pengelola/pencocokan/:id` boleh mengganti tutor
    selama belum ada penawaran aktif; `DELETE /pengelola/pencocokan/:id`
    melepas tutor terpilih dan memasukkannya ke `declinedTutorIds`.
16. **Tinjau pengajuan jadwal.** `GET|POST /pengelola/pengajuan-jadwal/:id`
    memakai pemeriksaan bentrok yang sama dengan `PUT /pengelola/jadwal`,
    termasuk lintas pasangan (tutor/siswa yang sama).
17. **Kode error.** `error.code` memakai `UPPER_CASE` untuk error umum
    (`VALIDATION_ERROR`, `NOT_FOUND`, `FORBIDDEN`, …) dan `snake_case` untuk
    kode yang dibaca frontend by name (`active_schedule`, `schedule_conflict`,
    …). Frontend memetakan error umum dari status HTTP, jadi konvensi ini aman.
18. **Bentuk `details`.** Setiap kode error punya bentuk `details` tetap dan
    didokumentasikan di `docs/API.md` (bagian "Bentuk `details` per kode"):
    validasi `[{ field, message }]`, konflik objek (`{ conflict }`,
    `{ offerId }`, `{ requestId }`, `{ variables }`, `{ field }`, `{ schedules }`).
19. **Pesan validasi.** Pesan `details[].message` berbahasa Indonesia dan memakai
    label field yang mudah dibaca; `field` tetap nama field DTO (nested:
    `timing.kind`) agar `applyFieldErrors` frontend tetap cocok.
20. **Nomor urut.** Nomor pendaftaran (`REG-<tahun>-<urut>`) dan nomor transaksi
    (`TRX-<YYYYMMDD>-<urut>`) memakai nomor berikutnya yang belum dipakai, bukan
    `count()`, dengan `P2002` retry; `PaymentTransaction.externalId` unik.
21. **Status presensi.** `setujui`/`keberatan` hanya saat `belum_divalidasi`,
    `ulasan` hanya saat `sudah_divalidasi` dan belum pernah diulas; selain itu
    `409 already_processed`. Sesi milik wali lain → `404` (bukan `403`).
22. **Perbaiki pendaftaran.** `PUT /pengelola/pendaftaran/:id` hanya saat
    `menunggu_verifikasi`; field opsional, `grade` menerima `"6 SD"`.
23. **Jadwal tutor.** `routineId` di item `GET /tutor/jadwal` dan detail
    `GET /tutor/jadwal/:id` adalah ID sesi rutin (`PairSession`), bukan ID
    pasangan. `POST /tutor/pengajuan-jadwal` menerima `sessionId` baru maupun
    `routineId` lama, menghitung `effectiveDate` dari sesi asal, dan menolak
    pengajuan ganda `409 already_processed` + `details.requestId`.
24. **Dashboard.** `routineId` tersedia di `nextSession`/`weekSchedule` (wali) dan
    `nextSession` (tutor); sesi yang sudah jadi `nextSession` tidak diulang;
    tugas membawa `actionLabel`/`highlight`/`urgent`/`primary`. Dashboard
    pengelola hanya menghitung pasangan aktif dan sesi tidak dibatalkan.
25. **Pengaturan notifikasi.** `timing` divalidasi per `kind` (`hoursBefore` 1–72
    untuk `sebelum_sesi`; `daysAfter`/`time`/`maxRepeat` untuk `setelah_sesi`).
    Kirim ulang semua menyaring periode dari `resentAt ?? sentAt`; `status` tidak
    lagi diterima di `ResendAllDto`. Email dikirim nyata lewat SMTP; WhatsApp
    tetap `simulated` (temuan #39 baru).
26. **Tutor baru.** `email` wajib pada `POST/PUT /pengelola/tutor` karena
    password sementara dikirim ke email.
27. **Pembayaran honor.** `HonorPayment` menjadi riwayat (banyak baris per
    honor, temuan #34). `amount` pada `POST /pengelola/honor/:bulan/:tutorId/bayar`
    tetap **kumulatif** seperti yang dikirim frontend sekarang; backend menyimpan
    selisihnya sebagai cicilan baru. `payment` tetap berbentuk lama (kumulatif)
    dan `payments[]` berisi riwayatnya, jadi frontend bisa pindah tanpa
    perubahan mendadak. Bukti kini menyertakan `url`.
28. **Keberatan ditinjau ulang (#32b).** Kode `already_filled` sengaja
    dipertahankan karena frontend memakainya untuk menampilkan "Keberatan sudah
    ditinjau". `GET /pengelola/presensi/:id/keberatan` membalas `404` bila sesi
    tidak berstatus `keberatan`.
29. **Notifikasi `kind`.** Nilai `kind` selalu salah satu daftar peran penerima
    (wali, tutor, pengelola); jenis di luar itu tampil dengan ikon lonceng.
    Seed sudah disesuaikan.
30. **Alias & deprecation (#2, #3).** Endpoint ganda tidak dihapus agar frontend
    tetap berjalan; yang non-kanonik ditandai *deprecated* di `docs/API.md`.
    Path yang dipakai frontend (`notifikasi/:id/dibaca`, `/dibaca-semua`,
    `/wali/tagihan/:id/bayar`, `/wali/jadwal/:id`) tetap kanonik/didukung.
31. **Akun nonaktif (#7).** `JwtStrategy` membalas `403 account_inactive` (bukan
    `FORBIDDEN`) sehingga frontend dapat logout dan menampilkan banner per akun.
    Pencabutan token saat logout (#9) tidak diterapkan; token berlaku sampai
    `JWT_EXPIRES_IN`.
32. **Konfigurasi lokal (#10–#12).** `docker-compose.yml` memakai
    `POSTGRES_PORT`/`REDIS_PORT` dari `.env`; `.env.example` mengizinkan origin
    `5173,5174`; konfigurasi Prisma pindah ke `prisma.config.ts` (siap Prisma 7,
    memuat `.env` sendiri).
33. **Pendaftaran tak dikenal (#15).** `GET /wali/pendaftaran/:id` membalas `404
    NOT_FOUND` bila id diberikan tetapi bukan milik wali; tanpa id
    (`/terbaru`) tetap `200` dengan `registration: null`.
34. **Urutan pendaftaran (#16).** `submittedAt desc` untuk
    `menunggu_verifikasi`, `verifiedAt desc` untuk `terverifikasi`,
    `rejectedAt desc` untuk `ditolak`.
35. **Sapaan wali (#17).** Urutan sumber: `PUT` dengan `parentSalutation` →
    `Student.salutation` → `Registration.parentSalutation` terakhir →
    `guessSalutation(parentName)`. Hasil tebakan disimpan ke `Student.salutation`
    agar konsisten di semua layar; mengubah `parentName` tidak menimpa sapaan
    yang sudah ada.
36. **Detail jadwal wali (#24).** `pendingRequest.tutor` selalu terisi
    (`{ name, shortName }`) dengan menyertakan relasi tutor.
37. **Bulan presensi tutor (#26).** `months` dibatasi sampai bulan berjalan;
    `GET /tutor/riwayat` memakai `students: string[]` dan filter `siswa=<nama>`.
38. **Berkas dokumentasi (#27).** `AttendanceDto.attachment` menerima `url` atau
    `id` hasil `POST /tutor/dokumentasi`; backend menyimpan `attachmentId` dan
    serializer mengembalikan `attachment.url`.
39. **Sesi batal (#30).** `cancelReason` selalu ada bila `held === false`
    (fallback `"Tidak terlaksana"`).
40. **Bukti bayar tagihan (#35).** `POST /pengelola/tagihan/:id/pembayaran`
    menerima multipart `proof`, `proofFileId`, atau bentuk JSON lama. Nominal
    tidak valid → `400 BAD_REQUEST` + `details.remaining` (dulu `422`).
    `BillPayment.createdAt` diisi `paidAt` agar tanggal pembayaran tampil benar;
    `paidAt` juga dikirim.
41. **Jadwal aktif siswa (#36b).** `GET /pengelola/siswa/:id` hanya memuat
    `lessons` dari pasangan `aktif` dan menambahkan `activeSchedules`.
42. **Tandai dibaca (#38).** ID notifikasi yang tidak ada / bukan milik pengguna
    → `404 NOT_FOUND` (dulu `200 { ok: true }`).
43. **Pengingat otomatis (#37b).** `RemindersService` berjalan tiap 10 menit
    (dan sekali saat start) memakai `@nestjs/schedule`. Job membuat
    `pengingat` (jadwal H-`hoursBefore`), `presensi` (belum diisi setelah
    `daysAfter` hari), rekap `validasi` harian untuk wali, dan
    `notifikasi-gagal` harian untuk pengelola. Semua mengikuti
    `NotificationSetting`; notifikasi yang sama tidak dibuat berulang untuk
    sesi yang sama. `REMINDERS_ENABLED=false` mematikan seluruh job.
    `POST /pengelola/pengingat/jalankan` memicu job secara manual dan
    mengembalikan jumlah notifikasi yang dibuat plus `disabled[]`.
44. **Detail sesi wali tanpa presensi (#29).** `GET /wali/presensi/:id`
    membalas `404 NOT_FOUND` selama tutor belum mengisi presensi (dulu `200`
    dengan default "Hadir"), sehingga tombol "Setujui Kehadiran" tidak muncul
    untuk sesi yang belum bisa divalidasi. Sesi milik wali lain juga `404`.
45. **Kredensial nyata (#36 baru).** `CredentialsService` membuat password
    sementara acak (tanpa karakter mirip `0/O`, `1/l/I`), menyetel
    `mustChangePassword`, dan mengirimnya lewat `NotificationsService`
    (`kind: "kredensial-akun"`). Respons membuat akun/tutor/reset memuat
    `credentialDelivery { channel, to, status, reason?, logId? }`. Ditambah
    `POST /auth/ganti-password` dan `POST /auth/lupa-password` (selalu `204`).
    `TEMP_PASSWORD` dihapus; diganti `TEMPORARY_PASSWORD_LENGTH`.
46. **Email nyata (#39 baru).** `MailerService` memakai `nodemailer` dengan
    `SMTP_*`; tanpa konfigurasi ia memakai transport simulasi dan log ditandai
    `simulated: true`. `deliverLog` mengembalikan status sebenarnya sehingga
    kirim ulang tidak pernah "sukses palsu"; kegagalan → `409 resend_failed`.
47. **Penawaran dijawab tutor (#41).** Logika terima/tolak dipindah ke
    `OffersService` dan dipakai pengelola maupun tutor, sehingga efeknya
    identik (status pendaftaran, `declinedTutorIds`, notifikasi wali) dan
    `answeredBy` mencatat `tutor`/`pengelola`. Tutor menerima tugas
    `penawaran` di dashboard; daftar berupa `{ waiting, history }`.
48. **Tarif & penerbitan tagihan (#42).** Master `SessionType` menyimpan tarif per
    jenjang (`Tariff`), menerbitkan tagihan dari sesi terjadwal yang tidak batal,
    idempoten per siswa + periode, dan berjalan otomatis tanggal 1 pukul 02.00.
    `GET /pengelola/tagihan` menerima `?periode=` sebagai alias `?bulan=` dan
    mengirim `generatedAt`. Tidak ada tagihan baru → `409 already_generated`.
49. **Konsultasi calon wali (#44).** `POST /publik/konsultasi` (throttled
    5/15 menit) menyimpan `Consultation` dan memberi notifikasi
    `kind: "pendaftaran"`. Pengelola mengubah status dan dapat membuat akun wali
    langsung dari konsultasi; kredensial dikirim seperti #36.
50. **Usulan jadwal saat tidak ada tutor cocok (#45).** Pengelola mengusulkan
    hari/jam (`scheduleProposal`), wali menerima/menolak. Usulan yang menunggu
    menghalangi usulan baru (`409 proposal_pending`); pendaftaran yang sudah
    punya pasangan tidak bisa diusulkan (`409 already_processed`).
51. **Koreksi presensi tutor (#46).** Tutor mengajukan `changes` sebelum
    presensi final; pengelola memutuskan `setujui`/`ditolak`. Persetujuan
    menerapkan perubahan dan mengembalikan validasi ke `belum_divalidasi`
    (wali memvalidasi ulang). Koreksi `menunggu` ganda → `409 correction_pending`.
52. **Klarifikasi keberatan (#47).** Tutor dapat mengirim klarifikasi saat
    sesi berstatus `keberatan`; klarifikasi hanya sekali (`409 already_filled`),
    disimpan di presensi dan memicu notifikasi pengelola.
53. **Ubah akun & ketersediaan (#48).** `PUT /wali/akun`, `PUT /tutor/akun`,
    dan `PUT /tutor/ketersediaan`; email duplikat → `409 duplicate_field`
    (`details.field = "email"`). Ketersediaan yang bertabrakan dengan jadwal
    aktif ditolak `409 active_schedule` dengan `details.schedules` (daftar
    jadwal), bukan angka.
54. **Pengajuan berhenti/cuti (#49).** Wali mengajukan dari jadwal rutin;
    pengelola memutuskan. Setuju `berhenti` menyelesaikan pasangan dan
    membatalkan sesi sejak `effectiveFrom`; setuju `cuti` hanya membatalkan
    sesi dalam rentang. Pengajuan `menunggu` ganda → `409 request_pending`
    dengan `details.requestId`.
55. **Honor untuk tutor (#50).** `HonorService` dipakai bersama pengelola dan
    tutor sehingga bentuk `HonorDetail` identik (tanpa data tutor lain). Tutor
    dapat mengonfirmasi diterima atau melaporkan selisih (wajib `note` bila
    `received: false`); belum ada pembayaran → `409 not_paid`. Konfirmasi
    muncul sebagai `confirmation` di rekap pengelola.
56. **Realtime SSE (#51).** `GET /events` (EventSource tidak dipakai frontend;
    gunakan `fetch` + `Authorization`) mengirim `notification` dan
    `invalidate`, dengan `: ping` tiap `SSE_PING_INTERVAL` detik. Multi-instance
    memakai Redis pub/sub; tanpa Redis pengiriman tetap berjalan satu proses.
57. **Foto profil (#52).** `PUT /auth/me/foto` dan `PUT /pengelola/tutor/:id/foto`
    menerima JPG/PNG/WEBP ≤ 2 MB, menyimpan lewat `StorageService`, dan
    menghapus berkas lama. `avatarUrl` ikut di serializer tutor, wali, siswa,
    penawaran, pasangan, dan dashboard. Tanpa `sharp`, tidak ada crop 256×256
    (frontend memakai `object-fit: cover`).
58. **Ringkasan harian & notifikasi pengelola (#53).** Job pengingat membuat
    satu notifikasi per kondisi (tagihan lewat tempo, presensi siap final,
    presensi telat, penawaran menggantung, pendaftaran basi), maksimal sekali
    per hari per judul (`alreadySentToday`). Pembayaran berhasil dan ulasan
    `rating ≤ 2` juga memberi notifikasi `pembayaran`/`ulasan` ke pengelola.
59. **Pembayaran & kuitansi (#54).** `serializePayment` menambah `number`,
    `studentName`, `paidAt`, `source` (`aplikasi`/`pengelola`), `balanceAfter`,
    dan `proof`; pembayaran manual pengelola bernomor `TRX-YYYYMMDD-NNNN`.
    Daftar pembayaran wali menyertakan `bill.payments`; kuitansi tersedia di
    `GET /wali/pembayaran/:trxId/kuitansi` (PDF lewat `pdfkit`).
60. **Payment gateway.** `PaymentTransaction` mendapat `provider`,
    `providerRef`, `channel`, `paymentUrl`, `snapToken`, `expiresAt`, dan
    `failureReason`; status baru `menunggu`. `PAYMENT_PROVIDER` memilih
    `mock` (perilaku lama, default lokal/CI) atau `midtrans` (Snap + webhook).
    `Bill.paid` hanya berubah saat `berhasil`. Webhook Midtrans memverifikasi
    `signature_key` SHA-512 dan idempotent; satu tagihan hanya boleh punya satu
    transaksi `menunggu`. Field gateway pada `Payment` semuanya opsional,
    sehingga tipe frontend lama tetap valid.

## Ringkasan Parity

- Seluruh path pada komentar `TODO(backend)` frontend tersedia (lihat tabel),
  termasuk enam area pengelola baru: Data Master, Manajemen Akun, Rekap & Riwayat
  Les, Laporan Keuangan, Pengaturan Notifikasi, dan Riwayat Notifikasi.
- Nama field respons mengikuti serializer yang memetakan model database ke tipe
  frontend (`src/modules/shared/serializers.ts`).
- Status memakai string huruf kecil Bahasa Indonesia agar cocok dengan
  `StatusOf<...>` di frontend.
- Tidak ada pembungkus `data`; error memakai `{ error: { code, message } }`.

## Lampiran · Status 40 Temuan

Ringkasan tindak lanjut laporan integrasi frontend. Nomor mengikuti
`Pintara-Frontend/.docs/api-docs.md` §3–§4.

| # | Status | Ringkasan |
| --- | --- | --- |
| 1 | selesai | `GET /wali/pendaftaran` (daftar pendaftaran berjalan) |
| 2 | alias | `GET /wali/profil` dipertahankan, ditandai deprecated |
| 3 | alias | Path ganda dipertahankan, yang non-kanonik deprecated |
| 4 | sengaja | `UPPER_CASE` + `snake_case` dipertahankan (frontend memetakan dari status) |
| 5 | selesai | `details` didokumentasikan per kode |
| 6 | selesai | Pesan validasi bahasa Indonesia, `field` tetap nama DTO |
| 7 | selesai | `403 account_inactive` dari `JwtStrategy` |
| 8 | selesai | `email` wajib saat membuat/mengubah tutor |
| 9 | sengaja | Pencabutan token tidak diterapkan (didokumentasikan) |
| 10 | selesai | `POSTGRES_PORT`/`REDIS_PORT` di `docker-compose.yml` |
| 11 | selesai | `CORS_ORIGIN` default `5173,5174` |
| 12 | selesai | `prisma.config.ts` (siap Prisma 7) |
| 13 | selesai | Throttler `auth` hanya untuk `POST /auth/login` |
| 14 | selesai | Nomor pendaftaran berurutan + retry `P2002` |
| 15 | selesai | `GET /wali/pendaftaran/:id` tak dikenal → `404` |
| 16 | selesai | Urut `verifiedAt`/`rejectedAt` desc |
| 17 | selesai | Sapaan dari data tersimpan, bukan tebakan nama |
| 18 | selesai | `PUT /pengelola/pendaftaran/:id` sebelum verifikasi |
| 19 | selesai | Skor kandidat menandai slot yang sudah terisi |
| 20 | selesai | `DELETE /pengelola/pencocokan/:id` + `declinedTutorIds` |
| 21 | selesai | Penawaran ganda ditolak `409 already_sent` |
| 22 | selesai | Tinjau pengajuan memeriksa bentrok lintas pasangan |
| 23 | selesai | Detail sesi tutor: `routineId`, kelas, alamat |
| 24 | selesai | `pendingRequest.tutor` terisi |
| 25 | selesai | `routineId` = `PairSession`; `sessionId`/`routineId` diterima |
| 26 | selesai | `months` ≤ bulan berjalan; `students: string[]` |
| 27 | selesai | Berkas dokumentasi tertaut (`attachmentId` + `url`) |
| 28 | selesai | Aksi wali memeriksa status presensi |
| 29 | selesai | Detail sesi tanpa presensi → `404` |
| 30 | selesai | `cancelReason` selalu ada saat `held = false` |
| 31 | selesai | Item keberatan membawa nama tutor |
| 32 | selesai | (a) `404`; (b) `already_filled` dipertahankan; (c) tinjauan lama dikosongkan |
| 33 | selesai | `TRX-YYYYMMDD-NNNN` + `externalId @unique` |
| 34 | selesai | `HonorPayment` append-only, `payments[]` + `paidAmount` |
| 35 | selesai | Bukti multipart, nominal invalid `400`, `createdAt` = `paidAt` |
| 36 | selesai | (b) `lessons` pasangan aktif + `activeSchedules`; (a) password sementara acak dikirim via SMTP/WhatsApp (#36 baru) |
| 37 | selesai | (a) `kind` sesuai peran; (b) job pengingat otomatis; (c) didokumentasikan |
| 38 | selesai | Tandai dibaca ID asing → `404` |
| 39 | selesai | (a) `timing` divalidasi; (c) periode `resentAt ?? sentAt`; (b) email nyata via SMTP, WhatsApp `simulated` |
| 40 | selesai | `routineId`, sesi tidak dobel, atribut tugas, dashboard pasangan aktif |

**Perubahan kontrak yang perlu diketahui frontend** (semua aditif kecuali yang
disebut): #1 butuh ganti `queryFn`, #15 dan #29 kini `404` (FE sudah
menanganinya), #35 nominal invalid `400` (bukan `422`) dan `createdAt` =
tanggal bayar, #38 `404` saat menandai notifikasi asing.

## Lampiran · Status 15 Temuan Baru

Tindak lanjut laporan integrasi versi terbaru
(`Pintara-Frontend/.docs/api-docs.md`). Nomor di kolom pertama mengikuti nomor
temuan pada laporan tersebut.

| # | Status | Ringkasan |
| --- | --- | --- |
| 36 | selesai | Password sementara **acak per akun** dan benar-benar dikirim (SMTP/WhatsApp). `mustChangePassword` + `POST /auth/ganti-password` + `POST /auth/lupa-password`; respons membuat akun/reset memuat `credentialDelivery`. |
| 39 | selesai | Email dikirim nyata lewat `nodemailer`/SMTP; WhatsApp tetap `simulated`. Kirim ulang memakai hasil penyedia, gagal → `409 resend_failed`. |
| 41 | selesai | Tutor menjawab penawaran: `GET /tutor/penawaran`, `GET /tutor/penawaran/:id`, `POST …/terima`, `POST …/tolak`. Efek identik dengan pengelola + `answeredBy` (`tutor`/`pengelola`). |
| 42 | selesai | Master jenis sesi + tarif/honor, snapshot tarif pada sesi, terbitkan tagihan `POST /pengelola/tagihan/terbitkan` (idempoten), `generatedAt` + alias `?periode=`, job bulanan tanggal 1. |
| 44 | selesai | Konsultasi calon wali: `POST /publik/konsultasi` (throttled), `GET/PATCH /pengelola/konsultasi`, `POST /pengelola/konsultasi/:id/akun`. |
| 45 | selesai | Usulan jadwal saat tak ada tutor cocok: `POST /pengelola/pendaftaran/:id/usulan-jadwal` + jawaban wali `…/usulan-jadwal/terima|tolak`; `scheduleProposal` di kedua peran. |
| 46 | selesai | Koreksi presensi oleh tutor `POST /tutor/presensi/:id/koreksi`; keputusan `GET/POST /pengelola/koreksi-presensi`. `record.correction` di serializer. |
| 47 | selesai | Klarifikasi tutor atas keberatan `POST /tutor/presensi/:id/klarifikasi` + notifikasi pengelola. `record.clarification`. |
| 48 | selesai | `PUT /wali/akun`, `PUT /tutor/akun`, `PUT /tutor/ketersediaan`; email duplikat `409 duplicate_field`, ketersediaan bentrok `409 active_schedule` + `details.schedules`. |
| 49 | selesai | Pengajuan berhenti/cuti: `POST /wali/jadwal/:routineId/berhenti`, `GET /pengelola/pengajuan-berhenti`, `POST …/:id`. Duplikat → `409 request_pending` + `details.requestId`. |
| 50 | selesai | Honor tutor: `GET /tutor/honor`, `GET /tutor/honor/:bulan`, `POST …/konfirmasi`. Bentuk `HonorDetail` sama dengan pengelola; `409 not_paid`; `confirmation` di rekap pengelola. |
| 51 | selesai | `GET /events` (SSE) mengirim `notification` dan `invalidate`, `: ping` berkala, Redis pub/sub opsional untuk multi-instance. |
| 52 | selesai | Foto profil: `PUT/DELETE /auth/me/foto`, `PUT /pengelola/tutor/:id/foto`; `avatarUrl` di semua serializer orang. Tanpa `sharp`, tanpa crop (FE `object-fit`). |
| 53 | selesai | Ringkasan harian pengelola (tagihan lewat tempo, presensi siap final, presensi telat, penawaran menggantung, pendaftaran basi) sekali per hari; notifikasi `pembayaran` & `ulasan` rating ≤ 2. |
| 54 | selesai | `Payment` menambah `number`, `studentName`, `paidAt`, `source`, `balanceAfter`, `proof`; `bill.payments` di daftar wali; kuitansi `GET /wali/pembayaran/:trxId/kuitansi`. |

**Perubahan kontrak yang perlu diketahui frontend (baru):**

- #41 menambah empat endpoint tutor penawaran; `Offer` kini punya `answeredBy`
  (opsional) dan `TutorOfferList = { waiting, history }`.
- #54 menambah field opsional pada `Payment` (semua nama field sudah dipakai
  tipe frontend) dan endpoint kuitansi.
- Payment gateway menambah `PaymentStatus = "menunggu"` dan field opsional
  `provider`, `channel`, `paymentUrl`, `token`, `expiresAt`, `failureReason`.
  Pada mode `mock` (default) alur lama tetap sinkron; frontend hanya perlu
  menangani `menunggu` bila `PAYMENT_PROVIDER=midtrans`.
- #51 butuh koneksi `fetch` ke `GET /events` dengan header `Authorization`.
- #36: respons buat akun/reset kini memuat `credentialDelivery`; login/me
  memuat `mustChangePassword`.
- #52: `avatarUrl` muncul di lebih banyak objek (tutor, wali, siswa).
- Jenis notifikasi baru yang mungkin diterima pengelola: `tagihan`, `presensi`,
  `ulasan`, `les`, `honor`, `konsultasi` (frontend sudah punya fallback ikon).
