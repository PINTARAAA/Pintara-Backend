import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AccessService } from '../shared/access.service';
import { NotificationsService } from '../shared/notifications.service';
import { SettingsService } from '../shared/settings.service';
import { GeocodingService } from '../../infrastructure/geocoding/geocoding.service';
import { MasterDataService, subjectNames } from '../shared/master-data.service';
import {
  serializeAttendanceSession,
  serializeBill,
  serializeChangeRequest,
  serializePayment,
  serializeRegistrationForWali,
} from '../shared/serializers';
import { ApiException } from '../../common/errors';
import { withSequentialNumber } from '../../common/sequential-number';
import {
  addDays,
  addMinutesToTime,
  dayIndex,
  dayName,
  findRoutine,
  guessSalutation,
  initials,
  monthEnd,
  monthStart,
  nextDateForDay,
  parseGrade,
  startOfDay,
  timeToMinutes,
} from '../../common/utils';
import {
  ObjectionDto,
  PayBillDto,
  PendaftaranDto,
  ProposalInputDto,
  ReviewDto,
  StopRequestDto,
  SubmitChangeDto,
  WaliAccountDto,
} from './wali.dto';

@Injectable()
export class WaliService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
    private readonly geocoding: GeocodingService,
    private readonly master: MasterDataService,
  ) {}

  private lessonInclude = {
    // Temuan #27: sertakan berkas dokumentasi agar url-nya bisa dibuka.
    attendance: {
      include: {
        attachment: true,
        correction: true,
      },
    },
    pair: {
      include: {
        student: { include: { parent: true } },
        tutor: {
          include: { user: true, subjects: { include: { subject: true } } },
        },
        sessions: true,
      },
    },
  } as const;

  async dashboard(userId: string, studentId?: string) {
    const students = await this.access.waliStudents(userId);
    const student = await this.access.waliStudent(userId, studentId);
    if (!student) {
      // BUG-18: wali tanpa anak terdaftar melihat keadaan kosong, bukan 404.
      const parent = await this.prisma.user.findUnique({ where: { id: userId } });
      return {
        parent: { name: parent?.name ?? '' },
        students: [],
        activeStudentId: null,
        nextSession: null,
        tasks: [],
        weekSchedule: [],
        history: [],
        unreadNotifications: await this.notifications.unreadCount(userId),
      };
    }
    const now = new Date();
    const weekEnd = addDays(now, 7);

    const lessons = await this.prisma.lessonSession.findMany({
      where: {
        pair: { studentId: student.id, status: 'aktif' },
        // BUG-16: sesi cuti/berhenti yang dibatalkan tidak ditampilkan.
        status: { not: 'dibatalkan' },
      },
      include: this.lessonInclude,
      orderBy: { start: 'asc' },
    });
    const bills = await this.prisma.bill.findMany({
      where: { studentId: student.id, status: { not: 'lunas' } },
      orderBy: { dueDate: 'asc' },
      include: { student: true },
    });
    const pending = lessons.filter(
      (lesson) =>
        lesson.start <= now &&
        lesson.attendance?.validation === 'belum_divalidasi' &&
        !lesson.attendance?.cancelReason,
    );
    const nextSession = lessons.find((lesson) => lesson.start > now) ?? null;
    const weekSchedule = lessons.filter(
      (lesson) =>
        lesson.start >= now &&
        lesson.start <= weekEnd &&
        // Temuan #40b: sesi yang sama tidak boleh tampil dua kali.
        lesson.id !== nextSession?.id,
    );
    const history = lessons
      .filter((lesson) => lesson.start < now && lesson.attendance)
      .sort((a, b) => b.start.getTime() - a.start.getTime())
      .slice(0, 5);
    const unread = await this.notifications.unreadCount(userId);

    const tasks: any[] = [];
    if (pending.length) {
      const first = pending[0];
      tasks.push({
        id: 'validasi',
        icon: 'clipboard',
        title: `Validasi ${pending.length} sesi les`,
        description: `${first.subject} ${first.start.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}`,
        to: '/wali/absensi',
      });
    }
    if (bills.length) {
      const overdue = bills.filter((bill) => bill.dueDate < now).length;
      tasks.push({
        id: 'tagihan',
        icon: 'wallet',
        title: 'Bayar tagihan',
        // Temuan #40c: jangan tulis "· 0 lewat jatuh tempo"; kirim highlight
        // terpisah agar FE tidak perlu mengurai teks.
        description: `${bills.length} tagihan`,
        ...(overdue
          ? { highlight: `${overdue} lewat jatuh tempo`, urgent: true }
          : {}),
        amount: bills.reduce(
          (sum, bill) => sum + Math.max(0, bill.total - bill.paid),
          0,
        ),
        to: '/wali/tagihan',
      });
    }
    if (pending.length) {
      // Aksi utama di daftar "Perlu tindakan".
      tasks.find((task) => task.id === 'validasi').actionLabel = 'Validasi';
    }

    const nextTutor = nextSession?.pair.tutor;
    const nextTutorName = nextTutor?.user.name ?? '';
    return {
      parent: { name: (await this.prisma.user.findUnique({ where: { id: userId } }))?.name ?? '' },
      students: students.map((item) => ({
        id: item.id,
        name: item.name,
        initials: initials(item.name),
        grade: `Kelas ${item.grade}`,
      })),
      activeStudentId: student.id,
      nextSession: nextSession
        ? {
            id: nextSession.id,
            // Temuan #40a: tautan "Ajukan perubahan" butuh ID sesi rutin.
            routineId: findRoutineId(nextSession),
            subject: nextSession.subject,
            start: nextSession.start,
            end: nextSession.end,
            tutor: {
              name: nextTutorName,
              initials: initials(nextTutorName),
              specialty: `Tutor ${subjectNames(nextSession.pair.tutor.subjects).join(' & ')}`,
              avatarUrl: nextSession.pair.tutor.user.avatarUrl ?? null,
            },
          }
        : null,
      tasks,
      weekSchedule: weekSchedule.map((lesson) => ({
        id: lesson.id,
        routineId: findRoutineId(lesson),
        subject: lesson.subject,
        start: lesson.start,
        end: lesson.end,
        tutorName: lesson.pair.tutor.user.name,
      })),
      history: history.map((lesson) => ({
        id: lesson.id,
        subject: lesson.subject,
        date: lesson.start,
        topic: lesson.attendance?.topic ?? '',
        status: lesson.attendance?.validation ?? 'belum_divalidasi',
      })),
      unreadNotifications: unread,
    };
  }

  async profile(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    return {
      parentName: user?.name ?? '',
      parentPhone: user?.whatsapp ?? '',
    };
  }

  async account(userId: string) {
    const [user, students, contact, version] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId } }),
      this.prisma.student.findMany({
        where: { parentId: userId },
        include: {
          pairs: { include: { sessions: true, subjects: true } },
        },
      }),
      this.settings.lbbContact(),
      this.settings.appVersion(),
    ]);
    return {
      name: user?.name ?? '',
      initials: initials(user?.name ?? ''),
      role: 'Wali Murid',
      email: user?.email ?? '',
      whatsapp: user?.whatsapp ?? '',
      username: user?.username ?? '',
      address: user?.address ?? '',
      district: user?.district ?? '',
      city: user?.city ?? '',
      lat: user?.lat ?? null,
      lng: user?.lng ?? null,
      // Temuan #52: avatar pada layar Akun.
      avatarUrl: user?.avatarUrl ?? null,
      students: students.map((student) => ({
        id: student.id,
        name: student.name,
        grade: `Kelas ${student.grade} ${student.level}`,
        subjects: [
          ...new Set(
            student.pairs.flatMap((pair) => subjectNames(pair.subjects)),
          ),
        ],
      })),
      lbbContact: contact,
      appVersion: version,
    };
  }

  /**
   * Temuan #48: wali memperbarui kontak sendiri. Email harus unik karena
   * dipakai untuk masuk dan menerima kredensial (#36).
   */
  async updateAccount(userId: string, dto: WaliAccountDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw ApiException.unauthorized('Akun tidak ditemukan');
    const email = dto.email?.trim().toLowerCase();
    if (email && email !== user.email) {
      const taken = await this.prisma.user.findUnique({ where: { email } });
      if (taken) {
        throw ApiException.conflict(
          'duplicate_field',
          'Email sudah dipakai akun lain.',
          { field: 'email' },
        );
      }
    }
    const location = await this.geocoding.resolve({
      lat: dto.lat,
      lng: dto.lng,
      address: dto.address,
    });
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.whatsapp !== undefined
          ? { whatsapp: dto.whatsapp.trim() || null }
          : {}),
        ...(email ? { email } : {}),
        ...(location.address !== undefined
          ? { address: location.address || null }
          : {}),
        ...(location.district !== undefined
          ? { district: location.district }
          : {}),
        ...(location.city !== undefined ? { city: location.city } : {}),
        ...(location.lat !== undefined ? { lat: location.lat } : {}),
        ...(location.lng !== undefined ? { lng: location.lng } : {}),
      },
    });
    return this.account(userId);
  }

  // =====================================================================
  // Usulan jadwal dari pengelola (temuan #45)
  // =====================================================================

  async acceptProposal(userId: string, id: string) {
    const registration = await this.ownedRegistration(userId, id);
    const existingPair = await this.prisma.pair.findUnique({
      where: { registrationId: id },
      select: { id: true },
    });
    if (existingPair) {
      throw ApiException.conflict(
        'already_processed',
        'Pendaftaran sudah dipasangkan dengan tutor.',
      );
    }
    if (registration.proposalStatus !== 'menunggu') {
      throw ApiException.conflict(
        'already_processed',
        'Usulan jadwal sudah dijawab.',
      );
    }
    await this.prisma.registration.update({
      where: { id },
      data: {
        days: registration.proposalDays,
        startTime: registration.proposalStartTime ?? registration.startTime,
        proposalStatus: 'diterima',
        proposalDecisionAt: new Date(),
        // Kembali ke antrean pencocokan tanpa tutor terpilih.
        matchedTutorId: null,
        matchedAt: null,
      },
    });
    // BUG-24: tutup penawaran tutor yang masih menggantung agar tidak muncul
    // lagi di "Siap dijadwalkan" dan tidak bisa diterima dengan jadwal lama.
    await this.prisma.tutorOffer.updateMany({
      where: {
        registrationId: id,
        status: { in: ['menunggu_konfirmasi', 'diterima'] },
      },
      data: {
        status: 'ditolak',
        answeredAt: new Date(),
        answeredBy: 'pengelola',
        declineReason: 'lainnya',
        declineNote: 'Digantikan usulan jadwal dari wali.',
      },
    });
    await this.notifications.notifyRole('pengelola', {
      kind: 'pendaftaran',
      title: 'Wali menerima usulan jadwal',
      body: `${registration.studentName} · ${registration.proposalDays.join(', ')} ${registration.proposalStartTime}`,
      to: `/pengelola/pendaftaran/${id}`,
    });
    return this.registrationStatus(userId, id);
  }

  async declineProposal(userId: string, id: string, note?: string) {
    const registration = await this.ownedRegistration(userId, id);
    if (registration.proposalStatus !== 'menunggu') {
      throw ApiException.conflict(
        'already_processed',
        'Usulan jadwal sudah dijawab.',
      );
    }
    await this.prisma.registration.update({
      where: { id },
      data: {
        proposalStatus: 'ditolak',
        proposalDecisionAt: new Date(),
        proposalDecisionNote: note?.trim() || null,
      },
    });
    await this.notifications.notifyRole('pengelola', {
      kind: 'pendaftaran',
      title: 'Wali menolak usulan jadwal',
      body: `${registration.studentName}${note ? ` · ${note.trim()}` : ''}`,
      to: `/pengelola/pendaftaran/${id}`,
    });
    return this.registrationStatus(userId, id);
  }

  private async ownedRegistration(userId: string, id: string) {
    const registration = await this.prisma.registration.findFirst({
      where: { id, parentId: userId },
    });
    if (!registration) throw ApiException.notFound('Pendaftaran tidak ditemukan');
    return registration;
  }

  // =====================================================================
  // Berhenti / cuti les (temuan #49)
  // =====================================================================

  async submitStopRequest(userId: string, routineId: string, dto: StopRequestDto) {
    // `routineId` dari FE adalah ID sesi rutin (PairSession) atau ID pasangan.
    const pair = await this.prisma.pair.findFirst({
      where: {
        student: { parentId: userId },
        OR: [{ sessions: { some: { id: routineId } } }, { id: routineId }],
      },
      include: { student: true, sessions: true },
    });
    if (!pair) throw ApiException.notFound('Jadwal tidak ditemukan');
    if (pair.status !== 'aktif') {
      throw ApiException.conflict(
        'already_processed',
        'Jadwal les ini sudah tidak aktif.',
      );
    }
    const effectiveFrom = parseDate(dto.effectiveFrom);
    const today = startOfDay(new Date());
    if (effectiveFrom < today) {
      throw ApiException.unprocessable(
        'Tanggal berlaku tidak boleh sebelum hari ini',
        [
          {
            field: 'effectiveFrom',
            message: 'Tanggal berlaku tidak boleh sebelum hari ini',
          },
        ],
      );
    }
    const until = dto.until ? parseDate(dto.until) : null;
    if (dto.type === 'cuti') {
      if (!until) {
        throw ApiException.unprocessable('Tanggal selesai cuti wajib diisi', [
          { field: 'until', message: 'Tanggal selesai cuti wajib diisi' },
        ]);
      }
      if (until < effectiveFrom) {
        throw ApiException.unprocessable(
          'Tanggal selesai cuti harus setelah tanggal mulai',
          [
            {
              field: 'until',
              message: 'Tanggal selesai cuti harus setelah tanggal mulai',
            },
          ],
        );
      }
    }
    const pending = await this.prisma.stopRequest.findFirst({
      where: { pairId: pair.id, status: 'menunggu' },
    });
    if (pending) {
      throw ApiException.conflict(
        'request_pending',
        'Masih ada pengajuan berhenti/cuti yang menunggu keputusan.',
        { requestId: pending.id },
      );
    }
    const request = await this.prisma.stopRequest.create({
      data: {
        pairId: pair.id,
        studentId: pair.studentId,
        parentId: userId,
        tutorId: pair.tutorId,
        type: dto.type,
        effectiveFrom,
        until,
        reason: dto.reason.trim(),
      },
    });
    await this.notifications.notifyRole('pengelola', {
      kind: 'perubahan-jadwal',
      title:
        dto.type === 'berhenti'
          ? 'Pengajuan berhenti les'
          : 'Pengajuan cuti les',
      body: `${pair.student.name} · mulai ${dateLabel(effectiveFrom)}`,
      to: `/pengelola/pengajuan-berhenti/${request.id}`,
    });
    return serializeStopRequest(request, pair.student.name);
  }

  /** TL-1: pengajuan berhenti/cuti milik wali untuk satu siswa. */
  async stopRequests(userId: string, studentId?: string) {
    const rows = await this.prisma.stopRequest.findMany({
      where: {
        parentId: userId,
        ...(studentId ? { studentId } : {}),
      },
      include: {
        student: true,
        tutor: { include: { user: true } },
        pair: { include: { sessions: true } },
      },
      orderBy: { submittedAt: 'desc' },
    });
    return rows.map(serializeStopRequestDetail);
  }

  /** TL-2: detail satu pengajuan berhenti/cuti milik wali. */
  async stopRequest(userId: string, id: string) {
    const row = await this.prisma.stopRequest.findFirst({
      where: { id, parentId: userId },
      include: {
        student: true,
        tutor: { include: { user: true } },
        pair: { include: { sessions: true } },
      },
    });
    if (!row) throw ApiException.notFound('Pengajuan tidak ditemukan');
    return serializeStopRequestDetail(row);
  }

  async registrationDefaults(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    return {
      parentName: user?.name ?? '',
      parentPhone: user?.whatsapp ?? '',
    };
  }

  private async createRegistrationWithNumber(
    prefix: string,
    data: Omit<Prisma.RegistrationUncheckedCreateInput, 'number'>,
  ) {
    return withSequentialNumber(
      `${prefix}-`,
      4,
      (key) =>
        this.prisma.registration
          .findFirst({
            where: { number: { startsWith: key } },
            orderBy: { number: 'desc' },
            select: { number: true },
          })
          .then((row) => (row?.number ? { number: row.number } : null)),
      (number) =>
        this.prisma.registration.create({ data: { ...data, number } }),
    );
  }

  async submitRegistration(userId: string, dto: PendaftaranDto) {
    const active = await this.prisma.registration.findFirst({
      where: {
        parentId: userId,
        studentName: { equals: dto.studentName.trim(), mode: 'insensitive' },
        sessionTypeId: dto.sessionTypeId,
        // BUG-19: pendaftaran terverifikasi yang pasangannya sudah selesai
        // tidak lagi dianggap aktif, jadi anak yang berhenti bisa didaftarkan
        // ulang tanpa membuat Student ganda.
        OR: [
          { status: 'menunggu_verifikasi' },
          {
            status: 'terverifikasi',
            OR: [
              { studentId: null },
              { student: { pairs: { some: { status: 'aktif' } } } },
            ],
          },
        ],
      },
      orderBy: { submittedAt: 'desc' },
    });
    if (active) {
      throw ApiException.conflict(
        'already_registered',
        'Siswa sudah memiliki pendaftaran aktif untuk jenis sesi ini',
        { registrationId: active.id },
      );
    }

    const [grade, level] = parseGrade(dto.grade);
    const subjectRows = await this.master.resolveSubjects(dto.subjectIds, level);
    const sessionType = await this.master.resolveSessionType(dto.sessionTypeId);

    // Temuan #17: sapaan diambil dari data yang sudah ada (profil siswa ini,
    // saudaranya, atau pilihan pengguna) sebelum menebak dari nama.
    const siblingSalutation = (
      await this.prisma.student.findFirst({
        where: { parentId: userId, salutation: { not: null } },
        select: { salutation: true },
        orderBy: { createdAt: 'asc' },
      })
    )?.salutation;
    // Sapaan juga bisa diambil dari pendaftaran sebelumnya (mis. wali yang
    // pernah ditolak lalu mendaftar lagi), supaya tidak jatuh ke tebakan nama.
    const previousSalutation = (
      await this.prisma.registration.findFirst({
        where: { parentId: userId, parentSalutation: { not: null } },
        select: { parentSalutation: true },
        orderBy: { submittedAt: 'desc' },
      })
    )?.parentSalutation;
    let knownSalutation: string | null =
      dto.parentSalutation ??
      siblingSalutation ??
      previousSalutation ??
      null;

    // Alamat yang diketik wali diutamakan; district/city diisi dari geocoding
    // bila koordinat dikirim.
    const location = await this.geocoding.resolve({
      lat: dto.lat,
      lng: dto.lng,
      address: dto.address,
    });
    let student = await this.prisma.student.findFirst({
      where: {
        parentId: userId,
        name: { equals: dto.studentName.trim(), mode: 'insensitive' },
      },
    });
    knownSalutation = student?.salutation ?? knownSalutation;
    if (student) {
      student = await this.prisma.student.update({
        where: { id: student.id },
        data: {
          grade,
          level,
          school: dto.school,
          address: location.address,
          district: location.district,
          city: location.city,
          lat: location.lat,
          lng: location.lng,
          ...(knownSalutation ? { salutation: knownSalutation } : {}),
        },
      });
    } else {
      student = await this.prisma.student.create({
        data: {
          parentId: userId,
          name: dto.studentName.trim(),
          grade,
          level,
          school: dto.school,
          address: location.address,
          district: location.district,
          city: location.city,
          lat: location.lat,
          lng: location.lng,
          ...(knownSalutation ? { salutation: knownSalutation } : {}),
        },
      });
    }

    await this.prisma.studentSubject.createMany({
      data: subjectRows.map((subject) => ({
        studentId: student.id,
        subjectId: subject.id,
      })),
      skipDuplicates: true,
    });

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    const now = new Date();
    // Temuan #14: nomor dari `count() + 1` bisa bentrok dengan data seed
    // (REG-2026-0100…) dan dua submit bersamaan. Ambil nomor terbesar tahun
    // berjalan + 1, ulangi sekali bila balapan menghasilkan P2002.
    const registration = await this.createRegistrationWithNumber(
      `REG-${now.getFullYear()}`,
      {
        parentId: userId,
        studentId: student.id,
        studentName: dto.studentName.trim(),
        grade,
        level,
        school: dto.school,
        address: location.address,
        district: location.district,
        city: location.city,
        lat: location.lat,
        lng: location.lng,
        parentName: dto.parentName,
        // Temuan #17: pakai sapaan dari profil siswa/wali yang sudah tersimpan
        // agar "Yuni Lestari" tidak ditebak "Bapak".
        parentSalutation:
          knownSalutation ?? guessSalutation(dto.parentName),
        parentWhatsapp: dto.parentPhone,
        parentEmail: user?.email,
        sessionTypeId: sessionType.id,
        sessionTypeName: sessionType.name,
        durationMinutes: sessionType.durationMinutes,
        pricePerSession: sessionType.pricePerSession,
        tutorHonorPerSession: sessionType.tutorHonorPerSession,
        perWeek: Number(dto.frequency) || 1,
        days: dto.days,
        startTime: dto.startTime,
        notes: dto.notes?.trim() || null,
        status: 'menunggu_verifikasi',
      },
    );
    await this.prisma.registrationSubject.createMany({
      data: subjectRows.map((subject) => ({
        registrationId: registration.id,
        subjectId: subject.id,
        subjectName: subject.name,
      })),
    });

    await this.notifications.notifyRole('pengelola', {
      kind: 'pendaftaran',
      title: 'Pendaftaran baru menunggu verifikasi',
      body: `${registration.studentName} · ${registration.number}`,
      to: `/pengelola/pendaftaran/${registration.id}`,
    });
    const admins = await this.prisma.user.findMany({
      where: { role: 'pengelola', isActive: true },
      select: { id: true, name: true, email: true, whatsapp: true },
    });
    if (admins.length) {
      await this.notifications.logEvent({
        kind: 'pendaftaran-baru',
        channel: 'aplikasi',
        recipients: admins.map((admin) => ({
          name: admin.name,
          role: 'pengelola' as const,
          contact: admin.email ?? admin.whatsapp ?? '',
          accountId: admin.id,
        })),
        message: `Pendaftaran baru dari ${registration.parentName} untuk ${registration.studentName} (${registration.grade} ${registration.level}). Segera verifikasi di PINTARA.`,
      });
    }

    return {
      id: registration.id,
      registrationNumber: registration.number,
      submittedAt: registration.submittedAt,
      studentName: registration.studentName,
    };
  }

  async registrationStatus(userId: string, id?: string) {
    const registration = await this.prisma.registration.findFirst({
      where: { parentId: userId, ...(id ? { id } : {}) },
      orderBy: { submittedAt: 'desc' },
      include: {
        matchedTutor: { include: { user: true } },
        subjects: true,
        pair: {
          include: {
            lessons: {
              where: { start: { gt: new Date() } },
              orderBy: { start: 'asc' },
              take: 1,
            },
          },
        },
      },
    });
    const contact = await this.settings.lbbContact();
    // Temuan #15: `id` yang tidak ada / milik wali lain tidak lagi dibalas
    // `{ registration: null }`, supaya frontend bisa membedakan "belum pernah
    // daftar" dari "ID tidak ditemukan". Tanpa `id` (terbaru) tetap null.
    if (id && !registration) {
      throw ApiException.notFound('Pendaftaran tidak ditemukan');
    }
    return {
      registration: registration
        ? serializeRegistrationForWali(registration, contact)
        : null,
      contact,
    };
  }

  async registrations(userId: string, status?: string) {
    const ongoing = status === undefined || status === 'berjalan';
    const statuses = ongoing
      ? ['menunggu_verifikasi', 'terverifikasi']
      : [status as string];
    const contact = await this.settings.lbbContact();
    const registrations = await this.prisma.registration.findMany({
      where: {
        parentId: userId,
        status: { in: statuses },
        // "berjalan" = belum menjadi pasangan les, sama dengan definisi
        // stage di serializeRegistrationForWali (temuan #1).
        ...(ongoing ? { pair: null } : {}),
      },
      orderBy: { submittedAt: 'desc' },
      include: {
        matchedTutor: { include: { user: true } },
        subjects: true,
        pair: {
          include: {
            lessons: {
              where: { start: { gt: new Date() } },
              orderBy: { start: 'asc' },
              take: 1,
            },
          },
        },
      },
    });
    return {
      registrations: registrations.map((registration) =>
        serializeRegistrationForWali(registration, contact),
      ),
      contact,
    };
  }

  async schedule(userId: string, studentId?: string) {
    const students = await this.access.waliStudents(userId);
    const student = await this.access.waliStudent(userId, studentId);
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const to = addDays(from, 7);
    if (!student) {
      return {
        students: students.map((item) => ({
          id: item.id,
          name: item.name,
          initials: initials(item.name),
          grade: `Kelas ${item.grade}`,
        })),
        activeStudentId: null,
        pendingRequests: [],
        week: { from, to, sessions: [] },
        routines: [],
        unreadNotifications: await this.notifications.unreadCount(userId),
      };
    }

    const [pairs, requests, lessons, unread] = await Promise.all([
      this.prisma.pair.findMany({
        where: { studentId: student.id, status: 'aktif' },
        include: {
          sessions: true,
          subjects: true,
          tutor: { include: { user: true } },
          student: { include: { parent: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.scheduleChangeRequest.findMany({
        where: {
          studentId: student.id,
          status: { in: ['ditinjau_pengelola', 'konfirmasi_tutor'] },
        },
        include: { tutor: { include: { user: true } }, student: { include: { parent: true } } },
        orderBy: { submittedAt: 'desc' },
      }),
      this.prisma.lessonSession.findMany({
        where: {
          pair: { studentId: student.id, status: 'aktif' },
          start: { gte: now, lt: to },
          // BUG-16: sesi cuti/berhenti yang dibatalkan tidak ditampilkan.
          status: { not: 'dibatalkan' },
        },
        include: this.lessonInclude,
        orderBy: { start: 'asc' },
      }),
      this.notifications.unreadCount(userId),
    ]);

    return {
      students: students.map((item) => ({
        id: item.id,
        name: item.name,
        initials: initials(item.name),
        grade: `Kelas ${item.grade}`,
      })),
      activeStudentId: student.id,
      pendingRequests: requests.map(serializeChangeRequest),
      week: {
        from,
        to,
        sessions: lessons.map((lesson) => ({
          id: lesson.id,
          routineId: findRoutineId(lesson),
          subject: lesson.subject,
          start: lesson.start,
          end: lesson.end,
          tutorName: lesson.pair.tutor.user.name,
        })),
      },
      routines: pairs.flatMap((pair) =>
        pair.sessions.map((session) => ({
          id: session.id,
          studentId: pair.studentId,
          subject: session.subject,
          weekday: session.dayOfWeek,
          startTime: session.startTime,
          durationMinutes:
            timeToMinutes(session.endTime) - timeToMinutes(session.startTime),
          tutor: {
            name: pair.tutor.user.name,
            shortName: pair.tutor.shortName,
            avatarUrl: pair.tutor.user.avatarUrl ?? null,
          },
          location: pair.student.address ?? '',
          since: pair.effectiveFrom,
        })),
      ),
      unreadNotifications: unread,
    };
  }

  async routine(user: any, id: string) {
    const pairSession = await this.prisma.pairSession.findUnique({
      where: { id },
      include: {
        pair: {
          include: {
            student: { include: { parent: true } },
            tutor: { include: { user: true } },
            sessions: true,
            changeRequests: {
              where: { status: { in: ['ditinjau_pengelola', 'konfirmasi_tutor'] } },
              // Temuan #24: tanpa include ini `pendingRequest.tutor` kosong.
              include: { tutor: { include: { user: true } } },
              orderBy: { submittedAt: 'desc' },
            },
          },
        },
      },
    });
    if (!pairSession) throw ApiException.notFound('Jadwal tidak ditemukan');
    if (
      user.role === 'wali' &&
      pairSession.pair.student.parentId !== user.id
    ) {
      throw ApiException.forbidden('Anda tidak memiliki akses ke jadwal ini');
    }
    const next = nextSessionFor(pairSession.dayOfWeek, pairSession.startTime);
    return {
      id: pairSession.id,
      studentId: pairSession.pair.studentId,
      subject: pairSession.subject,
      weekday: pairSession.dayOfWeek,
      startTime: pairSession.startTime,
      durationMinutes:
        timeToMinutes(pairSession.endTime) -
        timeToMinutes(pairSession.startTime),
      tutor: {
        name: pairSession.pair.tutor.user.name,
        shortName: pairSession.pair.tutor.shortName,
        avatarUrl: pairSession.pair.tutor.user.avatarUrl ?? null,
      },
      location: pairSession.pair.student.address ?? '',
      since: pairSession.pair.effectiveFrom,
      studentName: pairSession.pair.student.name,
      nextSession: next,
      pendingRequest: pairSession.pair.changeRequests[0]
        ? serializeChangeRequest(pairSession.pair.changeRequests[0])
        : null,
    };
  }

  async submitChange(user: any, dto: SubmitChangeDto) {
    const pairSession = await this.prisma.pairSession.findUnique({
      where: { id: dto.routineId },
      include: {
        pair: {
          include: {
            student: { include: { parent: true } },
            tutor: { include: { user: true } },
          },
        },
      },
    });
    if (!pairSession) throw ApiException.notFound('Jadwal tidak ditemukan');
    if (pairSession.pair.student.parentId !== user.id) {
      throw ApiException.forbidden('Anda tidak memiliki akses ke jadwal ini');
    }
    // BUG-21: samakan dengan versi tutor — tolak pengajuan ganda untuk sesi
    // yang sama dan sesi pada pasangan yang sudah tidak aktif.
    if (pairSession.pair.status !== 'aktif') {
      throw ApiException.conflict(
        'already_processed',
        'Jadwal ini sudah tidak aktif.',
      );
    }
    const open = await this.prisma.scheduleChangeRequest.findFirst({
      where: {
        routineId: pairSession.id,
        status: { in: ['ditinjau_pengelola', 'konfirmasi_tutor'] },
      },
    });
    if (open) {
      throw ApiException.conflict(
        'already_processed',
        'Sudah ada pengajuan berjalan untuk sesi ini.',
        { requestId: open.id },
      );
    }
    const toWeekday = dayIndex(dto.day);
    const next = nextSessionFor(pairSession.dayOfWeek, pairSession.startTime);
    const request = await this.prisma.scheduleChangeRequest.create({
      data: {
        pairId: pairSession.pairId,
        routineId: pairSession.id,
        studentId: pairSession.pair.studentId,
        tutorId: pairSession.pair.tutorId,
        subjectId: pairSession.subjectId,
        subject: pairSession.subject,
        durationMinutes:
          timeToMinutes(pairSession.endTime) -
          timeToMinutes(pairSession.startTime),
        fromWeekday: pairSession.dayOfWeek,
        fromStartTime: pairSession.startTime,
        toWeekday,
        toStartTime: dto.startTime,
        scope: dto.scope,
        effectiveDate: dto.scope === 'sekali' ? next : addDays(next, 7),
        reason: dto.reason.trim(),
      },
      include: {
        tutor: { include: { user: true } },
        student: { include: { parent: true } },
      },
    });
    await this.notifications.notifyRole('pengelola', {
      kind: 'perubahan-jadwal',
      title: 'Pengajuan perubahan jadwal',
      body: `${request.student.name} · ${dayName(request.fromWeekday)} → ${dayName(request.toWeekday)} ${request.toStartTime}`,
      to: `/pengelola/les/jadwal/pengajuan/${request.id}`,
    });
    return serializeChangeRequest(request);
  }

  async changeRequest(user: any, id: string) {
    const request = await this.prisma.scheduleChangeRequest.findUnique({
      where: { id },
      include: {
        tutor: { include: { user: true } },
        student: { include: { parent: true } },
        pair: { include: { sessions: true } },
      },
    });
    if (!request) throw ApiException.notFound('Pengajuan tidak ditemukan');
    if (
      user.role === 'wali' &&
      request.student.parentId !== user.id
    ) {
      throw ApiException.forbidden('Anda tidak memiliki akses ke pengajuan ini');
    }
    return serializeChangeRequest(request);
  }

  async attendance(userId: string, studentId?: string) {
    const student = studentId
      ? await this.access.waliStudent(userId, studentId)
      : null;
    const now = new Date();
    const lessons = await this.prisma.lessonSession.findMany({
      where: {
        pair: {
          student: student
            ? { id: student.id }
            : { parentId: userId },
        },
        start: { lte: now },
        // BUG-16: sesi cuti/berhenti yang dibatalkan tidak ditampilkan.
        status: { not: 'dibatalkan' },
      },
      include: this.lessonInclude,
      orderBy: { start: 'desc' },
    });
    const students = await this.access.waliStudents(userId);
    const held = lessons.filter((lesson) => !lesson.attendance?.cancelReason);
    const pending = held
      .filter((lesson) => lesson.attendance?.validation === 'belum_divalidasi')
      .sort((a, b) => b.start.getTime() - a.start.getTime());
    const history = held
      .filter(
        (lesson) =>
          lesson.attendance &&
          lesson.attendance.validation !== 'belum_divalidasi',
      )
      .sort((a, b) => b.start.getTime() - a.start.getTime());
    return {
      pending: pending.map(serializeAttendanceSession),
      history: history.map(serializeAttendanceSession),
      multipleStudents: students.length > 1,
      unreadNotifications: await this.notifications.unreadCount(userId),
    };
  }

  async session(user: any, id: string) {
    const session = await this.access.sessionForUser(user, id);
    // Temuan #29: sesi tanpa presensi tidak boleh tampil seperti sudah diisi
    // (dulu 200 dengan nilai default "Hadir"), karena tombol "Setujui
    // Kehadiran" lalu gagal. Frontend sudah menampilkan 404 sebagai "Sesi
    // tidak ditemukan", jadi balas 404 sampai tutor mengisi presensi.
    if (!session.attendance) {
      throw ApiException.notFound('Presensi sesi belum tersedia');
    }
    return serializeAttendanceSession(session);
  }

  async approveSession(user: any, id: string) {
    const session = await this.access.sessionForUser(user, id);
    if (!session.attendance) {
      throw ApiException.badRequest('Presensi belum diisi tutor');
    }
    // Temuan #28: hanya presensi yang masih menunggu validasi boleh disetujui.
    if (session.attendance.validation !== 'belum_divalidasi') {
      throw ApiException.conflict(
        'already_processed',
        'Presensi sudah diproses',
      );
    }
    const updated = await this.prisma.attendanceRecord.update({
      where: { id: session.attendance.id },
      include: { attachment: true },
      data: { validation: 'sudah_divalidasi', validatedAt: new Date() },
    });
    await this.notifications.create(session.pair.tutor.userId, {
      kind: 'presensi',
      title: 'Presensi divalidasi wali',
      body: `${session.subject} · ${session.pair.student.name}`,
      to: `/tutor/presensi/${session.id}`,
    });
    return serializeAttendanceSession({ ...session, attendance: updated });
  }

  async objection(user: any, id: string, dto: ObjectionDto) {
    const session = await this.access.sessionForUser(user, id);
    if (!session.attendance) {
      throw ApiException.badRequest('Presensi belum diisi tutor');
    }
    // Temuan #28: keberatan hanya untuk presensi yang belum divalidasi, dan
    // tinjauan lama dikosongkan agar hasil tinjauan sebelumnya tidak terbawa
    // saat keberatan baru diajukan (temuan #32c).
    if (session.attendance.validation !== 'belum_divalidasi') {
      throw ApiException.conflict(
        'already_processed',
        'Presensi sudah diproses',
      );
    }
    const updated = await this.prisma.attendanceRecord.update({
      where: { id: session.attendance.id },
      include: { attachment: true },
      data: {
        validation: 'keberatan',
        objectionReason: dto.reason.trim(),
        objectionAt: new Date(),
        objectionCorrected: null,
        objectionNote: null,
        validatedAt: null,
      },
    });
    await this.notifications.create(session.pair.tutor.userId, {
      kind: 'keberatan',
      title: 'Presensi diajukan keberatan',
      body: `${session.subject} · ${session.pair.student.name}`,
      to: `/tutor/presensi/status/${session.id}`,
    });
    await this.notifications.notifyRole('pengelola', {
      kind: 'keberatan',
      title: 'Keberatan presensi baru',
      body: `${session.pair.student.name} · ${session.subject}`,
      to: `/pengelola/presensi/keberatan/${session.id}`,
    });
    const admins = await this.prisma.user.findMany({
      where: { role: 'pengelola', isActive: true },
      select: { id: true, name: true, email: true, whatsapp: true },
    });
    await this.notifications.logEvent({
      kind: 'keberatan-presensi',
      channel: 'aplikasi',
      recipients: [
        ...admins.map((admin) => ({
          name: admin.name,
          role: 'pengelola' as const,
          contact: admin.email ?? admin.whatsapp ?? '',
          accountId: admin.id,
        })),
        {
          name: session.pair.tutor.user.name,
          role: 'tutor' as const,
          contact: session.pair.tutor.user.whatsapp ?? '',
          accountId: session.pair.tutor.userId,
        },
      ],
      message: `${session.pair.student.parent?.name ?? 'Wali'} mengajukan keberatan atas presensi ${session.subject} ${session.pair.student.name} pada ${session.start.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}.`,
    });
    return serializeAttendanceSession({ ...session, attendance: updated });
  }

  async reviewSession(user: any, id: string, dto: ReviewDto) {
    const session = await this.access.sessionForUser(user, id);
    if (!session.attendance) {
      throw ApiException.badRequest('Presensi belum diisi tutor');
    }
    // Temuan #28: ulasan hanya setelah presensi divalidasi wali dan belum
    // pernah diulas (sebelumnya bisa menimpa ulasan lama).
    if (session.attendance.validation !== 'sudah_divalidasi') {
      throw ApiException.conflict(
        'already_processed',
        'Presensi belum divalidasi',
      );
    }
    if (session.attendance.reviewSubmittedAt) {
      throw ApiException.conflict('already_processed', 'Ulasan sudah dikirim');
    }
    const updated = await this.prisma.attendanceRecord.update({
      where: { id: session.attendance.id },
      include: { attachment: true },
      data: {
        reviewRating: dto.rating,
        reviewComment: dto.comment?.trim() || null,
        reviewSubmittedAt: new Date(),
      },
    });
    // Temuan #53: ulasan rendah (<= 2) langsung diberitahukan ke pengelola.
    if (dto.rating <= 2) {
      const tutor = await this.prisma.tutorProfile.findUnique({
        where: { id: session.pair.tutorId },
        include: { user: true },
      });
      if (tutor) {
        await this.notifications.notifyRole('pengelola', {
          kind: 'ulasan',
          title: `Ulasan rendah untuk ${tutor.user.name}`,
          body: `★${dto.rating} · ${session.subject} · ${session.pair.student.name}`,
          to: `/pengelola/tutor/${tutor.id}`,
        });
      }
    }
    return serializeAttendanceSession({ ...session, attendance: updated });
  }

  async lessonHistory(userId: string, studentId?: string, month?: string) {
    const student = await this.access.waliStudent(userId, studentId);
    const students = await this.access.waliStudents(userId);
    const now = new Date();
    const active = month ? monthStart(new Date(month)) : monthStart(now);
    const end = monthEnd(active);
    if (!student) {
      return {
        students: students.map((item) => ({ id: item.id, name: item.name })),
        studentId: null,
        months: [monthStart(now)],
        month: active,
        sessions: [],
        summary: { held: 0, cancelled: 0, upcoming: 0, bySubject: [] },
      };
    }
    const all = await this.prisma.lessonSession.findMany({
      where: {
        pair: { studentId: student.id },
        // BUG-16: sesi cuti/berhenti yang dibatalkan tidak ditampilkan.
        status: { not: 'dibatalkan' },
      },
      include: this.lessonInclude,
      orderBy: { start: 'desc' },
    });
    const months = [...new Set(all.map((lesson) => monthStart(lesson.start).getTime()))]
      .sort((a, b) => b - a)
      .map((time) => new Date(time));
    if (!months.some((item) => item.getTime() === monthStart(now).getTime())) {
      months.unshift(monthStart(now));
    }
    const inMonth = all.filter(
      (lesson) => lesson.start >= active && lesson.start <= end,
    );
    const held = inMonth.filter(
      (lesson) => lesson.attendance?.held && !lesson.attendance.cancelReason,
    );
    const cancelled = inMonth.filter(
      (lesson) => lesson.attendance && !lesson.attendance.held,
    );
    const upcoming = inMonth.filter(
      (lesson) => lesson.start > now && !lesson.attendance,
    );
    const bySubject = new Map<string, number>();
    held.forEach((lesson) =>
      bySubject.set(lesson.subject, (bySubject.get(lesson.subject) ?? 0) + 1),
    );
    return {
      students: students.map((item) => ({ id: item.id, name: item.name })),
      studentId: student.id,
      months,
      month: active,
      sessions: inMonth.map(serializeAttendanceSession),
      summary: {
        held: held.length,
        cancelled: cancelled.length,
        upcoming: active.getTime() === monthStart(now).getTime() ? upcoming.length : 0,
        bySubject: [...bySubject]
          .map(([subject, count]) => ({ subject, count }))
          .sort((a, b) => b.count - a.count || a.subject.localeCompare(b.subject)),
      },
    };
  }

  async bills(userId: string) {
    const bills = await this.prisma.bill.findMany({
      where: {
        student: { parentId: userId },
        status: { not: 'lunas' },
      },
      // Temuan #54: `payments` ikut agar layar detail bisa menghitung sisa.
      include: { student: true, items: true, payments: true },
      orderBy: { dueDate: 'asc' },
    });
    const unread = await this.notifications.unreadCount(userId);
    return {
      priority: bills[0] ? serializeBill(bills[0]) : null,
      others: bills.slice(1).map(serializeBill),
      unreadNotifications: unread,
    };
  }

  async bill(userId: string, id: string) {
    const bill = await this.prisma.bill.findFirst({
      where: { id, student: { parentId: userId } },
      include: { student: true, items: true, payments: true },
    });
    if (!bill) throw ApiException.notFound('Tagihan tidak ditemukan');
    return serializeBill(bill);
  }

  async createPayment(userId: string, billId: string, dto: PayBillDto) {
    const now = new Date();
    // Temuan #33: nomor transaksi unik per hari, aman dari balapan. Format
    // TRX-YYYYMMDD-NNNN; seed memakai TRX-SEED-… sehingga tidak bentrok.
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const prefix = `TRX-${ymd}-`;
    let result: {
      payment: any;
      bill: any;
      paid: number;
      settled: boolean;
    } | null = null;
    // BUG-20: baca tagihan, update `paid`, dan catat transaksi dalam satu
    // transaksi DB. Update memakai kondisi `paid` lama agar dua permintaan
    // bersamaan tidak saling menimpa.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        result = await this.prisma.$transaction(async (tx) => {
          const bill = await tx.bill.findFirst({
            where: { id: billId, student: { parentId: userId } },
            include: { student: true, items: true },
          });
          if (!bill) throw ApiException.notFound('Tagihan tidak ditemukan');
          const remaining = Math.max(0, bill.total - bill.paid);
          if (dto.nominal <= 0 || dto.nominal > remaining) {
            throw ApiException.badRequest('Nominal pembayaran tidak valid.');
          }
          const status = dto.simulateFailure ? 'kedaluwarsa' : 'berhasil';
          const method =
            dto.nominal === remaining ? 'QRIS' : 'Virtual Account BCA';
          const last = await tx.paymentTransaction.findFirst({
            where: { externalId: { startsWith: prefix } },
            orderBy: { externalId: 'desc' },
            select: { externalId: true },
          });
          const next =
            (last?.externalId
              ? Number(last.externalId.slice(prefix.length))
              : 0) + 1;
          const externalId = `${prefix}${String(next).padStart(4, '0')}`;
          let paid = bill.paid;
          if (status === 'berhasil') {
            const updated = await tx.bill.updateMany({
              where: { id: bill.id, paid: bill.paid },
              data: {
                paid: bill.paid + dto.nominal,
                status:
                  bill.paid + dto.nominal >= bill.total
                    ? 'lunas'
                    : 'sebagian',
              },
            });
            if (!updated.count) {
              throw ApiException.conflict(
                'payment_conflict',
                'Tagihan sudah berubah. Muat ulang lalu coba lagi.',
              );
            }
            paid = bill.paid + dto.nominal;
          }
          const payment = await tx.paymentTransaction.create({
            data: {
              billId,
              billPeriod: bill.period,
              amount: dto.nominal,
              method,
              status,
              externalId,
              paidAt: status === 'berhasil' ? now : null,
            },
          });
          return {
            payment,
            bill,
            paid,
            settled: paid >= bill.total,
          };
        });
        break;
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          attempt < 4
        ) {
          continue;
        }
        throw error;
      }
    }
    if (!result) {
      throw ApiException.conflict(
        'payment_conflict',
        'Pembayaran sedang diproses. Muat ulang lalu coba lagi.',
      );
    }
    const { payment, bill, settled } = result;
    if (!dto.simulateFailure) {
      await this.notifications.create(userId, {
        kind: 'pembayaran',
        title: 'Pembayaran berhasil',
        body: `Tagihan ${bill.period.toLocaleDateString('id-ID', { month: 'long' })} Rp${dto.nominal.toLocaleString('id-ID')}`,
        to: '/wali/tagihan?tab=riwayat',
      });
      // Temuan #53: pengelola juga perlu tahu pembayaran masuk.
      await this.notifications.notifyRole('pengelola', {
        kind: 'pembayaran',
        title: 'Pembayaran tagihan diterima',
        body: `${bill.student.name} · Rp${dto.nominal.toLocaleString('id-ID')} · ${settled ? 'Lunas' : 'Sebagian'}`,
        to: `/pengelola/laporan-keuangan/tagihan/${bill.id}`,
      });
    }
    const refreshed = await this.prisma.bill.findUnique({
      where: { id: bill.id },
      include: { student: true, items: true, payments: true },
    });
    return {
      payment: serializePayment(payment),
      bill: serializeBill(refreshed),
    };
  }

  async payments(userId: string) {
    const payments = await this.prisma.paymentTransaction.findMany({
      where: { bill: { student: { parentId: userId } } },
      // Temuan #54: `bill.payments` dipakai untuk menghitung sisa tagihan
      // setelah transaksi ini.
      include: {
        bill: {
          include: { student: true, items: true, payments: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return payments.map(serializePayment);
  }

  async paymentResult(userId: string, trxId: string) {
    const payment = await this.prisma.paymentTransaction.findFirst({
      where: {
        OR: [{ id: trxId }, { externalId: trxId }],
        bill: { student: { parentId: userId } },
      },
      include: {
        bill: {
          include: { student: true, items: true, payments: true },
        },
      },
    });
    if (!payment) throw ApiException.notFound('Pembayaran tidak ditemukan');
    return {
      payment: serializePayment(payment),
      bill: serializeBill(payment.bill),
    };
  }

  listNotifications(userId: string) {
    return this.notifications.list(userId);
  }

  markRead(userId: string, id: string) {
    return this.notifications.markRead(userId, id);
  }

  markAllRead(userId: string) {
    return this.notifications.markAllRead(userId);
  }
}

function parseDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw ApiException.unprocessable('Tanggal tidak valid', [
      { field: 'effectiveFrom', message: 'Gunakan format YYYY-MM-DD' },
    ]);
  }
  return startOfDay(date);
}

const dateLabel = (value: Date) =>
  value.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

function serializeStopRequest(request: any, studentName: string) {
  return {
    id: request.id,
    pairId: request.pairId,
    studentName,
    type: request.type,
    effectiveFrom: request.effectiveFrom,
    until: request.until ?? null,
    reason: request.reason,
    status: request.status,
    submittedAt: request.submittedAt,
  };
}

/** TL-1/TL-2: pengajuan berhenti/cuti lengkap untuk layar wali. */
function serializeStopRequestDetail(request: any) {
  return {
    id: request.id,
    pairId: request.pairId,
    studentId: request.studentId,
    studentName: request.student?.name ?? '',
    tutorName: request.tutor?.user?.name ?? '',
    type: request.type,
    effectiveFrom: request.effectiveFrom,
    until: request.until ?? null,
    reason: request.reason,
    status: request.status,
    submittedAt: request.submittedAt,
    decidedAt: request.decidedAt ?? null,
    note: request.note ?? null,
    routines: (request.pair?.sessions ?? []).map((session: any) => ({
      id: session.id,
      subject: session.subject,
      weekday: session.dayOfWeek,
      startTime: session.startTime,
      durationMinutes:
        timeToMinutes(session.endTime) - timeToMinutes(session.startTime),
    })),
  };
}

function nextSessionFor(dayOfWeek: number, startTime: string) {
  const date = nextDateForDay(dayOfWeek);
  const [hours, minutes] = startTime.split('.').map(Number);
  date.setHours(hours || 16, minutes || 0, 0, 0);
  return date;
}

function findRoutineId(lesson: any): string | undefined {
  return findRoutine(lesson)?.id;
}
