#!/usr/bin/env node
/**
 * Generator collection Bruno PINTARA.
 *
 * Jalankan dari root repo:
 *   node bruno/generate-collection.mjs
 *
 * Semua file .bru di bruno/pintara-api dihasilkan dari manifest di bawah ini.
 * Jangan mengedit .bru secara manual untuk perubahan besar; ubah manifest lalu
 * jalankan ulang generator.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'pintara-api');
const requests = [];

const json = (value) =>
  JSON.stringify(value, null, 2).replace(/"@@RAW:(.*?)@@"/g, '$1');
const ok = (status = 200) =>
  `test("status ${status}", function () {\n  expect(res.getStatus()).to.equal(${status});\n});`;
const allow = (...codes) =>
  `test("status sesuai (${codes.join(' / ')})", function () {\n  expect([${codes.join(', ')}]).to.include(res.getStatus());\n});`;
const arrayBody = () =>
  `test("respons berupa array", function () {\n  expect(res.getBody()).to.be.an("array");\n});`;
const objectBody = (keys = []) =>
  `test("respons berupa objek", function () {\n  expect(res.getBody()).to.be.an("object");\n});` +
  (keys.length
    ? `\ntest("memuat field utama", function () {\n  [${keys
        .map((k) => JSON.stringify(k))
        .join(', ')}].forEach((key) => expect(res.getBody()).to.have.property(key));\n});`
    : '');

function r(folder, seq, name, opts = {}) {
  requests.push({
    folder,
    seq,
    name,
    method: opts.method || 'get',
    path: opts.path || '/',
    auth: opts.auth ?? null,
    query: opts.query || null,
    body: opts.body ?? null,
    multipart: opts.multipart || null,
    pre: opts.pre || null,
    script: opts.script || null,
    tests: opts.tests !== undefined ? opts.tests : ok(opts.status ?? 200),
    docs: opts.docs || '',
    tags: opts.tags || [],
    settings: opts.settings || null,
  });
}

const bearer = (role) => ({ Authorization: `Bearer {{${role}Token}}` });
const tokenOf = { wali: bearer('wali'), tutor: bearer('tutor'), pengelola: bearer('pengelola') };

/* ------------------------------------------------------------------------- */
/* 00 Bootstrap                                                              */
/* ------------------------------------------------------------------------- */
const BOOT = '00 Bootstrap';

r(BOOT, 1, '01 Login Wali', {
  method: 'post',
  path: '/auth/login',
  body: { identifier: 'sari.wulandari', password: 'pintara123' },
  docs: 'Menyimpan `waliToken` dan `waliUserId`. Akun seed: sari.wulandari / pintara123.',
  script: `const b = res.getBody();
if (res.getStatus() !== 200) throw new Error("Login wali gagal: " + JSON.stringify(b));
bru.setVar("waliToken", b.token);
bru.setVar("waliUserId", b.id);
bru.setVar("waliName", b.name);`,
  tests: ok(200) + `\ntest("token tersimpan", function () {\n  expect(bru.getVar("waliToken")).to.be.a("string").and.not.empty;\n});`,
});

r(BOOT, 2, '02 Login Tutor', {
  method: 'post',
  path: '/auth/login',
  body: { identifier: 'budi.santoso', password: 'pintara123' },
  docs: 'Menyimpan `tutorToken` dan `tutorUserId`. Akun seed: budi.santoso / pintara123.',
  script: `const b = res.getBody();
if (res.getStatus() !== 200) throw new Error("Login tutor gagal: " + JSON.stringify(b));
bru.setVar("tutorToken", b.token);
bru.setVar("tutorUserId", b.id);
bru.setVar("tutorName", b.name);`,
  tests: ok(200) + `\ntest("token tersimpan", function () {\n  expect(bru.getVar("tutorToken")).to.be.a("string").and.not.empty;\n});`,
});

r(BOOT, 3, '03 Login Pengelola', {
  method: 'post',
  path: '/auth/login',
  body: { identifier: 'ila', password: 'pintara123' },
  docs: 'Menyimpan `pengelolaToken` dan `pengelolaUserId`. Akun seed: ila / pintara123.',
  script: `const b = res.getBody();
if (res.getStatus() !== 200) throw new Error("Login pengelola gagal: " + JSON.stringify(b));
bru.setVar("pengelolaToken", b.token);
bru.setVar("pengelolaUserId", b.id);
bru.setVar("pengelolaName", b.name);`,
  tests: ok(200) + `\ntest("token tersimpan", function () {\n  expect(bru.getVar("pengelolaToken")).to.be.a("string").and.not.empty;\n});`,
});

r(BOOT, 10, '10 Konteks Wali · Jadwal', {
  path: '/wali/jadwal',
  auth: 'wali',
  docs: 'Mengambil siswa aktif, sesi rutin tanpa pengajuan berjalan, sesi minggu ini, dan pengajuan berjalan.',
  script: `const b = res.getBody();
const routines = b.routines || [];
const pending = new Set((b.pendingRequests || []).map((x) => x.routineId || x.routine?.id));
const free = routines.filter((x) => !pending.has(x.id));
const first = free[0] || routines[0] || {};
const second = free[1] || routines[1] || first;
bru.setVar("waliStudentId", b.activeStudentId || "");
bru.setVar("waliRoutineId", first.id || "");
bru.setVar("waliRoutineSubject", first.subject || "");
bru.setVar("waliRoutine2Id", second.id || "");
bru.setVar("waliRoutine2Subject", second.subject || "");
bru.setVar("waliSessionId", (b.week?.sessions || [])[0]?.id || "");
bru.setVar("waliChangeRequestId", (b.pendingRequests || [])[0]?.id || "cr-0001");
bru.setVar("waliChangeRequestStatus", (b.pendingRequests || [])[0]?.status || "ditinjau_pengelola");`,
  tests: ok(200) + `\ntest("memuat routines", function () {\n  expect(res.getBody().routines).to.be.an("array");\n});`,
  docs2: 'catatan',
});

r(BOOT, 11, '11 Konteks Wali · Presensi', {
  path: '/wali/presensi',
  auth: 'wali',
  docs: 'Mengambil sesi presensi menunggu validasi, sesi tervalidasi, dan sesi yang sedang keberatan.',
  script: `const b = res.getBody();
const pending = b.pending || [];
const history = b.history || [];
const validated = history.filter((x) => x.status === "sudah_divalidasi");
const reviewable = validated.find((x) => !x.review) || validated[0] || pending[0];
const objected = history.find((x) => x.status === "keberatan");
bru.setVar("waliPendingLessonId", pending[0]?.id || "");
bru.setVar("waliPendingLesson2Id", pending[1]?.id || pending[0]?.id || "");
bru.setVar("waliValidatedLessonId", reviewable?.id || "");
bru.setVar("waliObjectionLessonId", objected?.id || pending[0]?.id || "");
const now = new Date();
bru.setVar("waliMonth", now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0"));`,
  tests: ok(200) + `\ntest("memuat pending & history", function () {\n  expect(res.getBody().pending).to.be.an("array");\n  expect(res.getBody().history).to.be.an("array");\n});`,
});

r(BOOT, 12, '12 Konteks Wali · Tagihan', {
  path: '/wali/tagihan',
  auth: 'wali',
  docs: 'Mengambil tagihan prioritas dan sisa tagihannya.',
  script: `const b = res.getBody();
const all = [b.priority, ...(b.others || [])].filter(Boolean);
const bill = b.priority || all[0] || {};
const remaining = Math.max(0, Number(bill.total || 0) - Number(bill.paid || 0));
bru.setVar("waliBillId", bill.id || "");
bru.setVar("waliBillRemaining", String(remaining));
bru.setVar("waliBillPayAmount", String(Math.min(1000, remaining || 1000)));`,
  tests: ok(200),
});

r(BOOT, 13, '13 Konteks Wali · Pembayaran', {
  path: '/wali/pembayaran',
  auth: 'wali',
  docs: 'Mengambil ID transaksi pertama untuk detail dan kuitansi.',
  script: `const b = res.getBody();
bru.setVar("waliTrxId", (Array.isArray(b) ? b[0]?.id : b.payments?.[0]?.id) || "");`,
  tests: ok(200),
});

r(BOOT, 14, '14 Konteks Wali · Pendaftaran', {
  path: '/wali/pendaftaran',
  auth: 'wali',
  docs: 'Mengambil pendaftaran berjalan. Bila kosong, memakai `reg-0100` sebagai fallback detail.',
  script: `const b = res.getBody();
bru.setVar("waliRegistrationId", (b.registrations || [])[0]?.id || "reg-0100");`,
  tests: ok(200),
});

r(BOOT, 15, '15 Konteks Wali · Notifikasi', {
  path: '/wali/notifikasi',
  auth: 'wali',
  docs: 'Mengambil satu ID notifikasi (belum dibaca lebih dulu).',
  script: `const b = res.getBody();
bru.setVar("waliNotificationId", (b.unread || [])[0]?.id || (b.read || [])[0]?.id || "");`,
  tests: ok(200) + `\ntest("memuat unread & read", function () {\n  expect(res.getBody().unread).to.be.an("array");\n});`,
});

r(BOOT, 20, '20 Konteks Tutor · Jadwal', {
  path: '/tutor/jadwal',
  auth: 'tutor',
  docs: 'Mengambil sesi pertama, rutin, dan nama siswa untuk filter riwayat.',
  script: `const b = res.getBody();
const sessions = (b.days || []).flatMap((d) => d.sessions || []);
const first = sessions[0] || {};
bru.setVar("tutorSessionId", first.id || "");
bru.setVar("tutorRoutineId", first.routineId || "");
bru.setVar("tutorStudentName", first.student?.name || "");`,
  tests: ok(200) + `\ntest("memuat days", function () {\n  expect(res.getBody().days).to.be.an("array");\n});`,
});

r(BOOT, 21, '21 Konteks Tutor · Presensi', {
  path: '/tutor/presensi',
  auth: 'tutor',
  docs: 'Mengambil sesi yang perlu diisi, sesi terisi, dan sesi yang sedang keberatan.',
  script: `const b = res.getBody();
const filled = b.filled || [];
const objection = filled.find((x) => x.record?.validation === "keberatan");
bru.setVar("tutorFillLessonId", (b.toFill || [])[0]?.id || "");
bru.setVar("tutorFilledLessonId", filled[0]?.id || "");
bru.setVar("tutorObjectionLessonId", objection?.id || "");`,
  tests: ok(200),
});

r(BOOT, 22, '22 Konteks Tutor · Penawaran', {
  path: '/tutor/penawaran',
  auth: 'tutor',
  docs: 'Mengambil penawaran menunggu jawaban, atau riwayat bila tidak ada.',
  script: `const b = res.getBody();
bru.setVar("tutorOfferId", (b.waiting || [])[0]?.id || (b.history || [])[0]?.id || "");`,
  tests: ok(200) + `\ntest("memuat waiting & history", function () {\n  expect(res.getBody().waiting).to.be.an("array");\n});`,
});

r(BOOT, 23, '23 Konteks Tutor · Honor', {
  path: '/tutor/honor',
  auth: 'tutor',
  docs: 'Mengambil bulan honor pertama.',
  script: `const b = res.getBody();
bru.setVar("tutorHonorMonth", (Array.isArray(b) ? b[0]?.month : "") || "2026-11");`,
  tests: ok(200) + arrayBody(),
});

r(BOOT, 24, '24 Konteks Tutor · Notifikasi', {
  path: '/tutor/notifikasi',
  auth: 'tutor',
  docs: 'Mengambil satu ID notifikasi tutor.',
  script: `const b = res.getBody();
bru.setVar("tutorNotificationId", (b.unread || [])[0]?.id || (b.read || [])[0]?.id || "");`,
  tests: ok(200),
});

r(BOOT, 30, '30 Konteks Pengelola · Pendaftaran', {
  path: '/pengelola/pendaftaran',
  auth: 'pengelola',
  docs: 'Menyimpan tiga pendaftaran `menunggu_verifikasi` berbeda untuk edit, usulan, verifikasi, dan penolakan.',
  script: `const b = res.getBody();
const items = b.items || [];
const waiting = items.filter((x) => x.status === "menunggu_verifikasi");
bru.setVar("pengelolaRegistrationId", waiting[0]?.id || "reg-0115");
bru.setVar("pengelolaRegistration2Id", waiting[1]?.id || waiting[0]?.id || "reg-0118");
bru.setVar("pengelolaRegistration3Id", waiting[2]?.id || waiting[0]?.id || "reg-0121");
bru.setVar("pengelolaVerifiedRegistrationId", items.find((x) => x.status === "terverifikasi" && !x.match)?.id || "reg-0112");
bru.setVar("pengelolaRejectedRegistrationId", items.find((x) => x.status === "ditolak")?.id || "reg-0107");`,
  tests: ok(200) + `\ntest("memuat counts & items", function () {\n  expect(res.getBody().items).to.be.an("array");\n});`,
});

