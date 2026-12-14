import { ValidationPipe } from '@nestjs/common';

/**
 * Label Indonesia untuk field DTO yang sering muncul di pesan validasi
 * (temuan #6). Field yang belum terdaftar memakai namanya apa adanya supaya
 * kunci `field` tetap cocok dengan nama field di form frontend.
 */
const FIELD_LABELS: Record<string, string> = {
  identifier: 'Email/username',
  password: 'Kata sandi',
  name: 'Nama',
  email: 'Email',
  phone: 'Nomor HP',
  whatsapp: 'Nomor WhatsApp',
  address: 'Alamat',
  lat: 'Lintang (lat)',
  lng: 'Bujur (lng)',
  school: 'Sekolah',
  grade: 'Kelas',
  level: 'Jenjang',
  subjects: 'Mata pelajaran',
  days: 'Hari',
  startTime: 'Jam mulai',
  start: 'Jam mulai',
  end: 'Jam selesai',
  frequency: 'Frekuensi per minggu',
  notes: 'Catatan',
  reason: 'Alasan',
  message: 'Pesan',
  scope: 'Cakupan perubahan',
  day: 'Hari',
  parentName: 'Nama wali',
  parentPhone: 'Nomor HP wali',
  studentName: 'Nama siswa',
  tutorId: 'Tutor',
  registrationId: 'Pendaftaran',
  nominal: 'Nominal',
  amount: 'Nominal',
  rating: 'Penilaian',
  comment: 'Komentar',
  month: 'Bulan',
  type: 'Jenis',
  format: 'Format',
  status: 'Status',
  channel: 'Saluran',
  template: 'Template pesan',
  timing: 'Waktu pengiriman',
  kind: 'Jenis',
  hoursBefore: 'Jam sebelumnya',
  daysAfter: 'Hari setelahnya',
  time: 'Jam',
  maxRepeat: 'Maksimal pengulangan',
  reviewed: 'Keputusan',
  approved: 'Keputusan',
  proof: 'Bukti pembayaran',
  method: 'Metode pembayaran',
  paidAt: 'Tanggal bayar',
  file: 'Berkas',
  query: 'Kata kunci',
  periode: 'Periode',
  bulan: 'Bulan',
  sessions: 'Sesi',
  draft: 'Rancangan jadwal',
  effectiveFrom: 'Berlaku mulai',
  attachment: 'Lampiran',
  topic: 'Materi',
  cancelReason: 'Alasan pembatalan',
  actualStart: 'Waktu mulai aktual',
  actualEnd: 'Waktu selesai aktual',
  studentPresent: 'Kehadiran siswa',
  held: 'Status sesi',
  passwordConfirmation: 'Konfirmasi kata sandi',
};

const label = (field: string) => FIELD_LABELS[field] ?? field;

/** Terjemahan pesan bawaan class-validator (temuan #6). */
function translate(constraint: string, field: string, raw: string): string {
  const name = label(field);
  switch (constraint) {
    case 'isString':
      return `${name} harus berupa teks`;
    case 'isNotEmpty':
      return `${name} wajib diisi`;
    case 'isDefined':
      return `${name} wajib diisi`;
    case 'whitelistValidation':
      return `${name} tidak dikenal`;
    case 'minLength':
      return `${name} minimal ${lengthOf(raw)} karakter`;
    case 'maxLength':
      return `${name} maksimal ${lengthOf(raw)} karakter`;
    case 'isArray':
      return `${name} harus berupa daftar`;
    case 'each':
      return `${name} berisi nilai yang tidak valid`;
    case 'isIn':
      return `${name} harus salah satu dari pilihan yang tersedia`;
    case 'isBoolean':
      return `${name} harus bernilai ya atau tidak`;
    case 'isNumber':
      return `${name} harus berupa angka`;
    case 'isInt':
      return `${name} harus berupa bilangan bulat`;
    case 'min':
      return `${name} minimal ${limitOf(raw)}`;
    case 'max':
      return `${name} maksimal ${limitOf(raw)}`;
    case 'isObject':
      return `${name} harus berupa objek`;
    case 'matches':
      return `${name} formatnya tidak sesuai`;
    case 'nestedValidation':
      return `${name} tidak valid`;
    case 'isDateString':
      return `${name} harus berupa tanggal yang valid`;
    case 'isEmail':
      return `${name} harus berupa email yang valid`;
    default:
      return raw;
  }
}

function lengthOf(raw: string): string {
  return /(\d+)/.exec(raw)?.[1] ?? '';
}

function limitOf(raw: string): string {
  return /(-?\d+(?:\.\d+)?)/.exec(raw)?.[1] ?? '';
}

export function createValidationPipe() {
  return new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: false,
    exceptionFactory: (errors) => {
      const details: { field: string; message: string }[] = [];
      const walk = (list: any[], parent = '') => {
        for (const error of list) {
          const field = parent ? `${parent}.${error.property}` : error.property;
          if (error.constraints) {
            const [constraint, raw] = Object.entries(error.constraints)[0] as [
              string,
              string,
            ];
            details.push({
              field,
              message: translate(constraint, field.split('.').pop() ?? field, raw),
            });
          }
          if (error.children?.length) walk(error.children, field);
        }
      };
      walk(errors);
      const { ApiException } = require('./errors');
      return new ApiException(
        422,
        'VALIDATION_ERROR',
        'Data yang dikirim tidak valid',
        details,
      );
    },
  });
}
