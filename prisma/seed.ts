import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const PASSWORD = 'pintara123';

const now = new Date();
const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

const addDays = (date: Date, days: number) =>
  new Date(date.getTime() + days * 86_400_000);

const at = (date: Date, time: string) => {
  const [hours, minutes] = time.split('.').map(Number);
  const result = new Date(date);
  result.setHours(hours, minutes, 0, 0);
  return result;
};

const monthKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

const SUBJECTS = {
  'sub-matematika': { id: 'sub-matematika', name: 'Matematika', levels: ['SD', 'SMP', 'SMA'] },
  'sub-ipa': { id: 'sub-ipa', name: 'IPA', levels: ['SD', 'SMP', 'SMA'] },
  'sub-bahasa-inggris': { id: 'sub-bahasa-inggris', name: 'Bahasa Inggris', levels: ['SD', 'SMP', 'SMA'] },
  'sub-fisika': { id: 'sub-fisika', name: 'Fisika', levels: ['SMP', 'SMA'] },
  'sub-kimia': { id: 'sub-kimia', name: 'Kimia', levels: ['SMA'] },
} as const;
const subjectIdByName: Record<string, string> = {
  Matematika: 'sub-matematika',
  IPA: 'sub-ipa',
  'Bahasa Inggris': 'sub-bahasa-inggris',
  Fisika: 'sub-fisika',
  Kimia: 'sub-kimia',
};
const SESSION_TYPES = [
  { id: 'st-bimbel-sd', name: 'Bimbel SD', durationMinutes: 90, pricePerSession: 50000, tutorHonorPerSession: 35000, sortOrder: 1 },
  { id: 'st-bimbel-smp', name: 'Bimbel SMP', durationMinutes: 90, pricePerSession: 75000, tutorHonorPerSession: 50000, sortOrder: 2 },
  { id: 'st-bimbel-sma', name: 'Bimbel SMA', durationMinutes: 90, pricePerSession: 90000, tutorHonorPerSession: 60000, sortOrder: 3 },
  { id: 'st-insentif-olimpiade', name: 'Insentif Olimpiade', durationMinutes: 120, pricePerSession: 150000, tutorHonorPerSession: 100000, sortOrder: 4 },
  { id: 'st-insentif-sma', name: 'Insentif SMA', durationMinutes: 90, pricePerSession: 120000, tutorHonorPerSession: 80000, sortOrder: 5 },
] as const;
const sessionTypeById = Object.fromEntries(SESSION_TYPES.map((row) => [row.id, row]));
const sessionTypeIdByLevel: Record<string, string> = {
  SD: 'st-bimbel-sd',
  SMP: 'st-bimbel-smp',
  SMA: 'st-bimbel-sma',
};
function levelSessionType(level: string) {
  const row = sessionTypeById[sessionTypeIdByLevel[level] ?? 'st-bimbel-smp'];
  return {
    sessionTypeId: row.id,
    sessionTypeName: row.name,
    durationMinutes: row.durationMinutes,
    pricePerSession: row.pricePerSession,
    tutorHonorPerSession: row.tutorHonorPerSession,
  };
}


async function clear() {
  await prisma.notificationLog.deleteMany();
  await prisma.notificationSetting.deleteMany();
  // Temuan #44/#46/#49/#50: tabel baru ikut dibersihkan.
  await prisma.consultationSubject.deleteMany();
  await prisma.consultation.deleteMany();
  await prisma.stopRequest.deleteMany();
  await prisma.attendanceRecord.deleteMany();
  await prisma.attendanceCorrection.deleteMany();
  await prisma.lessonSession.deleteMany();
  await prisma.scheduleChangeRequest.deleteMany();
  await prisma.honorConfirmation.deleteMany();
  await prisma.honorPayment.deleteMany();
  await prisma.honorLine.deleteMany();
  await prisma.honorRecap.deleteMany();
  await prisma.paymentTransaction.deleteMany();
  await prisma.billItem.deleteMany();
  await prisma.bill.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.pairSession.deleteMany();
  await prisma.pairSubject.deleteMany();
  await prisma.pair.deleteMany();
  await prisma.tutorOfferSubject.deleteMany();
  await prisma.tutorOffer.deleteMany();
  await prisma.registrationSubject.deleteMany();
  await prisma.registration.deleteMany();
  await prisma.studentSubject.deleteMany();
  await prisma.student.deleteMany();
  await prisma.tutorProfileSubject.deleteMany();
  await prisma.tutorProfile.deleteMany();
  await prisma.sessionType.deleteMany();
  await prisma.subjectLevel.deleteMany();
  await prisma.subject.deleteMany();
  await prisma.file.deleteMany();
  await prisma.appSetting.deleteMany();
  await prisma.user.deleteMany();
}