r(BOOT, 31, '31 Konteks Pengelola · Pencocokan', {
  path: '/pengelola/pencocokan',
  auth: 'pengelola',
  docs: 'Mengambil pendaftaran terverifikasi yang siap dicocokkan.',
  script: `const b = res.getBody();
bru.setVar("pengelolaMatchRegistrationId", (Array.isArray(b) ? b[0]?.id : "") || "reg-0112");`,
  tests: ok(200) + arrayBody(),
});

r(BOOT, 32, '32 Konteks Pengelola · Penawaran', {
  path: '/pengelola/penawaran',
  auth: 'pengelola',
  docs: 'Mengambil penawaran untuk detail, dan pendaftaran yang belum dikirim penawaran.',
  script: `const b = res.getBody();
bru.setVar("pengelolaOfferId", (b.waiting || [])[0]?.id || (b.history || [])[0]?.id || "pw-0001");
bru.setVar("pengelolaUnsentRegistrationId", (b.unsent || [])[0]?.registration?.id || "");`,
  tests: ok(200) + `\ntest("memuat unsent/waiting/history", function () {\n  expect(res.getBody().unsent).to.be.an("array");\n});`,
});

r(BOOT, 33, '33 Konteks Pengelola · Jadwal', {
  path: '/pengelola/jadwal',
  auth: 'pengelola',
  docs: 'Mengambil pair aktif, offer draf, dan pengajuan perubahan berjalan.',
  script: `const b = res.getBody();
const active = (b.active || [])[0] || {};
bru.setVar("pengelolaPairId", active.id || "pr-aisyah");
bru.setVar("pengelolaDraftOfferId", (b.toSchedule || [])[0]?.id || active.offerId || "pw-0001");
bru.setVar("pengelolaChangeRequestId", (b.requests || [])[0]?.id || "cr-0001");`,
  tests: ok(200) + `\ntest("memuat active", function () {\n  expect(res.getBody().active).to.be.an("array");\n});`,
});

r(BOOT, 34, '34 Konteks Pengelola · Presensi', {
  path: '/pengelola/presensi',
  auth: 'pengelola',
  docs: 'Mengambil bulan aktif dan sesi yang sedang keberatan.',
  script: `const b = res.getBody();
bru.setVar("pengelolaObjectionSessionId", (b.objections || [])[0]?.id || "");
const d = b.month ? new Date(b.month) : new Date();
const month = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
bru.setVar("pengelolaMonth", month);
bru.setVar("pengelolaMonthStart", month + "-01");
const next = new Date(d.getFullYear(), d.getMonth() + 2, 1);
bru.setVar("futureMonth", next.getFullYear() + "-" + String(next.getMonth() + 1).padStart(2, "0"));`,
  tests: ok(200) + objectBody(['months', 'month']),
});

r(BOOT, 35, '35 Konteks Pengelola · Koreksi Presensi', {
  path: '/pengelola/koreksi-presensi',
  auth: 'pengelola',
  docs: 'Mengambil ID koreksi presensi pertama (boleh kosong).',
  script: `const b = res.getBody();
bru.setVar("pengelolaCorrectionId", (Array.isArray(b) ? b[0]?.id : "") || "");`,
  tests: ok(200) + arrayBody(),
});

r(BOOT, 36, '36 Konteks Pengelola · Pengajuan Berhenti', {
  path: '/pengelola/pengajuan-berhenti',
  auth: 'pengelola',
  docs: 'Mengambil ID pengajuan berhenti/cuti pertama (boleh kosong).',
  script: `const b = res.getBody();
bru.setVar("pengelolaStopRequestId", (Array.isArray(b) ? b[0]?.id : "") || "");`,
  tests: ok(200) + arrayBody(),
});

r(BOOT, 37, '37 Konteks Pengelola · Honor', {
  path: '/pengelola/honor',
  auth: 'pengelola',
  docs: 'Mengambil bulan berjalan yang belum terkunci dan satu tutor untuk detail.',
  script: `const b = res.getBody();
const now = new Date();
const month = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
const honor = (b.unpaidHonors || [])[0] || (b.paidHonors || [])[0] || {};
bru.setVar("pengelolaHonorMonth", month);
bru.setVar("pengelolaHonorTutorId", honor.tutorId || "tt-budi");`,
  tests: ok(200) + objectBody(['state', 'months']),
});

r(BOOT, 38, '38 Konteks Pengelola · Data Master Tutor', {
  path: '/pengelola/tutor',
  auth: 'pengelola',
  docs: 'Mengambil ID tutor pertama.',
  script: `const b = res.getBody();
bru.setVar("pengelolaTutorId", (Array.isArray(b) ? b[0]?.id : "") || "tt-budi");`,
  tests: ok(200) + arrayBody(),
});

r(BOOT, 39, '39 Konteks Pengelola · Data Master Siswa', {
  path: '/pengelola/siswa',
  auth: 'pengelola',
  docs: 'Mengambil ID siswa pertama.',
  script: `const b = res.getBody();
bru.setVar("pengelolaStudentId", (Array.isArray(b) ? b[0]?.id : "") || "s-aisyah");`,
  tests: ok(200) + arrayBody(),
});

r(BOOT, 40, '40 Konteks Pengelola · Akun', {
  path: '/pengelola/akun',
  auth: 'pengelola',
  docs: 'Mengambil ID akun wali pertama.',
  script: `const b = res.getBody();
const items = b.items || [];
bru.setVar("pengelolaAccountId", items[0]?.id || "u-sari");
bru.setVar("pengelolaWaliAccountId", items.find((x) => x.role === "wali")?.id || "u-sari");`,
  tests: ok(200) + objectBody(['counts', 'items']),
});

r(BOOT, 41, '41 Konteks Pengelola · Konsultasi', {
  path: '/pengelola/konsultasi',
  auth: 'pengelola',
  docs: 'Mengambil ID konsultasi pertama.',
  script: `const b = res.getBody();
bru.setVar("pengelolaConsultationId", (Array.isArray(b) ? b[0]?.id : "") || "konsul-0001");`,
  tests: ok(200) + arrayBody(),
});

r(BOOT, 42, '42 Konteks Pengelola · Tagihan', {
  path: '/pengelola/tagihan',
  auth: 'pengelola',
  docs: 'Mengambil tagihan yang belum lunas beserta sisa tagihannya.',
  script: `const b = res.getBody();
const bill = (b.unpaid || [])[0] || (b.partial || [])[0] || (b.paidOff || [])[0] || {};
bru.setVar("pengelolaBillId", bill.id || "bill-fikri-current");
bru.setVar("pengelolaBillRemaining", String(Math.max(1, Number(bill.remaining || 1))));`,
  tests: ok(200) + objectBody(['months', 'unpaid']),
});

r(BOOT, 43, '43 Konteks Pengelola · Pengaturan Notifikasi', {
  path: '/pengelola/pengaturan-notifikasi',
  auth: 'pengelola',
  docs: 'Mengambil ID pengaturan notifikasi pertama.',
  script: `const b = res.getBody();
bru.setVar("pengelolaSettingId", (Array.isArray(b) ? b[0]?.id : "") || "pengingat-jadwal");`,
  tests: ok(200) + arrayBody(),
});

r(BOOT, 44, '44 Konteks Pengelola · Riwayat Notifikasi', {
  path: '/pengelola/riwayat-notifikasi',
  auth: 'pengelola',
  docs: 'Mengambil ID log gagal pertama (atau terkirim).',
  script: `const b = res.getBody();
bru.setVar("pengelolaLogId", (b.failed || [])[0]?.id || (b.sent || [])[0]?.id || "log-1");`,
  tests: ok(200) + objectBody(['failed', 'sent']),
});

r(BOOT, 45, '45 Konteks Pengelola · Notifikasi', {
  path: '/pengelola/notifikasi',
  auth: 'pengelola',
  docs: 'Mengambil satu ID notifikasi pengelola.',
  script: `const b = res.getBody();
bru.setVar("pengelolaNotificationId", (b.unread || [])[0]?.id || (b.read || [])[0]?.id || "");`,
  tests: ok(200),
});

/* ------------------------------------------------------------------------- */
/* 00 Smoke                                                                  */
/* ------------------------------------------------------------------------- */
const SMOKE = '00 Smoke';

r(SMOKE, 1, '01 Login Wali (Smoke)', {
  method: 'post',
  path: '/auth/login',
  body: { identifier: 'sari.wulandari', password: 'pintara123' },
  script: `const b = res.getBody();
if (res.getStatus() !== 200) throw new Error("Login wali gagal: " + JSON.stringify(b));
bru.setVar("waliToken", b.token);
bru.setVar("waliUserId", b.id);`,
  tests: ok(200),
  docs: 'Smoke berdiri sendiri: login diulang agar folder ini bisa langsung Run All tanpa Bootstrap.',
});
r(SMOKE, 2, '02 Login Tutor (Smoke)', {
  method: 'post',
  path: '/auth/login',
  body: { identifier: 'budi.santoso', password: 'pintara123' },
  script: `const b = res.getBody();
if (res.getStatus() !== 200) throw new Error("Login tutor gagal: " + JSON.stringify(b));
bru.setVar("tutorToken", b.token);
bru.setVar("tutorUserId", b.id);`,
  tests: ok(200),
});
r(SMOKE, 3, '03 Login Pengelola (Smoke)', {
  method: 'post',
  path: '/auth/login',
  body: { identifier: 'ila', password: 'pintara123' },
  script: `const b = res.getBody();
if (res.getStatus() !== 200) throw new Error("Login pengelola gagal: " + JSON.stringify(b));
bru.setVar("pengelolaToken", b.token);
bru.setVar("pengelolaUserId", b.id);`,
  tests: ok(200),
});

r(SMOKE, 4, '04 Health', {
  path: '/health',
  docs: 'Cek server hidup dan database terhubung.',
  tests: ok(200) + `\ntest("database up", function () {\n  expect(res.getBody().database).to.equal("up");\n});`,
});

r(SMOKE, 5, '05 Dashboard Wali', {
  path: '/wali/dashboard',
  auth: 'wali',
  tests: ok(200) + objectBody(['students', 'tasks', 'weekSchedule']),
});

r(SMOKE, 6, '06 Dashboard Tutor', {
  path: '/tutor/dashboard',
  auth: 'tutor',
  tests: ok(200) + objectBody(['tutor', 'tasks', 'recap']),
});

r(SMOKE, 7, '07 Dashboard Pengelola', {
  path: '/pengelola/dashboard',
  auth: 'pengelola',
  tests: ok(200) + objectBody(['admin', 'today', 'billing']),
});

r(SMOKE, 8, '08 Jadwal Wali', {
  path: '/wali/jadwal',
  auth: 'wali',
  tests: ok(200) + objectBody(['routines', 'week']),
});

r(SMOKE, 9, '09 Jadwal Tutor', {
  path: '/tutor/jadwal',
  auth: 'tutor',
  tests: ok(200) + objectBody(['days', 'weeks']),
});

r(SMOKE, 10, '10 Papan Jadwal Pengelola', {
  path: '/pengelola/jadwal',
  auth: 'pengelola',
  tests: ok(200) + objectBody(['toSchedule', 'requests', 'active']),
});

r(SMOKE, 11, '11 Presensi Wali', {
  path: '/wali/presensi',
  auth: 'wali',
  tests: ok(200) + objectBody(['pending', 'history']),
});

r(SMOKE, 12, '12 Presensi Tutor', {
  path: '/tutor/presensi',
  auth: 'tutor',
  tests: ok(200) + objectBody(['toFill', 'filled']),
});

r(SMOKE, 13, '13 Tagihan Wali', {
  path: '/wali/tagihan',
  auth: 'wali',
  tests: ok(200) + objectBody(['priority', 'others']),
});

r(SMOKE, 14, '14 Tagihan Pengelola', {
  path: '/pengelola/tagihan',
  auth: 'pengelola',
  tests: ok(200) + objectBody(['unpaid', 'partial']),
});

r(SMOKE, 15, '15 Notifikasi Wali', {
  path: '/wali/notifikasi',
  auth: 'wali',
  tests: ok(200) + objectBody(['unread', 'read']),
});

r(SMOKE, 16, '16 Notifikasi Tutor', {
  path: '/tutor/notifikasi',
  auth: 'tutor',
  tests: ok(200) + objectBody(['unread', 'read']),
});

r(SMOKE, 17, '17 Notifikasi Pengelola', {
  path: '/pengelola/notifikasi',
  auth: 'pengelola',
  tests: ok(200) + objectBody(['unread', 'read']),
});

