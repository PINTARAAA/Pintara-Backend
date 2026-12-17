import { monthStart } from '../../common/utils';
import { subjectIdsOf, subjectNames } from './master-data.service';

/**
 * Serializer Data Master, Manajemen Akun, dan Laporan Keuangan.
 *
 * Bentuk respons mengikuti tipe frontend di `src/types/*`:
 * data-master, manajemen-akun, dan keuangan. Tidak ada pembungkus tambahan.
 */

export const accountStatus = (isActive: boolean) =>
  isActive ? 'aktif' : 'nonaktif';

export const pickupMethod = (honorMethod?: string | null) =>
  honorMethod === 'tunai' ? 'Tunai di LBB' : 'Transfer bank';

/** Metode pembayaran tersimpan → label kontrak frontend. */
export const paymentMethodOut = (method?: string | null) => {
  if (method === 'Virtual Account BCA' || method === 'VA BCA') return 'VA BCA';
  return method ?? '';
};

export function tutorStats(tutor: any) {
  const pairs: any[] = tutor?.pairs ?? [];
  const activeStudents = new Set(
    pairs.map((pair) => pair.studentId).filter(Boolean),
  ).size;
  const activeSchedules = pairs.reduce(
    (sum, pair) => sum + (pair.sessions?.length ?? 0),
    0,
  );
  return { activeStudents, activeSchedules };
}

export function serializeTutor(tutor: any) {
  const stats = tutorStats(tutor);
  return {
    id: tutor.id,
    name: tutor.user?.name ?? '',
    phone: tutor.user?.whatsapp ?? '',
    email: tutor.user?.email ?? '',
    // Temuan #52: foto tutor tampil di Data Master & layar penawaran.
    avatarUrl: tutor.user?.avatarUrl ?? null,
    education: tutor.education ?? '',
    subjectIds: subjectIdsOf(tutor.subjects),
    subjects: subjectNames(tutor.subjects),
    levels: tutor.levels ?? [],
    days: tutor.days ?? [],
    from: tutor.availableFrom ?? '15.00',
    until: tutor.availableUntil ?? '21.00',
    address: tutor.address ?? '',
    district: tutor.district ?? '',
    city: tutor.city ?? '',
    lat: tutor.lat ?? null,
    lng: tutor.lng ?? null,
    pickup: pickupMethod(tutor.honorMethod),
    joinedAt: tutor.user?.createdAt ?? tutor.createdAt,
    activeStudents: stats.activeStudents,
    activeSchedules: stats.activeSchedules,
    status: accountStatus(tutor.isActive),
  };
}

export function serializeTutorRow(tutor: any) {
  return {
    id: tutor.id,
    name: tutor.user?.name ?? '',
    // TL-9: selalu kirim avatarUrl agar FE bisa membedakan null vs tidak ada.
    avatarUrl: tutor.user?.avatarUrl ?? null,
    subjectIds: subjectIdsOf(tutor.subjects),
    subjects: subjectNames(tutor.subjects),
    levels: tutor.levels ?? [],
    district: tutor.district ?? '',
    city: tutor.city ?? '',
    lat: tutor.lat ?? null,
    lng: tutor.lng ?? null,
    status: accountStatus(tutor.isActive),
  };
}

export const gradeLabel = (grade?: string | null, level?: string | null) =>
  [grade, level].filter(Boolean).join(' ').trim();

export function serializeStudent(student: any) {
  const pairs: any[] = student.pairs ?? [];
  const lessons = pairs.flatMap((pair: any) =>
    (pair.sessions ?? []).map((session: any) => ({
      subject: session.subject,
      day: session.day,
      from: session.startTime,
      until: session.endTime,
      tutorName: pair.tutor?.user?.name ?? '',
    })),
  );
  return {
    id: student.id,
    name: student.name,
    grade: gradeLabel(student.grade, student.level),
    school: student.school ?? '',
    address: student.address ?? '',
    district: student.district ?? '',
    city: student.city ?? '',
    lat: student.lat ?? null,
    lng: student.lng ?? null,
    subjectIds: subjectIdsOf(student.subjects),
    subjects: subjectNames(student.subjects),
    needs: student.needs ?? '',
    guardian: {
      name: student.parent?.name ?? '',
      phone: student.parent?.whatsapp ?? '',
      accountActive: student.parent?.isActive ?? true,
      linkedStudents: student.parent?._count?.students ?? 1,
    },
    lessons,
    // Temuan #36b: jumlah jadwal aktif eksplisit agar frontend tidak perlu
    // menebak dari panjang `lessons`.
    activeSchedules: lessons.length,
    status: accountStatus(student.isActive),
    ...(student.endedAt ? { endedAt: student.endedAt } : {}),
  };
}

export function serializeStudentRow(student: any) {
  const tutorNames = [
    ...new Set(
      (student.pairs ?? [])
        .map((pair: any) => pair.tutor?.user?.name)
        .filter(Boolean),
    ),
  ] as string[];
  return {
    id: student.id,
    name: student.name,
    grade: gradeLabel(student.grade, student.level),
    subjectIds: subjectIdsOf(student.subjects),
    subjects: subjectNames(student.subjects),
    ...(student.lat != null ? { lat: student.lat } : {}),
    ...(student.lng != null ? { lng: student.lng } : {}),
    status: accountStatus(student.isActive),
    ...(student.endedAt ? { endedAt: student.endedAt } : {}),
    tutorNames,
  };
}