async function main() {
  await clear();
  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  await prisma.appSetting.createMany({
    data: [
      { key: 'lbb_name', value: 'Pengelola LBB Jelajah Ilmu' },
      { key: 'lbb_whatsapp', value: '6281234567890' },
      { key: 'lbb_display', value: '0812-3456-7890' },
      { key: 'app_version', value: '1.0.0' },
      { key: 'pencocokan_max_jarak_km', value: '5' },
    ],
  });

  await prisma.subject.createMany({
    data: Object.values(SUBJECTS).map((row, index) => ({
      id: row.id,
      name: row.name,
      sortOrder: index + 1,
    })),
  });
  await prisma.subjectLevel.createMany({
    data: Object.values(SUBJECTS).flatMap((row) =>
      row.levels.map((level) => ({ subjectId: row.id, level })),
    ),
  });
  await prisma.sessionType.createMany({
    data: SESSION_TYPES.map((row) => ({ ...row })),
  });

  await prisma.user.createMany({
    data: [
      { id: 'u-sari', name: 'Sari Wulandari', username: 'sari.wulandari', email: 'sari.wulandari@gmail.com', passwordHash, role: 'wali', whatsapp: '0812-3456-7890', lastLoginAt: addDays(now, -1) },
      { id: 'u-dewi', name: 'Dewi Ananda', username: 'dewi.ananda', email: 'dewi.ananda@gmail.com', passwordHash, role: 'wali', whatsapp: '0813-5566-7788' },
      { id: 'u-arif', name: 'Arif Pratama', username: 'arif.pratama', email: 'arif.pratama@gmail.com', passwordHash, role: 'wali', whatsapp: '0857-1122-3344' },
      { id: 'u-lina', name: 'Lina Marlina', username: 'lina.marlina', email: 'lina.marlina@gmail.com', passwordHash, role: 'wali', whatsapp: '0812-2233-4455' },
      { id: 'u-wahyu', name: 'Wahyu Hidayat', username: 'wahyu.hidayat', email: 'wahyu.hidayat@gmail.com', passwordHash, role: 'wali', whatsapp: '0821-4455-6677' },
      { id: 'u-rina', name: 'Rina Kartika', username: 'rina.kartika', email: 'rina.kartika@gmail.com', passwordHash, role: 'wali', whatsapp: '0812-7788-9900' },
      { id: 'u-hendra', name: 'Hendra Wijaya', username: 'hendra.wijaya', email: 'hendra.wijaya@gmail.com', passwordHash, role: 'wali', whatsapp: '0813-2233-4455' },
      { id: 'u-andi', name: 'Andi Saputra', username: 'andi.saputra', email: 'andi.saputra@gmail.com', passwordHash, role: 'wali', whatsapp: '0857-3344-5566' },
      { id: 'u-yuni', name: 'Yuni Lestari', username: 'yuni.lestari', email: 'yuni.lestari@gmail.com', passwordHash, role: 'wali', whatsapp: '0813-9988-7766' },
      { id: 'u-budi', name: 'Kak Budi Santoso', username: 'budi.santoso', email: 'budi.santoso@gmail.com', passwordHash, role: 'tutor', whatsapp: '0812-1111-2222', lastLoginAt: addDays(now, -2) },
      { id: 'u-dimas', name: 'Kak Dimas Arya', username: 'dimas.arya', email: 'dimas.arya@gmail.com', passwordHash, role: 'tutor', whatsapp: '0812-3333-4444' },
      { id: 'u-laila', name: 'Kak Laila Fitri', username: 'laila.fitri', email: 'laila.fitri@gmail.com', passwordHash, role: 'tutor', whatsapp: '0812-5555-6666' },
      { id: 'u-nadia', name: 'Kak Nadia Safitri', username: 'nadia.safitri', email: 'nadia.safitri@gmail.com', passwordHash, role: 'tutor', whatsapp: '0812-7777-8888' },
      { id: 'u-yoga', name: 'Kak Yoga Pratama', username: 'yoga.pratama', email: 'yoga.pratama@gmail.com', passwordHash, role: 'tutor', whatsapp: '0812-9999-0000' },
      { id: 'u-rina-tutor', name: 'Kak Rina Oktavia', username: 'rina.oktavia', email: 'rina.oktavia@gmail.com', passwordHash, role: 'tutor', whatsapp: '0812-1212-3434' },
      { id: 'u-ila', name: 'Nurul Laila (Kak Ila)', username: 'ila', email: 'ila@jelajahilmu.id', passwordHash, role: 'pengelola', whatsapp: '0812-0000-1122', lastLoginAt: addDays(now, -3) },
    ],
  });

  await prisma.tutorProfile.createMany({
    data: [
      { id: 'tt-budi', userId: 'u-budi', district: 'Bangkalan', shortName: 'Kak Budi', initials: 'BS', education: 'S1 Pendidikan Matematika · Univ. Negeri Surabaya', levels: ['SMP', 'SMA'], days: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'], availableFrom: '15.00', availableUntil: '21.00', rating: 4.8, honorMethod: 'tunai', honorMethodNote: 'Diambil langsung tiap awal bulan', address: 'Jl. Trunojoyo No. 10, Bangkalan', lat: -7.156, lng: 112.723, defaultDistanceKm: 2.5 },
      { id: 'tt-dimas', userId: 'u-dimas', district: 'Kamal', shortName: 'Kak Dimas', initials: 'DA', education: 'S1 Pendidikan Fisika · Univ. Trunojoyo', levels: ['SMP', 'SMA'], days: ['Senin', 'Selasa', 'Kamis'], availableFrom: '16.00', availableUntil: '21.00', rating: 4.8, honorMethod: 'transfer', address: 'Jl. Raya Kamal No. 8, Bangkalan', lat: -7.12, lng: 112.68, defaultDistanceKm: 4.2 },
      { id: 'tt-laila', userId: 'u-laila', district: 'Bangkalan', shortName: 'Kak Laila', initials: 'LF', education: 'S1 Matematika · Univ. Negeri Surabaya', levels: ['SD', 'SMP', 'SMA'], days: ['Kamis', 'Sabtu'], availableFrom: '15.00', availableUntil: '21.00', rating: 4.9, honorMethod: 'transfer', address: 'Jl. Halim Perdana Kusuma No. 2, Bangkalan', lat: -7.16, lng: 112.72, defaultDistanceKm: 3.1 },
      { id: 'tt-nadia', userId: 'u-nadia', district: 'Bangkalan', shortName: 'Kak Nadia', initials: 'NS', education: 'S1 Pendidikan Bahasa Inggris · Univ. Trunojoyo', levels: ['SD', 'SMP'], days: ['Kamis', 'Jumat'], availableFrom: '15.00', availableUntil: '18.00', rating: 4.7, honorMethod: 'transfer', address: 'Jl. KH. Moh. Kholil No. 5, Bangkalan', lat: -7.15, lng: 112.73, defaultDistanceKm: 2.5 },
      { id: 'tt-yoga', userId: 'u-yoga', district: 'Bangkalan', shortName: 'Kak Yoga', initials: 'YP', education: 'S1 Fisika · ITS', levels: ['SMA'], days: ['Senin', 'Rabu', 'Kamis'], availableFrom: '18.00', availableUntil: '21.00', rating: 4.6, honorMethod: 'transfer', address: 'Jl. Soekarno-Hatta No. 99, Bangkalan', lat: -7.14, lng: 112.75, defaultDistanceKm: 7.5 },
      { id: 'tt-rina', userId: 'u-rina-tutor', district: 'Socah', shortName: 'Kak Rina', initials: 'RO', education: 'S1 Sastra Inggris · Univ. Airlangga', levels: ['SMP', 'SMA'], days: ['Selasa', 'Jumat'], availableFrom: '14.00', availableUntil: '17.00', rating: 4.5, honorMethod: 'transfer', address: 'Jl. Raya Tanjung Bumi No. 12, Bangkalan', lat: -7.13, lng: 112.71, defaultDistanceKm: 6.4 },
    ],
  });

  await prisma.tutorProfileSubject.createMany({
    data: Object.entries({
      'tt-budi': ['Matematika', 'IPA'],
      'tt-dimas': ['Fisika', 'Matematika'],
      'tt-laila': ['Matematika'],
      'tt-nadia': ['Bahasa Inggris'],
      'tt-yoga': ['Fisika', 'Matematika'],
      'tt-rina': ['Bahasa Inggris'],
    }).flatMap(([tutorProfileId, names]) =>
      names.map((name) => ({
        tutorProfileId,
        subjectId: subjectIdByName[name],
      })),
    ),
  });

  await prisma.student.createMany({
    data: [
      { id: 's-aisyah', parentId: 'u-sari', name: 'Aisyah Putri', salutation: 'Ibu', grade: '8', level: 'SMP', school: 'SMP Negeri 1 Bangkalan', address: 'Jl. Trunojoyo No. 12, Bangkalan', district: 'Bangkalan', needs: 'Persiapan ulangan harian' },
      { id: 's-fikri', parentId: 'u-sari', name: 'Fikri Ramadhan', salutation: 'Ibu', grade: '5', level: 'SD', school: 'SD Negeri Kemayoran 1', address: 'Jl. Trunojoyo No. 12, Bangkalan', district: 'Bangkalan', needs: 'Membaca & berbicara' },
      { id: 's-rizky', parentId: 'u-dewi', name: 'Rizky Ananda', salutation: 'Ibu', grade: '10', level: 'SMA', school: 'SMA Negeri 2 Bangkalan', address: 'Jl. Soekarno-Hatta No. 45, Bangkalan', district: 'Kamal', needs: 'Persiapan ujian semester' },
      { id: 's-dimas', parentId: 'u-arif', name: 'Dimas Pratama', salutation: 'Bapak', grade: '9', level: 'SMP', school: 'SMP Negeri 2 Bangkalan', address: 'Perum Kraton Indah B-3, Bangkalan', district: 'Socah', needs: 'Persiapan ujian sekolah' },
      { id: 's-salma', parentId: 'u-wahyu', name: 'Salma Azzahra', salutation: 'Bapak', grade: '7', level: 'SMP', school: 'SMP Negeri 3 Bangkalan', address: 'Jl. Raya Tanjung Bumi No. 3, Bangkalan', district: 'Bangkalan', needs: 'Percakapan sehari-hari' },
      { id: 's-bima', parentId: 'u-lina', name: 'Bima Saputra', salutation: 'Ibu', grade: '12', level: 'SMA', school: 'SMA Negeri 1 Bangkalan', address: 'Jl. Raya Burneh No. 7, Bangkalan', district: 'Burneh', needs: 'Persiapan UTBK' },
      { id: 's-nadia', parentId: 'u-rina', name: 'Nadia Salsabila', salutation: 'Ibu', grade: '5', level: 'SD', school: 'SD Negeri Kemayoran 1', address: 'Jl. Halim Perdana Kusuma No. 8, Bangkalan', district: 'Bangkalan', needs: 'Perbaikan dasar berhitung' },
      { id: 's-rafi', parentId: 'u-hendra', name: 'Rafi Hidayat', salutation: 'Bapak', grade: '11', level: 'SMA', school: 'SMA Negeri 2 Bangkalan', address: 'Perum Griya Utama Blok C-7, Bangkalan', district: 'Bangkalan', needs: 'Persiapan UTBK 2027' },
    ],
  });

  await prisma.studentSubject.createMany({
    data: Object.entries({'s-aisyah': ['Matematika', 'IPA'], 's-fikri': ['Bahasa Inggris'], 's-rizky': ['Matematika', 'IPA'], 's-dimas': ['IPA', 'Matematika'], 's-salma': ['Bahasa Inggris'], 's-bima': ['Fisika', 'Matematika'], 's-nadia': ['Matematika'], 's-rafi': ['Fisika', 'Matematika']}).flatMap(([studentId, names]) =>
      names.map((name: string) => ({
        studentId,
        subjectId: subjectIdByName[name],
      })),
    ),
  });

  await prisma.registration.createMany({
    data: [
      { id: 'reg-0098', number: 'REG-2026-0098', parentId: 'u-dewi', studentId: 's-rizky', studentName: 'Rizky Ananda', grade: '10', level: 'SMA', ...levelSessionType('SMA'), school: 'SMA Negeri 2 Bangkalan', address: 'Jl. Soekarno-Hatta No. 45, Bangkalan', parentName: 'Dewi Ananda', parentSalutation: 'Ibu', parentWhatsapp: '0813-5566-7788', parentEmail: 'dewi.ananda@gmail.com', perWeek: 2, days: ['Selasa', 'Sabtu'], startTime: '18.30', status: 'terverifikasi', submittedAt: addDays(now, -24), verifiedAt: addDays(now, -23), matchedTutorId: 'tt-budi', matchedAt: addDays(now, -22) },
      { id: 'reg-0100', number: 'REG-2026-0100', parentId: 'u-sari', studentId: 's-aisyah', studentName: 'Aisyah Putri', grade: '8', level: 'SMP', ...levelSessionType('SMP'), school: 'SMP Negeri 1 Bangkalan', address: 'Jl. Trunojoyo No. 12, Bangkalan', parentName: 'Sari Wulandari', parentSalutation: 'Ibu', parentWhatsapp: '0812-3456-7890', parentEmail: 'sari.wulandari@gmail.com', perWeek: 2, days: ['Rabu', 'Jumat'], startTime: '16.00', status: 'terverifikasi', submittedAt: addDays(now, -21), verifiedAt: addDays(now, -20), matchedTutorId: 'tt-budi', matchedAt: addDays(now, -19) },
      { id: 'reg-0104', number: 'REG-2026-0104', parentId: 'u-sari', studentId: 's-fikri', studentName: 'Fikri Ramadhan', grade: '5', level: 'SD', ...levelSessionType('SD'), school: 'SD Negeri Kemayoran 1', address: 'Jl. Trunojoyo No. 12, Bangkalan', parentName: 'Sari Wulandari', parentSalutation: 'Ibu', parentWhatsapp: '0812-3456-7890', parentEmail: 'sari.wulandari@gmail.com', perWeek: 1, days: ['Kamis'], startTime: '15.00', status: 'terverifikasi', submittedAt: addDays(now, -32), verifiedAt: addDays(now, -31), matchedTutorId: 'tt-nadia', matchedAt: addDays(now, -30) },
      { id: 'reg-0106', number: 'REG-2026-0106', parentId: 'u-lina', studentId: 's-bima', studentName: 'Bima Saputra', grade: '12', level: 'SMA', ...levelSessionType('SMA'), school: 'SMA Negeri 1 Bangkalan', address: 'Jl. Raya Burneh No. 7, Bangkalan', parentName: 'Lina Marlina', parentSalutation: 'Ibu', parentWhatsapp: '0812-2233-4455', parentEmail: 'lina.marlina@gmail.com', perWeek: 1, days: ['Kamis'], startTime: '18.30', status: 'terverifikasi', submittedAt: addDays(now, -42), verifiedAt: addDays(now, -41), matchedTutorId: 'tt-dimas', matchedAt: addDays(now, -40) },
      { id: 'reg-0109', number: 'REG-2026-0109', parentId: 'u-arif', studentId: 's-dimas', studentName: 'Dimas Pratama', grade: '9', level: 'SMP', ...levelSessionType('SMP'), school: 'SMP Negeri 2 Bangkalan', address: 'Perum Kraton Indah B-3, Bangkalan', parentName: 'Arif Pratama', parentSalutation: 'Bapak', parentWhatsapp: '0857-1122-3344', parentEmail: 'arif.pratama@gmail.com', perWeek: 2, days: ['Senin', 'Kamis'], startTime: '16.00', status: 'terverifikasi', submittedAt: addDays(now, -24), verifiedAt: addDays(now, -23), matchedTutorId: 'tt-budi', matchedAt: addDays(now, -22) },
      { id: 'reg-0112', number: 'REG-2026-0112', parentId: 'u-wahyu', studentId: 's-salma', studentName: 'Salma Azzahra', grade: '7', level: 'SMP', ...levelSessionType('SMP'), school: 'SMP Negeri 3 Bangkalan', address: 'Jl. Raya Tanjung Bumi No. 3, Bangkalan', parentName: 'Wahyu Hidayat', parentSalutation: 'Bapak', parentWhatsapp: '0821-4455-6677', parentEmail: 'wahyu.hidayat@gmail.com', perWeek: 2, days: ['Selasa', 'Jumat'], startTime: '15.00', status: 'terverifikasi', submittedAt: addDays(now, -4), verifiedAt: addDays(now, -3), declinedTutorIds: ['tt-nadia'] },
      { id: 'reg-0115', number: 'REG-2026-0115', parentId: 'u-hendra', studentId: 's-rafi', studentName: 'Rafi Hidayat', grade: '11', level: 'SMA', ...levelSessionType('SMA'), school: 'SMA Negeri 2 Bangkalan', address: 'Perum Griya Utama Blok C-7, Bangkalan', parentName: 'Hendra Wijaya', parentSalutation: 'Bapak', parentWhatsapp: '0813-2233-4455', parentEmail: 'hendra.wijaya@gmail.com', perWeek: 2, days: ['Senin', 'Kamis'], startTime: '19.00', notes: 'Persiapan UTBK 2027', status: 'menunggu_verifikasi', submittedAt: addDays(now, -2) },
      { id: 'reg-0118', number: 'REG-2026-0118', parentId: 'u-rina', studentId: 's-nadia', studentName: 'Nadia Salsabila', grade: '5', level: 'SD', ...levelSessionType('SD'), school: 'SD Negeri Kemayoran 1', address: 'Jl. Halim Perdana Kusuma No. 8, Bangkalan', parentName: 'Rina Kartika', parentSalutation: 'Ibu', parentWhatsapp: '0812-7788-9900', parentEmail: 'rina.kartika@gmail.com', perWeek: 1, days: ['Rabu'], startTime: '15.30', status: 'menunggu_verifikasi', submittedAt: addDays(now, -1) },
      { id: 'reg-0121', number: 'REG-2026-0121', parentId: 'u-andi', studentName: 'Fajar Ramadhan', grade: '9', level: 'SMP', ...levelSessionType('SMP'), school: 'SMP Negeri 1 Bangkalan', address: 'Jl. KH. Moh. Kholil No. 21, Bangkalan', parentName: 'Andi Saputra', parentSalutation: 'Bapak', parentWhatsapp: '0857-3344-5566', parentEmail: 'andi.saputra@gmail.com', perWeek: 2, days: ['Selasa', 'Jumat'], startTime: '16.00', notes: 'Persiapan ujian sekolah', status: 'menunggu_verifikasi', submittedAt: now },
      { id: 'reg-0107', number: 'REG-2026-0107', parentId: 'u-yuni', studentName: 'Kevin Pratama', grade: '12', level: 'SMA', ...levelSessionType('SMA'), school: 'SMA Negeri 1 Sampang', address: 'Jl. Jaksa Agung Suprapto No. 40, Sampang', parentName: 'Yuni Lestari', parentSalutation: 'Ibu', parentWhatsapp: '0813-9988-7766', parentEmail: 'yuni.lestari@gmail.com', perWeek: 1, days: ['Sabtu'], startTime: '09.00', status: 'ditolak', submittedAt: addDays(now, -12), rejectedAt: addDays(now, -11), rejectionReason: 'di_luar_jangkauan', rejectionMessage: 'Mohon maaf, alamat les di Sampang belum termasuk area layanan kami. Kami akan mengabari Ibu bila layanan sudah menjangkau area tersebut.' },
    ],
  });

  await prisma.registrationSubject.createMany({
    data: Object.entries({'reg-0098': ['Matematika', 'IPA'], 'reg-0100': ['Matematika', 'IPA'], 'reg-0104': ['Bahasa Inggris'], 'reg-0106': ['Fisika'], 'reg-0109': ['IPA', 'Matematika'], 'reg-0112': ['Bahasa Inggris'], 'reg-0115': ['Fisika', 'Matematika'], 'reg-0118': ['Matematika'], 'reg-0121': ['IPA', 'Bahasa Inggris'], 'reg-0107': ['Kimia']}).flatMap(([registrationId, names]) =>
      names.map((name: string) => ({
        registrationId,
        subjectId: subjectIdByName[name],
        subjectName: name,
      })),
    ),
  });

  await prisma.tutorOffer.createMany({
    data: [
      { id: 'pw-0001', registrationId: 'reg-0100', tutorId: 'tt-budi', studentName: 'Aisyah Putri', grade: '8', level: 'SMP', ...levelSessionType('SMP'), schedule: 'Rabu & Jumat, 16.00', location: 'Jl. Trunojoyo', distanceKm: 2.1, sentAt: addDays(now, -19), status: 'diterima', answeredAt: addDays(now, -19) },
      { id: 'pw-0002', registrationId: 'reg-0098', tutorId: 'tt-budi', studentName: 'Rizky Ananda', grade: '10', level: 'SMA', ...levelSessionType('SMA'), schedule: 'Selasa & Sabtu, 18.30', location: 'Jl. Soekarno-Hatta', distanceKm: 3.2, sentAt: addDays(now, -24), status: 'diterima', answeredAt: addDays(now, -23) },
      { id: 'pw-0003', registrationId: 'reg-0104', tutorId: 'tt-nadia', studentName: 'Fikri Ramadhan', grade: '5', level: 'SD', ...levelSessionType('SD'), schedule: 'Kamis, 15.00', location: 'Jl. Trunojoyo', distanceKm: 2.4, sentAt: addDays(now, -30), status: 'diterima', answeredAt: addDays(now, -30) },
      { id: 'pw-0004', registrationId: 'reg-0109', tutorId: 'tt-budi', studentName: 'Dimas Pratama', grade: '9', level: 'SMP', ...levelSessionType('SMP'), schedule: 'Senin & Kamis, 16.00', location: 'Perum Kraton Indah', distanceKm: 2.6, sentAt: addDays(now, -22), status: 'diterima', answeredAt: addDays(now, -22) },
      { id: 'pw-0005', registrationId: 'reg-0106', tutorId: 'tt-dimas', studentName: 'Bima Saputra', grade: '12', level: 'SMA', ...levelSessionType('SMA'), schedule: 'Kamis, 18.30', location: 'Jl. Raya Burneh', distanceKm: 3.5, sentAt: addDays(now, -40), status: 'diterima', answeredAt: addDays(now, -40) },
      { id: 'pw-0007', registrationId: 'reg-0112', tutorId: 'tt-nadia', studentName: 'Salma Azzahra', grade: '7', level: 'SMP', ...levelSessionType('SMP'), schedule: 'Selasa & Jumat, 15.00', location: 'Jl. Raya Tanjung Bumi', distanceKm: 1.8, sentAt: addDays(now, -4), status: 'ditolak', answeredAt: addDays(now, -4), declineReason: 'jadwal_bentrok', declineNote: 'Kak Nadia hanya bisa mengajar hari Jumat.' },
    ],
  });

  await prisma.tutorOfferSubject.createMany({
    data: Object.entries({'pw-0001': 'reg-0100', 'pw-0002': 'reg-0098', 'pw-0003': 'reg-0104', 'pw-0004': 'reg-0109', 'pw-0005': 'reg-0106', 'pw-0007': 'reg-0112'}).flatMap(([tutorOfferId, registrationId]) =>
      ({'reg-0098': ['Matematika', 'IPA'], 'reg-0100': ['Matematika', 'IPA'], 'reg-0104': ['Bahasa Inggris'], 'reg-0106': ['Fisika'], 'reg-0109': ['IPA', 'Matematika'], 'reg-0112': ['Bahasa Inggris'], 'reg-0115': ['Fisika', 'Matematika'], 'reg-0118': ['Matematika'], 'reg-0121': ['IPA', 'Bahasa Inggris'], 'reg-0107': ['Kimia']} as Record<string, string[]>)[registrationId].map((name) => ({
        tutorOfferId,
        subjectId: subjectIdByName[name],
        subjectName: name,
      })),
    ),
  });

  const pairs = [
    { id: 'pr-aisyah', level: 'SMP', studentId: 's-aisyah', tutorId: 'tt-budi', offerId: 'pw-0001', registrationId: 'reg-0100', effectiveFrom: addDays(now, -19), sessions: [
      { subject: 'Matematika', day: 'Rabu', dayOfWeek: 3, startTime: '16.00', endTime: '17.30' },
      { subject: 'IPA', day: 'Jumat', dayOfWeek: 5, startTime: '16.00', endTime: '17.30' },
    ] },
    { id: 'pr-rizky', level: 'SMA', studentId: 's-rizky', tutorId: 'tt-budi', offerId: 'pw-0002', registrationId: 'reg-0098', effectiveFrom: addDays(now, -21), sessions: [
      { subject: 'IPA', day: 'Selasa', dayOfWeek: 2, startTime: '18.30', endTime: '20.00' },
      { subject: 'Matematika', day: 'Sabtu', dayOfWeek: 6, startTime: '18.30', endTime: '20.00' },
    ] },
    { id: 'pr-dimas', level: 'SMP', studentId: 's-dimas', tutorId: 'tt-budi', offerId: 'pw-0004', registrationId: 'reg-0109', effectiveFrom: addDays(now, -20), sessions: [
      { subject: 'IPA', day: 'Senin', dayOfWeek: 1, startTime: '16.00', endTime: '17.30' },
    ] },
    { id: 'pr-fikri', level: 'SD', studentId: 's-fikri', tutorId: 'tt-nadia', offerId: 'pw-0003', registrationId: 'reg-0104', effectiveFrom: addDays(now, -30), sessions: [
      { subject: 'Bahasa Inggris', day: 'Kamis', dayOfWeek: 4, startTime: '15.00', endTime: '16.30' },
    ] },
    { id: 'pr-bima', level: 'SMA', studentId: 's-bima', tutorId: 'tt-dimas', offerId: 'pw-0005', registrationId: 'reg-0106', effectiveFrom: addDays(now, -40), sessions: [
      { subject: 'Fisika', day: 'Kamis', dayOfWeek: 4, startTime: '18.30', endTime: '20.00' },
    ] },
  ];

  for (const pair of pairs) {
    await prisma.pair.create({
      data: {
        id: pair.id,
        studentId: pair.studentId,
        tutorId: pair.tutorId,
        offerId: pair.offerId,
        registrationId: pair.registrationId,
        ...levelSessionType(pair.level),
        effectiveFrom: pair.effectiveFrom,
        sessions: {
          create: pair.sessions.map((session) => ({
            id: `ps-${pair.id}-${session.subject.toLowerCase().replace(/\s+/g, '-')}`,
            subjectId: subjectIdByName[session.subject],
            ...session,
          })),
        },
      },
    });
    await prisma.pairSubject.createMany({
      data: ({'reg-0098': ['Matematika', 'IPA'], 'reg-0100': ['Matematika', 'IPA'], 'reg-0104': ['Bahasa Inggris'], 'reg-0106': ['Fisika'], 'reg-0109': ['IPA', 'Matematika'], 'reg-0112': ['Bahasa Inggris'], 'reg-0115': ['Fisika', 'Matematika'], 'reg-0118': ['Matematika'], 'reg-0121': ['IPA', 'Bahasa Inggris'], 'reg-0107': ['Kimia']} as Record<string, string[]>)[pair.registrationId].map((name) => ({
        pairId: pair.id,
        subjectId: subjectIdByName[name],
        subjectName: name,
      })),
    });
  }

  const storedPairs = await prisma.pair.findMany({
    include: { sessions: true, student: true },
  });

  const topics: Record<string, string[]> = {
    Matematika: ['Persamaan linear satu variabel', 'Fungsi kuadrat', 'Bentuk aljabar', 'Statistika dasar'],
    IPA: ['Sistem pencernaan manusia', 'Sistem peredaran darah', 'Hukum Newton', 'Klasifikasi makhluk hidup'],
    'Bahasa Inggris': ['Simple present tense', 'Reading comprehension', 'Past tense'],
    Fisika: ['Gerak lurus', 'Hukum Newton', 'Tekanan zat'],
  };

  for (const pair of storedPairs) {
    for (const session of pair.sessions) {
      for (let week = -6; week <= 4; week += 1) {
        const date = addDays(
          today,
          session.dayOfWeek - today.getDay() + week * 7,
        );
        const start = at(date, session.startTime);
        const end = at(date, session.endTime);
        await prisma.lessonSession.create({
          data: {
            pairId: pair.id,
            subjectId: session.subjectId,
            subject: session.subject,
            sessionTypeId: pair.sessionTypeId,
            sessionTypeName: pair.sessionTypeName,
            durationMinutes: pair.durationMinutes,
            pricePerSession: pair.pricePerSession,
            tutorHonorPerSession: pair.tutorHonorPerSession,
            start,
            end,
            status: start < now ? 'selesai' : 'terjadwal',
          },
        });
      }
    }
  }

  const past = await prisma.lessonSession.findMany({
    where: { start: { lt: now } },
    include: { pair: { include: { student: true } } },
    orderBy: { start: 'desc' },
  });
  const latestByPair = new Set<string>();
  const latestByPairSubject = new Set<string>();
  const seenByPair = new Map<string, number>();
  // Fixture keberatan harus tetap ada walau sesi terakhir Aisyah kebetulan
  // IPA; pilih sesi Matematika terakhir per pasangan, bukan sesi terakhir.
  const latestMathByPair = new Set<string>();
  for (const [index, lesson] of past.entries()) {
    const firstForPair = !latestByPair.has(lesson.pairId);
    latestByPair.add(lesson.pairId);
    const pairSubjectKey = `${lesson.pairId}:${lesson.subject}`;
    const firstForPairSubject = !latestByPairSubject.has(pairSubjectKey);
    latestByPairSubject.add(pairSubjectKey);
    const pairIndex = seenByPair.get(lesson.pairId) ?? 0;
    seenByPair.set(lesson.pairId, pairIndex + 1);
    const firstMathForPair = !latestMathByPair.has(lesson.pairId);
    if (lesson.subject === 'Matematika') {
      latestMathByPair.add(lesson.pairId);
    }
    if (
      firstForPair &&
      ['s-dimas', 's-rizky'].includes(lesson.pair.studentId)
    ) {
      continue;
    }
    const subjectTopics = topics[lesson.subject] ?? ['Materi les'];
    const topic = subjectTopics[index % subjectTopics.length];
    const ageDays = Math.floor(
      (now.getTime() - lesson.start.getTime()) / 86_400_000,
    );
    let validation = 'sudah_divalidasi';
    if (ageDays <= 10 && index % 3 === 0) validation = 'belum_divalidasi';
    if (
      firstForPairSubject &&
      firstMathForPair &&
      lesson.pair.studentId === 's-aisyah' &&
      lesson.subject === 'Matematika'
    ) {
      validation = 'keberatan';
    }
    if (
      firstForPairSubject &&
      lesson.pair.studentId === 's-aisyah' &&
      lesson.subject === 'IPA'
    ) {
      validation = 'belum_divalidasi';
    }
    const finalized = validation === 'sudah_divalidasi' && ageDays > 14;
    // Temuan #30: sesi yang dibatalkan tetap menyimpan alasan. Pakai indeks
    // per pasangan supaya Fikri pasti punya satu sesi batal di riwayat.
    const held = !(lesson.pair.studentId === 's-fikri' && pairIndex === 1);
    await prisma.attendanceRecord.create({
      data: {
        sessionId: lesson.id,
        held,
        actualStart: sessionStart(lesson.start),
        actualEnd: sessionEnd(lesson.end),
        studentPresent: true,
        studentAttendance: 'Hadir',
        tutorAttendance: 'Hadir',
        topic,
        notes: index % 4 === 0 ? 'Lanjut latihan soal dan pembahasan.' : null,
        ...(lesson.pair.studentId === 's-aisyah' &&
        lesson.subject === 'IPA' &&
        firstForPairSubject
          ? { attachmentName: 'foto_sesi_ipa.jpg', attachmentSize: 1_200_000 }
          : {}),
        ...(validation === 'keberatan'
          ? {
              objectionReason:
                'Les hanya berlangsung 45 menit, bukan 90 menit seperti yang tercatat.',
              objectionAt: addDays(lesson.end, 0),
            }
          : {}),
        ...(held ? {} : { cancelReason: 'Tutor berhalangan hadir' }),
        submittedAt: addDays(lesson.end, 0),
        validation,
        ...(validation === 'sudah_divalidasi'
          ? { validatedAt: addDays(lesson.end, 0) }
          : {}),
        ...(finalized ? { finalizedAt: addDays(lesson.end, 2) } : {}),
        ...(ageDays > 7 && validation === 'sudah_divalidasi'
          ? { reviewRating: 5, reviewComment: 'Penjelasan mudah dipahami.', reviewSubmittedAt: addDays(lesson.end, 1) }
          : {}),
      },
    });
  }

  const aisyahRoutine = await prisma.pairSession.findFirst({
    where: { pairId: 'pr-aisyah', subject: 'Matematika' },
  });
  await prisma.scheduleChangeRequest.create({
    data: {
      id: 'cr-0001',
      pairId: 'pr-aisyah',
      routineId: aisyahRoutine?.id,
      studentId: 's-aisyah',
      tutorId: 'tt-budi',
      subjectId: 'sub-matematika',
      subject: 'Matematika',
      durationMinutes: 90,
      fromWeekday: 3,
      fromStartTime: '16.00',
      toWeekday: 4,
      toStartTime: '17.00',
      scope: 'sekali',
      effectiveDate: addDays(now, 7),
      reason: 'Ada acara keluarga pada hari Rabu.',
      initiatedByRole: 'wali',
      waliConfirmedAt: addDays(now, -1),
      status: 'ditinjau_pengelola',
      submittedAt: addDays(now, -1),
    },
  });

  await prisma.bill.create({
    data: {
      id: 'bill-aisyah-current',
      number: `INV-${now.getFullYear()}-0112`,
      studentId: 's-aisyah',
      period: monthStart,
      dueDate: new Date(now.getFullYear(), now.getMonth(), 16),
      total: 600000,
      paid: 450000,
      status: 'sebagian',
      items: {
        create: [
          { subject: 'Matematika', sessionTypeName: 'Bimbel SMP', sessions: 4, unitPrice: 75000 },
          { subject: 'IPA', sessionTypeName: 'Bimbel SMP', sessions: 4, unitPrice: 75000 },
        ],
      },
      payments: {
        create: {
          billPeriod: monthStart,
          amount: 450000,
          method: 'QRIS',
          status: 'berhasil',
          externalId: 'TRX-SEED-0001',
          paidAt: addDays(now, -5),
          createdAt: addDays(now, -5),
        },
      },
    },
  });
  await prisma.bill.create({
    data: {
      id: 'bill-fikri-current',
      number: `INV-${now.getFullYear()}-0104`,
      studentId: 's-fikri',
      period: monthStart,
      dueDate: new Date(now.getFullYear(), now.getMonth(), 16),
      total: 200000,
      paid: 0,
      status: 'belum_bayar',
      items: {
        create: [
          {
            subject: 'Bahasa Inggris',
            sessionTypeName: 'Bimbel SD',
            sessions: 4,
            unitPrice: 50000,
          },
        ],
      },
    },
  });
  await prisma.bill.create({
    data: {
      id: 'bill-dimas-overdue',
      number: `INV-${now.getFullYear()}-0109`,
      studentId: 's-dimas',
      period: lastMonthStart,
      dueDate: addDays(lastMonthStart, 15),
      total: 600000,
      paid: 0,
      status: 'belum_bayar',
      items: {
        create: [
          { subject: 'IPA', sessionTypeName: 'Bimbel SMP', sessions: 4, unitPrice: 75000 },
          { subject: 'Matematika', sessionTypeName: 'Bimbel SMP', sessions: 4, unitPrice: 75000 },
        ],
      },
    },
  });
  await prisma.bill.create({
    data: {
      id: 'bill-rizky-lunas',
      number: `INV-${now.getFullYear()}-0098`,
      studentId: 's-rizky',
      period: lastMonthStart,
      dueDate: addDays(lastMonthStart, 15),
      total: 720000,
      paid: 720000,
      status: 'lunas',
      items: {
        create: [
          { subject: 'IPA', sessionTypeName: 'Bimbel SMA', sessions: 4, unitPrice: 90000 },
          { subject: 'Matematika', sessionTypeName: 'Bimbel SMA', sessions: 4, unitPrice: 90000 },
        ],
      },
      payments: {
        create: {
          billPeriod: lastMonthStart,
          amount: 720000,
          method: 'Virtual Account BCA',
          status: 'berhasil',
          externalId: 'TRX-SEED-0002',
          paidAt: addDays(lastMonthStart, 10),
          createdAt: addDays(lastMonthStart, 10),
        },
      },
    },
  });

  await prisma.notification.createMany({
    data: [
      { userId: 'u-sari', kind: 'tagihan', title: 'Tagihan bulan ini belum lunas', body: 'Sisa Rp150.000', to: '/wali/tagihan/bill-aisyah-current', createdAt: addDays(now, -1) },
      { userId: 'u-sari', kind: 'validasi', title: '2 sesi perlu divalidasi', body: 'Matematika dan IPA Aisyah Putri', to: '/wali/absensi', createdAt: addDays(now, -2) },
      { userId: 'u-sari', kind: 'les', title: 'Les dimulai', body: 'Matematika & IPA bersama Kak Budi', to: '/wali/jadwal', readAt: addDays(now, -3), createdAt: addDays(now, -19) },
      { userId: 'u-budi', kind: 'presensi', title: 'Isi presensi yang terlewat', body: 'IPA · Dimas Pratama', to: '/tutor/presensi', createdAt: addDays(now, -1) },
      { userId: 'u-budi', kind: 'keberatan', title: 'Keberatan dari wali', body: 'Matematika · Aisyah Putri', status: 'sedang ditinjau Pengelola', to: '/tutor/presensi/status', createdAt: addDays(now, -1) },
      { userId: 'u-ila', kind: 'pendaftaran', title: 'Pendaftaran baru menunggu verifikasi', body: 'Rafi Hidayat · REG-2026-0115', to: '/pengelola/pendaftaran/reg-0115', createdAt: addDays(now, -2) },
    ],
  });

  // Temuan #44: contoh konsultasi dari landing page.
  await prisma.consultation.create({
    data: {
      id: 'konsul-0001',
      parentName: 'Rahma Fitriani',
      whatsapp: '0812-9090-1010',
      email: 'rahma.fitriani@contoh.id',
      studentLevel: 'SMP',
      district: 'Bangkalan',
      message: 'Anak kelas 8 butuh pendampingan Matematika dua kali seminggu.',
      status: 'baru',
      createdAt: addDays(now, -1),
    },
  });
  await prisma.consultationSubject.createMany({
    data: [
      { consultationId: 'konsul-0001', subjectId: 'sub-matematika', subjectName: 'Matematika' },
      { consultationId: 'konsul-0001', subjectId: 'sub-ipa', subjectName: 'IPA' },
    ],
  });

  const recap = await prisma.honorRecap.create({
    data: { month: monthKey(lastMonthStart), calculatedAt: addDays(lastMonthStart, 20) },
  });
  const lastMonthHonors = [
    { tutorId: 'tt-budi', name: 'Kak Budi Santoso', shortName: 'Kak Budi', sessions: 13, total: 650000, method: 'tunai', subjectLines: [{ subject: 'Matematika', sessionType: 'Bimbel SMP', sessions: 7, rate: 50000, amount: 350000 }, { subject: 'IPA', sessionType: 'Bimbel SMP', sessions: 6, rate: 50000, amount: 300000 }] },
    { tutorId: 'tt-laila', name: 'Kak Laila Fitri', shortName: 'Kak Laila', sessions: 54, total: 2700000, method: 'transfer', subjectLines: [{ subject: 'Matematika', sessionType: 'Bimbel SMP', sessions: 54, rate: 50000, amount: 2700000 }] },
    { tutorId: 'tt-dimas', name: 'Kak Dimas Arya', shortName: 'Kak Dimas', sessions: 51, total: 3060000, method: 'transfer', subjectLines: [{ subject: 'Fisika', sessionType: 'Bimbel SMA', sessions: 26, rate: 60000, amount: 1560000 }, { subject: 'Matematika', sessionType: 'Bimbel SMA', sessions: 25, rate: 60000, amount: 1500000 }] },
  ];
  for (const honor of lastMonthHonors) {
    const line = await prisma.honorLine.create({
      data: { recapId: recap.id, ...honor },
    });
    // Temuan #34: satu baris per pembayaran. Dimas mencicil dua kali agar layar
    // riwayat pembayaran punya contoh nyata.
    const installments =
      honor.tutorId === 'tt-dimas'
        ? [
            { amount: 1500000, day: 18, method: 'transfer' },
            { amount: honor.total - 1500000, day: 24, method: honor.method },
          ]
        : [{ amount: honor.total, day: 24, method: honor.method }];
    for (const [index, installment] of installments.entries()) {
      await prisma.honorPayment.create({
        data: {
          honorLineId: line.id,
          amount: installment.amount,
          method: installment.method,
          paidAt: addDays(lastMonthStart, installment.day),
          proofName: `bukti_honor_${honor.shortName.split(' ')[1].toLowerCase()}_${index + 1}.jpg`,
          proofSize: 640000,
          recordedAt: addDays(lastMonthStart, installment.day),
        },
      });
    }
    // Temuan #50: Dimas sudah mengonfirmasi honornya diterima.
    if (honor.tutorId === 'tt-dimas') {
      await prisma.honorConfirmation.create({
        data: {
          honorLineId: line.id,
          received: true,
          confirmedAt: addDays(lastMonthStart, 25),
        },
      });
    }
  }

  const notificationSettings = [
    {
      id: 'pengingat-jadwal',
      group: 'pengingat',
      title: 'Pengingat jadwal les',
      screenTitle: 'Pengingat Jadwal Les',
      recipient: 'Ke tutor',
      trigger: 'sebelum sesi',
      activeNote: 'Dikirim ke tutor sebelum setiap sesi dimulai',
      enabled: true,
      channel: 'whatsapp',
      timing: { kind: 'sebelum_sesi', hoursBefore: 2 },
      template:
        'Halo {nama_tutor}, pengingat les {mapel} bersama {nama_siswa} hari ini pukul {jam} di {alamat}.',
      variables: ['nama_tutor', 'nama_siswa', 'mapel', 'jam', 'alamat'],
      sample: { nama_tutor: 'Kak Budi', nama_siswa: 'Aisyah Putri', mapel: 'Matematika', jam: '16.00', alamat: 'Jl. Trunojoyo No. 12' },
      previewNote: 'Contoh dengan data tutor sebenarnya',
      sortOrder: 1,
    },
    {
      id: 'pengingat-presensi',
      group: 'pengingat',
      title: 'Pengingat presensi',
      screenTitle: 'Pengingat Presensi',
      recipient: 'Ke tutor',
      trigger: 'jika presensi belum diisi',
      activeNote: 'Dikirim ke tutor yang belum mengisi presensi',
      enabled: true,
      channel: 'whatsapp',
      timing: { kind: 'setelah_sesi', daysAfter: 1, time: '08.00', maxRepeat: 3 },
      template:
        'Halo {nama_tutor}, presensi les {mapel} bersama {nama_siswa} pada {tanggal} belum diisi. Mohon isi di PINTARA ya.',
      variables: ['nama_tutor', 'nama_siswa', 'mapel', 'tanggal', 'jam'],
      sample: { nama_tutor: 'Kak Yoga', nama_siswa: 'Rafi Hidayat', mapel: 'Fisika', tanggal: 'Senin, 23 Nov', jam: '19.00' },
      previewNote: 'Contoh dengan data tutor sebenarnya',
      sortOrder: 2,
    },
    {
      id: 'pendaftaran-baru',
      group: 'kejadian',
      title: 'Pendaftaran baru',
      screenTitle: 'Pendaftaran Baru',
      recipient: 'Ke pengelola',
      trigger: 'saat wali mengirim pendaftaran',
      activeNote: 'Dikirim ke pengelola saat ada pendaftaran baru',
      enabled: true,
      channel: 'aplikasi',
      timing: { kind: 'kejadian' },
      template:
        'Pendaftaran baru dari {nama_wali} untuk {nama_siswa} ({kelas}). Segera verifikasi di PINTARA.',
      variables: ['nama_wali', 'nama_siswa', 'kelas'],
      sample: { nama_wali: 'Sari Wulandari', nama_siswa: 'Aisyah Putri', kelas: '8 SMP' },
      previewNote: 'Contoh dengan data pendaftaran terakhir',
      sortOrder: 3,
    },
    {
      id: 'hasil-verifikasi',
      group: 'kejadian',
      title: 'Hasil verifikasi pendaftaran',
      screenTitle: 'Hasil Verifikasi',
      recipient: 'Ke wali',
      trigger: 'saat diverifikasi atau ditolak',
      activeNote: 'Dikirim ke wali setelah pendaftaran diperiksa',
      enabled: true,
      channel: 'whatsapp',
      timing: { kind: 'kejadian' },
      template:
        'Halo {nama_wali}, pendaftaran {nama_siswa} {status}. Lihat detailnya di PINTARA.',
      variables: ['nama_wali', 'nama_siswa', 'status'],
      sample: { nama_wali: 'Ibu Sari', nama_siswa: 'Aisyah Putri', status: 'sudah diverifikasi' },
      previewNote: 'Contoh dengan data pendaftaran terakhir',
      sortOrder: 4,
    },
    {
      id: 'penawaran-tutor',
      group: 'kejadian',
      title: 'Penawaran tutor',
      screenTitle: 'Penawaran Tutor',
      recipient: 'Ke tutor',
      trigger: 'saat penawaran dikirim',
      activeNote: 'Dikirim ke tutor saat ada penawaran siswa baru',
      enabled: true,
      channel: 'whatsapp',
      timing: { kind: 'kejadian' },
      template:
        'Halo {nama_tutor}, ada penawaran les {mapel} untuk {nama_siswa} setiap {jadwal}. Konfirmasi di PINTARA.',
      variables: ['nama_tutor', 'nama_siswa', 'mapel', 'jadwal'],
      sample: { nama_tutor: 'Kak Dimas', nama_siswa: 'Rafi Hidayat', mapel: 'Fisika', jadwal: 'Senin 19.00' },
      previewNote: 'Contoh dengan data penawaran terakhir',
      sortOrder: 5,
    },
    {
      id: 'keberatan-presensi',
      group: 'kejadian',
      title: 'Keberatan presensi',
      screenTitle: 'Keberatan Presensi',
      recipient: 'Ke pengelola dan tutor',
      trigger: 'saat wali mengajukan keberatan',
      activeNote: 'Dikirim saat wali mengajukan keberatan presensi',
      enabled: true,
      channel: 'aplikasi',
      timing: { kind: 'kejadian' },
      template:
        '{nama_wali} mengajukan keberatan atas presensi {mapel} {nama_siswa} pada {tanggal}.',
      variables: ['nama_wali', 'nama_siswa', 'mapel', 'tanggal'],
      sample: { nama_wali: 'Sari Wulandari', nama_siswa: 'Aisyah Putri', mapel: 'Matematika', tanggal: '19 Nov' },
      previewNote: 'Contoh dengan data keberatan terakhir',
      sortOrder: 6,
    },
    {
      id: 'rekap-honor',
      group: 'kejadian',
      title: 'Rekap honor siap',
      screenTitle: 'Rekap Honor Siap',
      recipient: 'Ke pengelola',
      trigger: 'saat semua presensi bulan ini final',
      activeNote: 'Dikirim ke pengelola saat rekap honor bisa dihitung',
      enabled: false,
      channel: 'aplikasi',
      timing: { kind: 'kejadian' },
      template: 'Semua presensi {bulan} sudah final. Rekap honor siap dihitung di PINTARA.',
      variables: ['bulan'],
      sample: { bulan: 'November 2026' },
      previewNote: 'Contoh dengan periode berjalan',
      sortOrder: 7,
    },
  ];
  await prisma.notificationSetting.createMany({ data: notificationSettings });

  const tutorYoga = { name: 'Kak Yoga Pratama', role: 'tutor', contact: '0812-9999-0000', accountId: 'u-yoga' };
  const tutorBudi = { name: 'Kak Budi Santoso', role: 'tutor', contact: '0812-1111-2222', accountId: 'u-budi' };
  const tutorDimas = { name: 'Kak Dimas Arya', role: 'tutor', contact: '0812-3333-4444', accountId: 'u-dimas' };
  const waliAndi = { name: 'Andi Saputra', role: 'wali', contact: '0857-3344-5566', accountId: 'u-andi' };
  const waliSari = { name: 'Sari Wulandari', role: 'wali', contact: '0812-3456-7890', accountId: 'u-sari' };
  const pengelolaIla = { name: 'Kak Ila', role: 'pengelola', contact: 'ila@jelajahilmu.id', accountId: 'u-ila' };

  const notificationLogs = [
    { id: 'log-1', kind: 'pengingat-presensi', channel: 'whatsapp', recipients: [tutorYoga], sentAt: at(today, '08.00'), status: 'gagal', message: 'Halo Kak Yoga, presensi les Fisika bersama Rafi Hidayat pada Senin, 23 Nov belum diisi. Mohon isi di PINTARA ya.', attempts: 3, lastAttemptAt: at(today, '08.10'), reason: 'Nomor WhatsApp tidak aktif', reasonShort: 'nomor tidak aktif', permanent: true },
    { id: 'log-2', kind: 'hasil-verifikasi', channel: 'whatsapp', recipients: [waliAndi], sentAt: at(today, '07.40'), status: 'gagal', message: 'Halo Pak Andi, pendaftaran Bima Maharani sudah diverifikasi. Lihat detailnya di PINTARA.', attempts: 2, lastAttemptAt: at(today, '07.45'), reason: 'Tidak terjangkau', reasonShort: 'tidak terjangkau', permanent: false },
    { id: 'log-3', kind: 'pengingat-presensi', channel: 'whatsapp', recipients: [tutorBudi], sentAt: at(today, '08.00'), status: 'terkirim', message: 'Halo Kak Budi, presensi les IPA bersama Dimas Pratama pada Kamis, 26 Nov belum diisi. Mohon isi di PINTARA ya.', attempts: 1, lastAttemptAt: at(today, '08.00') },
    { id: 'log-4', kind: 'pengingat-jadwal', channel: 'whatsapp', recipients: [tutorDimas], sentAt: at(today, '14.00'), status: 'terkirim', message: 'Halo Kak Dimas, pengingat les Fisika bersama Rafi Hidayat hari ini pukul 16.00 di Jl. Kartini No. 7.', attempts: 1, lastAttemptAt: at(today, '14.00') },
    { id: 'log-5', kind: 'pendaftaran-baru', channel: 'aplikasi', recipients: [pengelolaIla], sentAt: at(today, '07.12'), status: 'terkirim', message: 'Pendaftaran baru dari Agus Setiawan untuk Kirana Maharani (12 SMA). Segera verifikasi di PINTARA.', attempts: 1, lastAttemptAt: at(today, '07.12') },
    { id: 'log-6', kind: 'keberatan-presensi', channel: 'aplikasi', recipients: [pengelolaIla, tutorBudi], sentAt: at(today, '09.30'), status: 'terkirim', message: 'Sari Wulandari mengajukan keberatan atas presensi Matematika Aisyah Putri pada 19 Nov.', attempts: 1, lastAttemptAt: at(today, '09.30') },
    { id: 'log-7', kind: 'pengingat-jadwal', channel: 'whatsapp', recipients: [tutorBudi], sentAt: at(addDays(today, -1), '14.00'), status: 'terkirim', message: 'Halo Kak Budi, pengingat les Matematika bersama Aisyah Putri hari ini pukul 16.00 di Jl. Trunojoyo No. 12.', attempts: 1, lastAttemptAt: at(addDays(today, -1), '14.00') },
    { id: 'log-8', kind: 'penawaran-tutor', channel: 'whatsapp', recipients: [tutorDimas], sentAt: at(addDays(today, -2), '10.05'), status: 'terkirim', message: 'Halo Kak Dimas, ada penawaran les Matematika untuk Nadia Salsabila setiap Selasa 16.00. Konfirmasi di PINTARA.', attempts: 1, lastAttemptAt: at(addDays(today, -2), '10.05') },
    { id: 'log-9', kind: 'hasil-verifikasi', channel: 'whatsapp', recipients: [waliSari], sentAt: at(addDays(today, -3), '11.00'), status: 'terkirim', message: 'Halo Ibu Sari, pendaftaran Aisyah Putri sudah diverifikasi. Lihat detailnya di PINTARA.', attempts: 1, lastAttemptAt: at(addDays(today, -3), '11.00') },
    { id: 'log-10', kind: 'pengingat-presensi', channel: 'whatsapp', recipients: [tutorYoga], sentAt: at(addDays(today, -1), '08.00'), status: 'gagal', message: 'Halo Kak Yoga, presensi les Fisika bersama Rafi Hidayat pada Senin, 23 Nov belum diisi. Mohon isi di PINTARA ya.', attempts: 3, lastAttemptAt: at(addDays(today, -1), '08.10'), reason: 'Nomor WhatsApp tidak aktif', reasonShort: 'nomor tidak aktif', permanent: true },
    { id: 'log-11', kind: 'penawaran-tutor', channel: 'whatsapp', recipients: [tutorBudi], sentAt: at(addDays(today, -40), '09.00'), status: 'terkirim', message: 'Halo Kak Budi, ada penawaran les IPA untuk Aisyah Putri setiap Jumat 16.00. Konfirmasi di PINTARA.', attempts: 1, lastAttemptAt: at(addDays(today, -40), '09.00') },
    { id: 'log-12', kind: 'rekap-honor', channel: 'aplikasi', recipients: [pengelolaIla], sentAt: at(addDays(today, -27), '07.00'), status: 'terkirim', message: 'Semua presensi Oktober 2026 sudah final. Rekap honor siap dihitung di PINTARA.', attempts: 1, lastAttemptAt: at(addDays(today, -27), '07.00') },
  ];
  await prisma.notificationLog.createMany({ data: notificationLogs });

  console.log('Seed selesai.');
  console.log('Login wali: sari.wulandari / pintara123');
  console.log('Login tutor: budi.santoso / pintara123');
  console.log('Login pengelola: ila / pintara123');
}

function sessionStart(date: Date) {
  return `${String(date.getHours()).padStart(2, '0')}.${String(date.getMinutes()).padStart(2, '0')}`;
}

function sessionEnd(date: Date) {
  return sessionStart(date);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