/* ------------------------------------------------------------------------- */
/* 01 Auth & Health                                                          */
/* ------------------------------------------------------------------------- */
const AUTH = '01 Auth & Health';
r(AUTH, 1, '01 Health', { path: '/health', tests: ok(200) });
r(AUTH, 2, '02 Login Wali', {
  method: 'post', path: '/auth/login', body: { identifier: 'sari.wulandari', password: 'pintara123' }, tests: ok(200),
  docs: 'Login publik. Respons memuat `token` dan `mustChangePassword`.',
});
r(AUTH, 3, '03 Login dengan Email', {
  method: 'post', path: '/auth/login', body: { identifier: 'budi.santoso@gmail.com', password: 'pintara123' }, tests: ok(200),
  docs: '`identifier` menerima username maupun email.',
});
r(AUTH, 4, '04 Login Pengelola', {
  method: 'post', path: '/auth/login', body: { identifier: 'ila', password: 'pintara123' }, tests: ok(200),
});
r(AUTH, 5, '05 Profil Sendiri', { path: '/auth/me', auth: 'wali', tests: ok(200) + objectBody(['id', 'role', 'username']) });
r(AUTH, 6, '06 Logout', { method: 'post', path: '/auth/logout', auth: 'wali', status: 201, tests: ok(201) + `\ntest("ok", function () {\n  expect(res.getBody().ok).to.equal(true);\n});`, docs: 'Stateless; token tetap sah sampai kedaluwarsa. Status `201` karena POST tanpa `@HttpCode`.' });

/* ------------------------------------------------------------------------- */
/* 02 Publik                                                                 */
/* ------------------------------------------------------------------------- */
const PUBLIK = '02 Publik';
r(PUBLIK, 1, '01 Kirim Konsultasi', {
  method: 'post', path: '/publik/konsultasi',
  pre: `const s = String(Date.now());
bru.setVar("uniqueSuffix", s);
bru.setVar("uniqueEmail", "bruno+" + s + "@contoh.id");
bru.setVar("uniqueUsername", "bruno_" + s);`,
  body: {
    parentName: 'Rahma Fitriani',
    whatsapp: '0812-9090-1010',
    email: '{{uniqueEmail}}',
    studentLevel: 'SMP',
    subjects: ['Matematika', 'IPA'],
    district: 'Bangkalan',
    message: 'Dibuat dari collection Bruno.',
  },
  status: 201,
  docs: 'Publik, rate limit 5 permintaan / 15 menit per IP. Membuat data konsultasi baru.',
});

/* ------------------------------------------------------------------------- */
/* 10 Wali                                                                   */
/* ------------------------------------------------------------------------- */
const W1 = '10 Wali/01 Dashboard & Akun';
const W2 = '10 Wali/02 Pendaftaran';
const W3 = '10 Wali/03 Jadwal & Perubahan';
const W4 = '10 Wali/04 Presensi';
const W5 = '10 Wali/05 Riwayat Les';
const W6 = '10 Wali/06 Tagihan & Pembayaran';
const W7 = '10 Wali/07 Notifikasi';

r(W1, 1, '01 Dashboard', { path: '/wali/dashboard', auth: 'wali', query: { siswa: '{{waliStudentId}}' }, tests: ok(200) + objectBody(['students', 'tasks', 'weekSchedule']) });
r(W1, 2, '02 Profil (alias defaults)', { path: '/wali/profil', auth: 'wali', tests: ok(200), docs: 'Alias lama dari `GET /wali/pendaftaran/defaults`.' });
r(W1, 3, '03 Akun', { path: '/wali/akun', auth: 'wali', tests: ok(200) + objectBody(['name', 'students', 'lbbContact']) });
r(W1, 4, '04 Perbarui Kontak', {
  method: 'put', path: '/wali/akun', auth: 'wali',
  body: { whatsapp: '0812-3456-7890' },
  tests: ok(200),
  docs: 'Semua field opsional. Email duplikat menghasilkan `409 duplicate_field`.',
});

r(W2, 1, '01 Defaults Form', { path: '/wali/pendaftaran/defaults', auth: 'wali', tests: ok(200) });
r(W2, 2, '02 Daftar Pendaftaran Berjalan', { path: '/wali/pendaftaran', auth: 'wali', tests: ok(200) + objectBody(['registrations', 'contact']) });
r(W2, 3, '03 Pendaftaran Terbaru', { path: '/wali/pendaftaran/terbaru', auth: 'wali', tests: ok(200), docs: '`registration` bisa `null` bila wali belum pernah mendaftar.' });
r(W2, 4, '04 Detail Pendaftaran', { path: '/wali/pendaftaran/{{waliRegistrationId}}', auth: 'wali', tests: ok(200), docs: 'Memakai ID dari Bootstrap; fallback `reg-0100`.' });
r(W2, 5, '05 Terima Usulan Jadwal', {
  method: 'post', path: '/wali/pendaftaran/{{waliRegistrationId}}/usulan-jadwal/terima', auth: 'wali',
  tests: allow(200, 404, 409),
  docs: 'Menerima usulan jadwal alternatif dari pengelola. `404` bila pendaftaran tidak punya usulan; `409 already_processed` bila sudah diputuskan.',
});
r(W2, 6, '06 Tolak Usulan Jadwal', {
  method: 'post', path: '/wali/pendaftaran/{{waliRegistrationId}}/usulan-jadwal/tolak', auth: 'wali',
  body: { reason: 'Jadwal bentrok dengan kegiatan sekolah (Bruno).' },
  tests: allow(200, 404, 409),
  docs: 'Menolak usulan jadwal alternatif. Body opsional berisi `reason`.',
});
r(W2, 7, '07 Kirim Pendaftaran Baru', {
  method: 'post', path: '/wali/pendaftaran', auth: 'wali',
  body: {
    parentName: 'Sari Wulandari',
    parentPhone: '0812-3456-7890',
    studentName: 'Aisyah Putri',
    grade: '8',
    school: 'SMP Negeri 1 Bangkalan',
    address: 'Jl. Trunojoyo No. 12, Bangkalan',
    subjects: ['Matematika', 'IPA'],
    frequency: '2',
    notes: 'Dibuat dari collection Bruno',
    days: ['Rabu', 'Jumat'],
    startTime: '16.00',
  },
  tests: allow(200, 409),
  docs: 'Membuat pendaftaran baru. Bila wali masih punya pendaftaran aktif, server membalas `409 already_registered`.',
});

r(W3, 1, '01 Jadwal Mingguan', { path: '/wali/jadwal', auth: 'wali', query: { siswa: '{{waliStudentId}}' }, tests: ok(200) + objectBody(['routines', 'week', 'pendingRequests']) });
r(W3, 2, '02 Detail Rutin (alias)', { path: '/wali/jadwal/rutin/{{waliRoutineId}}', auth: 'wali', tests: ok(200) });
r(W3, 3, '03 Detail Rutin', { path: '/wali/jadwal/{{waliRoutineId}}', auth: 'wali', tests: ok(200) });
r(W3, 4, '04 Ajukan Perubahan Jadwal', {
  method: 'post', path: '/wali/pengajuan-jadwal', auth: 'wali',
  pre: `const d = new Date(); d.setDate(d.getDate() + 10); bru.setVar("futureDate", d.toISOString().slice(0, 10));`,
  body: {
    routineId: '{{waliRoutineId}}',
    scope: 'sekali',
    day: 'Kamis',
    startTime: '17.00',
    reason: 'Dibuat dari collection Bruno.',
  },
  tests: allow(200, 409),
  script: `const b = res.getBody();\nif (res.getStatus() === 200) bru.setVar("waliNewChangeId", b.id || "");`,
  docs: 'Pengajuan dari wali harus dikonfirmasi tutor setelah disetujui pengelola. `409` bila sesi sudah punya pengajuan berjalan.',
});
r(W3, 5, '05 Detail Pengajuan', { path: '/wali/pengajuan-jadwal/{{waliChangeRequestId}}', auth: 'wali', tests: ok(200) + objectBody(['id', 'status', 'initiatedByRole', 'confirmations']) });
r(W3, 6, '06 Konfirmasi Pengajuan Tutor', {
  method: 'post', path: '/wali/pengajuan-jadwal/{{waliChangeRequestId}}/konfirmasi', auth: 'wali',
  body: { approved: true, note: 'Sudah cocok.' },
  tests: allow(200, 403, 409),
  docs: 'Hanya valid saat status `konfirmasi_wali`. `403` bila pengajuan dibuat oleh wali sendiri; `409 already_processed` bila status belum/tidak sesuai.',
});
r(W3, 7, '07 Ajukan Berhenti / Cuti', {
  method: 'post', path: '/wali/jadwal/{{waliRoutine2Id}}/berhenti', auth: 'wali',
  pre: `const d = new Date(); d.setDate(d.getDate() + 14); const f = (x) => x.toISOString().slice(0, 10);
bru.setVar("futureDate", f(d)); d.setDate(d.getDate() + 7); bru.setVar("futureDate2", f(d));`,
  body: { type: 'cuti', effectiveFrom: '{{futureDate}}', until: '{{futureDate2}}', reason: 'Ujian sekolah (Bruno).' },
  tests: allow(200, 409),
  script: `const b = res.getBody();\nif (res.getStatus() === 200) bru.setVar("waliStopRequestId", b.id || "");`,
  docs: 'Membuat pengajuan berhenti/cuti. `409 request_pending` bila pasangan sudah punya pengajuan menunggu.',
});
r(W3, 8, '08 Daftar Pengajuan Berhenti', {
  path: '/wali/pengajuan-berhenti', auth: 'wali', query: { siswa: '{{waliStudentId}}' },
  tests: ok(200),
  script: `const b = res.getBody();\nif (!bru.getVar("waliStopRequestId") && Array.isArray(b) && b[0]) bru.setVar("waliStopRequestId", b[0].id);`,
});
r(W3, 9, '09 Detail Pengajuan Berhenti', { path: '/wali/pengajuan-berhenti/{{waliStopRequestId}}', auth: 'wali', tests: allow(200, 404), docs: '`404` bila pengajuan belum ada; jalankan request 07 lebih dulu.' });

r(W4, 1, '01 Daftar Presensi', { path: '/wali/presensi', auth: 'wali', query: { siswa: '{{waliStudentId}}' }, tests: ok(200) + objectBody(['pending', 'history']) });
r(W4, 2, '02 Detail Presensi', { path: '/wali/presensi/{{waliPendingLessonId}}', auth: 'wali', tests: allow(200, 404), docs: '`404` bila tutor belum mengisi presensi untuk sesi itu.' });
r(W4, 3, '03 Setujui Presensi', { method: 'post', path: '/wali/presensi/{{waliPendingLessonId}}/setujui', auth: 'wali', tests: allow(200, 409), docs: 'Hanya saat `belum_divalidasi`; selebihnya `409 already_processed`.' });
r(W4, 4, '04 Ajukan Keberatan', {
  method: 'post', path: '/wali/presensi/{{waliPendingLesson2Id}}/keberatan', auth: 'wali',
  body: { reason: 'Durasi sesi tidak sesuai catatan (Bruno).' },
  tests: allow(200, 409),
  docs: 'Memakai sesi pending kedua agar tidak bentrok dengan request setujui.',
});
r(W4, 5, '05 Kirim Ulasan', {
  method: 'post', path: '/wali/presensi/{{waliValidatedLessonId}}/ulasan', auth: 'wali',
  body: { rating: 5, comment: 'Penjelasan mudah dipahami (Bruno).' },
  tests: allow(200, 409),
  docs: 'Hanya saat `sudah_divalidasi` dan belum pernah diulas.',
});

r(W5, 1, '01 Riwayat Les', { path: '/wali/riwayat-les', auth: 'wali', query: { siswa: '{{waliStudentId}}' }, tests: ok(200) + objectBody(['months', 'sessions', 'summary']) });
r(W5, 2, '02 Riwayat Les per Bulan', { path: '/wali/riwayat-les', auth: 'wali', query: { siswa: '{{waliStudentId}}', bulan: '{{waliMonth}}' }, tests: ok(200) });