export function linkedStudent(student: any) {
  return {
    id: student.id,
    name: student.name,
    grade: gradeLabel(student.grade, student.level),
    status: accountStatus(student.isActive),
    // TL-16: info wali hanya dikirim bila query menyertakan relasi parent.
    ...(student.parent !== undefined
      ? {
          parent: student.parent
            ? { id: student.parent.id, name: student.parent.name }
            : null,
        }
      : {}),
  };
}

export function serializeAccount(user: any, studentIds: string[]) {
  return {
    id: user.id,
    role: user.role,
    name: user.name,
    email: user.email ?? '',
    avatarUrl: user.avatarUrl ?? null,
    username: user.username,
    phone: user.whatsapp ?? '',
    address: user.address ?? '',
    district: user.district ?? '',
    city: user.city ?? '',
    lat: user.lat ?? null,
    lng: user.lng ?? null,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt ?? null,
    status: accountStatus(user.isActive),
    studentIds,
  };
}

export function serializeAccountRow(user: any, studentIds: string[]) {
  return {
    id: user.id,
    role: user.role,
    name: user.name,
    email: user.email ?? '',
    avatarUrl: user.avatarUrl ?? null,
    status: accountStatus(user.isActive),
    students: studentIds.length,
  };
}

export function serializeAccountDetail(user: any, students: any[]) {
  return {
    ...serializeAccount(
      user,
      students.map((student) => student.id),
    ),
    students: students.map(linkedStudent),
  };
}

export function serializeBillPayment(payment: any, bill?: any) {
  const total = Number((bill ?? payment.bill)?.total ?? 0);
  const rows: any[] = (bill ?? payment.bill)?.payments ?? [];
  const paidUntil = rows
    .filter(
      (row: any) =>
        row.status === 'berhasil' &&
        (!payment.paidAt ||
          !row.paidAt ||
          new Date(row.paidAt).getTime() <= new Date(payment.paidAt).getTime()),
    )
    .reduce((sum: number, row: any) => sum + row.amount, 0);
  const proof = payment.proofFile?.url
    ? {
        name: payment.proofFile.originalName ?? 'Bukti pembayaran',
        url: payment.proofFile.url,
      }
    : payment.manual?.proof?.url
      ? {
          name: payment.manual.proof.name ?? 'Bukti pembayaran',
          url: payment.manual.proof.url,
        }
      : null;
  return {
    id: payment.externalId ?? payment.id,
    // Temuan #54: nomor transaksi tampil stabil walau id berupa cuid.
    number: payment.externalId ?? payment.id,
    amount: payment.amount,
    method: paymentMethodOut(payment.method),
    status: payment.status,
    // Temuan #35: frontend menampilkan `createdAt`. Untuk pembayaran manual
    // `paidAt` diisi pengelola (bisa mundur), jadi tampilkan waktu bayar
    // sebenarnya; transaksi gateway tetap memakai createdAt.
    createdAt: payment.paidAt ?? payment.createdAt,
    paidAt: payment.paidAt ?? payment.createdAt,
    // Temuan #54: asal transaksi + sisa tagihan setelah transaksi ini.
    source: payment.source === 'pengelola' ? 'pengelola' : 'aplikasi',
    ...(payment.provider && payment.provider !== 'manual'
      ? { provider: payment.provider }
      : {}),
    ...(payment.channel ? { channel: payment.channel } : {}),
    ...(payment.paymentUrl ? { paymentUrl: payment.paymentUrl } : {}),
    ...(payment.expiresAt ? { expiresAt: payment.expiresAt } : {}),
    ...(total ? { balanceAfter: Math.max(total - paidUntil, 0) } : {}),
    ...(proof ? { proof } : {}),
    ...(payment.manual ? { manual: payment.manual } : {}),
  };
}

export function serializeStudentBill(bill: any) {
  return {
    id: bill.id,
    number: bill.number,
    studentName: bill.student?.name ?? '',
    guardianName: bill.student?.parent?.name ?? '',
    period: monthStart(bill.period),
    dueDate: bill.dueDate,
    items: (bill.items ?? []).map((item: any) => ({
      subject: item.subject,
      sessionType: item.sessionTypeName ?? '',
      sessions: item.sessions,
      unitPrice: item.unitPrice,
    })),
    payments: (bill.payments ?? []).map((payment: any) =>
      serializeBillPayment(payment, bill),
    ),
  };
}

export const billTotal = (bill: any) =>
  (bill.items ?? []).reduce(
    (sum: number, item: any) => sum + item.sessions * item.unitPrice,
    0,
  );

export const billPaid = (bill: any) =>
  (bill.payments ?? [])
    .filter((payment: any) => payment.status === 'berhasil')
    .reduce((sum: number, payment: any) => sum + payment.amount, 0);

export function billStatus(bill: any) {
  const total = bill.total ?? billTotal(bill);
  const paid = bill.paid ?? billPaid(bill);
  if (paid >= total) return 'lunas';
  return paid > 0 ? 'sebagian' : 'belum_bayar';
}