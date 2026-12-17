/**
 * Suite e2e PINTARA API (node:test).
 *
 * Prasyarat:
 *   - server berjalan (default http://localhost:4000)
 *   - database demo sudah di-seed (npm run db:seed)
 *
 * Jalankan:
 *   npm test
 *   API_URL=http://localhost:4000 npm test
 *
 * Sebagian kecil pemeriksaan bersifat mutasi ringan (simulasi pembayaran gagal,
 * menandai notifikasi dibaca). Jalankan `npm run db:seed` untuk mengembalikan
 * data demo.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

const BASE = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const PASSWORD = process.env.SMOKE_PASSWORD ?? 'pintara123';

// BUG-15: isi berkas kini divalidasi magic bytes, jadi fixture harus memakai
// signature JPEG yang sah walau isinya bukan gambar utuh.
const JPEG_BODY = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0xff, 0xd9,
]);

const state = {
  wali: null,
  tutor: null,
  pengelola: null,
  waliDashboard: null,
  waliSchedule: null,
  waliBills: null,
  waliNotifications: null,
  tutorDashboard: null,
  tutorSchedule: null,
  pengelolaDashboard: null,
  registrations: null,
  matching: null,
  offers: null,
  board: null,
  attendance: null,
  honor: null,
};

async function api(path, { token, method = 'GET', body, headers = {} } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return { status: response.status, json };
}

async function upload(path, { token, fields = {}, file, field = 'proof' } = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  if (file) {
    const type = file.name.endsWith('.pdf')
      ? 'application/pdf'
      : file.name.endsWith('.png')
        ? 'image/png'
        : 'image/jpeg';
    form.append(field, new Blob([file.body], { type }), file.name);
  }
  const response = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  let json = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return { status: response.status, json };
}

async function login(identifier) {
  const { status, json } = await api('/auth/login', {
    method: 'POST',
    body: { identifier, password: PASSWORD },
  });
  assert.equal(status, 200, `login ${identifier} gagal: ${JSON.stringify(json)}`);
  assert.equal(typeof json?.token, 'string');
  return json;
}

const hasKeys = (value, keys) => {
  assert.equal(typeof value, 'object');
  assert.notEqual(value, null);
  for (const key of keys) {
    assert.ok(key in value, `field "${key}" tidak ada pada ${JSON.stringify(Object.keys(value))}`);
  }
};

function jakartaMonth(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date(date));
}

before(async () => {
  const health = await fetch(`${BASE}/health`).catch(() => null);
  assert.ok(
    health && health.ok,
    `Server tidak dapat dihubungi di ${BASE}. Jalankan "npm run build && npm start" terlebih dahulu.`,
  );

  state.wali = await login('sari.wulandari');
  state.tutor = await login('budi.santoso');
  state.pengelola = await login('ila');

  [state.waliDashboard, state.waliSchedule, state.waliBills, state.waliNotifications] =
    await Promise.all([
      api('/wali/dashboard', { token: state.wali.token }).then((r) => r.json),
      api('/wali/jadwal', { token: state.wali.token }).then((r) => r.json),
      api('/wali/tagihan', { token: state.wali.token }).then((r) => r.json),
      api('/wali/notifikasi', { token: state.wali.token }).then((r) => r.json),
    ]);

  [state.tutorDashboard, state.tutorSchedule] = await Promise.all([
    api('/tutor/dashboard', { token: state.tutor.token }).then((r) => r.json),
    api('/tutor/jadwal', { token: state.tutor.token }).then((r) => r.json),
  ]);

  [
    state.pengelolaDashboard,
    state.registrations,
    state.matching,
    state.offers,
    state.board,
    state.attendance,
    state.honor,
  ] = await Promise.all([
    api('/pengelola/dashboard', { token: state.pengelola.token }).then((r) => r.json),
    api('/pengelola/pendaftaran', { token: state.pengelola.token }).then((r) => r.json),
    api('/pengelola/pencocokan', { token: state.pengelola.token }).then((r) => r.json),
    api('/pengelola/penawaran', { token: state.pengelola.token }).then((r) => r.json),
    api('/pengelola/jadwal', { token: state.pengelola.token }).then((r) => r.json),
    api('/pengelola/presensi', { token: state.pengelola.token }).then((r) => r.json),
    api('/pengelola/honor', { token: state.pengelola.token }).then((r) => r.json),
  ]);
});

after(() => {
  // Tidak ada penutupan resource khusus.
});

describe('Health & Auth', () => {
  it('GET /health melaporkan database up', async () => {
    const { status, json } = await api('/health');
    assert.equal(status, 200);
    assert.equal(json.status, 'ok');
    assert.equal(json.database, 'up');
    assert.ok(['up', 'down'].includes(json.redis));
  });

  it('login mengembalikan {id,name,role,username,email,whatsapp,token} untuk tiap peran', () => {
    for (const account of [state.wali, state.tutor, state.pengelola]) {
      hasKeys(account, ['id', 'name', 'role', 'username', 'email', 'whatsapp', 'token']);
    }
    assert.equal(state.wali.role, 'wali');
    assert.equal(state.tutor.role, 'tutor');
    assert.equal(state.pengelola.role, 'pengelola');
  });

  it('login menerima email maupun username', async () => {
    const byEmail = await api('/auth/login', {
      method: 'POST',
      body: { identifier: state.wali.email, password: PASSWORD },
    });
    assert.equal(byEmail.status, 200);
    assert.equal(byEmail.json.username, state.wali.username);
  });

  it('kredensial salah -> 401 invalid_credentials', async () => {
    const { status, json } = await api('/auth/login', {
      method: 'POST',
      body: { identifier: 'sari.wulandari', password: 'salah' },
    });
    assert.equal(status, 401);
    assert.equal(json.error.code, 'invalid_credentials');
  });

  it('GET /auth/me mengembalikan akun yang login', async () => {
    const { status, json } = await api('/auth/me', { token: state.tutor.token });
    assert.equal(status, 200);
    assert.equal(json.username, state.tutor.username);
    assert.equal(json.role, 'tutor');
  });

  it('endpoint terproteksi menolak tanpa token', async () => {
    const { status } = await api('/wali/dashboard');
    assert.equal(status, 401);
  });

  it('role guard menolak peran yang salah', async () => {
    const { status } = await api('/tutor/dashboard', { token: state.wali.token });
    assert.equal(status, 403);
  });
});

describe('Wali', () => {
  it('GET /wali/dashboard', () => {
    hasKeys(state.waliDashboard, [
      'parent',
      'students',
      'activeStudentId',
      'tasks',
      'weekSchedule',
      'history',
      'unreadNotifications',
    ]);
    assert.ok(Array.isArray(state.waliDashboard.students));
    assert.ok(Array.isArray(state.waliDashboard.tasks));
  });

  it('dashboard wali: routineId & bebas sesi dobel (temuan #40a/b)', () => {
    const dashboard = state.waliDashboard;
    if (dashboard.nextSession) {
      hasKeys(dashboard.nextSession, ['id', 'routineId', 'subject', 'start', 'end', 'tutor']);
      assert.equal(typeof dashboard.nextSession.routineId, 'string');
    }
    for (const lesson of dashboard.weekSchedule ?? []) {
      hasKeys(lesson, ['id', 'routineId', 'subject', 'start', 'end', 'tutorName']);
      assert.equal(typeof lesson.routineId, 'string');
      if (dashboard.nextSession) {
        assert.notEqual(lesson.id, dashboard.nextSession.id, 'sesi dobel di weekSchedule');
      }
    }
    const billTask = (dashboard.tasks ?? []).find((task) => task.id === 'tagihan');
    if (billTask) {
      assert.ok(!billTask.description.includes('lewat jatuh tempo'));
      const overdue = billTask.highlight;
      if (overdue !== undefined) {
        assert.match(overdue, /^\d+ lewat jatuh tempo$/);
        assert.equal(billTask.urgent, true);
      }
    }
    const validationTask = (dashboard.tasks ?? []).find((task) => task.id === 'validasi');
    if (validationTask) assert.equal(validationTask.actionLabel, 'Validasi');
  });

  it('GET /wali/profil dan /wali/akun', async () => {
    const profil = await api('/wali/profil', { token: state.wali.token });
    assert.equal(profil.status, 200);
    hasKeys(profil.json, ['parentName', 'parentPhone']);

    const akun = await api('/wali/akun', { token: state.wali.token });
    assert.equal(akun.status, 200);
    hasKeys(akun.json, ['name', 'initials', 'role', 'students', 'lbbContact', 'appVersion']);
  });

  it('GET /wali/jadwal (mingguan + rutin)', () => {
    hasKeys(state.waliSchedule, [
      'students',
      'activeStudentId',
      'pendingRequests',
      'week',
      'routines',
      'unreadNotifications',
    ]);
    hasKeys(state.waliSchedule.week, ['from', 'to', 'sessions']);
    assert.ok(Array.isArray(state.waliSchedule.routines));
  });

  it('detail rutin via alias kontrak /wali/jadwal/:id sama dengan kanonik', async () => {
    const routine = state.waliSchedule.routines[0];
    assert.ok(routine?.id, 'seed tidak memiliki jadwal rutin');
    const canonical = await api(`/wali/jadwal/rutin/${routine.id}`, { token: state.wali.token });
    const alias = await api(`/wali/jadwal/${routine.id}`, { token: state.wali.token });
    assert.equal(canonical.status, 200);
    assert.equal(alias.status, 200);
    assert.deepEqual(alias.json, canonical.json);
    hasKeys(alias.json, ['id', 'subject', 'weekday', 'startTime', 'tutor', 'nextSession']);
  });

  it('GET /wali/presensi', async () => {
    const { status, json } = await api('/wali/presensi', { token: state.wali.token });
    assert.equal(status, 200);
    hasKeys(json, ['pending', 'history', 'multipleStudents', 'unreadNotifications']);
    assert.ok(Array.isArray(json.pending));
  });

  it('presensi: setujui/keberatan/ulasan memeriksa status (temuan #28)', async () => {
    const overview = await api('/wali/presensi', { token: state.wali.token });
    const pending = overview.json.pending?.[0];
    assert.ok(pending?.id, 'seed tidak memiliki presensi menunggu validasi');

    const approve = await api(`/wali/presensi/${pending.id}/setujui`, {
      method: 'POST',
      token: state.wali.token,
    });
    assert.equal(approve.status, 200, JSON.stringify(approve.json));
    assert.equal(approve.json.status, 'sudah_divalidasi');

    const twice = await api(`/wali/presensi/${pending.id}/setujui`, {
      method: 'POST',
      token: state.wali.token,
    });
    assert.equal(twice.status, 409);
    assert.equal(twice.json.error.code, 'already_processed');

    const objection = await api(`/wali/presensi/${pending.id}/keberatan`, {
      method: 'POST',
      token: state.wali.token,
      body: { reason: 'Sudah divalidasi' },
    });
    assert.equal(objection.status, 409);
    assert.equal(objection.json.error.code, 'already_processed');

    const review = await api(`/wali/presensi/${pending.id}/ulasan`, {
      method: 'POST',
      token: state.wali.token,
      body: { rating: 5, comment: 'Bagus' },
    });
    assert.equal(review.status, 200, JSON.stringify(review.json));

    const reviewAgain = await api(`/wali/presensi/${pending.id}/ulasan`, {
      method: 'POST',
      token: state.wali.token,
      body: { rating: 4, comment: 'Ulang' },
    });
    assert.equal(reviewAgain.status, 409);
    assert.equal(reviewAgain.json.error.code, 'already_processed');
  });

  it('GET /wali/riwayat-les (default dan bulan eksplisit)', async () => {
    const first = await api('/wali/riwayat-les', { token: state.wali.token });
    assert.equal(first.status, 200);
    hasKeys(first.json, ['months', 'month', 'sessions', 'summary']);

    const month = first.json.months[0];
    if (month) {
      const explicit = await api(
        `/wali/riwayat-les?bulan=${jakartaMonth(month)}`,
        { token: state.wali.token },
      );
      assert.equal(explicit.status, 200);
      assert.ok(Array.isArray(explicit.json.sessions));
    }
  });

  it('GET /wali/tagihan dan detail tagihan', async () => {
    hasKeys(state.waliBills, ['priority', 'others', 'unreadNotifications']);
    const bill = state.waliBills.priority ?? state.waliBills.others[0];
    assert.ok(bill?.id, 'seed tidak memiliki tagihan');
    const detail = await api(`/wali/tagihan/${bill.id}`, { token: state.wali.token });
    assert.equal(detail.status, 200);
    hasKeys(detail.json, ['id', 'number', 'studentName', 'period', 'dueDate', 'items', 'total', 'paid']);
    hasKeys(detail.json.items[0] ?? {}, ['subject', 'sessions', 'unitPrice']);
  });

  it('GET /wali/pembayaran', async () => {
    const { status, json } = await api('/wali/pembayaran', { token: state.wali.token });
    assert.equal(status, 200);
    assert.ok(Array.isArray(json));
    if (json[0]) hasKeys(json[0], ['id', 'billId', 'billPeriod', 'amount', 'method', 'status', 'createdAt']);
  });

  it('POST /wali/tagihan/:id/bayar (alias) dengan simulateFailure tidak mengubah tagihan', async () => {
    const bill = state.waliBills.priority ?? state.waliBills.others[0];
    if (!bill) return; // tidak ada tagihan pada seed
    const remaining = bill.total - bill.paid;
    if (remaining <= 0) return; // sudah lunas

    const nominal = Math.min(1000, remaining);
    const result = await api(`/wali/tagihan/${bill.id}/bayar`, {
      method: 'POST',
      token: state.wali.token,
      body: { nominal, simulateFailure: true },
    });
    assert.equal(result.status, 200, JSON.stringify(result.json));
    hasKeys(result.json, ['payment', 'bill']);
    assert.equal(result.json.payment.status, 'kedaluwarsa');
    assert.equal(result.json.bill.paid, bill.paid, 'tagihan tidak boleh berubah saat gagal');
    assert.equal(result.json.payment.amount, nominal);

    // Temuan #33: nomor transaksi unik berformat TRX-YYYYMMDD-NNNN.
    assert.match(result.json.payment.id, /^TRX-\d{8}-\d{4}$/);

    const detail = await api(`/wali/pembayaran/${result.json.payment.id}`, {
      token: state.wali.token,
    });
    assert.equal(detail.status, 200);
    assert.equal(detail.json.payment.id, result.json.payment.id);

    // Nomor yang sama dipakai dua kali tidak boleh menunjuk transaksi lain.
    const second = await api(`/wali/tagihan/${bill.id}/bayar`, {
      method: 'POST',
      token: state.wali.token,
      body: { nominal, simulateFailure: true },
    });
    assert.equal(second.status, 200);
    assert.notEqual(second.json.payment.id, result.json.payment.id);
    const lookup = await api(`/wali/pembayaran/${second.json.payment.id}`, {
      token: state.wali.token,
    });
    assert.equal(lookup.status, 200);
    assert.equal(lookup.json.payment.id, second.json.payment.id);
    assert.equal(lookup.json.payment.amount, second.json.payment.amount);
  });

  it('GET /wali/notifikasi', () => {
    hasKeys(state.waliNotifications, ['unread', 'read']);
    assert.ok(Array.isArray(state.waliNotifications.unread));
    const item = state.waliNotifications.unread[0] ?? state.waliNotifications.read[0];
    if (item) {
      hasKeys(item, ['id', 'kind', 'title', 'body', 'createdAt', 'read', 'to']);
    }
  });

  it('alias notifikasi /:id/read dan /read-all mengembalikan {ok:true}', async () => {
    const item = state.waliNotifications.unread[0] ?? state.waliNotifications.read[0];
    if (!item) return;
    const read = await api(`/wali/notifikasi/${item.id}/read`, {
      method: 'POST',
      token: state.wali.token,
    });
    assert.equal(read.status, 200);
    assert.deepEqual(read.json, { ok: true });

    const all = await api('/wali/notifikasi/read-all', {
      method: 'POST',
      token: state.wali.token,
    });
    assert.equal(all.status, 200);
    assert.deepEqual(all.json, { ok: true });
  });

  it('pendaftaran: defaults, terbaru, dan validasi body', async () => {
    const defaults = await api('/wali/pendaftaran/defaults', { token: state.wali.token });
    assert.equal(defaults.status, 200);
    hasKeys(defaults.json, ['parentName', 'parentPhone']);

    const latest = await api('/wali/pendaftaran/terbaru', { token: state.wali.token });
    assert.equal(latest.status, 200);
    hasKeys(latest.json, ['registration', 'contact']);
    hasKeys(latest.json.contact, ['name', 'whatsapp', 'display']);

    const invalid = await api('/wali/pendaftaran', {
      method: 'POST',
      token: state.wali.token,
      body: {},
    });
    assert.equal(invalid.status, 422);
    assert.equal(invalid.json.error.code, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(invalid.json.error.details));
  });

  it('GET /wali/pendaftaran (daftar pendaftaran berjalan)', async () => {
    const { status, json } = await api('/wali/pendaftaran', {
      token: state.wali.token,
    });
    assert.equal(status, 200);
    hasKeys(json, ['registrations', 'contact']);
    assert.ok(Array.isArray(json.registrations));
    hasKeys(json.contact, ['name', 'whatsapp', 'display']);
    for (const item of json.registrations) {
      hasKeys(item, [
        'id',
        'number',
        'studentName',
        'grade',
        'subjects',
        'days',
        'startTime',
        'stage',
        'submittedAt',
      ]);
      assert.ok(
        ['menunggu_verifikasi', 'pencocokan_tutor'].includes(item.stage),
        `stage ${item.stage} bukan pendaftaran berjalan`,
      );
    }
  });
});

describe('Tutor', () => {
  it('GET /tutor/dashboard', () => {
    hasKeys(state.tutorDashboard, ['tutor', 'nextSession', 'tasks', 'upcoming', 'recap']);
    hasKeys(state.tutorDashboard.recap, [
      'month',
      'held',
      'validated',
      'waitingParent',
      'disputed',
    ]);
  });

  it('GET /tutor/akun', async () => {
    const { status, json } = await api('/tutor/akun', { token: state.tutor.token });
    assert.equal(status, 200);
    hasKeys(json, ['name', 'initials', 'role', 'email', 'teaching', 'lbbContact', 'appVersion']);
  });

  it('GET /tutor/presensi', async () => {
    const { status, json } = await api('/tutor/presensi', { token: state.tutor.token });
    assert.equal(status, 200);
    hasKeys(json, ['toFill', 'laterToday', 'filled']);
    assert.ok(Array.isArray(json.toFill));
  });

  it('GET /tutor/presensi/status (default dan bulan eksplisit)', async () => {
    const first = await api('/tutor/presensi/status', { token: state.tutor.token });
    assert.equal(first.status, 200);
    hasKeys(first.json, ['months', 'month', 'total', 'disputed', 'waiting', 'notCollected', 'verified']);

    const month = first.json.months[0];
    if (month) {
      const explicit = await api(
        `/tutor/presensi/status?bulan=${jakartaMonth(month)}`,
        { token: state.tutor.token },
      );
      assert.equal(explicit.status, 200);
    }
  });

  it('detail sesi presensi dan jadwal', async () => {
    const sessionId =
      state.tutorDashboard.upcoming?.[0]?.id ?? state.tutorSchedule.days?.[0]?.sessions?.[0]?.id;
    if (!sessionId) return;

    const presensi = await api(`/tutor/presensi/${sessionId}`, { token: state.tutor.token });
    assert.equal(presensi.status, 200);
    hasKeys(presensi.json, ['id', 'subject', 'student', 'start', 'end', 'record']);

    const jadwal = await api(`/tutor/jadwal/${sessionId}`, { token: state.tutor.token });
    assert.equal(jadwal.status, 200);
    hasKeys(jadwal.json, ['id', 'subject', 'student', 'start', 'end', 'parent']);
  });

  it('jadwal tutor: routineId = PairSession & detail lengkap (temuan #23/#25)', async () => {
    const sessions = (state.tutorSchedule.days ?? []).flatMap((day) => day.sessions);
    assert.ok(sessions.length, 'seed tidak memiliki sesi jadwal tutor');
    const item = sessions[0];
    assert.equal(typeof item.routineId, 'string');
    assert.notEqual(item.routineId, item.id, 'routineId harus ID sesi rutin, bukan ID sesi les');

    const detail = await api(`/tutor/jadwal/${item.id}`, { token: state.tutor.token });
    assert.equal(detail.status, 200);
    hasKeys(detail.json, ['routineId', 'grade', 'address', 'shortAddress', 'student']);
    assert.equal(detail.json.routineId, item.routineId);
    assert.equal(typeof detail.json.student.grade, 'string');
  });

  it('POST /tutor/pengajuan-jadwal memakai sessionId & menolak ganda (temuan #25)', async () => {
    const sessions = (state.tutorSchedule.days ?? []).flatMap((day) => day.sessions);
    const item = sessions.find((session) => session.routineId !== session.id) ?? sessions[0];
    assert.ok(item?.routineId, 'seed tidak memiliki sesi rutin');

    const body = {
      sessionId: item.routineId,
      scope: 'sekali',
      day: 'Sabtu',
      startTime: '13.00',
      reason: 'Uji e2e sesi tertentu',
    };
    const created = await api('/tutor/pengajuan-jadwal', {
      method: 'POST',
      token: state.tutor.token,
      body,
    });
    assert.equal(created.status, 200, JSON.stringify(created.json));
    hasKeys(created.json, ['id', 'routineId', 'status', 'from', 'to', 'effectiveDate']);
    assert.equal(created.json.routineId, item.routineId);
    assert.equal(created.json.status, 'ditinjau_pengelola');
    // Sesi asal tetap sesi rutin yang dipilih, bukan mapel pertama pasangan.
    assert.equal(created.json.subject, item.subject);

    const duplicate = await api('/tutor/pengajuan-jadwal', {
      method: 'POST',
      token: state.tutor.token,
      body: { ...body, day: 'Minggu', startTime: '14.00' },
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.json.error.code, 'already_processed');
    assert.equal(duplicate.json.error.details.requestId, created.json.id);
  });

  it('dashboard tutor: upcoming bebas sesi dobel & tugas punya actionLabel (temuan #40)', () => {
    const dashboard = state.tutorDashboard;
    if (dashboard.nextSession) {
      assert.equal(typeof dashboard.nextSession.routineId, 'string');
      for (const lesson of dashboard.upcoming ?? []) {
        assert.notEqual(lesson.id, dashboard.nextSession.id, 'sesi dobel di upcoming');
      }
    }
    for (const task of dashboard.tasks ?? []) {
      if (task.actionLabel !== undefined) {
        assert.equal(typeof task.actionLabel, 'string');
      }
    }
  });

  it('GET /tutor/riwayat', async () => {
    const { status, json } = await api('/tutor/riwayat', { token: state.tutor.token });
    assert.equal(status, 200);
    hasKeys(json, ['months', 'month', 'students', 'student', 'sessions', 'summary']);
    hasKeys(json.summary, ['held', 'cancelled', 'studentCount', 'byStudent']);
  });

  it('GET /tutor/jadwal', () => {
    hasKeys(state.tutorSchedule, ['week', 'weeks', 'days', 'freeDays']);
    assert.ok(Array.isArray(state.tutorSchedule.days));
  });

  it('GET /tutor/notifikasi', async () => {
    const { status, json } = await api('/tutor/notifikasi', { token: state.tutor.token });
    assert.equal(status, 200);
    hasKeys(json, ['unread', 'read']);
  });
});

describe('Pengelola', () => {
  it('GET /pengelola/dashboard', () => {
    hasKeys(state.pengelolaDashboard, ['admin', 'today', 'tasks', 'billing', 'unreadNotifications']);
    hasKeys(state.pengelolaDashboard.billing, [
      'month',
      'paidAmount',
      'totalAmount',
      'invoices',
      'dueDate',
    ]);
  });

  it('PUT /pengelola/pendaftaran/:id memperbaiki data (temuan #18)', async () => {
    const pending = state.registrations.items.find((item) => item.status === 'menunggu_verifikasi') ??
      (await api('/pengelola/pendaftaran?status=menunggu_verifikasi', {
        token: state.pengelola.token,
      })).json.items?.[0];
    assert.ok(pending?.id, 'seed tidak memiliki pendaftaran menunggu verifikasi');

    const edited = await api(`/pengelola/pendaftaran/${pending.id}`, {
      method: 'PUT',
      token: state.pengelola.token,
      body: {
        studentName: 'Nama Diperbaiki',
        grade: '6 SD',
        subjectIds: ['sub-matematika', 'sub-ipa'],
        frequency: '2',
        notes: 'Diperbaiki pengelola',
      },
    });
    assert.equal(edited.status, 200, JSON.stringify(edited.json));
    hasKeys(edited.json, ['id', 'number', 'student', 'needs', 'status']);
    assert.equal(edited.json.student.name, 'Nama Diperbaiki');
    assert.equal(edited.json.student.grade, '6');
    assert.equal(edited.json.student.level, 'SD');
    assert.equal(edited.json.needs.perWeek, 2);
    assert.deepEqual(edited.json.needs.subjects, ['Matematika', 'IPA']);

    // Setelah diverifikasi, data terkunci.
    const verified = state.registrations.items.find((item) => item.status === 'terverifikasi');
    if (verified) {
      const locked = await api(`/pengelola/pendaftaran/${verified.id}`, {
        method: 'PUT',
        token: state.pengelola.token,
        body: { studentName: 'Tidak Boleh' },
      });
      assert.equal(locked.status, 409);
      assert.equal(locked.json.error.code, 'already_processed');
    }
  });

  it('GET /pengelola/lainnya', async () => {
    const { status, json } = await api('/pengelola/lainnya', { token: state.pengelola.token });
    assert.equal(status, 200);
    hasKeys(json, ['name', 'initials', 'role', 'email', 'tutors', 'students', 'failedNotifications']);
    hasKeys(json.tutors, ['total', 'active']);
  });

  it('GET /pengelola/pendaftaran (daftar + hitungan + detail)', async () => {
    hasKeys(state.registrations, ['counts', 'items']);
    assert.ok(Array.isArray(state.registrations.items));
    if (state.registrations.items[0]) {
      const detail = await api(`/pengelola/pendaftaran/${state.registrations.items[0].id}`, {
        token: state.pengelola.token,
      });
      assert.equal(detail.status, 200);
      hasKeys(detail.json, ['id', 'number', 'student', 'parent', 'needs', 'status']);
      hasKeys(detail.json.student, ['name', 'grade', 'level', 'school', 'address']);
    }
  });

  it('GET /pengelola/pencocokan dan kandidat', async () => {
    assert.ok(Array.isArray(state.matching));
    if (state.matching[0]) {
      const { status, json } = await api(`/pengelola/pencocokan/${state.matching[0].id}`, {
        token: state.pengelola.token,
      });
      assert.equal(status, 200);
      hasKeys(json, ['registration', 'candidates', 'fullMatches']);
      if (json.candidates[0]) {
        hasKeys(json.candidates[0], [
          'tutorId',
          'name',
          'criteria',
          'score',
          'fullMatch',
        ]);
        hasKeys(json.candidates[0].criteria[0], ['label', 'met']);
        const distanceCriterion = json.candidates[0].criteria.find((criterion) =>
          criterion.label.startsWith('Jarak '),
        );
        assert.ok(distanceCriterion, 'kriteria jarak tidak ditemukan');
        assert.equal(typeof distanceCriterion.met, 'boolean');
      }
    }
  });

  it('DELETE /pengelola/pencocokan/:id (lepas tutor terpilih)', async () => {
    const registration = state.matching[0];
    if (!registration) return;
    const candidates = await api(`/pengelola/pencocokan/${registration.id}`, {
      token: state.pengelola.token,
    });
    const tutorId = candidates.json.candidates[0]?.tutorId;

    const conflict = await api(`/pengelola/pencocokan/${registration.id}`, {
      method: 'DELETE',
      token: state.pengelola.token,
    });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.json.error.code, 'no_match');

    if (!tutorId) return;
    const selected = await api(`/pengelola/pencocokan/${registration.id}`, {
      method: 'POST',
      token: state.pengelola.token,
      body: { tutorId },
    });
    assert.equal(selected.status, 200);
    assert.equal(selected.json.match?.tutorId, tutorId);

    // Pilih ulang sebelum ada penawaran harus diizinkan (temuan #20).
    const reselected = await api(`/pengelola/pencocokan/${registration.id}`, {
      method: 'POST',
      token: state.pengelola.token,
      body: { tutorId },
    });
    assert.equal(reselected.status, 200);
    assert.equal(reselected.json.match?.tutorId, tutorId);

    const released = await api(`/pengelola/pencocokan/${registration.id}`, {
      method: 'DELETE',
      token: state.pengelola.token,
    });
    assert.equal(released.status, 200);
    assert.equal(released.json.id, registration.id);
    assert.equal(released.json.match, undefined);

    const queue = await api('/pengelola/pencocokan', {
      token: state.pengelola.token,
    }).then((r) => r.json);
    assert.ok(queue.some((item) => item.id === registration.id));

    const after = await api(`/pengelola/pencocokan/${registration.id}`, {
      token: state.pengelola.token,
    }).then((r) => r.json);
    assert.ok(
      !after.candidates.some((item) => item.tutorId === tutorId),
      'tutor yang dilepas masih muncul sebagai kandidat',
    );
  });

  it('GET /pengelola/penawaran (unsent/waiting/history) + detail', async () => {
    hasKeys(state.offers, ['unsent', 'waiting', 'history']);
    const offer = state.offers.history[0] ?? state.offers.waiting[0];
    if (offer) {
      const detail = await api(`/pengelola/penawaran/${offer.id}`, {
        token: state.pengelola.token,
      });
      assert.equal(detail.status, 200);
      hasKeys(detail.json, ['id', 'registrationId', 'student', 'tutor', 'status']);
    }
  });

  it('GET /pengelola/penawaran/draf/:registrationId', async () => {
    const unsent = state.offers.unsent[0];
    if (!unsent) return;
    const { status, json } = await api(
      `/pengelola/penawaran/draf/${unsent.registration.id}`,
      { token: state.pengelola.token },
    );
    assert.equal(status, 200);
    hasKeys(json, ['registration', 'tutorName']);
  });

  it('GET /pengelola/jadwal (papan + draf pair)', async () => {
    hasKeys(state.board, ['toSchedule', 'requests', 'active']);
    assert.ok(Array.isArray(state.board.active));
    if (state.board.active[0]) {
      const draft = await api(`/pengelola/jadwal/${state.board.active[0].id}`, {
        token: state.pengelola.token,
      });
      assert.equal(draft.status, 200);
      hasKeys(draft.json, ['student', 'parentName', 'tutor', 'subjects', 'sessions', 'effectiveFrom']);
      hasKeys(draft.json.sessions[0] ?? {}, ['subject', 'day', 'start', 'end']);
    }
  });

  it('GET /pengelola/jadwal/draf/:offerId untuk penawaran diterima', async () => {
    const accepted = state.offers.history.find((offer) => offer.status === 'diterima');
    if (!accepted) return;
    const { status, json } = await api(`/pengelola/jadwal/draf/${accepted.id}`, {
      token: state.pengelola.token,
    });
    assert.equal(status, 200);
    hasKeys(json, ['student', 'parentName', 'tutor', 'sessions', 'effectiveFrom']);
  });

  it('GET /pengelola/presensi (rekap + keberatan)', async () => {
    hasKeys(state.attendance, [
      'months',
      'month',
      'total',
      'final',
      'ready',
      'waiting',
      'disputed',
      'notCollected',
      'objections',
      'readyByTutor',
    ]);
    assert.ok(Array.isArray(state.attendance.objections));
    if (state.attendance.objections[0]) {
      const objection = await api(
        `/pengelola/presensi/${state.attendance.objections[0].id}/keberatan`,
        { token: state.pengelola.token },
      );
      assert.equal(objection.status, 200);
      hasKeys(objection.json, ['id', 'subject', 'student', 'record', 'tutor']);
      assert.equal(typeof objection.json.tutor.name, 'string');
      assert.ok(objection.json.tutor.name.length > 0);
    }
  });

  it('POST /pengelola/honor/hitung lalu GET /pengelola/honor dan detail honor', async () => {
    const month = jakartaMonth(new Date());
    const calc = await api('/pengelola/honor/hitung', {
      method: 'POST',
      token: state.pengelola.token,
      body: { bulan: month },
    });
    assert.equal(calc.status, 200, JSON.stringify(calc.json));
    hasKeys(calc.json, ['tutors', 'total']);

    const recap = await api(`/pengelola/honor?bulan=${month}`, {
      token: state.pengelola.token,
    });
    assert.equal(recap.status, 200);
    hasKeys(recap.json, ['state', 'months', 'month', 'total']);

    if (recap.json.state === 'belum_dihitung') {
      hasKeys(recap.json, ['final', 'tutorsWithoutRate']);
      return;
    }

    hasKeys(recap.json, [
      'calculatedAt',
      'sessions',
      'paid',
      'unpaid',
      'unpaidHonors',
      'paidHonors',
      'skipped',
    ]);
    hasKeys(recap.json.paid, ['amount', 'tutors']);
    hasKeys(recap.json.unpaid, ['amount', 'tutors']);

    const entry = recap.json.unpaidHonors[0] ?? recap.json.paidHonors[0];
    if (!entry) return;
    hasKeys(entry, ['tutorId', 'name', 'lines', 'sessions', 'total']);
    if (entry.lines[0]) hasKeys(entry.lines[0], ['rate', 'amount', 'subject', 'sessions']);

    const detail = await api(`/pengelola/honor/${month}/${entry.tutorId}`, {
      token: state.pengelola.token,
    });
    assert.equal(detail.status, 200);
    hasKeys(detail.json, ['tutorId', 'lines', 'sessions', 'total', 'month', 'status', 'sessionList']);
  });

  it('POST /pengelola/honor/:bulan/:tutorId/bayar menyimpan riwayat cicilan (#34)', async () => {
    const month = jakartaMonth(new Date());
    const recap = await api(`/pengelola/honor?bulan=${month}`, {
      token: state.pengelola.token,
    });
    if (recap.json?.state !== 'dihitung') return;
    const entry = recap.json.unpaidHonors?.[0];
    if (!entry) return;

    const before = await api(`/pengelola/honor/${month}/${entry.tutorId}`, {
      token: state.pengelola.token,
    });
    assert.equal(before.status, 200);
    const paidBefore = before.json.paidAmount ?? 0;
    const remaining = before.json.total - paidBefore;
    if (remaining < 2) return;
    const first = Math.max(1, Math.floor(remaining / 2));
    const second = remaining - first;

    const pay = (amount, method, day) =>
      upload(`/pengelola/honor/${month}/${entry.tutorId}/bayar`, {
        token: state.pengelola.token,
        fields: { method, paidAt: `2026-12-0${day}`, amount },
        file: { name: 'bukti.jpg', body: JPEG_BODY },
      });

    const one = await pay(paidBefore + first, 'transfer', 1);
    assert.equal(one.status, 200, JSON.stringify(one.json));
    assert.equal(one.json.paidAmount, paidBefore + first);
    assert.equal(one.json.status, 'sebagian');
    assert.equal(one.json.payments.length, 1);
    hasKeys(one.json.payments[0], ['id', 'amount', 'method', 'paidAt', 'proof', 'recordedAt']);
    assert.equal(one.json.payments[0].amount, first);
    assert.equal(typeof one.json.payments[0].proof.url, 'string');
    assert.equal(one.json.payment.amount, paidBefore + first);

    const two = await pay(paidBefore + first + second, 'tunai', 2);
    assert.equal(two.status, 200, JSON.stringify(two.json));
    assert.equal(two.json.status, 'lunas');
    assert.equal(two.json.payments.length, 2);
    assert.equal(two.json.payments[0].amount, first);
    assert.equal(two.json.payments[1].amount, second);
    assert.equal(two.json.payments[1].method, 'tunai');
    assert.equal(two.json.paidAmount, before.json.total);
  });

  it('GET /pengelola/pengajuan-jadwal/:id untuk pengajuan aktif', async () => {
    const request = state.board.requests[0];
    if (!request) return;
    const { status, json } = await api(`/pengelola/pengajuan-jadwal/${request.id}`, {
      token: state.pengelola.token,
    });
    assert.equal(status, 200);
    hasKeys(json, ['request', 'fromSession', 'toSession', 'conflict']);
    hasKeys(json.request, ['id', 'studentName', 'parentName', 'from', 'to', 'status']);
    hasKeys(json.fromSession, ['subject', 'day', 'start', 'end']);
    hasKeys(json.toSession, ['subject', 'day', 'start', 'end']);
  });

  it('GET /pengelola/notifikasi', async () => {
    const { status, json } = await api('/pengelola/notifikasi', { token: state.pengelola.token });
    assert.equal(status, 200);
    hasKeys(json, ['unread', 'read']);
  });
});

describe('Pengelola · Data Master', () => {
  it('GET /pengelola/tutor (daftar + detail)', async () => {
    const { status, json } = await api('/pengelola/tutor', { token: state.pengelola.token });
    assert.equal(status, 200);
    assert.ok(Array.isArray(json));
    if (!json[0]) return;
    hasKeys(json[0], ['id', 'name', 'subjectIds', 'subjects', 'levels', 'district', 'status']);

    const detail = await api(`/pengelola/tutor/${json[0].id}`, { token: state.pengelola.token });
    assert.equal(detail.status, 200);
    hasKeys(detail.json, [
      'id',
      'name',
      'phone',
      'email',
      'education',
      'subjects',
      'levels',
      'days',
      'from',
      'until',
      'address',
      'district',
      'subjectIds',
      'pickup',
      'joinedAt',
      'activeStudents',
      'activeSchedules',
      'status',
    ]);
  });

  it('POST/PUT /pengelola/tutor lalu ubah status', async () => {
    const stamp = Date.now();
    const body = {
      name: `Tutor Uji ${stamp}`,
      phone: '081200000001',
      email: `tutor.uji.${stamp}@example.com`,
      education: 'S1 Pendidikan',
      subjectIds: ['sub-matematika'],
      levels: ['SMP'],
      days: ['Senin'],
      from: '15.00',
      until: '17.00',
      address: 'Jl. Uji No. 1, Bangkalan',
    };
    const created = await api('/pengelola/tutor', {
      method: 'POST',
      token: state.pengelola.token,
      body,
    });
    assert.ok([200, 201].includes(created.status), JSON.stringify(created.json));
    hasKeys(created.json, ['id', 'name', 'subjectIds', 'subjects', 'status']);

    // Temuan #8: email wajib karena password sementara dikirim ke email.
    const { email: _email, ...withoutEmail } = body;
    const missingEmail = await api('/pengelola/tutor', {
      method: 'POST',
      token: state.pengelola.token,
      body: { ...withoutEmail, name: `Tutor Tanpa Email ${stamp}` },
    });
    assert.equal(missingEmail.status, 422);
    assert.equal(missingEmail.json.error.code, 'VALIDATION_ERROR');
    const id = created.json.id;

    const updated = await api(`/pengelola/tutor/${id}`, {
      method: 'PUT',
      token: state.pengelola.token,
      body: {
        ...body,
        education: 'S2 Pendidikan',
        subjectIds: ['sub-matematika', 'sub-ipa'],
      },
    });
    assert.equal(updated.status, 200);
    assert.deepEqual(updated.json.subjectIds, ['sub-matematika', 'sub-ipa']);
    assert.deepEqual(updated.json.subjects, ['Matematika', 'IPA']);

    const off = await api(`/pengelola/tutor/${id}/status`, {
      method: 'PATCH',
      token: state.pengelola.token,
      body: { status: 'nonaktif' },
    });
    assert.equal(off.status, 200);
    assert.equal(off.json.status, 'nonaktif');

    const on = await api(`/pengelola/tutor/${id}/status`, {
      method: 'PATCH',
      token: state.pengelola.token,
      body: { status: 'aktif' },
    });
    assert.equal(on.status, 200);
    assert.equal(on.json.status, 'aktif');
  });

  it('PATCH status tutor dengan jadwal aktif -> 409 active_schedule', async () => {
    const { json } = await api('/pengelola/tutor', { token: state.pengelola.token });
    const details = await Promise.all(
      json.map((tutor) =>
        api(`/pengelola/tutor/${tutor.id}`, { token: state.pengelola.token }).then((r) => r.json),
      ),
    );
    const busy = details.find((tutor) => tutor.activeSchedules > 0);
    if (!busy) return;
    const { status, json: body } = await api(`/pengelola/tutor/${busy.id}/status`, {
      method: 'PATCH',
      token: state.pengelola.token,
      body: { status: 'nonaktif' },
    });
    assert.equal(status, 409);
    assert.equal(body.error.code, 'active_schedule');
  });

  it('GET /pengelola/siswa (daftar + detail)', async () => {
    const { status, json } = await api('/pengelola/siswa', { token: state.pengelola.token });
    assert.equal(status, 200);
    assert.ok(Array.isArray(json));
    if (!json[0]) return;
    hasKeys(json[0], ['id', 'name', 'grade', 'subjects', 'status', 'tutorNames']);

    const detail = await api(`/pengelola/siswa/${json[0].id}`, { token: state.pengelola.token });
    assert.equal(detail.status, 200);
    hasKeys(detail.json, [
      'id',
      'name',
      'grade',
      'school',
      'address',
      'district',
      'subjects',
      'needs',
      'guardian',
      'lessons',
      'status',
    ]);
    hasKeys(detail.json.guardian, ['name', 'phone', 'accountActive', 'linkedStudents']);
  });

  it('PATCH status siswa dengan jadwal aktif -> 409 active_schedule', async () => {
    const { json } = await api('/pengelola/siswa', { token: state.pengelola.token });
    const target = json.find((student) => (student.tutorNames ?? []).length > 0);
    if (!target) return;
    const { status, json: body } = await api(`/pengelola/siswa/${target.id}/status`, {
      method: 'PATCH',
      token: state.pengelola.token,
      body: { status: 'nonaktif' },
    });
    assert.equal(status, 409);
    assert.equal(body.error.code, 'active_schedule');
  });
});

describe('Pengelola · Manajemen Akun', () => {
  it('GET /pengelola/akun + akun/siswa + detail', async () => {
    const { status, json } = await api('/pengelola/akun?peran=wali', {
      token: state.pengelola.token,
    });
    assert.equal(status, 200);
    hasKeys(json, ['counts', 'items']);
    hasKeys(json.counts, ['wali', 'tutor', 'pengelola']);
    if (json.items[0]) {
      hasKeys(json.items[0], ['id', 'role', 'name', 'email', 'status', 'students']);
      const detail = await api(`/pengelola/akun/${json.items[0].id}`, {
        token: state.pengelola.token,
      });
      assert.equal(detail.status, 200);
      hasKeys(detail.json, [
        'id',
        'role',
        'name',
        'email',
        'username',
        'phone',
        'createdAt',
        'lastLoginAt',
        'status',
        'studentIds',
        'students',
      ]);
    }

    const linkable = await api('/pengelola/akun/siswa', { token: state.pengelola.token });
    assert.equal(linkable.status, 200);
    assert.ok(Array.isArray(linkable.json));
    if (linkable.json[0]) hasKeys(linkable.json[0], ['id', 'name', 'grade', 'status']);
  });

  it('POST /pengelola/akun -> PUT -> reset-password -> status', async () => {
    const stamp = Date.now();
    const base = {
      role: 'wali',
      name: 'Wali Uji',
      email: `wali.uji.${stamp}@example.com`,
      username: `wali.uji.${stamp}`,
      phone: '081200000003',
    };
    const created = await api('/pengelola/akun', {
      method: 'POST',
      token: state.pengelola.token,
      body: base,
    });
    assert.ok([200, 201].includes(created.status), JSON.stringify(created.json));
    hasKeys(created.json, [
      'id',
      'role',
      'name',
      'email',
      'username',
      'status',
      'studentIds',
      'students',
    ]);
    assert.ok(!('password' in created.json), 'password tidak boleh dikembalikan');
    const id = created.json.id;

    const updated = await api(`/pengelola/akun/${id}`, {
      method: 'PUT',
      token: state.pengelola.token,
      body: { ...base, name: 'Wali Uji Dua' },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.json.name, 'Wali Uji Dua');

    const reset = await api(`/pengelola/akun/${id}/reset-password`, {
      method: 'POST',
      token: state.pengelola.token,
    });
    assert.equal(reset.status, 200);
    assert.equal(reset.json.email, base.email);
    assert.ok(!('password' in reset.json), 'password tidak boleh dikembalikan');

    const off = await api(`/pengelola/akun/${id}/status`, {
      method: 'PATCH',
      token: state.pengelola.token,
      body: { status: 'nonaktif' },
    });
    assert.equal(off.status, 200);
    assert.equal(off.json.status, 'nonaktif');

    const on = await api(`/pengelola/akun/${id}/status`, {
      method: 'PATCH',
      token: state.pengelola.token,
      body: { status: 'aktif' },
    });
    assert.equal(on.status, 200);
    assert.equal(on.json.status, 'aktif');
  });

  it('email duplikat -> 409 duplicate_field', async () => {
    const { json } = await api('/pengelola/akun?peran=wali', { token: state.pengelola.token });
    const existing = json.items[0];
    if (!existing) return;
    const { status, json: body } = await api('/pengelola/akun', {
      method: 'POST',
      token: state.pengelola.token,
      body: {
        role: 'wali',
        name: 'Duplikat',
        email: existing.email,
        username: `duplikat.${Date.now()}`,
      },
    });
    assert.equal(status, 409);
    assert.equal(body.error.code, 'duplicate_field');
    assert.equal(body.error.details.field, 'email');
  });

  it('reset-password akun tak ada -> 404', async () => {
    const { status, json } = await api('/pengelola/akun/tidak-ada/reset-password', {
      method: 'POST',
      token: state.pengelola.token,
    });
    assert.equal(status, 404);
    assert.equal(json.error.code, 'NOT_FOUND');
  });

  it('PUT /pengelola/akun/:id/siswa mengembalikan detail akun', async () => {
    const { json } = await api('/pengelola/akun?peran=wali', { token: state.pengelola.token });
    const wali = json.items.find((item) => (item.students ?? 0) > 0) ?? json.items[0];
    if (!wali) return;
    const { status, json: body } = await api(`/pengelola/akun/${wali.id}/siswa`, {
      method: 'PUT',
      token: state.pengelola.token,
      body: { siswaIds: [] },
    });
    assert.equal(status, 200);
    assert.ok(Array.isArray(body.studentIds));
  });
});

describe('Pengelola · Rekap & Laporan Keuangan', () => {
  it('GET /pengelola/riwayat-les', async () => {
    const { status, json } = await api('/pengelola/riwayat-les', {
      token: state.pengelola.token,
    });
    assert.equal(status, 200);
    hasKeys(json, [
      'months',
      'month',
      'tutorOptions',
      'studentOptions',
      'held',
      'missed',
      'pairs',
      'byTutor',
      'byStudent',
      'sessions',
    ]);
    assert.ok(Array.isArray(json.sessions));
    if (json.sessions[0]) {
      hasKeys(json.sessions[0], [
        'id',
        'date',
        'subject',
        'tutorId',
        'tutorName',
        'studentId',
        'studentName',
        'status',
      ]);
    }
  });

  it('GET /pengelola/laporan-keuangan + tagihan + detail', async () => {
    const finance = await api('/pengelola/laporan-keuangan', { token: state.pengelola.token });
    assert.equal(finance.status, 200);
    hasKeys(finance.json, ['state', 'months', 'month']);
    if (finance.json.state !== 'kosong') {
      hasKeys(finance.json, ['bills', 'payments', 'honor', 'honorPaid', 'institutionShare']);
      hasKeys(finance.json.bills, ['total', 'count', 'lunas', 'sebagian', 'belum']);
    }

    const bills = await api('/pengelola/tagihan', { token: state.pengelola.token });
    assert.equal(bills.status, 200);
    hasKeys(bills.json, [
      'months',
      'month',
      'total',
      'paid',
      'remaining',
      'unpaid',
      'partial',
      'paidOff',
    ]);
    const row = [...bills.json.unpaid, ...bills.json.partial, ...bills.json.paidOff][0];
    if (!row) return;
    hasKeys(row, ['id', 'studentName', 'sessions', 'dueDate', 'total', 'remaining', 'status']);

    const detail = await api(`/pengelola/tagihan/${row.id}`, { token: state.pengelola.token });
    assert.equal(detail.status, 200);
    hasKeys(detail.json, [
      'id',
      'number',
      'studentName',
      'guardianName',
      'period',
      'dueDate',
      'items',
      'payments',
    ]);
  });

  it('POST /pengelola/laporan-keuangan/unduh PDF & XLSX', async () => {
    const month = `${jakartaMonth(new Date())}-01`;
    for (const [type, format, ext] of [
      ['lengkap', 'pdf', '.pdf'],
      ['tagihan', 'xlsx', '.xlsx'],
    ]) {
      const { status, json } = await api('/pengelola/laporan-keuangan/unduh', {
        method: 'POST',
        token: state.pengelola.token,
        body: { month, type, format },
      });
      assert.equal(status, 200, JSON.stringify(json));
      hasKeys(json, ['name', 'size', 'url']);
      assert.ok(json.size > 0, 'berkas laporan kosong');
      assert.ok(json.name.endsWith(ext), `nama berkas ${json.name} bukan ${ext}`);
      assert.ok(typeof json.url === 'string' && json.url.length > 0);
    }
  });

  it('POST /pengelola/tagihan/:id/pembayaran (validasi + catat)', async () => {
    const bills = await api('/pengelola/tagihan', { token: state.pengelola.token });
    const row = [...bills.json.unpaid, ...bills.json.partial].find((bill) => bill.remaining > 2000);
    if (!row) return;

    const invalid = await api(`/pengelola/tagihan/${row.id}/pembayaran`, {
      method: 'POST',
      token: state.pengelola.token,
      body: {
        amount: row.remaining + 1000,
        paidAt: new Date().toISOString(),
        method: 'Tunai di LBB',
      },
    });
    // Temuan #35: nominal tidak valid sekarang 400, sama dengan endpoint wali.
    assert.equal(invalid.status, 400);
    assert.equal(invalid.json.error.code, 'BAD_REQUEST');

    const paid = await api(`/pengelola/tagihan/${row.id}/pembayaran`, {
      method: 'POST',
      token: state.pengelola.token,
      body: {
        amount: 1000,
        paidAt: new Date().toISOString(),
        method: 'Tunai di LBB',
        proof: { name: 'bukti.jpg', size: 120000 },
      },
    });
    assert.equal(paid.status, 200, JSON.stringify(paid.json));
    hasKeys(paid.json, ['id', 'payments']);
    assert.ok(
      paid.json.payments.some((payment) => payment.manual),
      'pembayaran manual tidak tercatat',
    );
  });
});

describe('Pengelola · Pengaturan & Riwayat Notifikasi', () => {
  it('GET /pengelola/pengaturan-notifikasi + detail', async () => {
    const { status, json } = await api('/pengelola/pengaturan-notifikasi', {
      token: state.pengelola.token,
    });
    assert.equal(status, 200);
    assert.ok(Array.isArray(json));
    if (!json[0]) return;
    hasKeys(json[0], [
      'id',
      'group',
      'title',
      'screenTitle',
      'recipient',
      'trigger',
      'activeNote',
      'enabled',
      'channel',
      'timing',
      'template',
      'variables',
      'sample',
      'previewNote',
    ]);

    const detail = await api(`/pengelola/pengaturan-notifikasi/${json[0].id}`, {
      token: state.pengelola.token,
    });
    assert.equal(detail.status, 200);
    hasKeys(detail.json, ['id', 'enabled', 'channel', 'timing', 'template', 'variables']);
  });

  it('PUT /pengelola/pengaturan-notifikasi/:id valid + variabel tak dikenal', async () => {
    const list = await api('/pengelola/pengaturan-notifikasi', { token: state.pengelola.token });
    const setting = list.json[0];
    if (!setting) return;

    const bad = await api(`/pengelola/pengaturan-notifikasi/${setting.id}`, {
      method: 'PUT',
      token: state.pengelola.token,
      body: { template: 'Halo {variabel_tidak_ada}' },
    });
    assert.equal(bad.status, 422);
    assert.equal(bad.json.error.code, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(bad.json.error.details.variables));

    const ok = await api(`/pengelola/pengaturan-notifikasi/${setting.id}`, {
      method: 'PUT',
      token: state.pengelola.token,
      body: { enabled: setting.enabled, channel: setting.channel, template: setting.template },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.template, setting.template);
  });

  it('PUT pengaturan notifikasi memvalidasi bentuk timing (temuan #39a)', async () => {
    const list = await api('/pengelola/pengaturan-notifikasi', {
      token: state.pengelola.token,
    });
    const setting = list.json?.[0];
    if (!setting) return;

    const missing = await api(`/pengelola/pengaturan-notifikasi/${setting.id}`, {
      method: 'PUT',
      token: state.pengelola.token,
      body: { timing: { kind: 'sebelum_sesi' } },
    });
    assert.equal(missing.status, 422);
    assert.equal(missing.json.error.code, 'VALIDATION_ERROR');

    const badTime = await api(`/pengelola/pengaturan-notifikasi/${setting.id}`, {
      method: 'PUT',
      token: state.pengelola.token,
      body: { timing: { kind: 'setelah_sesi', daysAfter: 1, time: '25.99', maxRepeat: 2 } },
    });
    assert.equal(badTime.status, 422);

    const ok = await api(`/pengelola/pengaturan-notifikasi/${setting.id}`, {
      method: 'PUT',
      token: state.pengelola.token,
      body: { timing: { kind: 'sebelum_sesi', hoursBefore: 3 } },
    });
    assert.equal(ok.status, 200, JSON.stringify(ok.json));
    assert.equal(ok.json.timing.hoursBefore, 3);
  });

  it('GET /pengelola/riwayat-notifikasi + detail', async () => {
    const { status, json } = await api('/pengelola/riwayat-notifikasi', {
      token: state.pengelola.token,
    });
    assert.equal(status, 200);
    hasKeys(json, ['failed', 'sent']);
    assert.ok(Array.isArray(json.failed) && Array.isArray(json.sent));
    const log = json.failed[0] ?? json.sent[0];
    if (!log) return;
    hasKeys(log, [
      'id',
      'kind',
      'channel',
      'recipients',
      'sentAt',
      'status',
      'message',
      'attempts',
      'lastAttemptAt',
    ]);

    const detail = await api(`/pengelola/riwayat-notifikasi/${log.id}`, {
      token: state.pengelola.token,
    });
    assert.equal(detail.status, 200);
    hasKeys(detail.json, ['id', 'kind', 'status', 'message']);
  });

  it('POST /pengelola/riwayat-notifikasi/:id/kirim-ulang', async () => {
    const { json } = await api('/pengelola/riwayat-notifikasi', { token: state.pengelola.token });
    const failed = json.failed[0];
    if (!failed) return;
    const { status, json: body } = await api(
      `/pengelola/riwayat-notifikasi/${failed.id}/kirim-ulang`,
      { method: 'POST', token: state.pengelola.token },
    );
    if (failed.permanent) {
      assert.equal(status, 409);
      assert.equal(body.error.code, 'resend_failed');
    } else {
      assert.equal(status, 200);
      assert.equal(body.status, 'terkirim');
      assert.ok(body.resentAt);
    }
  });

  it('POST /pengelola/riwayat-notifikasi/kirim-ulang (semua gagal)', async () => {
    const { status, json } = await api('/pengelola/riwayat-notifikasi/kirim-ulang', {
      method: 'POST',
      token: state.pengelola.token,
      body: { periode: 'bulan-ini' },
    });
    assert.equal(status, 200);
    hasKeys(json, ['sent', 'stillFailed']);
    assert.ok(Array.isArray(json.sent));
    assert.equal(typeof json.stillFailed, 'number');
  });
});

describe('Konfirmasi perubahan jadwal', () => {
  it('pengajuan wali -> pengelola setuju -> tutor konfirmasi -> disetujui', async () => {
    const live = await api('/wali/jadwal', { token: state.wali.token });
    assert.equal(live.status, 200);
    const busy = new Set(
      (live.json.pendingRequests ?? []).map((item) => item.routineId),
    );
    const routine = (live.json.routines ?? []).find(
      (item) => !busy.has(item.id),
    );
    if (!routine) return;

    const created = await api('/wali/pengajuan-jadwal', {
      method: 'POST',
      token: state.wali.token,
      body: {
        routineId: routine.id,
        scope: 'sekali',
        day: 'Minggu',
        startTime: '08.00',
        reason: 'Uji e2e konfirmasi tutor',
      },
    });
    assert.equal(created.status, 200, JSON.stringify(created.json));
    assert.equal(created.json.initiatedByRole, 'wali');
    assert.equal(typeof created.json.confirmations.wali, 'string');
    assert.equal(created.json.confirmations.tutor, null);

    const review = await api(
      `/pengelola/pengajuan-jadwal/${created.json.id}`,
      { token: state.pengelola.token },
    );
    assert.equal(review.status, 200);
    if (review.json.conflict) return;

    const approved = await api(
      `/pengelola/pengajuan-jadwal/${created.json.id}`,
      {
        method: 'POST',
        token: state.pengelola.token,
        body: { approved: true },
      },
    );
    assert.equal(approved.status, 200, JSON.stringify(approved.json));
    assert.equal(approved.json.status, 'konfirmasi_tutor');
    assert.equal(approved.json.initiatedByRole, 'wali');
    assert.equal(typeof approved.json.confirmations.wali, 'string');
    assert.equal(approved.json.confirmations.tutor, null);

    const detail = await api(`/tutor/pengajuan-jadwal/${created.json.id}`, {
      token: state.tutor.token,
    });
    assert.equal(detail.status, 200, JSON.stringify(detail.json));
    assert.equal(detail.json.status, 'konfirmasi_tutor');

    const confirmed = await api(
      `/tutor/pengajuan-jadwal/${created.json.id}/konfirmasi`,
      {
        method: 'POST',
        token: state.tutor.token,
        body: { approved: true },
      },
    );
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.json));
    assert.equal(confirmed.json.status, 'disetujui');
    assert.equal(typeof confirmed.json.confirmations.tutor, 'string');

    const duplicate = await api(
      `/tutor/pengajuan-jadwal/${created.json.id}/konfirmasi`,
      {
        method: 'POST',
        token: state.tutor.token,
        body: { approved: true },
      },
    );
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.json.error.code, 'already_processed');
  });

  it('pengajuan tutor -> pengelola setuju -> wali konfirmasi -> disetujui', async () => {
    const live = await api('/wali/jadwal', { token: state.wali.token });
    assert.equal(live.status, 200);
    const busy = new Set(
      (live.json.pendingRequests ?? []).map((item) => item.routineId),
    );
    const routine = (live.json.routines ?? []).find(
      (item) => !busy.has(item.id),
    );
    if (!routine) return;

    const created = await api('/tutor/pengajuan-jadwal', {
      method: 'POST',
      token: state.tutor.token,
      body: {
        sessionId: routine.id,
        scope: 'sekali',
        day: 'Minggu',
        startTime: '10.00',
        reason: 'Uji e2e konfirmasi wali',
      },
    });
    assert.equal(created.status, 200, JSON.stringify(created.json));
    assert.equal(created.json.initiatedByRole, 'tutor');
    assert.equal(typeof created.json.confirmations.tutor, 'string');
    assert.equal(created.json.confirmations.wali, null);

    const approved = await api(
      `/pengelola/pengajuan-jadwal/${created.json.id}`,
      {
        method: 'POST',
        token: state.pengelola.token,
        body: { approved: true },
      },
    );
    assert.equal(approved.status, 200, JSON.stringify(approved.json));
    assert.equal(approved.json.status, 'konfirmasi_wali');

    const confirmed = await api(
      `/wali/pengajuan-jadwal/${created.json.id}/konfirmasi`,
      {
        method: 'POST',
        token: state.wali.token,
        body: { approved: true },
      },
    );
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.json));
    assert.equal(confirmed.json.status, 'disetujui');
    assert.equal(typeof confirmed.json.confirmations.wali, 'string');
  });
});

describe('Kontrak error & validasi', () => {
  it('validasi DTO mengembalikan detail per field', async () => {
    const { status, json } = await api('/wali/pengajuan-jadwal', {
      method: 'POST',
      token: state.wali.token,
      body: {},
    });
    assert.equal(status, 422);
    assert.equal(json.error.code, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(json.error.details));
    assert.ok(json.error.details.every((detail) => 'field' in detail && 'message' in detail));
  });

  it('data tidak ditemukan -> 404 NOT_FOUND', async () => {
    const { status, json } = await api('/wali/tagihan/tidak-ada', {
      token: state.wali.token,
    });
    assert.equal(status, 404);
    assert.equal(json.error.code, 'NOT_FOUND');
    assert.equal(typeof json.error.message, 'string');
  });

  it('akses lintas peran -> 403', async () => {
    const { status } = await api('/pengelola/dashboard', { token: state.tutor.token });
    assert.equal(status, 403);
  });
});

describe('Temuan Fase 4', () => {
  it('#7 token akun nonaktif ditolak dengan account_inactive', async () => {
    const yoga = await login('yoga.pratama');
    const tutors = await api('/pengelola/tutor?query=Yoga', {
      token: state.pengelola.token,
    });
    const profile = (tutors.json ?? []).find((item) => /Yoga/i.test(item.name));
    assert.ok(profile?.id, 'profil tutor Yoga tidak ditemukan');

    const off = await api(`/pengelola/tutor/${profile.id}/status`, {
      method: 'PATCH',
      token: state.pengelola.token,
      body: { status: 'nonaktif' },
    });
    assert.equal(off.status, 200, JSON.stringify(off.json));
    try {
      const blocked = await api('/tutor/akun', { token: yoga.token });
      assert.equal(blocked.status, 403);
      assert.equal(blocked.json.error.code, 'account_inactive');
    } finally {
      await api(`/pengelola/tutor/${profile.id}/status`, {
        method: 'PATCH',
        token: state.pengelola.token,
        body: { status: 'aktif' },
      });
    }
  });

  it('#15 GET /wali/pendaftaran/:id tak dikenal -> 404', async () => {
    const missing = await api('/wali/pendaftaran/tidak-ada', {
      token: state.wali.token,
    });
    assert.equal(missing.status, 404);
    assert.equal(missing.json.error.code, 'NOT_FOUND');

    // Tanpa id (terbaru) tetap 200 walau belum ada pendaftaran.
    const latest = await api('/wali/pendaftaran/terbaru', { token: state.wali.token });
    assert.equal(latest.status, 200);
  });

  it('#16 tab terverifikasi/ditolak diurutkan dari yang terbaru', async () => {
    const verified = await api('/pengelola/pendaftaran?status=terverifikasi', {
      token: state.pengelola.token,
    });
    assert.equal(verified.status, 200);
    const verifiedTimes = verified.json.items
      .map((item) => item.verifiedAt)
      .filter(Boolean)
      .map((value) => new Date(value).getTime());
    assert.deepEqual(
      verifiedTimes,
      [...verifiedTimes].sort((a, b) => b - a),
      'tab terverifikasi tidak urut verifiedAt desc',
    );

    const rejected = await api('/pengelola/pendaftaran?status=ditolak', {
      token: state.pengelola.token,
    });
    assert.equal(rejected.status, 200);
    const rejectedTimes = rejected.json.items
      .map((item) => item.rejection?.at)
      .filter(Boolean)
      .map((value) => new Date(value).getTime());
    assert.deepEqual(
      rejectedTimes,
      [...rejectedTimes].sort((a, b) => b - a),
      'tab ditolak tidak urut rejectedAt desc',
    );
  });

  it('#TL-17 GET /pengelola/pendaftaran tanpa status mengembalikan semua status', async () => {
    const all = await api('/pengelola/pendaftaran', {
      token: state.pengelola.token,
    });
    assert.equal(all.status, 200);
    hasKeys(all.json, ['counts', 'items']);

    const statuses = new Set(all.json.items.map((item) => item.status));
    assert.ok(statuses.size > 1, 'tanpa status hanya memuat satu status');

    const { counts } = all.json;
    assert.equal(
      all.json.items.length,
      counts.menunggu_verifikasi + counts.terverifikasi + counts.ditolak,
      'jumlah items tidak sama dengan total counts',
    );

    const times = all.json.items.map((item) => new Date(item.submittedAt).getTime());
    assert.deepEqual(
      times,
      [...times].sort((a, b) => b - a),
      'tanpa filter status tidak urut submittedAt desc',
    );

    for (const status of ['menunggu_verifikasi', 'terverifikasi', 'ditolak']) {
      const filtered = await api(`/pengelola/pendaftaran?status=${status}`, {
        token: state.pengelola.token,
      });
      assert.equal(filtered.status, 200);
      assert.ok(
        filtered.json.items.every((item) => item.status === status),
        `filter status=${status} memuat status lain`,
      );
    }
  });

  it('#17 sapaan wali tidak lagi ditebak dari nama', async () => {
    const rejected = await api('/pengelola/pendaftaran/reg-0107', {
      token: state.pengelola.token,
    });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.json.parent.name, 'Yuni Lestari');
    assert.equal(rejected.json.parent.salutation, 'Ibu');

    // Mengubah nama wali tidak boleh menimpa sapaan yang sudah tersimpan.
    const pending = await api('/pengelola/pendaftaran/reg-0115', {
      token: state.pengelola.token,
    });
    assert.equal(pending.status, 200);
    assert.equal(pending.json.parent.salutation, 'Bapak');

    const renamed = await api('/pengelola/pendaftaran/reg-0115', {
      method: 'PUT',
      token: state.pengelola.token,
      body: { parentName: 'Hendra Wijaya Kusuma' },
    });
    assert.equal(renamed.status, 200, JSON.stringify(renamed.json));
    assert.equal(renamed.json.parent.salutation, 'Bapak');

    // Pengelola tetap bisa memperbaiki sapaan secara eksplisit.
    const fixed = await api('/pengelola/pendaftaran/reg-0115', {
      method: 'PUT',
      token: state.pengelola.token,
      body: { parentSalutation: 'Bapak' },
    });
    assert.equal(fixed.status, 200, JSON.stringify(fixed.json));
    assert.equal(fixed.json.parent.salutation, 'Bapak');
  });

  it('#24 pendingRequest.tutor terisi di detail jadwal wali', async () => {
    const detail = await api('/wali/jadwal/ps-pr-aisyah-matematika', {
      token: state.wali.token,
    });
    assert.equal(detail.status, 200);
    assert.ok(detail.json.pendingRequest, 'seed tidak punya pengajuan tertunda');
    assert.ok(detail.json.pendingRequest.tutor.name.length > 0);
    assert.equal(detail.json.pendingRequest.tutor.name, 'Kak Budi Santoso');
  });

  it('#26 months tutor dibatasi bulan berjalan & siswa difilter per nama', async () => {
    const current = jakartaMonth(new Date());
    const presensi = await api('/tutor/presensi/status', { token: state.tutor.token });
    assert.equal(presensi.status, 200);
    for (const month of presensi.json.months) {
      assert.ok(jakartaMonth(month) <= current, `bulan ${month} melewati bulan berjalan`);
    }

    const history = await api('/tutor/riwayat', { token: state.tutor.token });
    assert.equal(history.status, 200);
    assert.ok(history.json.students.every((name) => typeof name === 'string'));
    const name = history.json.students[0];
    if (name) {
      const filtered = await api(`/tutor/riwayat?siswa=${encodeURIComponent(name)}`, {
        token: state.tutor.token,
      });
      assert.equal(filtered.status, 200);
      assert.equal(filtered.json.student, name);
      assert.ok(
        filtered.json.sessions.every((session) => session.student.name === name),
      );
    }
  });

  it('#27 berkas dokumentasi tertaut ke presensi', async () => {
    const overview = await api('/tutor/presensi', { token: state.tutor.token });
    const session = overview.json.toFill?.[0];
    if (!session) return;

    const uploaded = await upload('/tutor/dokumentasi', {
      token: state.tutor.token,
      field: 'file',
      file: { name: 'dokumentasi-e2e.jpg', body: JPEG_BODY },
    });
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.json));
    hasKeys(uploaded.json, ['name', 'size', 'url']);

    const submitted = await api(`/tutor/presensi/${session.id}`, {
      method: 'POST',
      token: state.tutor.token,
      body: {
        held: true,
        topic: 'Uji berkas dokumentasi',
        attachment: {
          name: uploaded.json.name,
          size: uploaded.json.size,
          url: uploaded.json.url,
        },
      },
    });
    assert.equal(submitted.status, 200, JSON.stringify(submitted.json));
    hasKeys(submitted.json.record.attachment, ['name', 'size', 'url']);
    assert.equal(submitted.json.record.attachment.url, uploaded.json.url);

    // Sesi `toFill` seed hanya milik Rizky/Dimas; pakai akun wali pemiliknya
    // agar URL dokumentasi ikut teruji dari sisi wali.
    const parentUsername =
      session.student?.name === 'Rizky Ananda'
        ? 'dewi.ananda'
        : session.student?.name === 'Dimas Pratama'
          ? 'arif.pratama'
          : 'sari.wulandari';
    const parent =
      parentUsername === 'sari.wulandari'
        ? state.wali
        : await login(parentUsername);

    const detail = await api(`/wali/presensi/${session.id}`, {
      token: parent.token,
    });
    assert.equal(detail.status, 200, JSON.stringify(detail.json));
    hasKeys(detail.json.attachment, ['name', 'size', 'url']);
    assert.equal(detail.json.attachment.url, uploaded.json.url);
    assert.deepEqual(detail.json.attachments, [uploaded.json.name]);

    const list = await api('/wali/presensi', { token: parent.token });
    assert.equal(list.status, 200, JSON.stringify(list.json));
    const listed = [...(list.json.pending ?? []), ...(list.json.history ?? [])].find(
      (item) => item.id === session.id,
    );
    assert.ok(listed, 'sesi dengan dokumentasi tidak muncul di daftar presensi wali');
    assert.equal(listed.attachment.url, uploaded.json.url);

    const objection = await api(`/wali/presensi/${session.id}/keberatan`, {
      method: 'POST',
      token: parent.token,
      body: { reason: 'Uji dokumentasi keberatan (e2e).' },
    });
    assert.equal(objection.status, 200, JSON.stringify(objection.json));
    assert.equal(objection.json.attachment.url, uploaded.json.url);

    // Pengelola melihat dokumentasi yang sama saat meninjau keberatan.
    const month = jakartaMonth(session.start);
    const pengelolaList = await api(`/pengelola/presensi?bulan=${month}`, {
      token: state.pengelola.token,
    });
    assert.equal(pengelolaList.status, 200, JSON.stringify(pengelolaList.json));
    const row = (pengelolaList.json.objections ?? []).find(
      (item) => item.id === session.id,
    );
    assert.ok(row, 'sesi keberatan baru tidak muncul di rekap pengelola');
    assert.equal(row.record.attachment.url, uploaded.json.url);

    const pengelolaDetail = await api(
      `/pengelola/presensi/${session.id}/keberatan`,
      { token: state.pengelola.token },
    );
    assert.equal(
      pengelolaDetail.status,
      200,
      JSON.stringify(pengelolaDetail.json),
    );
    assert.equal(
      pengelolaDetail.json.record.attachment.url,
      uploaded.json.url,
    );

    const reviewed = await api(`/pengelola/presensi/${session.id}/keberatan`, {
      method: 'POST',
      token: state.pengelola.token,
      body: { corrected: false, note: 'Dokumentasi sesuai (e2e).' },
    });
    assert.equal(reviewed.status, 200, JSON.stringify(reviewed.json));
    assert.equal(reviewed.json.record.attachment.url, uploaded.json.url);

    // Record lama tanpa relasi `File` tetap punya nama/ukuran, tanpa url.
    const legacyList = await api('/wali/presensi', { token: state.wali.token });
    assert.equal(legacyList.status, 200);
    const legacy = [
      ...(legacyList.json.pending ?? []),
      ...(legacyList.json.history ?? []),
    ].find((item) => item.attachments?.includes('foto_sesi_ipa.jpg'));
    assert.ok(legacy, 'seed record dokumentasi lama tidak ditemukan');
    assert.equal(legacy.attachment.name, 'foto_sesi_ipa.jpg');
    assert.equal(legacy.attachment.size, 1_200_000);
    assert.equal(legacy.attachment.url, undefined);
  });

  it('#29 detail sesi tanpa presensi -> 404, bukan data default', async () => {
    const schedule = await api('/wali/jadwal', { token: state.wali.token });
    assert.equal(schedule.status, 200);
    const upcoming = (schedule.json.week?.sessions ?? []).find(
      (item) => new Date(item.start) > new Date(),
    );
    if (!upcoming) return;
    const detail = await api(`/wali/presensi/${upcoming.id}`, {
      token: state.wali.token,
    });
    assert.equal(detail.status, 404, JSON.stringify(detail.json));
    assert.equal(detail.json.error.code, 'NOT_FOUND');
  });

  it('#30 sesi tidak terlaksana selalu punya cancelReason', async () => {
    const months = await api('/wali/riwayat-les?siswa=s-fikri', {
      token: state.wali.token,
    });
    assert.equal(months.status, 200);
    let cancelled = null;
    for (const month of months.json.months) {
      const detail = await api(
        `/wali/riwayat-les?siswa=s-fikri&bulan=${jakartaMonth(month)}-01`,
        { token: state.wali.token },
      );
      cancelled = detail.json.sessions.find((session) => session.cancelReason);
      if (cancelled) break;
    }
    assert.ok(cancelled, 'tidak ada sesi batal dengan cancelReason');
    assert.equal(typeof cancelled.cancelReason, 'string');
    assert.ok(cancelled.cancelReason.length > 0);
  });

  it('#35 pembayaran manual menerima multipart proof & memakai paidAt', async () => {
    const bills = await api('/pengelola/tagihan', { token: state.pengelola.token });
    const row = [...bills.json.unpaid, ...bills.json.partial].find(
      (bill) => bill.remaining > 2000,
    );
    if (!row) return;

    const paidAt = new Date(Date.now() - 86_400_000).toISOString();
    const result = await upload(`/pengelola/tagihan/${row.id}/pembayaran`, {
      token: state.pengelola.token,
      fields: { amount: 1000, paidAt, method: 'Transfer bank' },
      file: { name: 'bukti-e2e.jpg', body: JPEG_BODY },
    });
    assert.equal(result.status, 200, JSON.stringify(result.json));
    const payment = result.json.payments.find(
      (item) => item.manual?.proof?.name === 'bukti-e2e.jpg',
    );
    assert.ok(payment, 'pembayaran dengan berkas bukti tidak ditemukan');
    assert.ok(payment.manual.proof.url, 'url bukti tidak tersedia');
    assert.equal(
      new Date(payment.createdAt).getTime(),
      new Date(paidAt).getTime(),
      'waktu tampil harus paidAt, bukan createdAt',
    );
  });

  it('#36b detail siswa memakai jadwal pasangan aktif saja', async () => {
    const detail = await api('/pengelola/siswa/s-aisyah', {
      token: state.pengelola.token,
    });
    assert.equal(detail.status, 200);
    assert.equal(typeof detail.json.activeSchedules, 'number');
    assert.equal(detail.json.activeSchedules, detail.json.lessons.length);
  });

  it('#38 menandai notifikasi tak dikenal / milik pengguna lain -> 404', async () => {
    const missing = await api('/wali/notifikasi/tidak-ada/dibaca', {
      method: 'POST',
      token: state.wali.token,
    });
    assert.equal(missing.status, 404);
    assert.equal(missing.json.error.code, 'NOT_FOUND');

    const tutorNotifications = await api('/tutor/notifikasi', {
      token: state.tutor.token,
    });
    const foreign =
      tutorNotifications.json.unread[0] ?? tutorNotifications.json.read[0];
    if (foreign) {
      const crossed = await api(`/wali/notifikasi/${foreign.id}/dibaca`, {
        method: 'POST',
        token: state.wali.token,
      });
      assert.equal(crossed.status, 404);
    }
  });
});

describe('Temuan Fase 5 · pengingat otomatis (#37b)', () => {
  const TUTOR_KINDS = [
    'presensi',
    'keberatan',
    'pengingat',
    'rekap',
    'honor',
    'jadwal',
  ];
  const WALI_KINDS = ['validasi', 'tagihan', 'jadwal', 'pembayaran', 'les'];
  const PENGELOLA_KINDS = [
    'pendaftaran',
    'perubahan-jadwal',
    'notifikasi-gagal',
    'keberatan',
    'penawaran',
    'pembayaran',
    // Temuan #53: jenis ringkasan harian baru untuk pengelola. Frontend
    // menampilkannya dengan ikon lonceng sampai ikon khusus ditambahkan.
    'tagihan',
    'presensi',
    'ulasan',
    'les',
    'honor',
    'konsultasi',
  ];

  it('POST /pengelola/pengingat/jalankan idempoten dan mengikuti setting', async () => {
    const setting = await api(
      '/pengelola/pengaturan-notifikasi/pengingat-jadwal',
      { token: state.pengelola.token },
    );
    assert.equal(setting.status, 200);
    const original = setting.json.timing;

    // Jendela 3 hari agar selalu ada sesi aktif berikutnya di data seed.
    const widened = await api(
      '/pengelola/pengaturan-notifikasi/pengingat-jadwal',
      {
        method: 'PUT',
        token: state.pengelola.token,
        body: { timing: { kind: 'sebelum_sesi', hoursBefore: 72 } },
      },
    );
    assert.equal(widened.status, 200, JSON.stringify(widened.json));

    const first = await api('/pengelola/pengingat/jalankan', {
      method: 'POST',
      token: state.pengelola.token,
    });
    assert.equal(first.status, 200, JSON.stringify(first.json));
    assert.equal(first.json.enabled, true);
    for (const key of ['schedule', 'attendance', 'validation', 'failing']) {
      assert.equal(typeof first.json[key], 'number');
    }
    assert.ok(first.json.schedule >= 1, 'pengingat jadwal tidak dibuat');

    // Job kedua tidak boleh menumpuk pengingat yang sama.
    const second = await api('/pengelola/pengingat/jalankan', {
      method: 'POST',
      token: state.pengelola.token,
    });
    assert.equal(second.status, 200);
    assert.equal(second.json.schedule, 0, 'pengingat jadwal dibuat berulang');

    // Setting yang dimatikan membuat seluruh job berhenti.
    const disabled = await api(
      '/pengelola/pengaturan-notifikasi/pengingat-jadwal',
      {
        method: 'PUT',
        token: state.pengelola.token,
        body: { enabled: false },
      },
    );
    assert.equal(disabled.status, 200, JSON.stringify(disabled.json));
    try {
      const off = await api('/pengelola/pengingat/jalankan', {
        method: 'POST',
        token: state.pengelola.token,
      });
      assert.equal(off.status, 200);
      assert.ok(
        off.json.disabled.includes('pengingat-jadwal'),
        'pengaturan yang dimatikan tidak dilaporkan',
      );
      assert.equal(off.json.schedule, 0);
    } finally {
      await api('/pengelola/pengaturan-notifikasi/pengingat-jadwal', {
        method: 'PUT',
        token: state.pengelola.token,
        body: { enabled: true, timing: original },
      });
    }
  });

  it('pengingat jadwal menautkan ke sesi tutor yang benar', async () => {
    const list = await api('/tutor/notifikasi', { token: state.tutor.token });
    assert.equal(list.status, 200);
    const items = [...list.json.unread, ...list.json.read];
    const reminders = items.filter(
      (item) => item.kind === 'pengingat' && /^\/tutor\/jadwal\//.test(item.to),
    );
    assert.ok(reminders.length > 0, 'tidak ada pengingat dengan tautan sesi');

    const sessionId = reminders[0].to.split('/').pop();
    const detail = await api(`/tutor/jadwal/${sessionId}`, {
      token: state.tutor.token,
    });
    assert.equal(detail.status, 200, JSON.stringify(detail.json));
  });

  it('pengingat presensi menautkan ke sesi yang belum diisi', async () => {
    const overview = await api('/tutor/presensi', { token: state.tutor.token });
    assert.equal(overview.status, 200);
    const pending = new Set((overview.json.toFill ?? []).map((item) => item.id));
    if (!pending.size) return;

    const list = await api('/tutor/notifikasi', { token: state.tutor.token });
    const items = [...list.json.unread, ...list.json.read];
    const links = items
      .filter((item) => /^\/tutor\/presensi\//.test(item.to))
      .map((item) => item.to.split('/').pop());
    assert.ok(links.length > 0, 'tidak ada pengingat presensi');
    assert.ok(
      links.some((id) => pending.has(id)),
      'pengingat presensi tidak menunjuk sesi yang perlu diisi',
    );
  });

  it('kind notifikasi tiap peran sesuai daftar ikon frontend (#37a)', async () => {
    const checks = [
      ['/wali/notifikasi', state.wali.token, WALI_KINDS],
      ['/tutor/notifikasi', state.tutor.token, TUTOR_KINDS],
      ['/pengelola/notifikasi', state.pengelola.token, PENGELOLA_KINDS],
    ];
    for (const [path, token, allowed] of checks) {
      const { status, json } = await api(path, { token });
      assert.equal(status, 200);
      for (const item of [...json.unread, ...json.read]) {
        assert.ok(
          allowed.includes(item.kind),
          `${path} mengirim kind tidak dikenal: ${item.kind}`,
        );
      }
    }
  });

  it('rekap menunggu validasi dan notifikasi gagal dibuat untuk penerima tepat', async () => {
    const waliNotifs = await api('/wali/notifikasi', { token: state.wali.token });
    assert.equal(waliNotifs.status, 200);
    const validation = [...waliNotifs.json.unread, ...waliNotifs.json.read].filter(
      (item) => item.kind === 'validasi',
    );
    assert.ok(validation.length > 0, 'wali tidak menerima rekap validasi');
    assert.ok(
      validation.some((item) => /sesi perlu divalidasi/i.test(item.title)),
      'judul rekap validasi tidak sesuai',
    );

    const pengelolaNotifs = await api('/pengelola/notifikasi', {
      token: state.pengelola.token,
    });
    assert.equal(pengelolaNotifs.status, 200);
    const failing = [...pengelolaNotifs.json.unread, ...pengelolaNotifs.json.read]
      .filter((item) => item.kind === 'notifikasi-gagal');
    assert.ok(failing.length > 0, 'pengelola tidak menerima rekap notifikasi gagal');
    assert.ok(
      failing.some((item) => /notifikasi gagal terkirim/i.test(item.title)),
      'judul rekap notifikasi gagal tidak sesuai',
    );
  });
});

describe('Temuan Fase 6 · kredensial & foto (#36, #52)', () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );

  it('POST /pengelola/akun mengirim kredensial tanpa membocorkan password (#36)', async () => {
    const stamp = Date.now();
    const created = await api('/pengelola/akun', {
      method: 'POST',
      token: state.pengelola.token,
      body: {
        role: 'wali',
        name: 'Wali Uji Kredensial',
        email: `uji.kredensial.${stamp}@contoh.id`,
        username: `uji.kredensial.${stamp}`,
        phone: '081200001111',
      },
    });
    assert.ok([200, 201].includes(created.status), JSON.stringify(created.json));
    hasKeys(created.json, ['id', 'credentialDelivery']);
    const delivery = created.json.credentialDelivery;
    assert.ok(['email', 'whatsapp'].includes(delivery.channel));
    assert.ok(['terkirim', 'gagal'].includes(delivery.status));
    assert.ok(!('password' in created.json), 'API membocorkan password');

    const reset = await api(`/pengelola/akun/${created.json.id}/reset-password`, {
      method: 'POST',
      token: state.pengelola.token,
    });
    assert.equal(reset.status, 200);
    hasKeys(reset.json, ['email', 'credentialDelivery']);
    assert.ok(!('password' in reset.json), 'reset membocorkan password');

    const deactivate = await api(`/pengelola/akun/${created.json.id}/status`, {
      method: 'PATCH',
      token: state.pengelola.token,
      body: { status: 'nonaktif' },
    });
    assert.equal(deactivate.status, 200);
  });

  it('ganti & lupa password memakai kontrak #36', async () => {
    const wrongCurrent = await api('/auth/ganti-password', {
      method: 'POST',
      token: state.tutor.token,
      body: { currentPassword: 'jelas-salah', newPassword: 'RahasiaBaru123' },
    });
    // Jangan mengganti password akun demo: cukup pastikan kontrak error.
    assert.equal(wrongCurrent.status, 400);
    assert.equal(wrongCurrent.json.error.code, 'invalid_password');

    const weak = await api('/auth/ganti-password', {
      method: 'POST',
      token: state.tutor.token,
      body: { currentPassword: PASSWORD, newPassword: 'abc' },
    });
    assert.equal(weak.status, 422);
    assert.equal(weak.json.error.details[0].field, 'newPassword');

    const forgot = await api('/auth/lupa-password', {
      method: 'POST',
      body: { identifier: 'tidak.ada@contoh.id' },
    });
    assert.equal(forgot.status, 204, 'lupa-password harus selalu 204');
  });

  it('login/me membawa mustChangePassword dan avatarUrl', async () => {
    const me = await api('/auth/me', { token: state.wali.token });
    assert.equal(me.status, 200);
    hasKeys(me.json, ['mustChangePassword', 'avatarUrl']);
  });

  it('PUT/DELETE /auth/me/foto menyimpan dan menghapus avatar (#52)', async () => {
    const form = new FormData();
    form.append('file', new Blob([png], { type: 'image/png' }), 'avatar.png');
    const response = await fetch(`${BASE}/auth/me/foto`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${state.wali.token}` },
      body: form,
    });
    const body = await response.json();
    assert.equal(response.status, 200, JSON.stringify(body));
    assert.ok(body.avatarUrl, 'avatarUrl tidak dikembalikan');

    const me = await api('/auth/me', { token: state.wali.token });
    assert.equal(me.json.avatarUrl, body.avatarUrl);

    const removed = await fetch(`${BASE}/auth/me/foto`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${state.wali.token}` },
    });
    assert.equal(removed.status, 204);
  });
});

describe('Temuan Fase 6 · konsultasi & usulan jadwal (#44, #45)', () => {
  it('POST /publik/konsultasi lalu ditindaklanjuti pengelola (#44)', async () => {
    const created = await api('/publik/konsultasi', {
      method: 'POST',
      body: {
        parentName: 'Rahma Uji',
        whatsapp: '081290901010',
        studentLevel: 'SMP',
        subjectIds: ['sub-matematika'],
        district: 'Bangkalan',
        message: 'Butuh pendampingan dua kali seminggu.',
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    assert.equal(typeof created.json.id, 'string');

    const list = await api('/pengelola/konsultasi', { token: state.pengelola.token });
    assert.equal(list.status, 200);
    assert.ok(list.json.some((row) => row.id === created.json.id));

    const updated = await api(`/pengelola/konsultasi/${created.json.id}`, {
      method: 'PATCH',
      token: state.pengelola.token,
      body: { status: 'dihubungi', note: 'Sudah dihubungi.' },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.json.status, 'dihubungi');
    assert.equal(updated.json.note, 'Sudah dihubungi.');

    const noEmail = await api(`/pengelola/konsultasi/${created.json.id}/akun`, {
      method: 'POST',
      token: state.pengelola.token,
    });
    assert.equal(noEmail.status, 422);
    assert.equal(noEmail.json.error.details[0].field, 'email');
  });

  it('usulan jadwal pengelola dijawab wali (#45)', async () => {
    const stamp = Date.now();
    const submitted = await api('/wali/pendaftaran', {
      method: 'POST',
      token: state.wali.token,
      body: {
        parentName: 'Sari Wulandari',
        parentPhone: '081234567890',
        studentName: `Usulan E2E ${stamp}`,
        grade: '8 SMP',
        school: 'SMP Uji',
        address: 'Jl. Uji No. 1, Bangkalan',
        subjectIds: ['sub-matematika'],
        sessionTypeId: 'st-bimbel-smp',
        frequency: '2x seminggu',
        days: ['Rabu'],
        startTime: '15.00',
      },
    });
    assert.equal(submitted.status, 200, JSON.stringify(submitted.json));
    const id = submitted.json.id;

    const verified = await api(`/pengelola/pendaftaran/${id}/verifikasi`, {
      method: 'POST',
      token: state.pengelola.token,
    });
    assert.ok([200, 201].includes(verified.status), JSON.stringify(verified.json));

    const proposed = await api(`/pengelola/pendaftaran/${id}/usulan-jadwal`, {
      method: 'POST',
      token: state.pengelola.token,
      body: { days: ['Senin'], startTime: '19.00', note: 'Tutor tersedia sore' },
    });
    assert.equal(proposed.status, 200, JSON.stringify(proposed.json));
    assert.equal(proposed.json.scheduleProposal.status, 'menunggu');

    const duplicate = await api(`/pengelola/pendaftaran/${id}/usulan-jadwal`, {
      method: 'POST',
      token: state.pengelola.token,
      body: { days: ['Kamis'], startTime: '17.00' },
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.json.error.code, 'proposal_pending');

    const waliView = await api(`/wali/pendaftaran/${id}`, { token: state.wali.token });
    assert.equal(waliView.status, 200);
    assert.equal(waliView.json.registration.scheduleProposal.status, 'menunggu');

    const accepted = await api(`/wali/pendaftaran/${id}/usulan-jadwal/terima`, {
      method: 'POST',
      token: state.wali.token,
    });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.json));
    assert.equal(accepted.json.registration.scheduleProposal.status, 'diterima');
    assert.equal(accepted.json.registration.id, id);
  });
});

describe('Temuan Fase 6 · penawaran tutor (#41)', () => {
  async function prepareOffer(studentName) {
    const submitted = await api('/wali/pendaftaran', {
      method: 'POST',
      token: state.wali.token,
      body: {
        parentName: 'Sari Wulandari',
        parentPhone: '081234567890',
        studentName,
        grade: '8 SMP',
        school: 'SMP Uji',
        address: 'Jl. Uji No. 2, Bangkalan',
        subjectIds: ['sub-matematika'],
        sessionTypeId: 'st-bimbel-smp',
        frequency: '1x seminggu',
        days: ['Senin'],
        startTime: '19.00',
      },
    });
    assert.equal(submitted.status, 200, JSON.stringify(submitted.json));
    const id = submitted.json.id;
    const verified = await api(`/pengelola/pendaftaran/${id}/verifikasi`, {
      method: 'POST',
      token: state.pengelola.token,
    });
    assert.ok([200, 201].includes(verified.status), JSON.stringify(verified.json));
    const selected = await api(`/pengelola/pencocokan/${id}`, {
      method: 'POST',
      token: state.pengelola.token,
      body: { tutorId: 'tt-budi' },
    });
    assert.equal(selected.status, 200, JSON.stringify(selected.json));
    const sent = await api('/pengelola/penawaran', {
      method: 'POST',
      token: state.pengelola.token,
      body: { registrationId: id },
    });
    assert.equal(sent.status, 200, JSON.stringify(sent.json));
    return sent.json;
  }

  it('tutor menerima penawaran sendiri dengan answeredBy = tutor', async () => {
    const offer = await prepareOffer(`Tawar Terima ${Date.now()}`);
    const waiting = await api('/tutor/penawaran', { token: state.tutor.token });
    assert.equal(waiting.status, 200);
    hasKeys(waiting.json, ['waiting', 'history']);
    assert.ok(
      waiting.json.waiting.some((row) => row.id === offer.id),
      'penawaran baru tidak muncul di daftar tutor',
    );

    const accepted = await api(`/tutor/penawaran/${offer.id}/terima`, {
      method: 'POST',
      token: state.tutor.token,
    });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.json));
    assert.equal(accepted.json.status, 'diterima');
    assert.equal(accepted.json.answeredBy, 'tutor');

    const again = await api(`/tutor/penawaran/${offer.id}/terima`, {
      method: 'POST',
      token: state.tutor.token,
    });
    assert.equal(again.status, 409);
    assert.equal(again.json.error.code, 'already_answered');

    const history = await api('/tutor/penawaran', { token: state.tutor.token });
    assert.ok(history.json.history.some((row) => row.id === offer.id));
  });

  it('tutor menolak: alasan divalidasi dan pendaftaran kembali ke antrean', async () => {
    const offer = await prepareOffer(`Tawar Tolak ${Date.now()}`);
    const badReason = await api(`/tutor/penawaran/${offer.id}/tolak`, {
      method: 'POST',
      token: state.tutor.token,
      body: { reason: 'malas' },
    });
    assert.equal(badReason.status, 422);
    assert.equal(badReason.json.error.details[0].field, 'reason');

    const declined = await api(`/tutor/penawaran/${offer.id}/tolak`, {
      method: 'POST',
      token: state.tutor.token,
      body: { reason: 'jadwal_bentrok', note: 'Bentrok jadwal lain.' },
    });
    assert.equal(declined.status, 200, JSON.stringify(declined.json));
    assert.equal(declined.json.status, 'ditolak');
    assert.equal(declined.json.answeredBy, 'tutor');
    assert.equal(declined.json.decline.reason, 'jadwal_bentrok');

    const registration = await api(
      `/pengelola/pendaftaran/${offer.registrationId}`,
      { token: state.pengelola.token },
    );
    assert.equal(registration.status, 200);
    assert.equal(registration.json.match, undefined, 'tutor terpilih tidak dilepas');
  });
});

describe('Temuan Fase 6 · honor tutor (#50)', () => {
  it('tutor melihat dan mengonfirmasi honor sendiri', async () => {
    const list = await api('/tutor/honor', { token: state.tutor.token });
    assert.equal(list.status, 200);
    assert.ok(list.json.length > 0, 'seed tidak punya honor tutor');
    const summary = list.json[0];
    hasKeys(summary, ['month', 'total', 'paidAmount', 'status', 'sessions', 'confirmedAt']);

    const detail = await api(`/tutor/honor/${summary.month}`, {
      token: state.tutor.token,
    });
    assert.equal(detail.status, 200);
    hasKeys(detail.json, ['tutorId', 'name', 'lines', 'total', 'status', 'confirmation']);

    const confirmed = await api(`/tutor/honor/${summary.month}/konfirmasi`, {
      method: 'POST',
      token: state.tutor.token,
      body: { received: true },
    });
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.json));
    assert.equal(confirmed.json.confirmation.received, true);

    const missingNote = await api(`/tutor/honor/${summary.month}/konfirmasi`, {
      method: 'POST',
      token: state.tutor.token,
      body: { received: false },
    });
    assert.equal(missingNote.status, 422);
    assert.equal(missingNote.json.error.details[0].field, 'note');

    const unknown = await api('/tutor/honor/1999-01', { token: state.tutor.token });
    assert.equal(unknown.status, 404);
  });
});

describe('Temuan Fase 6 · akun & ketersediaan (#48)', () => {
  it('PUT /wali/akun dan /tutor/akun memperbarui kontak', async () => {
    const wali = await api('/wali/akun', { token: state.wali.token });
    const waliUpdated = await api('/wali/akun', {
      method: 'PUT',
      token: state.wali.token,
      body: { whatsapp: wali.json.whatsapp || '0812-3456-7890' },
    });
    assert.equal(waliUpdated.status, 200, JSON.stringify(waliUpdated.json));
    hasKeys(waliUpdated.json, ['whatsapp', 'avatarUrl']);

    const tutor = await api('/tutor/akun', { token: state.tutor.token });
    const tutorUpdated = await api('/tutor/akun', {
      method: 'PUT',
      token: state.tutor.token,
      body: { whatsapp: tutor.json.whatsapp || '0812-1111-2222' },
    });
    assert.equal(tutorUpdated.status, 200, JSON.stringify(tutorUpdated.json));
    hasKeys(tutorUpdated.json, ['whatsapp', 'username', 'avatarUrl', 'availability']);
  });

  it('ketersediaan yang memotong jadwal aktif ditolak 409 active_schedule', async () => {
    const account = await api('/tutor/akun', { token: state.tutor.token });
    const availability = account.json.availability;

    const conflict = await api('/tutor/ketersediaan', {
      method: 'PUT',
      token: state.tutor.token,
      body: { days: ['Senin'] },
    });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.json.error.code, 'active_schedule');
    assert.ok(
      Array.isArray(conflict.json.error.details.schedules),
      'details.schedules harus berupa daftar jadwal',
    );
    assert.ok(conflict.json.error.details.schedules.length > 0);
    // TL-8: setiap baris bentrok harus menyebut mapel, bukan string kosong.
    for (const row of conflict.json.error.details.schedules) {
      hasKeys(row, ['id', 'day', 'startTime', 'endTime', 'subject', 'studentName']);
      assert.equal(typeof row.subject, 'string', 'subject harus berupa teks');
      assert.ok(
        row.subject.trim().length > 0,
        `subject kosong pada jadwal bentrok: ${JSON.stringify(row)}`,
      );
    }

    const restored = await api('/tutor/ketersediaan', {
      method: 'PUT',
      token: state.tutor.token,
      body: {
        days: availability.days,
        availableFrom: availability.availableFrom,
        availableUntil: availability.availableUntil,
      },
    });
    assert.equal(restored.status, 200, JSON.stringify(restored.json));
  });
});

describe('Temuan Fase 6 · koreksi & klarifikasi presensi (#46, #47)', () => {
  it('tutor mengajukan koreksi lalu pengelola menyetujui (#46)', async () => {
    const overview = await api('/tutor/presensi', { token: state.tutor.token });
    const filled = overview.json.filled ?? [];
    const target = filled.find(
      (row) => row.record && !row.record.finalAt && row.record.validation !== 'keberatan',
    );
    assert.ok(target, 'seed tidak punya presensi yang bisa dikoreksi');

    const correction = await api(`/tutor/presensi/${target.id}/koreksi`, {
      method: 'POST',
      token: state.tutor.token,
      body: { changes: { notes: 'Catatan koreksi e2e' }, reason: 'Melengkapi catatan' },
    });
    assert.equal(correction.status, 200, JSON.stringify(correction.json));
    assert.equal(correction.json.record.correction.status, 'menunggu');

    const duplicate = await api(`/tutor/presensi/${target.id}/koreksi`, {
      method: 'POST',
      token: state.tutor.token,
      body: { changes: { topic: 'Lagi' }, reason: 'Dobel' },
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.json.error.code, 'correction_pending');

    const list = await api('/pengelola/koreksi-presensi', {
      token: state.pengelola.token,
    });
    assert.equal(list.status, 200);
    const row = list.json.find((item) => item.sessionId === target.id);
    assert.ok(row, 'koreksi tidak muncul di daftar pengelola');
    hasKeys(row, ['id', 'sessionId', 'tutorName', 'studentName', 'changes', 'status']);

    const decided = await api(`/pengelola/koreksi-presensi/${row.id}`, {
      method: 'POST',
      token: state.pengelola.token,
      body: { decision: 'setujui', note: 'Sudah diperbaiki.' },
    });
    assert.equal(decided.status, 200, JSON.stringify(decided.json));
    assert.equal(decided.json.status, 'disetujui');
  });

  it('tutor mengklarifikasi keberatan wali (#47)', async () => {
    const presensi = await api('/pengelola/presensi', {
      token: state.pengelola.token,
    });
    const objection = (presensi.json.objections ?? [])[0];
    assert.ok(objection, 'seed tidak punya keberatan presensi');

    const clarified = await api(`/tutor/presensi/${objection.id}/klarifikasi`, {
      method: 'POST',
      token: state.tutor.token,
      body: { message: 'Sesi berlangsung penuh, bukti foto terlampir.' },
    });
    assert.equal(clarified.status, 200, JSON.stringify(clarified.json));
    assert.equal(
      clarified.json.record.clarification.message,
      'Sesi berlangsung penuh, bukti foto terlampir.',
    );

    const again = await api(`/tutor/presensi/${objection.id}/klarifikasi`, {
      method: 'POST',
      token: state.tutor.token,
      body: { message: 'Kedua kali.' },
    });
    assert.equal(again.status, 409);
    assert.equal(again.json.error.code, 'already_filled');
  });
});

describe('Temuan Fase 6 · berhenti/cuti (#49)', () => {
  it('pengajuan wali, proteksi duplikat, dan keputusan pengelola', async () => {
    const schedule = await api('/wali/jadwal', { token: state.wali.token });
    const routine = schedule.json.routines?.[0];
    assert.ok(routine, 'seed tidak punya jadwal rutin wali');

    const body = {
      type: 'cuti',
      effectiveFrom: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      until: new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
      reason: 'Ujian sekolah',
    };
    const created = await api(`/wali/jadwal/${routine.id}/berhenti`, {
      method: 'POST',
      token: state.wali.token,
      body,
    });
    assert.equal(created.status, 200, JSON.stringify(created.json));
    assert.equal(created.json.status, 'menunggu');
    assert.equal(created.json.type, 'cuti');

    const duplicate = await api(`/wali/jadwal/${routine.id}/berhenti`, {
      method: 'POST',
      token: state.wali.token,
      body,
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.json.error.code, 'request_pending');
    assert.equal(duplicate.json.error.details.requestId, created.json.id);

    const list = await api('/pengelola/pengajuan-berhenti', {
      token: state.pengelola.token,
    });
    assert.equal(list.status, 200);
    const row = list.json.find((item) => item.id === created.json.id);
    assert.ok(row, 'pengajuan tidak muncul di daftar pengelola');
    hasKeys(row, ['id', 'studentName', 'tutorName', 'type', 'effectiveFrom', 'status']);

    const decided = await api(`/pengelola/pengajuan-berhenti/${created.json.id}`, {
      method: 'POST',
      token: state.pengelola.token,
      body: { decision: 'tolak', note: 'Uji e2e' },
    });
    assert.equal(decided.status, 200, JSON.stringify(decided.json));
    assert.equal(decided.json.status, 'ditolak');
  });
});

describe('Temuan Fase 6 · tarif & tagihan (#42)', () => {
  it('CRUD mata pelajaran & jenis sesi + daftar publik', async () => {
    const stamp = Date.now();
    const subjectName = `Mapel Uji ${stamp}`;
    const createdSubject = await api('/pengelola/mata-pelajaran', {
      method: 'POST',
      token: state.pengelola.token,
      body: { name: subjectName, levels: ['SD', 'SMP'], sortOrder: 99 },
    });
    assert.ok([200, 201].includes(createdSubject.status), JSON.stringify(createdSubject.json));
    hasKeys(createdSubject.json, ['id', 'name', 'levels', 'isActive', 'sortOrder']);
    assert.deepEqual(createdSubject.json.levels, ['SD', 'SMP']);

    const duplicateSubject = await api('/pengelola/mata-pelajaran', {
      method: 'POST',
      token: state.pengelola.token,
      body: { name: subjectName, levels: ['SD'] },
    });
    assert.equal(duplicateSubject.status, 409);
    assert.equal(duplicateSubject.json.error.code, 'duplicate_subject');

    const updatedSubject = await api(
      `/pengelola/mata-pelajaran/${createdSubject.json.id}`,
      {
        method: 'PUT',
        token: state.pengelola.token,
        body: { name: `${subjectName} Revisi`, levels: ['SMP', 'SMA'] },
      },
    );
    assert.equal(updatedSubject.status, 200, JSON.stringify(updatedSubject.json));
    assert.deepEqual(updatedSubject.json.levels, ['SMP', 'SMA']);

    const publicSubjects = await api('/publik/mata-pelajaran?level=SMP');
    assert.equal(publicSubjects.status, 200);
    assert.ok(publicSubjects.json.some((row) => row.id === createdSubject.json.id));

    const removedSubject = await api(
      `/pengelola/mata-pelajaran/${createdSubject.json.id}`,
      { method: 'DELETE', token: state.pengelola.token },
    );
    assert.equal(removedSubject.status, 200);
    assert.equal(removedSubject.json.isActive, false);

    const publicAfter = await api('/publik/mata-pelajaran');
    assert.ok(!publicAfter.json.some((row) => row.id === createdSubject.json.id));

    const typeName = `Jenis Uji ${stamp}`;
    const createdType = await api('/pengelola/jenis-sesi', {
      method: 'POST',
      token: state.pengelola.token,
      body: {
        name: typeName,
        durationMinutes: 60,
        pricePerSession: 100000,
        tutorHonorPerSession: 70000,
      },
    });
    assert.ok([200, 201].includes(createdType.status), JSON.stringify(createdType.json));
    hasKeys(createdType.json, [
      'id',
      'name',
      'durationMinutes',
      'pricePerSession',
      'tutorHonorPerSession',
      'institutionFee',
      'isActive',
    ]);
    assert.equal(createdType.json.institutionFee, 30000);

    const invalidType = await api('/pengelola/jenis-sesi', {
      method: 'POST',
      token: state.pengelola.token,
      body: {
        name: `Jenis Invalid ${stamp}`,
        pricePerSession: 50000,
        tutorHonorPerSession: 80000,
      },
    });
    assert.equal(invalidType.status, 422);

    const updatedType = await api(`/pengelola/jenis-sesi/${createdType.json.id}`, {
      method: 'PUT',
      token: state.pengelola.token,
      body: { pricePerSession: 120000, durationMinutes: 120 },
    });
    assert.equal(updatedType.status, 200, JSON.stringify(updatedType.json));
    assert.equal(updatedType.json.institutionFee, 50000);

    const publicTypes = await api('/wali/jenis-sesi', {
      token: state.wali.token,
    });
    assert.equal(publicTypes.status, 200);
    assert.ok(publicTypes.json.some((row) => row.id === createdType.json.id));

    const removedType = await api(`/pengelola/jenis-sesi/${createdType.json.id}`, {
      method: 'DELETE',
      token: state.pengelola.token,
    });
    assert.equal(removedType.status, 200);
    assert.equal(removedType.json.isActive, false);
  });

  it('transaksi lama memakai snapshot jenis sesi saat master diubah', async () => {
    const before = await api('/pengelola/jadwal/pr-aisyah', {
      token: state.pengelola.token,
    });
    assert.equal(before.status, 200, JSON.stringify(before.json));
    assert.equal(before.json.sessionType.pricePerSession, 75000);

    const changed = await api('/pengelola/jenis-sesi/st-bimbel-smp', {
      method: 'PUT',
      token: state.pengelola.token,
      body: { pricePerSession: 76000 },
    });
    assert.equal(changed.status, 200, JSON.stringify(changed.json));
    assert.equal(changed.json.pricePerSession, 76000);
    try {
      const after = await api('/pengelola/jadwal/pr-aisyah', {
        token: state.pengelola.token,
      });
      assert.equal(after.status, 200);
      assert.equal(after.json.sessionType.pricePerSession, 75000);
    } finally {
      await api('/pengelola/jenis-sesi/st-bimbel-smp', {
        method: 'PUT',
        token: state.pengelola.token,
        body: { pricePerSession: 75000 },
      });
    }
  });

  it('pendaftaran menolak mapel yang tidak tersedia untuk jenjang siswa', async () => {
    const invalid = await api('/wali/pendaftaran', {
      method: 'POST',
      token: state.wali.token,
      body: {
        parentName: 'Sari Wulandari',
        parentPhone: '081234567890',
        studentName: `Mapel Salah Jenjang ${Date.now()}`,
        grade: '5 SD',
        school: 'SD Uji',
        address: 'Jl. Uji No. 1, Bangkalan',
        subjectIds: ['sub-fisika'],
        sessionTypeId: 'st-bimbel-sd',
        frequency: '1x seminggu',
        days: ['Senin'],
        startTime: '16.00',
      },
    });
    assert.equal(invalid.status, 422);
    assert.equal(invalid.json.error.code, 'VALIDATION_ERROR');
    assert.equal(invalid.json.error.details[0].field, 'subjectIds');
  });

  it('terbitkan tagihan idempoten + generatedAt + alias periode', async () => {
    const next = new Date();
    next.setMonth(next.getMonth() + 1);
    const month = jakartaMonth(next);

    const issued = await api('/pengelola/tagihan/terbitkan', {
      method: 'POST',
      token: state.pengelola.token,
      body: { month },
    });
    if (issued.status === 200) {
      hasKeys(issued.json, ['month', 'created', 'skipped', 'generatedAt']);
      assert.equal(typeof issued.json.created, 'number');
      assert.ok(Array.isArray(issued.json.skipped));
    } else {
      assert.equal(issued.status, 409);
      assert.equal(issued.json.error.code, 'already_generated');
      hasKeys(issued.json.error.details, ['month', 'skipped']);
    }

    const again = await api('/pengelola/tagihan/terbitkan', {
      method: 'POST',
      token: state.pengelola.token,
      body: { month },
    });
    assert.equal(again.status, 409, 'penerbitan ulang harus idempoten');
    assert.equal(again.json.error.code, 'already_generated');

    const bills = await api('/pengelola/tagihan', { token: state.pengelola.token });
    assert.equal(bills.status, 200);
    assert.ok('generatedAt' in bills.json, 'generatedAt tidak ada');

    const alias = await api(`/pengelola/tagihan?periode=${jakartaMonth(new Date())}`, {
      token: state.pengelola.token,
    });
    assert.equal(alias.status, 200);
    assert.equal(alias.json.month, bills.json.month);
  });
});

describe('Temuan Fase 6 · pembayaran gateway', () => {
  it('mode mock: pending, webhook idempotent, nominal salah, dan kedaluwarsa', async () => {
    const probe = await api('/publik/pembayaran/mock', {
      method: 'POST',
      body: { orderId: 'probe', amount: 1 },
    });
    // Server memakai PAYMENT_PROVIDER=midtrans: alur mock tidak tersedia.
    if (probe.status === 404) return;

    const bills = await api('/wali/tagihan', { token: state.wali.token });
    assert.equal(bills.status, 200);
    const bill = bills.json.priority ?? bills.json.others[0];
    if (!bill) return;
    const remaining = bill.total - bill.paid;
    if (remaining <= 0) return;

    const nominal = Math.min(1000, remaining);
    const [created, concurrent] = await Promise.all([
      api(`/wali/tagihan/${bill.id}/bayar`, {
        method: 'POST',
        token: state.wali.token,
        body: { nominal, simulatePending: true },
      }),
      api(`/wali/tagihan/${bill.id}/bayar`, {
        method: 'POST',
        token: state.wali.token,
        body: { nominal, simulatePending: true },
      }),
    ]);
    assert.equal(created.status, 200, JSON.stringify(created.json));
    assert.equal(concurrent.status, 200, JSON.stringify(concurrent.json));
    hasKeys(created.json, ['payment', 'bill']);
    assert.equal(created.json.payment.status, 'menunggu');
    assert.equal(
      concurrent.json.payment.id,
      created.json.payment.id,
      'dua permintaan bersamaan harus memakai transaksi yang sama',
    );
    assert.equal(created.json.bill.paid, bill.paid, 'tagihan belum boleh berubah');
    assert.ok(created.json.payment.expiresAt, 'transaksi pending harus punya expiresAt');
    assert.equal(created.json.payment.provider, 'mock');

    const orderId = created.json.payment.id;
    const amount = created.json.payment.amount;

    // Permintaan bayar kedua dengan nominal berbeda ditolak selama pending.
    const conflicting = await api(`/wali/tagihan/${bill.id}/bayar`, {
      method: 'POST',
      token: state.wali.token,
      body: { nominal: Math.min(500, remaining), simulatePending: true },
    });
    assert.equal(conflicting.status, 409, JSON.stringify(conflicting.json));
    assert.equal(conflicting.json.error.code, 'payment_pending');

    // Nominal webhook tidak cocok: diabaikan, status tetap menunggu.
    const mismatch = await api('/publik/pembayaran/mock', {
      method: 'POST',
      body: { orderId, amount: amount + 1, status: 'berhasil' },
    });
    assert.equal(mismatch.status, 200);
    assert.equal(mismatch.json.ignored, true);
    assert.equal(mismatch.json.reason, 'amount_mismatch');

    const stillPending = await api(`/wali/pembayaran/${orderId}`, {
      token: state.wali.token,
    });
    assert.equal(stillPending.json.payment.status, 'menunggu');

    const settled = await api('/publik/pembayaran/mock', {
      method: 'POST',
      body: { orderId, amount, status: 'berhasil' },
    });
    assert.equal(settled.status, 200, JSON.stringify(settled.json));
    assert.equal(settled.json.status, 'berhasil');

    const afterSettle = await api(`/wali/pembayaran/${orderId}`, {
      token: state.wali.token,
    });
    assert.equal(afterSettle.json.payment.status, 'berhasil');
    assert.equal(afterSettle.json.bill.paid, bill.paid + amount);

    // Webhook yang sama datang lagi tidak boleh menambah Bill.paid.
    const duplicate = await api('/publik/pembayaran/mock', {
      method: 'POST',
      body: { orderId, amount, status: 'berhasil' },
    });
    assert.equal(duplicate.status, 200);
    assert.equal(duplicate.json.ignored, true);
    const afterDuplicate = await api(`/wali/pembayaran/${orderId}`, {
      token: state.wali.token,
    });
    assert.equal(afterDuplicate.json.bill.paid, afterSettle.json.bill.paid);

    // Transaksi pending yang kedaluwarsa tidak mengubah tagihan.
    const rest = afterSettle.json.bill.total - afterSettle.json.bill.paid;
    if (rest > 0) {
      const expiring = await api(`/wali/tagihan/${bill.id}/bayar`, {
        method: 'POST',
        token: state.wali.token,
        body: { nominal: Math.min(500, rest), simulatePending: true },
      });
      assert.equal(expiring.status, 200, JSON.stringify(expiring.json));
      const expired = await api('/publik/pembayaran/mock', {
        method: 'POST',
        body: {
          orderId: expiring.json.payment.id,
          amount: expiring.json.payment.amount,
          status: 'kedaluwarsa',
        },
      });
      assert.equal(expired.status, 200);
      const afterExpire = await api(
        `/wali/pembayaran/${expiring.json.payment.id}`,
        { token: state.wali.token },
      );
      assert.equal(afterExpire.json.payment.status, 'kedaluwarsa');
      assert.equal(afterExpire.json.bill.paid, afterSettle.json.bill.paid);
    }

    // Endpoint webhook Midtrans tidak boleh aktif saat provider mock.
    const midtrans = await api('/publik/pembayaran/midtrans', {
      method: 'POST',
      body: {},
    });
    assert.equal(midtrans.status, 404);
  });

  it('midtrans menolak signature yang tidak valid tanpa mengubah data', async () => {
    const probe = await api('/publik/pembayaran/mock', {
      method: 'POST',
      body: { orderId: 'probe', amount: 1 },
    });
    // Hanya dapat diuji saat server dikonfigurasi dengan provider Midtrans.
    if (probe.status !== 404) return;

    const invalid = await api('/publik/pembayaran/midtrans', {
      method: 'POST',
      body: {
        order_id: 'TRX-00000000-0000',
        status_code: '200',
        gross_amount: '1000.00',
        transaction_status: 'settlement',
        signature_key: '0'.repeat(128),
      },
    });
    assert.equal(invalid.status, 401, JSON.stringify(invalid.json));
  });
});

describe('Temuan Fase 6 · pembayaran & kuitansi (#54)', () => {
  it('Payment memuat field rincian dan kuitansi dapat diunduh', async () => {
    const payments = await api('/wali/pembayaran', { token: state.wali.token });
    assert.equal(payments.status, 200);
    assert.ok(payments.json.length > 0, 'seed tidak punya pembayaran wali');
    const payment = payments.json[0];
    hasKeys(payment, ['id', 'number', 'paidAt', 'source']);
    assert.ok(['aplikasi', 'pengelola'].includes(payment.source));

    const trx = payment.number ?? payment.id;
    const receipt = await api(`/wali/pembayaran/${trx}/kuitansi`, {
      token: state.wali.token,
    });
    assert.equal(receipt.status, 200, JSON.stringify(receipt.json));
    hasKeys(receipt.json, ['name', 'size', 'url']);
    assert.ok(receipt.json.size > 0);

    const detail = await api(`/wali/pembayaran/${trx}`, { token: state.wali.token });
    assert.equal(detail.status, 200);
    hasKeys(detail.json, ['payment', 'bill']);
    assert.ok(Array.isArray(detail.json.bill.payments));
    hasKeys(detail.json.bill.payments[0], ['number', 'source']);
  });
});

describe('Temuan Fase 6 · realtime & ringkasan harian (#51, #53)', () => {
  it('GET /events mengirim stream SSE dengan Authorization', async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    let status = 0;
    let text = '';
    try {
      const response = await fetch(`${BASE}/events`, {
        headers: { Authorization: `Bearer ${state.tutor.token}` },
        signal: controller.signal,
      });
      status = response.status;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const { value } = await reader.read();
      text = decoder.decode(value ?? new Uint8Array(), { stream: true });
      await reader.cancel().catch(() => {});
      controller.abort();
    } finally {
      clearTimeout(timer);
    }
    assert.equal(status, 200);
    assert.ok(/^(:|event:|data:)/.test(text.trim()), `bukan stream SSE: ${text.slice(0, 60)}`);
  });

  it('POST /pengelola/pengingat/jalankan mengembalikan ringkasan harian (#53)', async () => {
    const run = await api('/pengelola/pengingat/jalankan', {
      method: 'POST',
      token: state.pengelola.token,
    });
    assert.equal(run.status, 200, JSON.stringify(run.json));
    for (const key of [
      'overdueBills',
      'readyToFinalize',
      'lateAttendance',
      'pendingOffers',
      'staleRegistrations',
    ]) {
      assert.equal(typeof run.json[key], 'number', `${key} bukan angka`);
    }

    const second = await api('/pengelola/pengingat/jalankan', {
      method: 'POST',
      token: state.pengelola.token,
    });
    assert.equal(second.status, 200);
    for (const key of [
      'overdueBills',
      'readyToFinalize',
      'lateAttendance',
      'pendingOffers',
      'staleRegistrations',
    ]) {
      assert.equal(second.json[key], 0, `${key} dikirim ulang di hari yang sama`);
    }
  });

  it('log notifikasi menandai simulasi dan gagal permanen jujur (#39)', async () => {
    const logs = await api('/pengelola/riwayat-notifikasi', {
      token: state.pengelola.token,
    });
    assert.equal(logs.status, 200);
    const rows = [...logs.json.failed, ...logs.json.sent];
    assert.ok(rows.length > 0, 'tidak ada log notifikasi');
    assert.ok('simulated' in rows[0], 'field simulated tidak ada');

    const permanent = logs.json.failed.find((row) => row.permanent);
    if (permanent) {
      const resent = await api(
        `/pengelola/riwayat-notifikasi/${permanent.id}/kirim-ulang`,
        { method: 'POST', token: state.pengelola.token },
      );
      assert.equal(resent.status, 409);
      assert.equal(resent.json.error.code, 'resend_failed');
      assert.equal(resent.json.error.details.permanent, true);
    }
  });
});