r(W6, 1, '01 Daftar Tagihan', { path: '/wali/tagihan', auth: 'wali', tests: ok(200) + objectBody(['priority', 'others']) });
r(W6, 2, '02 Detail Tagihan', { path: '/wali/tagihan/{{waliBillId}}', auth: 'wali', tests: ok(200) + objectBody(['id', 'total', 'paid', 'items']) });
r(W6, 3, '03 Bayar Tagihan', {
  method: 'post', path: '/wali/tagihan/{{waliBillId}}/bayar', auth: 'wali',
  body: { nominal: '@@RAW:{{waliBillPayAmount}}@@', simulateFailure: false },
  tests: allow(200, 400, 409),
  script: `const b = res.getBody();\nif (res.getStatus() === 200 && b.payment?.id) bru.setVar("waliTrxNewId", b.payment.id);`,
  docs: 'Membuat transaksi simulasi. `nominal` tidak boleh melebihi sisa tagihan.',
});
r(W6, 4, '04 Bayar Tagihan (alias pembayaran)', {
  method: 'post', path: '/wali/tagihan/{{waliBillId}}/pembayaran', auth: 'wali',
  body: { nominal: '@@RAW:{{waliBillPayAmount}}@@' },
  tests: allow(200, 400, 409),
  docs: 'Alias deprecated dari `/bayar`.',
});
r(W6, 5, '05 Riwayat Pembayaran', { path: '/wali/pembayaran', auth: 'wali', tests: ok(200) + arrayBody() });
r(W6, 6, '06 Hasil Transaksi', { path: '/wali/pembayaran/{{waliTrxId}}', auth: 'wali', tests: ok(200) + objectBody(['payment', 'bill']) });
r(W6, 7, '07 Kuitansi PDF', { path: '/wali/pembayaran/{{waliTrxId}}/kuitansi', auth: 'wali', tests: allow(200, 404), docs: 'Membuat berkas PDF lalu mengembalikan `{ name, size, url }`.', tags: ['manual'] });

r(W7, 1, '01 Daftar Notifikasi', { path: '/wali/notifikasi', auth: 'wali', tests: ok(200) + objectBody(['unread', 'read']) });
r(W7, 2, '02 Tandai Dibaca', { method: 'post', path: '/wali/notifikasi/{{waliNotificationId}}/dibaca', auth: 'wali', tests: allow(200, 404) });
r(W7, 3, '03 Tandai Semua Dibaca', { method: 'post', path: '/wali/notifikasi/dibaca-semua', auth: 'wali', tests: ok(200) });
r(W7, 4, '04 Tandai Dibaca (alias)', { method: 'post', path: '/wali/notifikasi/{{waliNotificationId}}/read', auth: 'wali', tests: allow(200, 404), docs: 'Alias deprecated.' });
r(W7, 5, '05 Tandai Semua Dibaca (alias)', { method: 'post', path: '/wali/notifikasi/read-all', auth: 'wali', tests: ok(200), docs: 'Alias deprecated.' });

/* ------------------------------------------------------------------------- */
/* 20 Tutor                                                                  */
/* ------------------------------------------------------------------------- */
const T1 = '20 Tutor/01 Dashboard & Akun';
const T2 = '20 Tutor/02 Presensi';
const T4 = '20 Tutor/04 Riwayat';
const T5 = '20 Tutor/05 Jadwal & Perubahan';
const T6 = '20 Tutor/06 Penawaran';
const T7 = '20 Tutor/07 Honor';
const T8 = '20 Tutor/08 Notifikasi';

r(T1, 1, '01 Dashboard', { path: '/tutor/dashboard', auth: 'tutor', tests: ok(200) + objectBody(['tutor', 'tasks', 'recap']) });
r(T1, 2, '02 Akun', { path: '/tutor/akun', auth: 'tutor', tests: ok(200) + objectBody(['name', 'availability', 'teaching']) });
r(T1, 3, '03 Perbarui Kontak', { method: 'put', path: '/tutor/akun', auth: 'tutor', body: { whatsapp: '0812-1111-2222' }, tests: ok(200) });
r(T1, 4, '04 Perbarui Ketersediaan', {
  method: 'put', path: '/tutor/ketersediaan', auth: 'tutor',
  body: {
    days: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],
    availableFrom: '15.00',
    availableUntil: '21.00',
    subjects: ['Matematika', 'IPA'],
    levels: ['SMP', 'SMA'],
  },
  tests: allow(200, 409),
  docs: 'Semua field opsional. `409 active_schedule` bila jadwal aktif tidak lagi bisa diajar.',
});

r(T2, 1, '01 Daftar Presensi', { path: '/tutor/presensi', auth: 'tutor', tests: ok(200) + objectBody(['toFill', 'filled']) });
r(T2, 2, '02 Rekap Status Bulanan', { path: '/tutor/presensi/status', auth: 'tutor', query: { bulan: '{{tutorHonorMonth}}' }, tests: ok(200) + objectBody(['months', 'total']) });
r(T2, 3, '03 Detail Sesi', { path: '/tutor/presensi/{{tutorFillLessonId}}', auth: 'tutor', tests: allow(200, 404) });
r(T2, 4, '04 Kirim Presensi', {
  method: 'post', path: '/tutor/presensi/{{tutorFillLessonId}}', auth: 'tutor',
  body: {
    held: true,
    actualStart: '16.00',
    actualEnd: '17.30',
    studentPresent: true,
    topic: 'Latihan soal (Bruno)',
    notes: 'Siswa aktif.',
    cancelReason: null,
  },
  tests: allow(200, 404, 409),
  docs: 'Mengisi presensi sesi. Sesi milik tutor lain `404`; presensi final `409`.',
});
r(T2, 5, '05 Ajukan Koreksi Presensi', {
  method: 'post', path: '/tutor/presensi/{{tutorFilledLessonId}}/koreksi', auth: 'tutor',
  body: { changes: { topic: 'Koreksi topik (Bruno)' }, reason: 'Salah ketik topik.' },
  tests: allow(200, 404, 409),
  docs: 'Hanya sebelum final. `409 correction_pending` bila masih ada koreksi menunggu.',
});
r(T2, 6, '06 Klarifikasi Keberatan', {
  method: 'post', path: '/tutor/presensi/{{tutorObjectionLessonId}}/klarifikasi', auth: 'tutor',
  body: { message: 'Sesi berlangsung penuh, bukti terlampir (Bruno).' },
  tests: allow(200, 404, 409),
  docs: 'Hanya saat status `keberatan` dan belum pernah diklarifikasi.',
});

r(T4, 1, '01 Riwayat', { path: '/tutor/riwayat', auth: 'tutor', tests: ok(200) + objectBody(['months', 'sessions', 'summary']) });
r(T4, 2, '02 Riwayat per Bulan & Siswa', { path: '/tutor/riwayat', auth: 'tutor', query: { bulan: '{{tutorHonorMonth}}', siswa: '{{tutorStudentName}}' }, tests: ok(200) });

r(T5, 1, '01 Jadwal 4 Minggu', { path: '/tutor/jadwal', auth: 'tutor', query: { minggu: '0' }, tests: ok(200) + objectBody(['days', 'weeks']) });
r(T5, 2, '02 Detail Sesi Jadwal', { path: '/tutor/jadwal/{{tutorSessionId}}', auth: 'tutor', tests: allow(200, 404) });
r(T5, 3, '03 Ajukan Perubahan Jadwal', {
  method: 'post', path: '/tutor/pengajuan-jadwal', auth: 'tutor',
  body: {
    sessionId: 'ps-pr-aisyah-ipa',
    scope: 'sekali',
    day: 'Sabtu',
    startTime: '10.00',
    reason: 'Dibuat dari collection Bruno.',
  },
  tests: allow(200, 409),
  script: `const b = res.getBody();\nif (res.getStatus() === 200) bru.setVar("tutorNewChangeId", b.id || "");`,
  docs: 'Menggunakan sesi rutin Aisyah IPA. Pengajuan ganda untuk sesi yang sama `409 already_processed`.',
});
r(T5, 4, '04 Detail Pengajuan', { path: '/tutor/pengajuan-jadwal/{{tutorNewChangeId}}', auth: 'tutor', tests: allow(200, 404) });
r(T5, 5, '05 Konfirmasi Pengajuan Wali', {
  method: 'post', path: '/tutor/pengajuan-jadwal/{{tutorNewChangeId}}/konfirmasi', auth: 'tutor',
  body: { approved: true, note: 'Tidak bentrok.' },
  tests: allow(200, 403, 404, 409),
  docs: 'Hanya valid saat status `konfirmasi_tutor`. `403` bila pengajuan dibuat oleh tutor sendiri.',
});

r(T6, 1, '01 Daftar Penawaran', { path: '/tutor/penawaran', auth: 'tutor', tests: ok(200) + objectBody(['waiting', 'history']) });
r(T6, 2, '02 Detail Penawaran', { path: '/tutor/penawaran/{{tutorOfferId}}', auth: 'tutor', tests: allow(200, 404) });
r(T6, 3, '03 Terima Penawaran', { method: 'post', path: '/tutor/penawaran/{{tutorOfferId}}/terima', auth: 'tutor', tests: allow(200, 404, 409), docs: '`409 already_answered` bila sudah dijawab.' });
r(T6, 4, '04 Tolak Penawaran', {
  method: 'post', path: '/tutor/penawaran/{{tutorOfferId}}/tolak', auth: 'tutor',
  body: { reason: 'jadwal_bentrok', note: 'Bentrok dengan jadwal lain.' },
  tests: allow(200, 404, 409, 422),
  docs: '`reason`: `jadwal_bentrok` | `lokasi_jauh` | `tidak_menguasai` | `lainnya`.',
});

r(T7, 1, '01 Daftar Honor', { path: '/tutor/honor', auth: 'tutor', tests: ok(200) + arrayBody() });
r(T7, 2, '02 Rincian Honor Bulan', { path: '/tutor/honor/{{tutorHonorMonth}}', auth: 'tutor', tests: allow(200, 404) });
r(T7, 3, '03 Konfirmasi Honor', {
  method: 'post', path: '/tutor/honor/{{tutorHonorMonth}}/konfirmasi', auth: 'tutor',
  body: { received: true },
  tests: allow(200, 404, 409),
  docs: '`409 not_paid` bila honor belum dibayarkan sama sekali.',
});

r(T8, 1, '01 Daftar Notifikasi', { path: '/tutor/notifikasi', auth: 'tutor', tests: ok(200) + objectBody(['unread', 'read']) });
r(T8, 2, '02 Tandai Dibaca', { method: 'post', path: '/tutor/notifikasi/{{tutorNotificationId}}/dibaca', auth: 'tutor', tests: allow(200, 404) });
r(T8, 3, '03 Tandai Semua Dibaca', { method: 'post', path: '/tutor/notifikasi/dibaca-semua', auth: 'tutor', tests: ok(200) });
r(T8, 4, '04 Tandai Dibaca (alias)', { method: 'post', path: '/tutor/notifikasi/{{tutorNotificationId}}/read', auth: 'tutor', tests: allow(200, 404), docs: 'Alias deprecated.' });
r(T8, 5, '05 Tandai Semua Dibaca (alias)', { method: 'post', path: '/tutor/notifikasi/read-all', auth: 'tutor', tests: ok(200), docs: 'Alias deprecated.' });

/* ------------------------------------------------------------------------- */
/* 30 Pengelola                                                              */
/* ------------------------------------------------------------------------- */
const P1 = '30 Pengelola/01 Dashboard';
const P2 = '30 Pengelola/02 Pendaftaran & Konsultasi';
const P3 = '30 Pengelola/03 Pencocokan';
const P4 = '30 Pengelola/04 Penawaran';
const P5 = '30 Pengelola/05 Jadwal & Perubahan';
const P6 = '30 Pengelola/06 Presensi';
const P7 = '30 Pengelola/07 Pengajuan Berhenti';
const P8 = '30 Pengelola/08 Honor';
const P9 = '30 Pengelola/09 Data Master';
const P10 = '30 Pengelola/10 Manajemen Akun';
const P11 = '30 Pengelola/11 Riwayat & Laporan';
const P12 = '30 Pengelola/12 Tarif & Tagihan';
const P13 = '30 Pengelola/13 Pengaturan & Riwayat Notifikasi';
const P14 = '30 Pengelola/14 Notifikasi';

r(P1, 1, '01 Dashboard', { path: '/pengelola/dashboard', auth: 'pengelola', tests: ok(200) + objectBody(['admin', 'today', 'tasks', 'billing']) });
r(P1, 2, '02 Menu Lainnya', { path: '/pengelola/lainnya', auth: 'pengelola', tests: ok(200) + objectBody(['name', 'tutors', 'students']) });

r(P2, 1, '01 Daftar Pendaftaran', { path: '/pengelola/pendaftaran', auth: 'pengelola', tests: ok(200) + objectBody(['counts', 'items']) });
r(P2, 2, '02 Filter Pendaftaran', { path: '/pengelola/pendaftaran', auth: 'pengelola', query: { status: 'menunggu_verifikasi', q: 'Rafi', level: 'SMA' }, tests: ok(200) });
r(P2, 3, '03 Detail Pendaftaran', { path: '/pengelola/pendaftaran/{{pengelolaRegistrationId}}', auth: 'pengelola', tests: ok(200) });
r(P2, 4, '04 Perbaiki Data Pendaftaran', {
  method: 'put', path: '/pengelola/pendaftaran/{{pengelolaRegistration2Id}}', auth: 'pengelola',
  body: { notes: 'Diperbarui dari collection Bruno.' },
  tests: allow(200, 409),
  docs: 'Hanya saat `menunggu_verifikasi`; setelah terverifikasi `409 already_processed`.',
});
r(P2, 5, '05 Usulkan Jadwal Alternatif', {
  method: 'post', path: '/pengelola/pendaftaran/{{pengelolaRegistration2Id}}/usulan-jadwal', auth: 'pengelola',
  body: { days: ['Selasa', 'Kamis'], startTime: '16.00', note: 'Tutor tersedia sore.' },
  tests: allow(200, 409, 422),
  docs: '`409 proposal_pending` bila masih ada usulan menunggu.',
});
r(P2, 6, '06 Verifikasi Pendaftaran', { method: 'post', path: '/pengelola/pendaftaran/{{pengelolaRegistrationId}}/verifikasi', auth: 'pengelola', tests: allow(200, 409), docs: 'Membuat akun siswa dan menautkannya ke wali.' });
r(P2, 7, '07 Tolak Pendaftaran', {
  method: 'post', path: '/pengelola/pendaftaran/{{pengelolaRegistration3Id}}/tolak', auth: 'pengelola',
  body: { reason: 'jarak_terlalu_jauh', message: 'Tutor terdekat di luar jangkauan.' },
  tests: allow(200, 409),
});
r(P2, 8, '08 Daftar Konsultasi', { path: '/pengelola/konsultasi', auth: 'pengelola', query: { status: 'baru' }, tests: ok(200) + arrayBody() });
r(P2, 9, '09 Ubah Status Konsultasi', {
  method: 'patch', path: '/pengelola/konsultasi/{{pengelolaConsultationId}}', auth: 'pengelola',
  body: { status: 'dihubungi', note: 'Sudah dihubungi (Bruno).' },
  tests: allow(200, 404),
});
r(P2, 10, '10 Buat Akun dari Konsultasi', { method: 'post', path: '/pengelola/konsultasi/{{pengelolaConsultationId}}/akun', auth: 'pengelola', tests: allow(201, 409, 422), docs: '`409 already_processed` bila akun konsultasi ini sudah dibuat.' });

r(P3, 1, '01 Antrean Pencocokan', { path: '/pengelola/pencocokan', auth: 'pengelola', tests: ok(200) + arrayBody() });
r(P3, 2, '02 Kandidat Tutor', { path: '/pengelola/pencocokan/{{pengelolaMatchRegistrationId}}', auth: 'pengelola', tests: allow(200, 404) + objectBody(['registration', 'candidates']) });
r(P3, 3, '03 Lepas Tutor', { method: 'delete', path: '/pengelola/pencocokan/{{pengelolaMatchRegistrationId}}', auth: 'pengelola', tests: allow(200, 409), docs: '`409 no_match` bila belum ada tutor terpilih; `409 already_sent` bila penawaran sudah dikirim.' });
r(P3, 4, '04 Pilih Tutor', {
  method: 'post', path: '/pengelola/pencocokan/{{pengelolaMatchRegistrationId}}', auth: 'pengelola',
  body: { tutorId: 'tt-rina' },
  tests: allow(200, 409, 422),
  docs: 'Memilih Kak Rina (Bahasa Inggris) untuk pendaftaran Salma yang siap dicocokkan.',
});
r(P3, 5, '05 Ganti Tutor', {
  method: 'post', path: '/pengelola/pencocokan/{{pengelolaMatchRegistrationId}}', auth: 'pengelola',
  body: { tutorId: 'tt-rina' },
  tests: allow(200, 409, 422),
  docs: 'Boleh mengganti tutor sebelum penawaran dikirim.',
});

r(P4, 1, '01 Daftar Penawaran', { path: '/pengelola/penawaran', auth: 'pengelola', tests: ok(200) + objectBody(['unsent', 'waiting', 'history']) });
r(P4, 2, '02 Draf Penawaran', { path: '/pengelola/penawaran/draf/{{pengelolaMatchRegistrationId}}', auth: 'pengelola', tests: allow(200, 404), docs: 'Butuh tutor terpilih dari folder Pencocokan.' });
r(P4, 3, '03 Kirim Penawaran', {
  method: 'post', path: '/pengelola/penawaran', auth: 'pengelola',
  body: { registrationId: '{{pengelolaMatchRegistrationId}}', message: 'Silakan konfirmasi (Bruno).' },
  tests: allow(200, 409, 422),
  script: `const b = res.getBody();\nif (res.getStatus() === 200) bru.setVar("pengelolaNewOfferId", b.id || "");`,
  docs: '`409 no_match` bila tutor belum dipilih, `409 already_sent` bila penawaran sudah ada.',
});
r(P4, 4, '04 Detail Penawaran', { path: '/pengelola/penawaran/{{pengelolaNewOfferId}}', auth: 'pengelola', tests: allow(200, 404) });
r(P4, 5, '05 Catat Penawaran Diterima', { method: 'post', path: '/pengelola/penawaran/{{pengelolaNewOfferId}}/diterima', auth: 'pengelola', tests: allow(200, 404, 409) });
r(P4, 6, '06 Catat Penawaran Ditolak', {
  method: 'post', path: '/pengelola/penawaran/{{pengelolaOfferId}}/ditolak', auth: 'pengelola',
  body: { reason: 'jadwal_bentrok', note: 'Bentrok dengan jadwal lain.' },
  tests: allow(200, 404, 409, 422),
  docs: 'Memakai penawaran riwayat; `409 already_answered` bila sudah dijawab.',
});

r(P5, 1, '01 Papan Jadwal', { path: '/pengelola/jadwal', auth: 'pengelola', tests: ok(200) + objectBody(['toSchedule', 'requests', 'active']) });
r(P5, 2, '02 Draf Pair Aktif', { path: '/pengelola/jadwal/{{pengelolaPairId}}', auth: 'pengelola', tests: allow(200, 404) });
r(P5, 3, '03 Draf dari Penawaran', { path: '/pengelola/jadwal/draf/{{pengelolaNewOfferId}}', auth: 'pengelola', tests: allow(200, 404), docs: 'Butuh penawaran diterima dari folder Penawaran.' });
r(P5, 4, '04 Simpan Jadwal', {
  method: 'put', path: '/pengelola/jadwal', auth: 'pengelola',
  pre: `const d = new Date(); d.setDate(d.getDate() + 14); bru.setVar("futureDate", d.toISOString().slice(0, 10));`,
  body: {
    draft: { offerId: '{{pengelolaNewOfferId}}' },
    sessions: [
      { subject: 'Bahasa Inggris', day: 'Selasa', start: '15.00', end: '16.30' },
      { subject: 'Bahasa Inggris', day: 'Jumat', start: '15.00', end: '16.30' },
    ],
    effectiveFrom: '{{futureDate}}',
  },
  tests: allow(200, 400, 404, 409, 422),
  docs: 'Membuat PairSession dan mematerialisasi sesi. Bentrok tutor/siswa → `409 schedule_conflict`.',
});
r(P5, 5, '05 Detail Review Pengajuan', { path: '/pengelola/pengajuan-jadwal/{{pengelolaChangeRequestId}}', auth: 'pengelola', tests: allow(200, 404) + objectBody(['request', 'fromSession', 'toSession', 'conflict']) });
r(P5, 6, '06 Setujui Pengajuan', {
  method: 'post', path: '/pengelola/pengajuan-jadwal/{{pengelolaChangeRequestId}}', auth: 'pengelola',
  body: { approved: true },
  tests: allow(200, 404, 409),
  docs: 'Menyetujui membuat status `konfirmasi_tutor`/`konfirmasi_wali`; perubahan baru berlaku setelah pihak lawan konfirmasi.',
});

r(P6, 1, '01 Rekap Presensi', { path: '/pengelola/presensi', auth: 'pengelola', tests: ok(200) + objectBody(['months', 'objections']) });
r(P6, 2, '02 Rekap Presensi per Bulan', { path: '/pengelola/presensi', auth: 'pengelola', query: { bulan: '{{pengelolaMonth}}' }, tests: ok(200) });
r(P6, 3, '03 Finalisasi Presensi', { method: 'post', path: '/pengelola/presensi/final', auth: 'pengelola', body: { bulan: '{{pengelolaMonth}}' }, status: 200, docs: 'Memfinalisasi presensi tervalidasi yang belum final pada bulan itu.' });
r(P6, 4, '04 Daftar Koreksi', { path: '/pengelola/koreksi-presensi', auth: 'pengelola', query: { status: 'menunggu' }, tests: ok(200) + arrayBody() });
r(P6, 5, '05 Detail Koreksi', { path: '/pengelola/koreksi-presensi/{{pengelolaCorrectionId}}', auth: 'pengelola', tests: allow(200, 404), docs: '`404` bila belum ada koreksi; jalankan alur presensi tutor dulu.' });
r(P6, 6, '06 Putuskan Koreksi', {
  method: 'post', path: '/pengelola/koreksi-presensi/{{pengelolaCorrectionId}}', auth: 'pengelola',
  body: { decision: 'setujui', note: 'Diperbaiki (Bruno).' },
  tests: allow(200, 404, 409),
});
r(P6, 7, '07 Detail Keberatan', { path: '/pengelola/presensi/{{pengelolaObjectionSessionId}}/keberatan', auth: 'pengelola', tests: allow(200, 404), docs: '`404` bila sesi tidak sedang berstatus `keberatan`.' });
r(P6, 8, '08 Tinjau Keberatan', {
  method: 'post', path: '/pengelola/presensi/{{pengelolaObjectionSessionId}}/keberatan', auth: 'pengelola',
  body: { corrected: true, actualStart: '16.00', actualEnd: '16.45', note: 'Durasi dikoreksi sesuai keberatan (Bruno).' },
  tests: allow(200, 404, 409),
});

r(P7, 1, '01 Siapkan Pengajuan (wali)', {
  method: 'post', path: '/wali/jadwal/ps-pr-fikri-bahasa-inggris/berhenti', auth: 'wali',
  pre: `const d = new Date(); d.setDate(d.getDate() + 20); const f = (x) => x.toISOString().slice(0, 10);
bru.setVar("futureDate", f(d)); d.setDate(d.getDate() + 7); bru.setVar("futureDate2", f(d));`,
  body: { type: 'cuti', effectiveFrom: '{{futureDate}}', until: '{{futureDate2}}', reason: 'Keperluan keluarga (Bruno).' },
  tests: allow(200, 409),
  script: `const b = res.getBody();\nif (res.getStatus() === 200) bru.setVar("pengelolaStopRequestId", b.id || "");`,
  docs: 'Menyiapkan data agar keputusan pengelola bisa diuji. Memakai pasangan Fikri.',
});
r(P7, 2, '02 Daftar Pengajuan Berhenti', {
  path: '/pengelola/pengajuan-berhenti', auth: 'pengelola', query: { status: 'menunggu' },
  tests: ok(200) + arrayBody(),
  script: `const b = res.getBody();\nif (!bru.getVar("pengelolaStopRequestId") && Array.isArray(b) && b[0]) bru.setVar("pengelolaStopRequestId", b[0].id);`,
});
r(P7, 3, '03 Detail Pengajuan Berhenti', { path: '/pengelola/pengajuan-berhenti/{{pengelolaStopRequestId}}', auth: 'pengelola', tests: allow(200, 404), docs: '`200` bila request 01 berhasil membuat pengajuan.' });
r(P7, 4, '04 Putuskan Pengajuan', {
  method: 'post', path: '/pengelola/pengajuan-berhenti/{{pengelolaStopRequestId}}', auth: 'pengelola',
  body: { decision: 'setujui', note: 'Disetujui (Bruno).' },
  tests: allow(200, 404, 409),
});

r(P8, 1, '01 Rekap Honor', { path: '/pengelola/honor', auth: 'pengelola', tests: ok(200) + objectBody(['state', 'months']) });
r(P8, 2, '02 Rekap Honor per Bulan', { path: '/pengelola/honor', auth: 'pengelola', query: { bulan: '{{pengelolaHonorMonth}}' }, tests: ok(200) });
r(P8, 3, '03 Hitung Honor', { method: 'post', path: '/pengelola/honor/hitung', auth: 'pengelola', body: { bulan: '{{pengelolaHonorMonth}}' }, tests: allow(200, 400, 404, 409), docs: 'Menghitung ulang honor dari presensi final. `409 honor_locked` bila ada tutor yang sudah dikonfirmasi/dibayar pada bulan itu.' });
r(P8, 4, '04 Detail Honor Tutor', {
  method: 'get', path: '/pengelola/honor/{{pengelolaHonorMonth}}/{{pengelolaHonorTutorId}}', auth: 'pengelola',
  tests: `test("status sesuai (200 / 404)", function () {\n  expect([200, 404]).to.include(res.getStatus());\n});\ntest("field saat 200", function () {\n  if (res.getStatus() !== 200) return;\n  ["lines", "status", "total"].forEach((key) => expect(res.getBody()).to.have.property(key));\n});`,
  docs: '`404` bila tutor belum punya baris honor pada bulan itu.',
});

r(P9, 1, '01 Daftar Tutor', { path: '/pengelola/tutor', auth: 'pengelola', tests: ok(200) + arrayBody() });
r(P9, 2, '02 Filter Tutor', { path: '/pengelola/tutor', auth: 'pengelola', query: { query: 'Budi', subject: 'Matematika', district: 'Bangkalan', status: 'aktif' }, tests: ok(200) });
r(P9, 3, '03 Detail Tutor', { path: '/pengelola/tutor/{{pengelolaTutorId}}', auth: 'pengelola', tests: ok(200) + objectBody(['id', 'name', 'subjects', 'activeSchedules']) });
r(P9, 4, '04 Ubah Tutor', {
  method: 'put', path: '/pengelola/tutor/{{pengelolaTutorId}}', auth: 'pengelola',
  body: {
    name: 'Kak Budi Santoso',
    phone: '0812-1111-2222',
    email: 'budi.santoso@gmail.com',
    education: 'S1 Pendidikan Matematika · Univ. Negeri Surabaya',
    subjects: ['Matematika', 'IPA'],
    levels: ['SMP', 'SMA'],
    days: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],
    from: '15.00',
    until: '21.00',
    address: 'Jl. Trunojoyo No. 10, Bangkalan',
    rate: 60000,
  },
  tests: allow(200, 409, 422),
});
r(P9, 5, '05 Ubah Status Tutor', { method: 'patch', path: '/pengelola/tutor/{{pengelolaTutorId}}/status', auth: 'pengelola', body: { status: 'aktif' }, tests: allow(200, 409) });
r(P9, 6, '06 Buat Tutor Baru', {
  method: 'post', path: '/pengelola/tutor', auth: 'pengelola',
  pre: `const s = String(Date.now());
bru.setVar("uniqueSuffix", s);
bru.setVar("uniqueEmail", "tutor+" + s + "@contoh.id");
bru.setVar("uniqueUsername", "tutor_" + s);`,
  body: {
    name: 'Kak Bruno {{uniqueSuffix}}',
    phone: '0812-0000-0000',
    email: '{{uniqueEmail}}',
    education: 'S1 Pendidikan (Bruno)',
    subjects: ['Matematika'],
    levels: ['SMP'],
    days: ['Senin', 'Rabu'],
    from: '15.00',
    until: '20.00',
    address: 'Jl. Bruno No. 1, Bangkalan',
    rate: 60000,
  },
  status: 201,
  docs: 'Membuat tutor sekaligus akun login dengan password sementara acak. Email wajib dan harus unik.',
});
r(P9, 7, '07 Daftar Siswa', { path: '/pengelola/siswa', auth: 'pengelola', tests: ok(200) + arrayBody() });
r(P9, 8, '08 Filter Siswa', { path: '/pengelola/siswa', auth: 'pengelola', query: { query: 'Aisyah', subject: 'Matematika', district: 'Bangkalan', status: 'aktif' }, tests: ok(200) });
r(P9, 9, '09 Detail Siswa', { path: '/pengelola/siswa/{{pengelolaStudentId}}', auth: 'pengelola', tests: ok(200) + objectBody(['id', 'guardian', 'lessons']) });
r(P9, 10, '10 Ubah Status Siswa', { method: 'patch', path: '/pengelola/siswa/{{pengelolaStudentId}}/status', auth: 'pengelola', body: { status: 'aktif' }, tests: allow(200, 409), docs: 'Penonaktifan ditolak `409 active_schedule` bila masih ada jadwal aktif.' });

r(P10, 1, '01 Siswa yang Bisa Ditautkan', { path: '/pengelola/akun/siswa', auth: 'pengelola', tests: ok(200) + arrayBody() });
r(P10, 2, '02 Daftar Akun', { path: '/pengelola/akun', auth: 'pengelola', tests: ok(200) + objectBody(['counts', 'items']) });
r(P10, 3, '03 Filter Akun', { path: '/pengelola/akun', auth: 'pengelola', query: { peran: 'wali', q: 'Sari' }, tests: ok(200) });
r(P10, 4, '04 Detail Akun', { path: '/pengelola/akun/{{pengelolaWaliAccountId}}', auth: 'pengelola', tests: ok(200) + objectBody(['id', 'role', 'students']) });
r(P10, 5, '05 Buat Akun Wali', {
  method: 'post', path: '/pengelola/akun', auth: 'pengelola',
  pre: `const s = String(Date.now());
bru.setVar("uniqueSuffix", s);
bru.setVar("uniqueEmail", "wali+" + s + "@contoh.id");
bru.setVar("uniqueUsername", "wali_" + s);`,
  body: {
    role: 'wali',
    name: 'Wali Bruno {{uniqueSuffix}}',
    email: '{{uniqueEmail}}',
    username: '{{uniqueUsername}}',
    phone: '0812-0000-0001',
    studentIds: ['s-aisyah'],
  },
  status: 201,
  script: `const b = res.getBody();\nif ([200, 201].includes(res.getStatus())) bru.setVar("pengelolaNewAccountId", b.id || "");`,
  docs: 'Membuat akun baru; password sementara dikirim lewat email/WhatsApp dan tidak dikembalikan API.',
});
r(P10, 6, '06 Ubah Akun Baru', {
  method: 'put', path: '/pengelola/akun/{{pengelolaNewAccountId}}', auth: 'pengelola',
  body: {
    role: 'wali',
    name: 'Wali Bruno {{uniqueSuffix}}',
    email: '{{uniqueEmail}}',
    username: '{{uniqueUsername}}',
    phone: '0812-0000-0001',
    studentIds: ['s-aisyah', 's-fikri'],
  },
  tests: allow(200, 404, 409, 422),
});
r(P10, 7, '07 Reset Password Akun Baru', { method: 'post', path: '/pengelola/akun/{{pengelolaNewAccountId}}/reset-password', auth: 'pengelola', tests: allow(200, 404), docs: 'Password acak baru dikirim lewat email; akun seed tidak disentuh.' });
r(P10, 8, '08 Ubah Status Akun Baru', { method: 'patch', path: '/pengelola/akun/{{pengelolaNewAccountId}}/status', auth: 'pengelola', body: { status: 'aktif' }, tests: allow(200, 404, 409) });
r(P10, 9, '09 Tautkan Siswa', { method: 'put', path: '/pengelola/akun/{{pengelolaNewAccountId}}/siswa', auth: 'pengelola', body: { siswaIds: ['s-aisyah', 's-fikri'] }, tests: allow(200, 404, 409, 422) });

r(P11, 1, '01 Riwayat Les', { path: '/pengelola/riwayat-les', auth: 'pengelola', tests: ok(200) + objectBody(['months', 'sessions', 'byTutor']) });
r(P11, 2, '02 Riwayat Les Terfilter', { path: '/pengelola/riwayat-les', auth: 'pengelola', query: { bulan: '{{pengelolaMonth}}', tutorId: '{{pengelolaHonorTutorId}}', siswaId: '{{pengelolaStudentId}}' }, tests: ok(200) });
r(P11, 3, '03 Ringkasan Keuangan', { path: '/pengelola/laporan-keuangan', auth: 'pengelola', tests: ok(200) + objectBody(['state', 'months']) });
r(P11, 4, '04 Ringkasan Keuangan per Bulan', { path: '/pengelola/laporan-keuangan', auth: 'pengelola', query: { bulan: '{{pengelolaMonth}}' }, tests: ok(200) });
r(P11, 5, '05 Unduh Laporan PDF', { method: 'post', path: '/pengelola/laporan-keuangan/unduh', auth: 'pengelola', body: { month: '{{pengelolaMonthStart}}', type: 'lengkap', format: 'pdf' }, tests: allow(200, 404), docs: 'Membuat berkas PDF sungguhan dan mengembalikan URL storage.' });
r(P11, 6, '06 Unduh Laporan XLSX', { method: 'post', path: '/pengelola/laporan-keuangan/unduh', auth: 'pengelola', body: { month: '{{pengelolaMonthStart}}', type: 'ringkasan', format: 'xlsx' }, tests: allow(200, 404) });

r(P12, 1, '01 Tarif', { path: '/pengelola/tarif', auth: 'pengelola', tests: ok(200) + objectBody(['rates']) });
r(P12, 2, '02 Simpan Tarif', {
  method: 'put', path: '/pengelola/tarif', auth: 'pengelola',
  body: {
    rates: [
      { level: 'SD', subject: null, pricePerSession: 50000 },
      { level: 'SMP', subject: null, pricePerSession: 75000 },
      { level: 'SMA', subject: null, pricePerSession: 90000 },
    ],
  },
  tests: allow(200, 422),
});
r(P12, 3, '03 Daftar Tagihan Siswa', { path: '/pengelola/tagihan', auth: 'pengelola', tests: ok(200) + objectBody(['months', 'unpaid', 'partial']) });
r(P12, 4, '04 Tagihan per Bulan', { path: '/pengelola/tagihan', auth: 'pengelola', query: { bulan: '{{pengelolaMonth}}' }, tests: ok(200) });
r(P12, 5, '05 Detail Tagihan', { path: '/pengelola/tagihan/{{pengelolaBillId}}', auth: 'pengelola', tests: allow(200, 404) + objectBody(['id', 'items', 'payments']) });
r(P12, 6, '06 Terbitkan Tagihan', { method: 'post', path: '/pengelola/tagihan/terbitkan', auth: 'pengelola', body: { month: '{{futureMonth}}' }, tests: allow(200, 409), docs: 'Idempoten per siswa + periode; `409 already_generated` bila tidak ada tagihan baru.' });
r(P12, 7, '07 Catat Pembayaran (JSON)', {
  method: 'post', path: '/pengelola/tagihan/{{pengelolaBillId}}/pembayaran', auth: 'pengelola',
  body: { amount: '@@RAW:{{pengelolaBillRemaining}}@@', paidAt: '{{pengelolaMonthStart}}T00:00:00.000Z', method: 'Tunai di LBB' },
  tests: allow(200, 400),
  docs: 'Melunasi sisa tagihan. Versi multipart dengan bukti ada di folder 95 Manual.',
});

r(P13, 1, '01 Daftar Pengaturan Notifikasi', { path: '/pengelola/pengaturan-notifikasi', auth: 'pengelola', tests: ok(200) + arrayBody() });
r(P13, 2, '02 Detail Pengaturan', { path: '/pengelola/pengaturan-notifikasi/{{pengelolaSettingId}}', auth: 'pengelola', tests: allow(200, 404) });
r(P13, 3, '03 Simpan Pengaturan', { method: 'put', path: '/pengelola/pengaturan-notifikasi/{{pengelolaSettingId}}', auth: 'pengelola', body: { enabled: true, channel: 'whatsapp' }, tests: allow(200, 404, 422) });
r(P13, 4, '04 Jalankan Pengingat', { method: 'post', path: '/pengelola/pengingat/jalankan', auth: 'pengelola', tests: ok(200) + objectBody(['enabled', 'schedule']) });
r(P13, 5, '05 Riwayat Notifikasi', { path: '/pengelola/riwayat-notifikasi', auth: 'pengelola', tests: ok(200) + objectBody(['failed', 'sent']) });
r(P13, 6, '06 Filter Riwayat Notifikasi', { path: '/pengelola/riwayat-notifikasi', auth: 'pengelola', query: { status: 'gagal', jenis: 'pengingat-presensi', periode: 'bulan-ini' }, tests: ok(200) });
r(P13, 7, '07 Detail Log', { path: '/pengelola/riwayat-notifikasi/{{pengelolaLogId}}', auth: 'pengelola', tests: allow(200, 404) });
r(P13, 8, '08 Kirim Ulang Satu Log', { method: 'post', path: '/pengelola/riwayat-notifikasi/{{pengelolaLogId}}/kirim-ulang', auth: 'pengelola', tests: allow(200, 404, 409), docs: 'Log `permanent` tetap gagal dan membalas `409 resend_failed`.' });
r(P13, 9, '09 Kirim Ulang Semua Gagal', { method: 'post', path: '/pengelola/riwayat-notifikasi/kirim-ulang', auth: 'pengelola', body: { periode: 'bulan-ini' }, tests: allow(200, 409) });

r(P14, 1, '01 Daftar Notifikasi', { path: '/pengelola/notifikasi', auth: 'pengelola', tests: ok(200) + objectBody(['unread', 'read']) });
r(P14, 2, '02 Tandai Dibaca', { method: 'post', path: '/pengelola/notifikasi/{{pengelolaNotificationId}}/dibaca', auth: 'pengelola', tests: allow(200, 404) });
r(P14, 3, '03 Tandai Semua Dibaca', { method: 'post', path: '/pengelola/notifikasi/dibaca-semua', auth: 'pengelola', tests: ok(200) });
r(P14, 4, '04 Tandai Dibaca (alias)', { method: 'post', path: '/pengelola/notifikasi/{{pengelolaNotificationId}}/read', auth: 'pengelola', tests: allow(200, 404), docs: 'Alias deprecated.' });
r(P14, 5, '05 Tandai Semua Dibaca (alias)', { method: 'post', path: '/pengelola/notifikasi/read-all', auth: 'pengelola', tests: ok(200), docs: 'Alias deprecated.' });

/* ------------------------------------------------------------------------- */
/* 50 Alur End-to-End                                                        */
/* ------------------------------------------------------------------------- */
const EA = '50 Alur End-to-End/A. Wali ajukan -> Tutor konfirmasi';
const EB = '50 Alur End-to-End/B. Tutor ajukan -> Wali konfirmasi';

r(EA, 1, '01 Ambil Jadwal Wali', {
  path: '/wali/jadwal', auth: 'wali',
  script: `const b = res.getBody();
const pending = new Set((b.pendingRequests || []).map((x) => x.routineId));
const routine = (b.routines || []).find((x) => !pending.has(x.id));
if (!routine) throw new Error("Tidak ada rutin tanpa pengajuan berjalan. Jalankan npm run db:seed lalu ulangi.");
bru.setVar("e2eWaliRoutineId", routine.id);
bru.setVar("e2eWaliRoutineLabel", routine.subject + " · hari " + routine.weekday + " " + routine.startTime);`,
  tests: ok(200),
});
r(EA, 2, '02 Wali Ajukan Perubahan', {
  method: 'post', path: '/wali/pengajuan-jadwal', auth: 'wali',
  body: { routineId: '{{e2eWaliRoutineId}}', scope: 'sekali', day: 'Minggu', startTime: '08.00', reason: 'Tes alur konfirmasi dari Bruno.' },
  script: `const b = res.getBody();
if (res.getStatus() !== 200) throw new Error("Gagal mengajukan perubahan: " + JSON.stringify(b));
bru.setVar("e2eWaliRequestId", b.id);`,
  tests: ok(200) + `\ntest("masuk ke pengelola", function () {\n  expect(res.getBody().status).to.equal("ditinjau_pengelola");\n  expect(res.getBody().initiatedByRole).to.equal("wali");\n});`,
});
r(EA, 3, '03 Pengelola Setujui', {
  method: 'post', path: '/pengelola/pengajuan-jadwal/{{e2eWaliRequestId}}', auth: 'pengelola',
  body: { approved: true },
  tests: ok(200) + `\ntest("menunggu konfirmasi tutor", function () {\n  expect(res.getBody().status).to.equal("konfirmasi_tutor");\n});`,
});
r(EA, 4, '04 Tutor Lihat Detail', {
  path: '/tutor/pengajuan-jadwal/{{e2eWaliRequestId}}', auth: 'tutor',
  tests: ok(200) + `\ntest("status & pengaju benar", function () {\n  expect(res.getBody().status).to.equal("konfirmasi_tutor");\n  expect(res.getBody().initiatedByRole).to.equal("wali");\n});`,
});
r(EA, 5, '05 Tutor Konfirmasi', {
  method: 'post', path: '/tutor/pengajuan-jadwal/{{e2eWaliRequestId}}/konfirmasi', auth: 'tutor',
  body: { approved: true, note: 'Jadwal baru cocok.' },
  tests: ok(200) + `\ntest("disetujui & diterapkan", function () {\n  expect(res.getBody().status).to.equal("disetujui");\n  expect(res.getBody().confirmations.tutor).to.be.a("string");\n});`,
});

r(EB, 1, '01 Ambil Jadwal Tutor', {
  path: '/tutor/jadwal', auth: 'tutor',
  script: `const b = res.getBody();
const sessions = (b.days || []).flatMap((d) => d.sessions || []);
const session = sessions.find((x) => x.student?.name === "Aisyah Putri" && x.subject === "IPA") || sessions.find((x) => x.student?.name === "Aisyah Putri");
if (!session) throw new Error("Sesi Aisyah Putri tidak ditemukan. Jalankan npm run db:seed lalu ulangi.");
bru.setVar("e2eTutorSessionId", session.routineId);`,
  tests: ok(200),
});
r(EB, 2, '02 Tutor Ajukan Perubahan', {
  method: 'post', path: '/tutor/pengajuan-jadwal', auth: 'tutor',
  body: { sessionId: '{{e2eTutorSessionId}}', scope: 'sekali', day: 'Sabtu', startTime: '11.00', reason: 'Tes alur konfirmasi dari Bruno.' },
  script: `const b = res.getBody();
if (res.getStatus() !== 200) throw new Error("Gagal mengajukan perubahan: " + JSON.stringify(b));
bru.setVar("e2eTutorRequestId", b.id);`,
  tests: ok(200) + `\ntest("masuk ke pengelola", function () {\n  expect(res.getBody().status).to.equal("ditinjau_pengelola");\n  expect(res.getBody().initiatedByRole).to.equal("tutor");\n});`,
});
r(EB, 3, '03 Pengelola Setujui', {
  method: 'post', path: '/pengelola/pengajuan-jadwal/{{e2eTutorRequestId}}', auth: 'pengelola',
  body: { approved: true },
  tests: ok(200) + `\ntest("menunggu konfirmasi wali", function () {\n  expect(res.getBody().status).to.equal("konfirmasi_wali");\n});`,
});
r(EB, 4, '04 Wali Lihat Detail', {
  path: '/wali/pengajuan-jadwal/{{e2eTutorRequestId}}', auth: 'wali',
  tests: ok(200) + `\ntest("status & pengaju benar", function () {\n  expect(res.getBody().status).to.equal("konfirmasi_wali");\n  expect(res.getBody().initiatedByRole).to.equal("tutor");\n});`,
});
r(EB, 5, '05 Wali Konfirmasi', {
  method: 'post', path: '/wali/pengajuan-jadwal/{{e2eTutorRequestId}}/konfirmasi', auth: 'wali',
  body: { approved: true, note: 'Jadwal baru cocok.' },
  tests: ok(200) + `\ntest("disetujui & diterapkan", function () {\n  expect(res.getBody().status).to.equal("disetujui");\n  expect(res.getBody().confirmations.wali).to.be.a("string");\n});`,
});

/* ------------------------------------------------------------------------- */
/* 60 Payment Gateway (Mock)                                                 */
/* ------------------------------------------------------------------------- */
const G = '60 Payment Gateway (Mock)';

r(G, 1, '01 Ambil Tagihan untuk Uji Gateway', {
  path: '/wali/tagihan', auth: 'wali',
  script: `const b = res.getBody();
const bill = b.priority || (b.others || [])[0];
if (!bill) throw new Error("Seed tidak punya tagihan.");
const remaining = bill.total - bill.paid;
if (remaining <= 0) throw new Error("Tagihan sudah lunas. Jalankan npm run db:seed lalu ulangi.");
bru.setVar("gwBillId", bill.id);
bru.setVar("gwBillPaidBefore", String(bill.paid));
bru.setVar("gwAmount", String(Math.min(1000, remaining)));`,
  tests: ok(200) + `\ntest("variabel terisi", function () {\n  expect(bru.getVar("gwBillId")).to.be.a("string").and.not.empty;\n  expect(Number(bru.getVar("gwAmount"))).to.be.greaterThan(0);\n});`,
  docs: 'Folder ini membutuhkan `PAYMENT_PROVIDER=mock` (default). Jalankan setelah **00 Bootstrap**, atau login wali lewat Bootstrap lebih dulu.',
});

r(G, 2, '02 Buat Pembayaran Menunggu', {
  method: 'post', path: '/wali/tagihan/{{gwBillId}}/bayar', auth: 'wali',
  body: { nominal: '@@RAW:{{gwAmount}}@@', simulatePending: true },
  script: `const b = res.getBody();
if (res.getStatus() === 200 && b.payment) {
  bru.setVar("gwOrderId", b.payment.id);
  bru.setVar("gwAmount", String(b.payment.amount));
  bru.setVar("gwBillPaidBefore", String(b.bill.paid));
}`,
  tests: ok(200) + `\ntest("transaksi menunggu & tagihan belum berubah", function () {\n  const b = res.getBody();\n  expect(b.payment.status).to.equal("menunggu");\n  expect(b.payment.provider).to.equal("mock");\n  expect(b.payment.expiresAt).to.be.a("string");\n  expect(b.bill.paid).to.equal(Number(bru.getVar("gwBillPaidBefore")));\n});`,
  docs: '`simulatePending` hanya berlaku di mock dan dipakai untuk menguji webhook. Pada Midtrans, transaksi memang selalu `menunggu` sampai dibayar.',
});

r(G, 3, '03 Cek Transaksi Masih Menunggu', {
  path: '/wali/pembayaran/{{gwOrderId}}', auth: 'wali',
  tests: ok(200) + `\ntest("status menunggu", function () {\n  expect(res.getBody().payment.status).to.equal("menunggu");\n});`,
});

r(G, 4, '04 Webhook Nominal Salah', {
  method: 'post', path: '/publik/pembayaran/mock',
  pre: `bru.setVar("gwWrongAmount", String(Number(bru.getVar("gwAmount")) + 1));`,
  body: { orderId: '{{gwOrderId}}', amount: '@@RAW:{{gwWrongAmount}}@@', status: 'berhasil' },
  tests: ok(200) + `\ntest("diabaikan karena nominal beda", function () {\n  expect(res.getBody().ignored).to.equal(true);\n  expect(res.getBody().reason).to.equal("amount_mismatch");\n});`,
  docs: 'Nominal webhook wajib sama dengan nominal transaksi; jika tidak, status tidak berubah.',
});

r(G, 5, '05 Webhook Sukses', {
  method: 'post', path: '/publik/pembayaran/mock',
  body: { orderId: '{{gwOrderId}}', amount: '@@RAW:{{gwAmount}}@@', status: 'berhasil' },
  tests: ok(200) + `\ntest("transaksi berhasil", function () {\n  expect(res.getBody().status).to.equal("berhasil");\n});`,
});

r(G, 6, '06 Verifikasi Tagihan Bertambah', {
  path: '/wali/pembayaran/{{gwOrderId}}', auth: 'wali',
  script: `const b = res.getBody();
const remaining = b.bill.total - b.bill.paid;
bru.setVar("gwBillPaidAfter", String(b.bill.paid));
bru.setVar("gwAmount2", String(Math.min(500, remaining || 500)));`,
  tests: ok(200) + `\ntest("berhasil & paid bertambah tepat sekali", function () {\n  const b = res.getBody();\n  expect(b.payment.status).to.equal("berhasil");\n  expect(b.bill.paid).to.equal(Number(bru.getVar("gwBillPaidBefore")) + Number(bru.getVar("gwAmount")));\n});`,
});

r(G, 7, '07 Webhook Sukses Ganda', {
  method: 'post', path: '/publik/pembayaran/mock',
  body: { orderId: '{{gwOrderId}}', amount: '@@RAW:{{gwAmount}}@@', status: 'berhasil' },
  tests: ok(200) + `\ntest("idempotent", function () {\n  expect(res.getBody().ignored).to.equal(true);\n  expect(res.getBody().status).to.equal("berhasil");\n});`,
  docs: 'Midtrans dapat mengirim notifikasi yang sama lebih dari sekali. Transaksi final tidak boleh menambah `bill.paid` lagi.',
});

r(G, 8, '08 Verifikasi Tidak Dobel', {
  path: '/wali/pembayaran/{{gwOrderId}}', auth: 'wali',
  tests: ok(200) + `\ntest("paid tidak berubah", function () {\n  expect(res.getBody().bill.paid).to.equal(Number(bru.getVar("gwBillPaidAfter")));\n});`,
});

r(G, 9, '09 Buat Transaksi Kedua', {
  method: 'post', path: '/wali/tagihan/{{gwBillId}}/bayar', auth: 'wali',
  body: { nominal: '@@RAW:{{gwAmount2}}@@', simulatePending: true },
  script: `const b = res.getBody();
if (res.getStatus() === 200 && b.payment) {
  bru.setVar("gwOrderId2", b.payment.id);
  bru.setVar("gwAmount2", String(b.payment.amount));
}`,
  tests: ok(200) + `\ntest("transaksi kedua menunggu", function () {\n  expect(res.getBody().payment.status).to.equal("menunggu");\n});`,
});

r(G, 10, '10 Webhook Kedaluwarsa', {
  method: 'post', path: '/publik/pembayaran/mock',
  body: { orderId: '{{gwOrderId2}}', amount: '@@RAW:{{gwAmount2}}@@', status: 'kedaluwarsa' },
  tests: ok(200) + `\ntest("kedaluwarsa", function () {\n  expect(res.getBody().status).to.equal("kedaluwarsa");\n});`,
});

r(G, 11, '11 Pastikan Tagihan Tidak Berubah', {
  path: '/wali/pembayaran/{{gwOrderId2}}', auth: 'wali',
  tests: ok(200) + `\ntest("gagal tidak menambah paid", function () {\n  expect(res.getBody().payment.status).to.equal("kedaluwarsa");\n  expect(res.getBody().bill.paid).to.equal(Number(bru.getVar("gwBillPaidAfter")));\n});`,
});

r(G, 12, '12 Endpoint Midtrans Nonaktif di Mock', {
  method: 'post', path: '/publik/pembayaran/midtrans',
  body: { order_id: 'TRX-00000000-0000', status_code: '200', gross_amount: '1000.00', transaction_status: 'settlement', signature_key: '0'.repeat(128) },
  tests: allow(401, 404),
  docs: 'Dengan `PAYMENT_PROVIDER=mock`, endpoint Midtrans mengembalikan `404`. Setelah provider Midtrans aktif, signature palsu ditolak `401`.',
});

/* ------------------------------------------------------------------------- */
/* 95 Manual                                                                 */
/* ------------------------------------------------------------------------- */
const M = '95 Manual';

r(M, 1, '01 Unggah Foto Profil', { method: 'put', path: '/auth/me/foto', auth: 'wali', multipart: { file: '@file(./fixtures/sample.png)' }, tests: allow(200, 422), docs: 'JPG/PNG/WEBP maks. 2 MB. Memakai fixture `fixtures/sample.png`.' });
r(M, 2, '02 Hapus Foto Profil', { method: 'delete', path: '/auth/me/foto', auth: 'wali', status: 204, docs: 'Menghapus foto dan mengembalikan `avatarUrl` menjadi `null`.' });
r(M, 3, '03 Unggah Dokumentasi Tutor', { method: 'post', path: '/tutor/dokumentasi', auth: 'tutor', multipart: { file: '@file(./fixtures/sample.pdf)' }, status: 201, docs: 'Mengembalikan `{ name, size, url }` untuk dilampirkan ke presensi.' });
r(M, 4, '04 Unggah Foto Tutor', { method: 'put', path: '/pengelola/tutor/{{pengelolaTutorId}}/foto', auth: 'pengelola', multipart: { file: '@file(./fixtures/sample.png)' }, tests: allow(200, 404, 422) });
r(M, 5, '05 Bayar Honor (multipart)', {
  method: 'post', path: '/pengelola/honor/{{pengelolaHonorMonth}}/{{pengelolaHonorTutorId}}/bayar', auth: 'pengelola',
  multipart: { method: 'transfer', paidAt: '2026-12-05', amount: '{{pengelolaHonorRemaining}}', proof: '@file(./fixtures/sample.pdf)' },
  tests: allow(200, 400, 404),
  pre: `bru.setVar("pengelolaHonorRemaining", "1000");`,
  docs: '`amount` adalah total kumulatif yang sudah dibayar. Nilai 1000 hanya contoh; sesuaikan dengan sisa honor. `404` bila bulan itu belum punya rincian honor.',
});
r(M, 6, '06 Catat Pembayaran Tagihan (multipart)', {
  method: 'post', path: '/pengelola/tagihan/{{pengelolaBillId}}/pembayaran', auth: 'pengelola',
  multipart: { amount: '{{pengelolaBillRemaining}}', paidAt: '2026-12-05T00:00:00.000Z', method: 'Transfer bank', proof: '@file(./fixtures/sample.pdf)' },
  tests: allow(200, 400),
  docs: 'Mengirim bukti pembayaran sebagai multipart `proof` (JPG/PNG/PDF maks. 5 MB).',
});
r(M, 7, '07 Unduh Kuitansi', { path: '/wali/pembayaran/{{waliTrxId}}/kuitansi', auth: 'wali', tests: allow(200, 404), docs: 'Membuat PDF kuitansi lalu mengembalikan URL storage.' });
r(M, 8, '08 Unduh Laporan Keuangan', { method: 'post', path: '/pengelola/laporan-keuangan/unduh', auth: 'pengelola', body: { month: '{{pengelolaMonthStart}}', type: 'lengkap', format: 'xlsx' }, tests: allow(200, 404) });
r(M, 9, '09 SSE Events', { path: '/events', auth: 'wali', tests: null, docs: 'Server-Sent Events. Jangan dijalankan lewat Run All karena koneksi tidak ditutup. Uji manual dengan curl:\n\ncurl -N http://localhost:4000/events -H "Authorization: Bearer $WALI_TOKEN"' });
r(M, 10, '10 Ganti Password', { method: 'post', path: '/auth/ganti-password', auth: 'wali', body: { currentPassword: 'pintara123', newPassword: 'pintara1234' }, tests: allow(204, 400, 422), docs: 'PERINGATAN: mengubah password akun wali seed. Kembalikan dengan request ini (currentPassword `pintara1234`) atau seed ulang.' });
r(M, 11, '11 Lupa Password', { method: 'post', path: '/auth/lupa-password', body: { identifier: 'dewi.ananda' }, status: 204, docs: 'Selalu `204`. Memakai akun Dewi agar password akun uji utama tidak berubah.' });

/* ------------------------------------------------------------------------- */
/* 99 Negatif                                                                */
/* ------------------------------------------------------------------------- */
const N = '99 Negatif';

r(N, 1, '01 Role Salah', { path: '/pengelola/dashboard', auth: 'wali', tests: `test("403 FORBIDDEN", function () {\n  expect(res.getStatus()).to.equal(403);\n  expect(res.getBody().error.code).to.equal("FORBIDDEN");\n});` });
r(N, 2, '02 ID Tidak Ada', { path: '/wali/jadwal/tidak-ada', auth: 'wali', tests: `test("404 NOT_FOUND", function () {\n  expect(res.getStatus()).to.equal(404);\n  expect(res.getBody().error.code).to.equal("NOT_FOUND");\n});` });
r(N, 3, '03 Validasi Gagal', { method: 'post', path: '/wali/pendaftaran', auth: 'wali', body: {}, tests: `test("422 VALIDATION_ERROR", function () {\n  expect(res.getStatus()).to.equal(422);\n  expect(res.getBody().error.code).to.equal("VALIDATION_ERROR");\n});` });
r(N, 4, '04 Login Salah', { method: 'post', path: '/auth/login', body: { identifier: 'sari.wulandari', password: 'salah' }, tests: `test("401 invalid_credentials", function () {\n  expect(res.getStatus()).to.equal(401);\n  expect(res.getBody().error.code).to.equal("invalid_credentials");\n});` });
r(N, 5, '05 Pengajuan Ganda', { method: 'post', path: '/wali/pengajuan-jadwal', auth: 'wali', body: { routineId: 'ps-pr-aisyah-matematika', scope: 'sekali', day: 'Kamis', startTime: '17.00', reason: 'Duplikat.' }, tests: `test("409 already_processed", function () {\n  expect(res.getStatus()).to.equal(409);\n  expect(res.getBody().error.code).to.equal("already_processed");\n});`, docs: 'Rutin Matematika sudah punya `cr-0001` dari seed.' });
r(N, 6, '06 Tutor Konfirmasi Pengajuan Wali', { method: 'post', path: '/wali/pengajuan-jadwal/cr-0001/konfirmasi', auth: 'tutor', body: { approved: true }, tests: `test("403 FORBIDDEN", function () {\n  expect(res.getStatus()).to.equal(403);\n  expect(res.getBody().error.code).to.equal("FORBIDDEN");\n});`, docs: '`cr-0001` diajukan wali, jadi tutor tidak boleh mengonfirmasi.' });
r(N, 7, '07 Siapkan Pengajuan Tutor', {
  method: 'post', path: '/tutor/pengajuan-jadwal', auth: 'tutor',
  body: { sessionId: 'ps-pr-aisyah-ipa', scope: 'sekali', day: 'Sabtu', startTime: '12.00', reason: 'Uji negatif konfirmasi (Bruno).' },
  tests: ok(200),
  script: `const b = res.getBody();\nbru.setVar("negTutorRequestId", b.id);`,
  docs: 'Butuh seed baru agar sesi IPA belum punya pengajuan berjalan.',
});
r(N, 8, '08 Setujui untuk Uji Negatif', {
  method: 'post', path: '/pengelola/pengajuan-jadwal/{{negTutorRequestId}}', auth: 'pengelola',
  body: { approved: true },
  tests: ok(200) + `\ntest("menunggu wali", function () {\n  expect(res.getBody().status).to.equal("konfirmasi_wali");\n});`,
});
r(N, 9, '09 Tutor Konfirmasi Sendiri', { method: 'post', path: '/tutor/pengajuan-jadwal/{{negTutorRequestId}}/konfirmasi', auth: 'tutor', body: { approved: true }, tests: `test("403 FORBIDDEN", function () {\n  expect(res.getStatus()).to.equal(403);\n  expect(res.getBody().error.code).to.equal("FORBIDDEN");\n});`, docs: 'Tutor tidak boleh mengonfirmasi pengajuannya sendiri; konfirmasi milik wali.' });
r(N, 10, '10 Wali Konfirmasi', {
  method: 'post', path: '/wali/pengajuan-jadwal/{{negTutorRequestId}}/konfirmasi', auth: 'wali',
  body: { approved: true, note: 'Disetujui (Bruno).' },
  tests: ok(200) + `\ntest("disetujui", function () {\n  expect(res.getBody().status).to.equal("disetujui");\n});`,
});
r(N, 11, '11 Konfirmasi Ganda', { method: 'post', path: '/wali/pengajuan-jadwal/{{negTutorRequestId}}/konfirmasi', auth: 'wali', body: { approved: true }, tests: `test("409 already_processed", function () {\n  expect(res.getStatus()).to.equal(409);\n  expect(res.getBody().error.code).to.equal("already_processed");\n});` });

/* ------------------------------------------------------------------------- */
/* Write files                                                                */
/* ------------------------------------------------------------------------- */
function bodyKind(req) {
  if (req.multipart) return 'multipartForm';
  if (req.body) return 'json';
  return 'none';
}

function block(name, content) {
  return `${name} {\n${content
    .split('\n')
    .map((line) => (line ? `  ${line}` : ''))
    .join('\n')}\n}`;
}

function bru(req) {
  const out = [];
  out.push(`meta {\n  name: ${req.name}\n  type: http\n  seq: ${req.seq}\n}`);
  out.push('');
  out.push(`${req.method} {\n  url: {{baseUrl}}${req.path}\n  body: ${bodyKind(req)}\n  auth: none\n}`);
  if (req.query && Object.keys(req.query).length) {
    out.push('');
    out.push(block('params:query', Object.entries(req.query).map(([k, v]) => `${k}: ${v}`).join('\n')));
  }
  const headers = { ...(req.auth ? tokenOf[req.auth] : {}) };
  if (req.body) headers['Content-Type'] = 'application/json';
  if (Object.keys(headers).length) {
    out.push('');
    out.push(block('headers', Object.entries(headers).map(([k, v]) => `${k}: ${v}`).join('\n')));
  }
  if (req.body) {
    out.push('');
    const indented = json(req.body)
      .split('\n')
      .map((line) => (line ? `  ${line}` : ''))
      .join('\n');
    out.push(`body:json {\n${indented}\n}`);
  }
  if (req.multipart) {
    const lines = Object.entries(req.multipart)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n');
    out.push('');
    out.push(block('body:multipart-form', lines));
  }
  if (req.pre) {
    out.push('');
    out.push(block('script:pre-request', req.pre));
  }
  if (req.script) {
    out.push('');
    out.push(block('script:post-response', req.script));
  }
  if (req.tests) {
    out.push('');
    out.push(block('tests', req.tests));
  }
  if (req.docs) {
    out.push('');
    out.push(block('docs', req.docs));
  }
  return out.join('\n') + '\n';
}

function slug(name) {
  return name.replace(/[\\/:*?"<>|]/g, '-').trim();
}

function cleanOutput() {
  if (!fs.existsSync(ROOT)) return;
  for (const entry of fs.readdirSync(ROOT)) {
    if (['bruno.json', 'environments', 'README.md', 'fixtures'].includes(entry)) continue;
    fs.rmSync(path.join(ROOT, entry), { recursive: true, force: true });
  }
}

cleanOutput();
for (const req of requests) {
  const dir = path.join(ROOT, req.folder);
  fs.mkdirSync(dir, { recursive: true });
  const filename = `${slug(req.name)}.bru`;
  fs.writeFileSync(path.join(dir, filename), bru(req), 'utf8');
}
console.log(`Dibuat ${requests.length} request di ${ROOT}`);
