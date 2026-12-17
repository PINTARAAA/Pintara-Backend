import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { NotificationsService } from '../shared/notifications.service';
import { SettingsService } from '../shared/settings.service';
import { RemindersService } from '../shared/reminders.service';
import { OffersService } from '../shared/offers.service';
import { CredentialsService } from '../shared/credentials.service';
import { BillingService } from '../shared/billing.service';
import { MasterDataService, subjectNames } from '../shared/master-data.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { GeocodingService } from '../../infrastructure/geocoding/geocoding.service';
import { ReportsService } from './reports.service';
import { ApiException } from '../../common/errors';
import { withSequentialNumber } from '../../common/sequential-number';
import {
  serializeChangeRequestForReview,
  serializeOffer,
  serializePair,
  serializePengelolaRegistration,
  serializeRegistrationForWali,
  serializeTutorSession,
} from '../shared/serializers';
import {
  accountStatus,
  billPaid,
  billStatus,
  billTotal,
  gradeLabel,
  linkedStudent,
  paymentMethodOut,
  serializeAccountDetail,
  serializeAccountRow,
  serializeStudent,
  serializeStudentBill,
  serializeStudentRow,
  serializeTutor,
  serializeTutorRow,
  tutorStats,
} from '../shared/pengelola.serializers';
import {
  addDays,
  addMinutesToTime,
  DAY_NAMES,
  dayIndex,
  dateAtTime,
  dayName,
  formatRequestedSchedule,
  formatShortAddress,
  guessSalutation,
  haversineKm,
  initials,
  isSameDay,
  monthEnd,
  monthKey,
  monthStart,
  nextDateForDay,
  overlaps,
  parseGrade,
  startOfDay,
  timeToMinutes,
  toWhatsapp,
} from '../../common/utils';
import {
  AccountInputDto,
  ChangeDecisionDto,
  ProposeScheduleDto,
  StopDecisionDto,
  DeclineOfferDto,
  LinkStudentsDto,
  ManualPaymentDto,
  ObjectionReviewDto,
  PayHonorDto,
  RegistrationEditDto,
  RejectRegistrationDto,
  ReportDto,
  ResendAllDto,
  SaveScheduleDto,
  SendOfferDto,
  SettingInputDto,
  StatusDto,
  StudentLocationDto,
  TutorInputDto,
} from './pengelola.dto';

const BUFFER_MINUTES = 15;
const DEFAULT_MAX_DISTANCE_KM = 5;
const MAX_DISTANCE_SETTING = 'pencocokan_max_jarak_km';

@Injectable()
export class PengelolaService {
  private readonly logger = new Logger(PengelolaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
    private readonly storage: StorageService,
    private readonly reports: ReportsService,
    private readonly reminders: RemindersService,
    private readonly offerService: OffersService,
    private readonly credentials: CredentialsService,
    private readonly billing: BillingService,
    private readonly geocoding: GeocodingService,
    private readonly master: MasterDataService,
  ) {}

  private registrationInclude = {
    student: { include: { parent: true } },
    matchedTutor: { include: { user: true } },
    subjects: true,
    pair: true,
  } as const;

  private correctionInclude = {
    session: {
      include: {
        attendance: true,
        pair: {
          include: {
            student: true,
            tutor: { include: { user: true } },
          },
        },
      },
    },
  } as const;

  private offerInclude = {
    registration: { include: { student: true, parent: true } },
    tutor: { include: { user: true } },
    subjects: true,
  } as const;

  async dashboard(userId: string) {
    const now = new Date();
    const today = startOfDay(now);
    const tomorrow = addDays(today, 1);
    const yesterday = addDays(today, -1);
    const [lessons, pendingRegistrations, needTutor, objections, ready, bills, unread] =
      await Promise.all([
        this.prisma.lessonSession.findMany({
          where: {
            start: { gte: yesterday, lt: tomorrow },
            // Temuan #40d: hanya pasangan aktif & sesi yang tidak dibatalkan.
            pair: { status: 'aktif' },
            NOT: { attendance: { cancelReason: { not: null } } },
          },
          include: { attendance: true, pair: { include: { tutor: true } } },
        }),
        this.prisma.registration.count({
          where: { status: 'menunggu_verifikasi' },
        }),
        this.prisma.registration.count({
          where: { status: 'terverifikasi', matchedTutorId: null },
        }),
        this.prisma.attendanceRecord.count({
          where: { validation: 'keberatan' },
        }),
        this.prisma.attendanceRecord.count({
          where: { validation: 'sudah_divalidasi', finalizedAt: null },
        }),
        this.prisma.bill.findMany({
          where: {
            period: { gte: monthStart(now), lte: monthEnd(now) },
          },
        }),
        this.notifications.unreadCount(userId),
      ]);
    const todayLessons = lessons.filter((lesson) => isSameDay(lesson.start, today));
    const yesterdayLessons = lessons.filter((lesson) =>
      isSameDay(lesson.start, yesterday),
    );
    const tasks: any[] = [];
    if (pendingRegistrations) {
      tasks.push({
        id: 'verifikasi',
        icon: 'user-plus',
        title: 'Verifikasi pendaftaran',
        description: 'Pendaftaran menunggu verifikasi',
        count: pendingRegistrations,
        to: '/pengelola/pendaftaran',
      });
    }
    if (needTutor) {
      tasks.push({
        id: 'cocokkan',
        icon: 'users',
        title: 'Cocokkan tutor',
        description: 'Siswa terverifikasi belum punya tutor',
        count: needTutor,
        to: '/pengelola/les',
      });
    }
    if (objections) {
      tasks.push({
        id: 'keberatan',
        icon: 'alert',
        title: 'Tinjau keberatan presensi',
        description: 'Dari wali murid',
        count: objections,
        to: '/pengelola/presensi',
      });
    }
    if (ready) {
      tasks.push({
        id: 'final',
        icon: 'clipboard',
        title: 'Verifikasi final presensi',
        description: 'Siap dihitung ke rekap honor',
        count: ready,
        to: '/pengelola/presensi',
      });
    }
    const paidAmount = bills.reduce((sum, bill) => sum + bill.paid, 0);
    const totalAmount = bills.reduce((sum, bill) => sum + bill.total, 0);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    return {
      admin: { name: user?.name ?? '' },
      today: {
        date: now,
        sessions: todayLessons.length,
        tutorsOnDuty: new Set(todayLessons.map((lesson) => lesson.pair.tutorId))
          .size,
        attendanceSubmitted: todayLessons.filter((lesson) => lesson.attendance)
          .length,
        missingYesterday: yesterdayLessons.filter((lesson) => !lesson.attendance)
          .length,
      },
      tasks,
      billing: {
        month: now.toLocaleDateString('id-ID', { month: 'long' }),
        paidAmount,
        totalAmount,
        invoices: bills.length,
        dueDate: new Date(now.getFullYear(), now.getMonth(), 16),
        lunas: bills.filter((bill) => bill.status === 'lunas').length,
        sebagian: bills.filter((bill) => bill.status === 'sebagian').length,
        belumBayar: bills.filter((bill) => bill.status === 'belum_bayar').length,
      },
      unreadNotifications: unread,
    };
  }

  async menu(userId: string) {
    const [
      user,
      tutorsTotal,
      tutorsActive,
      studentsTotal,
      studentsActive,
      failedNotifications,
    ] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId } }),
      this.prisma.tutorProfile.count(),
      this.prisma.tutorProfile.count({ where: { isActive: true } }),
      this.prisma.student.count(),
      this.prisma.student.count({ where: { isActive: true } }),
      this.notifications.failedCount(),
    ]);
    return {
      name: user?.name ?? '',
      initials: initials(user?.name ?? ''),
      role: 'Pengelola LBB',
      email: user?.email ?? '',
      // Temuan #52: avatar pada layar Akun pengelola.
      avatarUrl: user?.avatarUrl ?? null,
      tutors: { total: tutorsTotal, active: tutorsActive },
      students: { total: studentsTotal, active: studentsActive },
      failedNotifications,
    };
  }

  async registrations(filter: {
    status?: string;
    query?: string;
    level?: string;
  }) {
    // TL-17: status kosong = semua status (tabel Pendaftaran di FE).
    const status = filter.status?.trim() || undefined;
    const q = filter.query?.trim() ?? '';
    const where: any = {
      ...(status ? { status } : {}),
      ...(filter.level ? { level: filter.level } : {}),
      ...(q
        ? {
            OR: [
              { studentName: { contains: q, mode: 'insensitive' } },
              { parentName: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [counts, items] = await Promise.all([
      Promise.all([
        this.prisma.registration.count({
          where: { status: 'menunggu_verifikasi' },
        }),
        this.prisma.registration.count({ where: { status: 'terverifikasi' } }),
        this.prisma.registration.count({ where: { status: 'ditolak' } }),
      ]),
      this.prisma.registration.findMany({
        where,
        include: this.registrationInclude,
        // Temuan #16: tab "terverifikasi"/"ditolak" mengurutkan dari yang
        // terbaru berdasarkan waktu verifikasi/penolakan, bukan updatedAt yang
        // bisa sama pada data seed.
        // TL-17: tanpa filter status, urutkan terbaru berdasarkan pengiriman.
        orderBy: !status
          ? { submittedAt: 'desc' }
          : status === 'menunggu_verifikasi'
            ? { submittedAt: 'asc' }
            : status === 'ditolak'
              ? [{ rejectedAt: 'desc' }, { submittedAt: 'desc' }]
              : [{ verifiedAt: 'desc' }, { submittedAt: 'desc' }],
      }),
    ]);
    return {
      counts: {
        menunggu_verifikasi: counts[0],
        terverifikasi: counts[1],
        ditolak: counts[2],
      },
      items: items.map(serializePengelolaRegistration),
    };
  }

  async registration(id: string) {
    const registration = await this.prisma.registration.findUnique({
      where: { id },
      include: this.registrationInclude,
    });
    if (!registration) throw ApiException.notFound('Pendaftaran tidak ditemukan');
    return serializePengelolaRegistration(registration);
  }

  async verifyRegistration(id: string) {
    const registration = await this.prisma.registration.findUnique({
      where: { id },
      include: this.registrationInclude,
    });
    if (!registration) throw ApiException.notFound('Pendaftaran tidak ditemukan');
    if (registration.status !== 'menunggu_verifikasi') {
      throw ApiException.conflict(
        'already_processed',
        'Pendaftaran sudah diproses',
      );
    }
    let studentId = registration.studentId;
    const studentData = {
      name: registration.studentName,
      grade: registration.grade,
      level: registration.level,
      school: registration.school,
      address: registration.address,
      district: registration.district,
      city: registration.city,
      lat: registration.lat,
      lng: registration.lng,
    };
    if (studentId) {
      // BUG-23: data pendaftaran yang dikoreksi pengelola harus ikut masuk ke
      // Student, termasuk untuk pendaftaran yang sudah punya studentId.
      await this.prisma.student.update({
        where: { id: studentId },
        data: studentData,
      });
    } else {
      const student = await this.prisma.student.create({
        data: {
          parentId: registration.parentId,
          ...studentData,
        },
      });
      studentId = student.id;
    }
    if (registration.subjects.length) {
      await this.prisma.studentSubject.createMany({
        data: registration.subjects.map((row) => ({
          studentId: studentId!,
          subjectId: row.subjectId,
        })),
        skipDuplicates: true,
      });
    }
    const updated = await this.prisma.registration.update({
      where: { id },
      data: {
        status: 'terverifikasi',
        verifiedAt: new Date(),
        studentId,
      },
      include: this.registrationInclude,
    });
    await this.notifications.create(updated.parentId, {
      kind: 'les',
      title: 'Pendaftaran terverifikasi',
      body: `${updated.studentName} · ${updated.number}`,
      to: '/wali/pendaftaran/status',
    });
    await this.notifications.logEvent({
      kind: 'hasil-verifikasi',
      channel: 'whatsapp',
      recipients: [
        {
          name: updated.parentName,
          role: 'wali',
          contact: toWhatsapp(updated.parentWhatsapp),
          accountId: updated.parentId,
        },
      ],
      message: `Halo ${updated.parentName}, pendaftaran ${updated.studentName} sudah diverifikasi. Lihat detailnya di PINTARA.`,
    });
    return serializePengelolaRegistration(updated);
  }

  /**
   * Perbaiki data pendaftaran sebelum diverifikasi (temuan #18). Hanya boleh
   * saat `menunggu_verifikasi`; setelah verifikasi data siswa sudah dikunci.
   */
  async editRegistration(id: string, dto: RegistrationEditDto) {
    const registration = await this.prisma.registration.findUnique({
      where: { id },
      include: { subjects: true },
    });
    if (!registration) throw ApiException.notFound('Pendaftaran tidak ditemukan');
    if (registration.status !== 'menunggu_verifikasi') {
      throw ApiException.conflict(
        'already_processed',
        'Pendaftaran sudah diproses',
      );
    }
    const data: Record<string, any> = {};
    if (dto.studentName !== undefined) {
      data.studentName = dto.studentName.trim();
    }
    if (dto.grade !== undefined) {
      const [grade, level] = parseGrade(dto.grade);
      data.grade = grade;
      data.level = level;
    }
    if (dto.school !== undefined) data.school = dto.school;
    if (
      dto.address !== undefined ||
      dto.lat !== undefined ||
      dto.lng !== undefined
    ) {
      const location = await this.geocoding.resolve({
        lat: dto.lat,
        lng: dto.lng,
        address: dto.address,
      });
      if (location.address !== undefined) data.address = location.address;
      if (location.district !== undefined) data.district = location.district;
      if (location.city !== undefined) data.city = location.city;
      if (location.lat !== undefined) data.lat = location.lat;
      if (location.lng !== undefined) data.lng = location.lng;
    }
    if (dto.parentName !== undefined) {
      data.parentName = dto.parentName.trim();
    }
    if (dto.parentSalutation !== undefined) {
      data.parentSalutation = dto.parentSalutation.trim();
    } else if (dto.parentName !== undefined && !registration.parentSalutation) {
      // Temuan #17: hanya menebak bila belum ada sapaan tersimpan.
      data.parentSalutation = guessSalutation(dto.parentName);
    }
    if (dto.parentPhone !== undefined) data.parentWhatsapp = dto.parentPhone;
    if (dto.days !== undefined) data.days = dto.days;
    if (dto.startTime !== undefined) data.startTime = dto.startTime;
    if (dto.frequency !== undefined) {
      data.perWeek = Number(dto.frequency) || registration.perWeek;
    }
    if (dto.notes !== undefined) data.notes = dto.notes.trim() || null;
    const nextLevel = data.level ?? registration.level;
    const subjectRows =
      dto.subjectIds !== undefined
        ? await this.master.resolveSubjects(dto.subjectIds, nextLevel)
        : dto.grade !== undefined
          ? await this.master.resolveSubjects(
              registration.subjects.map((row) => row.subjectId),
              nextLevel,
            )
          : null;
    if (dto.sessionTypeId !== undefined) {
      const sessionType = await this.master.resolveSessionType(dto.sessionTypeId);
      data.sessionTypeId = sessionType.id;
      data.sessionTypeName = sessionType.name;
      data.durationMinutes = sessionType.durationMinutes;
      data.pricePerSession = sessionType.pricePerSession;
      data.tutorHonorPerSession = sessionType.tutorHonorPerSession;
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.registration.update({
        where: { id },
        data,
        include: this.registrationInclude,
      });
      if (subjectRows) {
        await tx.registrationSubject.deleteMany({
          where: { registrationId: id },
        });
        await tx.registrationSubject.createMany({
          data: subjectRows.map((subject) => ({
            registrationId: id,
            subjectId: subject.id,
            subjectName: subject.name,
          })),
        });
        if (saved.studentId) {
          await tx.studentSubject.deleteMany({
            where: { studentId: saved.studentId },
          });
          await tx.studentSubject.createMany({
            data: subjectRows.map((subject) => ({
              studentId: saved.studentId!,
              subjectId: subject.id,
            })),
          });
        }
      }
      // BUG-23: Student dibuat saat wali mengirim pendaftaran, jadi koreksi
      // pengelola juga harus disalin ke Student agar jadwal dan tagihan (tarif
      // per jenjang) memakai data terbaru.
      if (saved.studentId) {
        await tx.student.update({
          where: { id: saved.studentId },
          data: {
            name: saved.studentName,
            grade: saved.grade,
            level: saved.level,
            school: saved.school,
            address: saved.address,
            district: saved.district,
            city: saved.city,
            lat: saved.lat,
            lng: saved.lng,
          },
        });
      }
      return tx.registration.findUnique({
        where: { id },
        include: this.registrationInclude,
      });
    });
    return serializePengelolaRegistration(updated);
  }

  async rejectRegistration(id: string, dto: RejectRegistrationDto) {
    const registration = await this.prisma.registration.findUnique({
      where: { id },
      include: this.registrationInclude,
    });
    if (!registration) throw ApiException.notFound('Pendaftaran tidak ditemukan');
    const canReject =
      registration.status === 'menunggu_verifikasi' ||
      (registration.status === 'terverifikasi' && !registration.matchedTutorId);
    if (!canReject) {
      throw ApiException.conflict(
        'already_processed',
        'Pendaftaran sudah diproses',
      );
    }
    const updated = await this.prisma.registration.update({
      where: { id },
      data: {
        status: 'ditolak',
        rejectedAt: new Date(),
        rejectionReason: dto.reason,
        rejectionMessage: dto.message.trim(),
      },
      include: this.registrationInclude,
    });
    await this.notifications.create(updated.parentId, {
      kind: 'les',
      title: 'Pendaftaran ditolak',
      body: dto.message.trim(),
      to: '/wali/pendaftaran/status',
    });
    await this.notifications.logEvent({
      kind: 'hasil-verifikasi',
      channel: 'whatsapp',
      recipients: [
        {
          name: updated.parentName,
          role: 'wali',
          contact: toWhatsapp(updated.parentWhatsapp),
          accountId: updated.parentId,
        },
      ],
      message: `Halo ${updated.parentName}, pendaftaran ${updated.studentName} ditolak. ${dto.message.trim()}`,
    });
    return serializePengelolaRegistration(updated);
  }

  private async matchingMaxDistanceKm() {
    const raw = await this.settings.get(
      MAX_DISTANCE_SETTING,
      String(DEFAULT_MAX_DISTANCE_KM),
    );
    const value = Number.parseFloat(raw.replace(',', '.'));
    return Number.isFinite(value) && value > 0
      ? value
      : DEFAULT_MAX_DISTANCE_KM;
  }

  async matchingQueue() {
    const items = await this.prisma.registration.findMany({
      where: { status: 'terverifikasi', matchedTutorId: null },
      include: this.registrationInclude,
      orderBy: { verifiedAt: 'asc' },
    });
    return items.map(serializePengelolaRegistration);
  }

  async matchingCandidates(registrationId: string) {
    const registration = await this.prisma.registration.findUnique({
      where: { id: registrationId },
      include: this.registrationInclude,
    });
    if (!registration) throw ApiException.notFound('Pendaftaran tidak ditemukan');
    const tutors = await this.prisma.tutorProfile.findMany({
      where: { isActive: true },
      include: {
        user: true,
        subjects: { include: { subject: true } },
        pairs: { where: { status: 'aktif' }, include: { sessions: true } },
      },
    });
    const declined = registration.declinedTutorIds ?? [];
    const maxDistanceKm = await this.matchingMaxDistanceKm();
    const candidates = tutors
      .filter((tutor) => !declined.includes(tutor.id))
      .map((tutor) => evaluateTutor(tutor, registration, maxDistanceKm))
      .filter((candidate) => !candidate.hidden)
      .map(({ hidden, ...candidate }) => candidate)
      .sort(
        (a, b) =>
          Number(b.fullMatch) - Number(a.fullMatch) || b.score - a.score,
      );
    return {
      registration: serializePengelolaRegistration(registration),
      candidates,
      fullMatches: candidates.filter((candidate) => candidate.fullMatch).length,
    };
  }

  async selectTutor(registrationId: string, tutorId: string) {
    const registration = await this.prisma.registration.findUnique({
      where: { id: registrationId },
    });
    if (!registration) throw ApiException.notFound('Pendaftaran tidak ditemukan');
    // Temuan #20: pilihan tutor boleh diganti selama belum ada penawaran
    // aktif, supaya siswa tidak terjebak saat penawaran ditolak
    // (409 tutor_unavailable) atau tutor perlu dipertimbangkan ulang.
    if (registration.status !== 'terverifikasi') {
      throw ApiException.conflict(
        'already_processed',
        'Pendaftaran sudah diproses',
      );
    }
    await this.assertNoActiveOffer(registrationId);
    const tutor = await this.prisma.tutorProfile.findUnique({
      where: { id: tutorId },
      include: { user: true },
    });
    if (!tutor) throw ApiException.notFound('Tutor tidak ditemukan');
    const updated = await this.prisma.registration.update({
      where: { id: registrationId },
      data: { matchedTutorId: tutorId, matchedAt: new Date() },
      include: this.registrationInclude,
    });
    return serializePengelolaRegistration(updated);
  }

  /**
   * Lepas tutor terpilih (temuan #20). Tutor dikembalikan ke antrean
   * pencocokan dan ditambahkan ke `declinedTutorIds` agar tidak muncul lagi
   * sebagai kandidat. Ditolak bila penawaran sudah dikirim, karena tutor
   * perlu menjawab lewat `POST /pengelola/penawaran/:id/ditolak`.
   */
  async releaseTutor(registrationId: string) {
    const registration = await this.prisma.registration.findUnique({
      where: { id: registrationId },
    });
    if (!registration) throw ApiException.notFound('Pendaftaran tidak ditemukan');
    if (!registration.matchedTutorId) {
      throw ApiException.conflict(
        'no_match',
        'Belum ada tutor yang dipilih.',
      );
    }
    await this.assertNoActiveOffer(registrationId);
    const tutorId = registration.matchedTutorId;
    const updated = await this.prisma.registration.update({
      where: { id: registrationId },
      data: {
        matchedTutorId: null,
        matchedAt: null,
        declinedTutorIds: { push: tutorId },
      },
      include: this.registrationInclude,
    });
    return serializePengelolaRegistration(updated);
  }

  private async assertNoActiveOffer(registrationId: string) {
    const offer = await this.prisma.tutorOffer.findFirst({
      where: { registrationId, status: { not: 'ditolak' } },
    });
    if (offer) {
      throw ApiException.conflict(
        'already_sent',
        'Penawaran sudah dikirim. Catat jawaban tutor terlebih dahulu.',
        { offerId: offer.id },
      );
    }
  }

  async offers() {
    const [registrations, offers] = await Promise.all([
      this.prisma.registration.findMany({
        where: { status: 'terverifikasi', matchedTutorId: { not: null } },
        include: this.registrationInclude,
        orderBy: { matchedAt: 'asc' },
      }),
      this.prisma.tutorOffer.findMany({
        include: this.offerInclude,
        orderBy: { sentAt: 'desc' },
      }),
    ]);
    const activeKeys = new Set(
      offers
        .filter((offer) => offer.status !== 'ditolak')
        .map((offer) => `${offer.registrationId}:${offer.tutorId}`),
    );
    const unsent = registrations
      .filter(
        (registration) =>
          registration.matchedTutorId &&
          !activeKeys.has(`${registration.id}:${registration.matchedTutorId}`),
      )
      .map((registration) => ({
        registration: serializePengelolaRegistration(registration),
        tutorName: registration.matchedTutor?.user.name ?? '',
      }));
    return {
      unsent,
      waiting: offers
        .filter((offer) => offer.status === 'menunggu_konfirmasi')
        .sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime())
        .map(serializeOffer),
      history: offers
        .filter((offer) => offer.status !== 'menunggu_konfirmasi')
        .sort(
          (a, b) =>
            (b.answeredAt ?? b.sentAt).getTime() -
            (a.answeredAt ?? a.sentAt).getTime(),
        )
        .map(serializeOffer),
    };
  }

  async offerDraft(registrationId: string) {
    const registration = await this.prisma.registration.findUnique({
      where: { id: registrationId },
      include: this.registrationInclude,
    });
    if (!registration) throw ApiException.notFound('Pendaftaran tidak ditemukan');
    if (registration.status !== 'terverifikasi' || !registration.matchedTutorId) {
      throw ApiException.conflict(
        'no_match',
        'Belum ada tutor yang dipilih.',
      );
    }
    const existing = await this.prisma.tutorOffer.findFirst({
      where: {
        registrationId,
        tutorId: registration.matchedTutorId,
        status: { not: 'ditolak' },
      },
    });
    if (existing) {
      throw ApiException.conflict(
        'already_sent',
        'Penawaran sudah dikirim.',
        { offerId: existing.id },
      );
    }
    return this.buildOfferDraft(registration);
  }

  async sendOffer(dto: SendOfferDto) {
    const registration = await this.prisma.registration.findUnique({
      where: { id: dto.registrationId },
      include: this.registrationInclude,
    });
    if (!registration) throw ApiException.notFound('Pendaftaran tidak ditemukan');
    // Temuan #21: tanpa tutor terpilih atau status belum terverifikasi,
    // registration.matchedTutorId! bernilai null dan draft gagal 500.
    if (registration.status !== 'terverifikasi' || !registration.matchedTutorId) {
      throw ApiException.conflict(
        'no_match',
        'Belum ada tutor yang dipilih.',
      );
    }
    // Cegah penawaran ganda untuk pendaftaran + tutor yang sama.
    const existing = await this.prisma.tutorOffer.findFirst({
      where: {
        registrationId: registration.id,
        tutorId: registration.matchedTutorId,
        status: { not: 'ditolak' },
      },
    });
    if (existing) {
      throw ApiException.conflict(
        'already_sent',
        'Penawaran sudah dikirim.',
        { offerId: existing.id },
      );
    }
    const draft = await this.buildOfferDraft(registration);
    if (draft.takenSlot) {
      throw ApiException.conflict(
        'tutor_unavailable',
        `${draft.tutor.shortName} tidak lagi tersedia.`,
      );
    }
    const createdOffer = await this.prisma.tutorOffer.create({
      data: {
        registrationId: registration.id,
        tutorId: registration.matchedTutorId!,
        studentName: draft.student.name,
        grade: draft.student.grade,
        level: draft.student.level,
        sessionTypeId: registration.sessionTypeId,
        sessionTypeName: registration.sessionTypeName,
        durationMinutes: registration.durationMinutes,
        pricePerSession: registration.pricePerSession,
        tutorHonorPerSession: registration.tutorHonorPerSession,
        schedule: draft.schedule,
        location: draft.location,
        distanceKm: draft.distanceKm,
        message: dto.message?.trim() || null,
        status: 'menunggu_konfirmasi',
      },
    });
    await this.prisma.tutorOfferSubject.createMany({
      data: draft.subjectRows.map((subject: any) => ({
        tutorOfferId: createdOffer.id,
        subjectId: subject.id,
        subjectName: subject.name,
      })),
    });
    const offer = await this.prisma.tutorOffer.findUnique({
      where: { id: createdOffer.id },
      include: this.offerInclude,
    });
    if (!offer) throw ApiException.notFound('Penawaran tidak ditemukan');
    await this.notifications.create(offer.tutor.userId, {
      // Temuan #41: tutor membuka penawaran langsung dari notifikasi.
      kind: 'penawaran',
      title: 'Penawaran mengajar baru',
      body: `${offer.studentName} · ${offer.schedule}`,
      to: `/tutor/penawaran/${offer.id}`,
    });
    await this.notifications.logEvent({
      kind: 'penawaran-tutor',
      channel: 'whatsapp',
      recipients: [
        {
          name: offer.tutor.user.name,
          role: 'tutor',
          contact: toWhatsapp(offer.tutor.user.whatsapp),
          accountId: offer.tutor.userId,
        },
      ],
      message: `Halo ${offer.tutor.user.name}, ada penawaran les ${subjectNames(offer.subjects).join(', ')} untuk ${offer.studentName} setiap ${offer.schedule}. Buka menu Penawaran di PINTARA untuk menerima atau menolak.`,
    });
    return serializeOffer(offer);
  }

  async offer(id: string) {
    const offer = await this.prisma.tutorOffer.findUnique({
      where: { id },
      include: this.offerInclude,
    });
    if (!offer) throw ApiException.notFound('Penawaran tidak ditemukan');
    return serializeOffer(offer);
  }

  async acceptOffer(id: string) {
    // Temuan #41: dampak sama dengan tutor menjawab di aplikasi.
    return this.offerService.accept(id, 'pengelola');
  }

  async declineOffer(id: string, dto: DeclineOfferDto) {
    return this.offerService.decline(id, 'pengelola', {
      reason: dto.reason,
      note: dto.note,
    });
  }

  async scheduleBoard() {
    const [offers, requests, pairs] = await Promise.all([
      this.prisma.tutorOffer.findMany({
        where: { status: 'diterima', pair: null },
        include: this.offerInclude,
        orderBy: { answeredAt: 'asc' },
      }),
      this.prisma.scheduleChangeRequest.findMany({
        where: { status: 'ditinjau_pengelola' },
        include: {
          tutor: { include: { user: true } },
          student: { include: { parent: true } },
          pair: { include: { sessions: true } },
        },
        orderBy: { submittedAt: 'asc' },
      }),
      this.prisma.pair.findMany({
        where: { status: 'aktif' },
        include: {
          student: { include: { parent: true } },
          tutor: { include: { user: true } },
          sessions: true,
          subjects: true,
        },
        orderBy: { student: { name: 'asc' } },
      }),
    ]);
    return {
      toSchedule: offers.map(serializeOffer),
      requests: requests.map(serializeChangeRequestForReview),
      active: pairs.map(serializePair),
    };
  }

  async scheduleDraft(offerId: string) {
    const offer = await this.prisma.tutorOffer.findUnique({
      where: { id: offerId },
      include: {
        registration: { include: { student: true, parent: true } },
        tutor: { include: { user: true } },
        subjects: true,
        pair: {
          include: {
            sessions: true,
            subjects: true,
            student: true,
            tutor: { include: { user: true } },
          },
        },
      },
    });
    if (!offer || offer.status !== 'diterima') {
      throw ApiException.notFound('Penawaran tidak ditemukan');
    }
    if (offer.pair) return draftFromPair(offer.pair);
    const registration = offer.registration;
    const offerSubjects = offer.subjects.map((row: any) => ({
      id: row.subjectId,
      name: row.subjectName,
    }));
    const perWeek = registration.perWeek || offerSubjects.length || 1;
    const days = registration.days.length ? registration.days : ['Senin'];
    const start = registration.startTime;
    const sessions = Array.from({ length: perWeek }, (_, index) => {
      const subject =
        offerSubjects[index % offerSubjects.length] ?? offerSubjects[0];
      return {
        subjectId: subject?.id,
        subject: subject?.name ?? '',
        day: days[index] ?? days[0],
        start,
        end: addMinutesToTime(start, offer.durationMinutes),
      };
    });
    return {
      offerId,
      registrationId: registration.id,
      studentId: registration.studentId,
      student: {
        name: registration.studentName,
        grade: registration.grade,
        level: registration.level,
      },
      parentName: registration.parentName,
      tutor: {
        id: offer.tutorId,
        name: offer.tutor.user.name,
        shortName: offer.tutor.shortName,
      },
      subjectIds: offerSubjects.map((row: any) => row.id),
      subjects: offerSubjects.map((row: any) => row.name),
      sessionType: {
        id: offer.sessionTypeId,
        name: offer.sessionTypeName,
        durationMinutes: offer.durationMinutes,
        pricePerSession: offer.pricePerSession,
        tutorHonorPerSession: offer.tutorHonorPerSession,
      },
      requested: `${formatRequestedSchedule(registration)} · ${perWeek}× per minggu`,
      sessions,
      effectiveFrom: nextDateForDay(dayIndex(sessions[0].day)),
    };
  }

  async pairDraft(pairId: string) {
    const pair = await this.prisma.pair.findUnique({
      where: { id: pairId },
      include: {
        student: { include: { parent: true } },
        tutor: { include: { user: true } },
        sessions: true,
        subjects: true,
      },
    });
    if (!pair) throw ApiException.notFound('Jadwal tidak ditemukan');
    return draftFromPair(pair);
  }

  async saveSchedule(dto: SaveScheduleDto) {
    const draft = dto.draft as any;
    const effectiveFrom = new Date(dto.effectiveFrom);

    let existingPair: any = null;
    if (draft.pairId) {
      existingPair = await this.prisma.pair.findUnique({
        where: { id: draft.pairId },
        include: {
          student: { include: { parent: true } },
          tutor: { include: { user: true } },
          sessions: true,
          subjects: true,
        },
      });
      if (!existingPair) throw ApiException.notFound('Jadwal tidak ditemukan');
    }

    const offer = draft.offerId
      ? await this.prisma.tutorOffer.findUnique({
          where: { id: draft.offerId },
          include: {
            registration: { include: { student: true, subjects: true } },
            subjects: true,
          },
        })
      : null;
    const registrationId = draft.registrationId ?? offer?.registrationId;
    const registration = registrationId
      ? await this.prisma.registration.findUnique({
          where: { id: registrationId },
          include: { subjects: true },
        })
      : null;
    if (!existingPair && !registration && !offer) {
      throw ApiException.badRequest('Data jadwal tidak lengkap');
    }

    const sessionType = existingPair
      ? {
          id: existingPair.sessionTypeId,
          name: existingPair.sessionTypeName,
          durationMinutes: existingPair.durationMinutes,
          pricePerSession: existingPair.pricePerSession,
          tutorHonorPerSession: existingPair.tutorHonorPerSession,
        }
      : registration
        ? {
            id: registration.sessionTypeId,
            name: registration.sessionTypeName,
            durationMinutes: registration.durationMinutes,
            pricePerSession: registration.pricePerSession,
            tutorHonorPerSession: registration.tutorHonorPerSession,
          }
        : {
            id: offer!.sessionTypeId,
            name: offer!.sessionTypeName,
            durationMinutes: offer!.durationMinutes,
            pricePerSession: offer!.pricePerSession,
            tutorHonorPerSession: offer!.tutorHonorPerSession,
          };
    const level =
      existingPair?.student.level ??
      registration?.level ??
      offer?.registration.student?.level ??
      'SMP';
    const requestedSubjectIds = [
      ...new Set(dto.sessions.map((session) => session.subjectId)),
    ];
    const subjectRows = await this.master.resolveSubjects(
      requestedSubjectIds,
      level,
    );
    const subjectById = new Map(subjectRows.map((row) => [row.id, row]));
    const sessions = dto.sessions.map((session) => {
      const subject = subjectById.get(session.subjectId)!;
      return {
        subjectId: subject.id,
        subject: subject.name,
        day: session.day,
        start: session.start,
        end: addMinutesToTime(session.start, sessionType.durationMinutes),
      };
    });
    const conflict = await this.findScheduleConflict(draft, sessions);
    if (conflict) {
      throw ApiException.conflict(
        'schedule_conflict',
        'Jadwal bentrok.',
        { conflict },
      );
    }

    const pairSubjectRows = (
      (registration?.subjects ?? offer?.subjects ?? existingPair?.subjects ?? []) as any[]
    ).map((row) => ({
      subjectId: row.subjectId,
      subjectName: row.subjectName,
    }));

    let pair: any;
    if (existingPair) {
      pair = await this.prisma.pair.update({
        where: { id: existingPair.id },
        data: { effectiveFrom },
        include: {
          student: { include: { parent: true } },
          tutor: { include: { user: true } },
          sessions: true,
          subjects: true,
        },
      });
      await this.prisma.pairSession.deleteMany({ where: { pairId: pair.id } });
      await this.prisma.pairSession.createMany({
        data: sessions.map((session) => ({
          pairId: pair.id,
          subjectId: session.subjectId,
          subject: session.subject,
          day: session.day,
          dayOfWeek: dayIndex(session.day),
          startTime: session.start,
          endTime: session.end,
        })),
      });
      await this.prisma.pairSubject.deleteMany({ where: { pairId: pair.id } });
      if (pairSubjectRows.length) {
        await this.prisma.pairSubject.createMany({
          data: pairSubjectRows.map((row) => ({ pairId: pair.id, ...row })),
        });
      }
    } else {
      const studentId =
        registration?.studentId ??
        offer?.registration.studentId ??
        (registration
          ? (
              await this.prisma.student.create({
                data: {
                  parentId: registration.parentId,
                  name: registration.studentName,
                  grade: registration.grade,
                  level: registration.level,
                  school: registration.school,
                  address: registration.address,
                  district: registration.district,
                  city: registration.city,
                  lat: registration.lat,
                  lng: registration.lng,
                },
              })
            ).id
          : null);
      if (!studentId || !draft.tutor?.id) {
        throw ApiException.badRequest('Data jadwal tidak lengkap');
      }
      if (registration?.subjects?.length) {
        await this.prisma.studentSubject.deleteMany({
          where: { studentId },
        });
        await this.prisma.studentSubject.createMany({
          data: registration.subjects.map((row: any) => ({
            studentId,
            subjectId: row.subjectId,
          })),
        });
      }
      pair = await this.prisma.pair.create({
        data: {
          studentId,
          tutorId: draft.tutor.id,
          offerId: draft.offerId ?? null,
          registrationId: registrationId ?? null,
          sessionTypeId: sessionType.id,
          sessionTypeName: sessionType.name,
          durationMinutes: sessionType.durationMinutes,
          pricePerSession: sessionType.pricePerSession,
          tutorHonorPerSession: sessionType.tutorHonorPerSession,
          effectiveFrom,
          sessions: {
            create: sessions.map((session) => ({
              subjectId: session.subjectId,
              subject: session.subject,
              day: session.day,
              dayOfWeek: dayIndex(session.day),
              startTime: session.start,
              endTime: session.end,
            })),
          },
        },
        include: {
          student: { include: { parent: true } },
          tutor: { include: { user: true } },
          sessions: true,
          subjects: true,
        },
      });
      if (pairSubjectRows.length) {
        await this.prisma.pairSubject.createMany({
          data: pairSubjectRows.map((row) => ({ pairId: pair.id, ...row })),
        });
      }
    }
    await this.syncLessons(pair.id);
    // BUG-27: `pair` dari update/create masih membawa `sessions` lama. Muat
    // ulang setelah sesi rutin dibuat agar notifikasi menyebut hari/jam baru.
    const saved = await this.prisma.pair.findUnique({
      where: { id: pair.id },
      include: {
        student: { include: { parent: true } },
        tutor: { include: { user: true } },
        sessions: true,
        subjects: true,
      },
    });
    if (!saved) throw ApiException.notFound('Jadwal tidak ditemukan');
    const isEdit = Boolean(draft.pairId);
    const dayLabel = saved.sessions
      .map((session) => session.day)
      .join(' & ');
    await this.notifications.create(saved.student.parentId, {
      kind: 'jadwal',
      title: isEdit ? 'Jadwal les diubah' : 'Jadwal les ditetapkan',
      body: `${saved.student.name} · ${dayLabel}`,
      to: '/wali/jadwal',
    });
    await this.notifications.create(saved.tutor.userId, {
      kind: 'pengingat',
      title: isEdit ? 'Jadwal les diubah' : 'Jadwal les baru',
      body: `${saved.student.name} · ${dayLabel}`,
      to: '/tutor/jadwal',
    });
    return serializePair(saved);
  }

  // =====================================================================
  // Usulan jadwal (temuan #45)
  // =====================================================================

  // =====================================================================
  // Konsultasi calon wali (temuan #44)
  // =====================================================================

  async createConsultation(dto: {
    parentName: string;
    whatsapp: string;
    email?: string;
    studentLevel?: string;
    subjectIds?: string[];
    district?: string;
    message?: string;
  }) {
    const consultation = await this.prisma.consultation.create({
      data: {
        parentName: dto.parentName.trim(),
        whatsapp: dto.whatsapp.trim(),
        email: dto.email?.trim().toLowerCase() || null,
        studentLevel: dto.studentLevel?.trim() || null,
        district: dto.district?.trim() || null,
        message: dto.message?.trim() || null,
      },
    });
    const subjectRows = dto.subjectIds?.length
      ? await this.master.resolveSubjects(dto.subjectIds)
      : [];
    if (subjectRows.length) {
      await this.prisma.consultationSubject.createMany({
        data: subjectRows.map((subject) => ({
          consultationId: consultation.id,
          subjectId: subject.id,
          subjectName: subject.name,
        })),
      });
    }
    await this.notifications.notifyRole('pengelola', {
      // Laporan #44 memakai jenis `pendaftaran` yang sudah ada di frontend.
      kind: 'pendaftaran',
      title: 'Konsultasi baru dari landing page',
      body: `${consultation.parentName} · ${consultation.whatsapp}`,
      to: `/pengelola/konsultasi/${consultation.id}`,
    });
    return { id: consultation.id };
  }

  async consultations(status?: string) {
    const rows = await this.prisma.consultation.findMany({
      where: status ? { status } : undefined,
      include: { student: true, subjects: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(serializeConsultation);
  }

  async updateConsultation(
    id: string,
    dto: { status?: string; note?: string },
  ) {
    const row = await this.prisma.consultation.findUnique({ where: { id } });
    if (!row) throw ApiException.notFound('Konsultasi tidak ditemukan');
    const updated = await this.prisma.consultation.update({
      where: { id },
      data: {
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.note !== undefined ? { note: dto.note.trim() || null } : {}),
      },
      include: { student: true, subjects: true },
    });
    return serializeConsultation(updated);
  }

  /**
   * Buat akun wali + siswa dari satu permintaan konsultasi. Bila email belum
   * diisi, pengelola wajib melengkapinya lebih dulu lewat PATCH.
   */
  async createAccountFromConsultation(userId: string, id: string) {
    const row = await this.prisma.consultation.findUnique({ where: { id } });
    if (!row) throw ApiException.notFound('Konsultasi tidak ditemukan');
    if (row.accountId) {
      throw ApiException.conflict(
        'already_processed',
        'Akun untuk konsultasi ini sudah dibuat.',
        { accountId: row.accountId },
      );
    }
    if (!row.email) {
      throw ApiException.unprocessable(
        'Email konsultasi belum diisi. Lengkapi email sebelum membuat akun.',
        [{ field: 'email', message: 'Email wajib diisi untuk membuat akun' }],
      );
    }
    const email = row.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw ApiException.conflict(
        'duplicate_field',
        'Email sudah dipakai akun lain.',
        { field: 'email' },
      );
    }
    const username = await this.uniqueUsername(
      row.parentName || email.split('@')[0],
    );
    const name = row.parentName.trim();
    const user = await this.prisma.user.create({
      data: {
        role: 'wali',
        name,
        email,
        username,
        whatsapp: row.whatsapp,
        passwordHash: await bcrypt.hash(this.credentials.generatePassword(), 10),
        mustChangePassword: true,
      },
    });
    const updated = await this.prisma.consultation.update({
      where: { id },
      data: { accountId: user.id, status: 'jadi_akun' },
      include: { student: true, subjects: true },
    });
    const credentialDelivery = await this.credentials.issue(user);
    return {
      ...serializeConsultation(updated),
      account: { id: user.id, username: user.username, email: user.email },
      credentialDelivery,
    };
  }

  async proposeSchedule(id: string, dto: ProposeScheduleDto) {
    const registration = await this.prisma.registration.findUnique({
      where: { id },
      include: { pair: true },
    });
    if (!registration) throw ApiException.notFound('Pendaftaran tidak ditemukan');
    // BUG-24: usulan jadwal hanya untuk pendaftaran terverifikasi dan tidak
    // boleh dikirim selama masih ada penawaran tutor yang berjalan.
    if (registration.status !== 'terverifikasi') {
      throw ApiException.conflict(
        'already_processed',
        'Pendaftaran belum terverifikasi.',
      );
    }
    await this.assertNoActiveOffer(id);
    if (registration.pair) {
      throw ApiException.conflict(
        'already_processed',
        'Pendaftaran sudah dipasangkan dengan tutor.',
      );
    }
    if (registration.proposalStatus === 'menunggu') {
      throw ApiException.conflict(
        'proposal_pending',
        'Masih ada usulan jadwal yang menunggu jawaban wali.',
      );
    }
    const days = dto.days.map((day) => day.trim()).filter(Boolean);
    if (!days.length) {
      throw ApiException.unprocessable('Hari usulan wajib dipilih', [
        { field: 'days', message: 'Pilih minimal satu hari' },
      ]);
    }
    const unknown = days.filter((day) => !DAY_NAMES.includes(day as any));
    if (unknown.length) {
      throw ApiException.unprocessable('Hari usulan tidak dikenal', [
        { field: 'days', message: `Hari tidak dikenal: ${unknown.join(', ')}` },
      ]);
    }
    await this.prisma.registration.update({
      where: { id },
      data: {
        proposalDays: days,
        proposalStartTime: dto.startTime,
        proposalNote: dto.note?.trim() || null,
        proposalStatus: 'menunggu',
        proposalAt: new Date(),
        proposalDecisionAt: null,
        proposalDecisionNote: null,
      },
    });
    await this.notifications.create(registration.parentId, {
      kind: 'les',
      title: 'Usulan jadwal les baru',
      body: `${days.join(', ')}, ${dto.startTime}. Buka status pendaftaran untuk menerima atau menolak.`,
      to: `/wali/pendaftaran/status?id=${id}`,
    });
    const refreshed = await this.prisma.registration.findUnique({
      where: { id },
      include: this.registrationInclude,
    });
    return serializePengelolaRegistration(refreshed);
  }

  // =====================================================================
  // Berhenti / cuti les (temuan #49)
  // =====================================================================

  async stopRequests(status?: string) {
    const rows = await this.prisma.stopRequest.findMany({
      where: status ? { status } : undefined,
      include: {
        student: true,
        tutor: { include: { user: true } },
        parent: true,
        pair: { include: { sessions: true } },
      },
      orderBy: [{ status: 'asc' }, { submittedAt: 'desc' }],
    });
    return rows.map(serializeStopRequestRow);
  }

  /** TL-3: detail satu pengajuan berhenti/cuti untuk layar Tinjau. */
  async stopRequest(id: string) {
    const row = await this.prisma.stopRequest.findUnique({
      where: { id },
      include: {
        student: true,
        tutor: { include: { user: true } },
        parent: true,
        pair: { include: { sessions: true } },
      },
    });
    if (!row) throw ApiException.notFound('Pengajuan tidak ditemukan');
    return {
      ...serializeStopRequestRow(row),
      ...(row.note ? { note: row.note } : {}),
      routines: (row.pair?.sessions ?? []).map((session: any) => ({
        id: session.id,
        subject: session.subject,
        weekday: session.dayOfWeek,
        startTime: session.startTime,
        durationMinutes:
          timeToMinutes(session.endTime) - timeToMinutes(session.startTime),
      })),
    };
  }

  async decideStopRequest(userId: string, id: string, dto: StopDecisionDto) {
    const request = await this.prisma.stopRequest.findUnique({
      where: { id },
      include: {
        student: true,
        tutor: { include: { user: true } },
        parent: true,
        pair: true,
      },
    });
    if (!request) throw ApiException.notFound('Pengajuan tidak ditemukan');
    if (request.status !== 'menunggu') {
      throw ApiException.conflict(
        'already_processed',
        'Pengajuan sudah diputuskan.',
      );
    }
    const approved = dto.decision === 'setujui';
    const updated = await this.prisma.stopRequest.update({
      where: { id },
      data: {
        status: approved ? 'disetujui' : 'ditolak',
        decidedAt: new Date(),
        decidedById: userId,
        note: dto.note?.trim() || null,
      },
      include: { student: true, tutor: { include: { user: true } } },
    });

    if (approved) {
      if (request.type === 'berhenti') {
        // BUG-07: jangan tutup pasangan sebelum tanggal efektif. Simpan
        // `endsAt`; job harian menutup pasangan saat tanggalnya tiba, sehingga
        // sesi/tagihan/pengingat sebelum tanggal berhenti tetap berjalan.
        const effective = startOfDay(request.effectiveFrom);
        const today = startOfDay(new Date());
        await this.prisma.pair.update({
          where: { id: request.pairId },
          data:
            effective <= today
              ? { status: 'selesai', endsAt: effective }
              : { endsAt: effective },
        });
        await this.prisma.lessonSession.updateMany({
          where: {
            pairId: request.pairId,
            start: { gte: request.effectiveFrom },
            status: 'terjadwal',
          },
          data: { status: 'dibatalkan' },
        });
      } else if (request.until) {
        await this.prisma.lessonSession.updateMany({
          where: {
            pairId: request.pairId,
            // BUG-16: `until` disimpan pukul 00.00, jadi pakai batas awal hari
            // berikutnya agar sesi pada hari terakhir cuti ikut dibatalkan.
            start: {
              gte: request.effectiveFrom,
              lt: addDays(startOfDay(request.until), 1),
            },
            status: 'terjadwal',
          },
          data: { status: 'dibatalkan' },
        });
      }
      await this.notifications.create(request.tutor.userId, {
        kind: 'jadwal',
        title:
          request.type === 'berhenti'
            ? 'Les dihentikan oleh wali'
            : 'Les cuti sementara',
        body: `${request.student.name} · mulai ${stopDateLabel(request.effectiveFrom)}`,
        to: '/tutor/jadwal',
      });
    }

    await this.notifications.create(request.parentId, {
      kind: 'jadwal',
      title: approved
        ? 'Pengajuan berhenti/cuti disetujui'
        : 'Pengajuan berhenti/cuti ditolak',
      body: `${request.student.name}${dto.note ? ` · ${dto.note.trim()}` : ''}`,
      to: `/wali/jadwal/berhenti/${request.id}`,
    });
    return serializeStopRequestRow(updated);
  }

  async changeReview(id: string) {
    const request = await this.prisma.scheduleChangeRequest.findUnique({
      where: { id },
      include: {
        tutor: { include: { user: true } },
        student: { include: { parent: true } },
        pair: {
          include: {
            sessions: true,
            subjects: true,
            student: { include: { parent: true } },
            tutor: { include: { user: true } },
          },
        },
      },
    });
    if (!request) throw ApiException.notFound('Pengajuan tidak ditemukan');
    return await this.buildChangeReview(request);
  }

  async decideChange(id: string, dto: ChangeDecisionDto) {
    const request = await this.prisma.scheduleChangeRequest.findUnique({
      where: { id },
      include: {
        tutor: { include: { user: true } },
        student: { include: { parent: true } },
        pair: {
          include: {
            sessions: true,
            subjects: true,
            student: { include: { parent: true } },
            tutor: { include: { user: true } },
          },
        },
      },
    });
    if (!request) throw ApiException.notFound('Pengajuan tidak ditemukan');
    if (request.status !== 'ditinjau_pengelola') {
      throw ApiException.conflict(
        'already_processed',
        'Pengajuan sudah diputuskan',
      );
    }
    const review = await this.buildChangeReview(request);
    if (dto.approved && review.conflict) {
      throw ApiException.conflict(
        'schedule_conflict',
        'Jadwal bentrok.',
        { conflict: review.conflict },
      );
    }
    const status = dto.approved ? 'disetujui' : 'ditolak';
    const updated = await this.prisma.scheduleChangeRequest.update({
      where: { id },
      data: { status, decidedAt: new Date() },
      include: {
        tutor: { include: { user: true } },
        student: { include: { parent: true } },
      },
    });
    if (dto.approved) {
      const endTime = addMinutesToTime(
        request.toStartTime,
        request.durationMinutes,
      );
      if (request.scope === 'seterusnya') {
        const routine =
          (request.routineId
            ? await this.prisma.pairSession.findUnique({
                where: { id: request.routineId },
              })
            : null) ??
          (await this.prisma.pairSession.findFirst({
            where: {
              pairId: request.pairId,
              dayOfWeek: request.fromWeekday,
              startTime: request.fromStartTime,
            },
          }));
        if (routine) {
          await this.prisma.pairSession.update({
            where: { id: routine.id },
            data: {
              day: dayName(request.toWeekday),
              dayOfWeek: request.toWeekday,
              startTime: request.toStartTime,
              endTime,
            },
          });
        }
        await this.syncLessons(request.pairId, request.effectiveDate);
      } else {
        // BUG-17: untuk perubahan "sekali", hari tujuan dihitung dari minggu
        // `effectiveDate` memakai `toWeekday` (sebelumnya hari diabaikan).
        const base = startOfDay(request.effectiveDate);
        const diff = (request.toWeekday - base.getDay() + 7) % 7;
        const targetDate = addDays(base, diff);
        const target = dateAtTime(targetDate, request.toStartTime);
        const targetEnd = dateAtTime(targetDate, endTime);
        // Pindahkan sesi asal pada tanggal efektif, bukan menimpa sesi rutin
        // yang kebetulan sudah ada di hari tujuan.
        const source = await this.prisma.lessonSession.findFirst({
          where: {
            pairId: request.pairId,
            start: {
              gte: startOfDay(request.effectiveDate),
              lt: addDays(startOfDay(request.effectiveDate), 1),
            },
            status: { not: 'dibatalkan' },
          },
          orderBy: { start: 'asc' },
        });
        if (source) {
          await this.prisma.lessonSession.update({
            where: { id: source.id },
            data: { start: target, end: targetEnd },
          });
        } else {
          const pairSnapshot = await this.prisma.pair.findUnique({
            where: { id: request.pairId },
          });
          await this.prisma.lessonSession.create({
            data: {
              pairId: request.pairId,
              subjectId: request.subjectId,
              subject: request.subject,
              sessionTypeId: pairSnapshot?.sessionTypeId ?? '',
              sessionTypeName: pairSnapshot?.sessionTypeName ?? '',
              durationMinutes:
                pairSnapshot?.durationMinutes ?? request.durationMinutes,
              pricePerSession: pairSnapshot?.pricePerSession ?? 0,
              tutorHonorPerSession: pairSnapshot?.tutorHonorPerSession ?? 0,
              start: target,
              end: targetEnd,
            },
          });
        }
      }
    }
    await this.notifications.create(updated.student.parentId, {
      kind: 'jadwal',
      title: dto.approved
        ? 'Pengajuan perubahan jadwal disetujui'
        : 'Pengajuan perubahan jadwal ditolak',
      body: `${updated.student.name} · ${dayName(updated.toWeekday)} ${updated.toStartTime}`,
      to: '/wali/jadwal',
    });
    return serializeChangeRequestForReview(updated);
  }

  async attendanceOverview(month?: string) {
    const now = new Date();
    const active = month ? parseMonth(month) : monthStart(now);
    const lessons = await this.prisma.lessonSession.findMany({
      where: { start: { gte: active, lte: monthEnd(active) } },
      include: {
        // Temuan #27: pengelola perlu membuka dokumentasi saat meninjau.
        attendance: { include: { attachment: true } },
        pair: {
          include: {
            tutor: { include: { user: true } },
            student: { include: { parent: true } },
          },
        },
      },
      orderBy: { start: 'asc' },
    });
    const started = lessons.filter((lesson) => lesson.start <= now);
    const final = started.filter((lesson) => lesson.attendance?.finalizedAt);
    const ready = started.filter(
      (lesson) =>
        lesson.attendance?.validation === 'sudah_divalidasi' &&
        !lesson.attendance.finalizedAt,
    );
    const waiting = started.filter(
      (lesson) => lesson.attendance?.validation === 'belum_divalidasi',
    );
    const objections = started.filter(
      (lesson) => lesson.attendance?.validation === 'keberatan',
    );
    const notCollected = started.filter((lesson) => !lesson.attendance);
    const byTutor = new Map<string, number>();
    ready.forEach((lesson) =>
      byTutor.set(
        lesson.pair.tutor.user.name,
        (byTutor.get(lesson.pair.tutor.user.name) ?? 0) + 1,
      ),
    );
    return {
      months: await this.attendanceMonths(),
      month: active,
      total: started.length,
      final: final.length,
      ready: ready.length,
      waiting: waiting.length,
      disputed: objections.length,
      notCollected: notCollected.length,
      objections: objections.map(serializeTutorSession),
      readyByTutor: [...byTutor]
        .map(([tutor, count]) => ({ tutor, count }))
        .sort((a, b) => b.count - a.count),
    };
  }

  async finalizeAttendance(month?: string) {
    const now = new Date();
    const active = month ? parseMonth(month) : monthStart(now);
    const lessons = await this.prisma.lessonSession.findMany({
      where: { start: { gte: active, lte: monthEnd(active) } },
      include: { attendance: true },
    });
    const ids = lessons
      .filter(
        (lesson) =>
          lesson.attendance &&
          lesson.attendance.validation === 'sudah_divalidasi' &&
          !lesson.attendance.finalizedAt,
      )
      .map((lesson) => lesson.attendance!.id);
    if (ids.length) {
      await this.prisma.attendanceRecord.updateMany({
        where: { id: { in: ids } },
        data: { finalizedAt: now },
      });
      const admins = await this.prisma.user.findMany({
        where: { role: 'pengelola', isActive: true },
        select: { id: true, name: true, email: true, whatsapp: true },
      });
      if (admins.length) {
        await this.notifications.logEvent({
          kind: 'rekap-honor',
          channel: 'aplikasi',
          recipients: admins.map((admin) => ({
            name: admin.name,
            role: 'pengelola' as const,
            contact: admin.email ?? admin.whatsapp ?? '',
            accountId: admin.id,
          })),
          message: `${ids.length} presensi difinalkan. Rekap honor ${active.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })} siap dihitung di PINTARA.`,
        });
      }
      // TL-10: rekap honor yang sudah ada ikut diperbarui agar jumlah sesinya
      // tidak tertinggal dari `sessionList` setelah presensi difinalkan.
      const recap = await this.prisma.honorRecap.findUnique({
        where: { month: monthKey(active) },
        select: { id: true },
      });
      if (recap) {
        try {
          await this.calculateHonor(monthKey(active));
        } catch (error) {
          this.logger.warn(
            `Hitung ulang honor ${monthKey(active)} gagal: ${(error as Error).message}`,
          );
        }
      }
    }
    return ids.length;
  }

  // =====================================================================
  // Koreksi presensi (temuan #46)
  // =====================================================================

  async corrections(status?: string) {
    const rows = await this.prisma.attendanceCorrection.findMany({
      where: status ? { status } : undefined,
      include: this.correctionInclude,
      orderBy: [{ status: 'asc' }, { submittedAt: 'desc' }],
    });
    return rows.map(serializeCorrection);
  }

  /** TL-4: detail satu pengajuan koreksi presensi untuk layar Tinjau. */
  async correction(id: string) {
    const row = await this.prisma.attendanceCorrection.findUnique({
      where: { id },
      include: this.correctionInclude,
    });
    if (!row) throw ApiException.notFound('Pengajuan tidak ditemukan');
    return serializeCorrection(row);
  }

  async decideCorrection(
    userId: string,
    id: string,
    dto: { decision: 'setujui' | 'tolak'; note?: string },
  ) {
    const correction = await this.prisma.attendanceCorrection.findUnique({
      where: { id },
      include: {
        session: { include: { attendance: true, pair: { include: { student: true } } } },
      },
    });
    if (!correction) throw ApiException.notFound('Pengajuan tidak ditemukan');
    if (correction.status !== 'menunggu') {
      throw ApiException.conflict(
        'already_processed',
        'Pengajuan koreksi sudah diputuskan.',
      );
    }
    const record = correction.session.attendance;
    if (!record) throw ApiException.notFound('Presensi tidak ditemukan');
    if (record.finalizedAt) {
      throw ApiException.conflict(
        'already_finalized',
        'Presensi sudah final.',
      );
    }
    const approved = dto.decision === 'setujui';
    const changes = (correction.changes ?? {}) as Record<string, any>;

    if (approved) {
      await this.prisma.attendanceRecord.update({
        where: { id: record.id },
        data: {
          ...applyCorrection(changes),
          // Temuan #46: data berubah, jadi wali harus memvalidasi ulang.
          validation: 'belum_divalidasi',
          validatedAt: null,
          objectionAt: null,
          objectionReason: null,
          objectionCorrected: null,
          objectionNote: null,
          correctionId: correction.id,
        },
      });
    }
    const updated = await this.prisma.attendanceCorrection.update({
      where: { id },
      data: {
        status: approved ? 'disetujui' : 'ditolak',
        decidedAt: new Date(),
        decidedById: userId,
        note: dto.note?.trim() || null,
      },
      include: {
        session: {
          include: {
            attendance: true,
            pair: {
              include: {
                student: true,
                tutor: { include: { user: true } },
              },
            },
          },
        },
      },
    });

    const tutorUserId = updated.session.pair.tutor?.userId;
    if (tutorUserId) {
      await this.notifications.create(tutorUserId, {
        kind: 'presensi',
        title: approved
          ? 'Koreksi presensi disetujui'
          : 'Koreksi presensi ditolak',
        body: `${updated.session.subject} · ${updated.reason}`,
        to: `/tutor/presensi/status/${updated.sessionId}`,
      });
    }
    if (approved) {
      const parentId = updated.session.pair.student.parentId;
      if (parentId) {
        await this.notifications.create(parentId, {
          kind: 'validasi',
          title: 'Presensi diperbarui, perlu validasi ulang',
          body: `${updated.session.subject} · ${updated.session.pair.student.name}`,
          to: `/wali/absensi/${updated.sessionId}`,
        });
      }
    }
    return serializeCorrection(updated);
  }

  async objection(userId: string, sessionId: string) {
    const session = await this.prisma.lessonSession.findUnique({
      where: { id: sessionId },
      include: {
        attendance: { include: { correction: true, attachment: true } },
        pair: {
          include: {
            tutor: { include: { user: true } },
            student: { include: { parent: true } },
          },
        },
      },
    });
    if (!session) throw ApiException.notFound('Sesi tidak ditemukan');
    // Temuan #32a: endpoint keberatan hanya untuk sesi yang benar-benar
    // pernah diajukan keberatan.
    if (!session.attendance || session.attendance.validation !== 'keberatan') {
      throw ApiException.notFound('Sesi ini tidak memiliki keberatan');
    }
    return serializeTutorSession(session);
  }

  async reviewObjection(
    userId: string,
    sessionId: string,
    dto: ObjectionReviewDto,
  ) {
    const session = await this.prisma.lessonSession.findUnique({
      where: { id: sessionId },
      include: {
        attendance: { include: { attachment: true } },
        pair: {
          include: {
            tutor: { include: { user: true } },
            student: { include: { parent: true } },
          },
        },
      },
    });
    if (!session) throw ApiException.notFound('Sesi tidak ditemukan');
    if (!session.attendance || session.attendance.validation !== 'keberatan') {
      // Temuan #32b: kode tetap `already_filled` (bukan `already_reviewed`)
      // karena frontend memakainya untuk menampilkan "Keberatan sudah ditinjau".
      throw ApiException.conflict(
        'already_filled',
        'Keberatan sudah ditinjau',
      );
    }
    const record = await this.prisma.attendanceRecord.update({
      where: { id: session.attendance.id },
      include: { attachment: true },
      data: {
        validation: 'sudah_divalidasi',
        validatedAt: new Date(),
        objectionCorrected: dto.corrected,
        objectionNote: dto.note?.trim() || null,
        ...(dto.corrected
          ? {
              actualStart: dto.actualStart ?? session.attendance.actualStart,
              actualEnd: dto.actualEnd ?? session.attendance.actualEnd,
            }
          : {}),
      },
    });
    await this.notifications.create(session.pair.student.parentId, {
      kind: 'validasi',
      title: 'Keberatan presensi sudah ditinjau',
      body: dto.corrected
        ? `${session.subject} · waktu dikoreksi ${dto.actualStart}–${dto.actualEnd}`
        : `${session.subject} · data tutor dinyatakan sesuai`,
      to: '/wali/riwayat',
    });
    return serializeTutorSession({ ...session, attendance: record });
  }

  async honorRecap(month?: string) {
    const now = new Date();
    const active = month ? parseMonth(month) : monthStart(now);
    const recap = await this.prisma.honorRecap.findUnique({
      where: { month: monthKey(active) },
      include: {
        lines: {
          include: {
            tutor: { include: { user: true } },
            payments: { orderBy: { paidAt: 'asc' }, include: { proofFile: true } },
            // Temuan #50: status konfirmasi tutor tampil di Rincian Honor.
            confirmation: true,
          },
        },
      },
    });
    const months = await this.honorMonths();
    if (!recap) {
      const progress = await this.finalProgress(active);
      return {
        state: 'belum_dihitung',
        months,
        month: active,
        final: progress.final,
        total: progress.total,
        tutorsWithoutRate: [],
      };
    }
    const honors = recap.lines.map(serializeHonorLine);
    const paid = honors.filter((honor) => isPaid(honor));
    const unpaid = honors.filter((honor) => !isPaid(honor));
    return {
      state: 'dihitung',
      months,
      month: active,
      calculatedAt: recap.calculatedAt,
      total: honors.reduce((sum, honor) => sum + honor.total, 0),
      sessions: honors.reduce((sum, honor) => sum + honor.sessions, 0),
      paid: {
        amount: paid.reduce(
          (sum, honor) => sum + Math.min(honor.paidAmount, honor.total),
          0,
        ),
        tutors: paid.length,
      },
      unpaid: {
        amount: unpaid.reduce(
          (sum, honor) => sum + honor.total - honor.paidAmount,
          0,
        ),
        tutors: unpaid.length,
      },
      unpaidHonors: unpaid.sort((a, b) => b.total - a.total),
      paidHonors: paid.sort(
        (a, b) => (b.lastPaidAt?.getTime() ?? 0) - (a.lastPaidAt?.getTime() ?? 0),
      ),
      skipped: recap.skipped,
    };
  }

  async calculateHonor(month?: string) {
    const now = new Date();
    const active = month ? parseMonth(month) : monthStart(now);
    const finals = await this.finalLessons(active);
    const existing = await this.prisma.honorRecap.findUnique({
      where: { month: monthKey(active) },
      include: {
        lines: {
          include: {
            payments: { include: { proofFile: true } },
            confirmation: true,
          },
        },
      },
    });
    const oldLines = new Map(
      (existing?.lines ?? []).map((line) => [line.tutorId, line]),
    );
    const grouped = new Map<
      string,
      {
        tutorId: string;
        name: string;
        shortName: string;
        method: string;
        methodNote?: string | null;
        lines: Map<
          string,
          {
            subject: string;
            sessionType: string;
            sessions: number;
            rate: number;
            amount: number;
          }
        >;
      }
    >();
    for (const lesson of finals) {
      const tutor = lesson.pair.tutor;
      const entry = grouped.get(tutor.id) ?? {
        tutorId: tutor.id,
        name: displayName(tutor.user.name),
        shortName: tutor.shortName,
        method: tutor.honorMethod,
        methodNote: tutor.honorMethodNote,
        lines: new Map(),
      };
      const rate = lesson.tutorHonorPerSession ?? 0;
      const sessionType = lesson.sessionTypeName || 'Sesi';
      const key = `${lesson.subject}||${sessionType}||${rate}`;
      const line =
        entry.lines.get(key) ??
        {
          subject: lesson.subject,
          sessionType,
          sessions: 0,
          rate,
          amount: 0,
        };
      line.sessions += 1;
      line.amount += rate;
      entry.lines.set(key, line);
      grouped.set(tutor.id, entry);
    }
    const skipped: string[] = [];
    const honors = [...grouped.values()];
    const newTutorIds = new Set(honors.map((honor) => honor.tutorId));
    // BUG-22: baris yang sudah dikonfirmasi/dibayar tidak boleh hilang hanya
    // karena tutor tersebut tidak lagi masuk rekap baru.
    const locked = (existing?.lines ?? []).filter(
      (line) =>
        !newTutorIds.has(line.tutorId) &&
        (line.payments.length > 0 || Boolean(line.confirmation)),
    );
    if (locked.length) {
      throw ApiException.conflict(
        'honor_locked',
        'Honor tutor berikut sudah dikonfirmasi atau dibayar, jadi rekap tidak bisa dihitung ulang.',
        {
          tutors: locked.map((line) => ({
            id: line.tutorId,
            name: line.name,
          })),
        },
      );
    }
    const totals = new Map(
      honors.map((honor) => [
        honor.tutorId,
        [...honor.lines.values()].reduce(
          (sum, line) => sum + line.amount,
          0,
        ),
      ]),
    );
    const confirmationReset: string[] = [];
    await this.prisma.$transaction(async (tx) => {
      const recap = await tx.honorRecap.upsert({
        where: { month: monthKey(active) },
        create: { month: monthKey(active), calculatedAt: now, skipped },
        update: { calculatedAt: now, skipped },
      });
      const staleIds = (existing?.lines ?? [])
        .filter((line) => !newTutorIds.has(line.tutorId))
        .map((line) => line.id);
      if (staleIds.length) {
        await tx.honorLine.deleteMany({ where: { id: { in: staleIds } } });
      }
      for (const honor of honors) {
        const lines = [...honor.lines.values()].map((line) => ({
          subject: line.subject,
          sessionType: line.sessionType,
          sessions: line.sessions,
          rate: line.rate,
          amount: line.amount,
        }));
        const data = {
          name: honor.name,
          shortName: honor.shortName,
          subjectLines: lines,
          sessions: lines.reduce((sum, line) => sum + line.sessions, 0),
          total: totals.get(honor.tutorId) ?? 0,
          method: honor.method,
          methodNote: honor.methodNote,
        };
        const old = oldLines.get(honor.tutorId);
        if (old) {
          await tx.honorLine.update({ where: { id: old.id }, data });
          // Total berubah setelah tutor konfirmasi -> konfirmasi lama tidak
          // lagi mewakili angka baru, kosongkan secara sengaja.
          if (old.confirmation && old.total !== data.total) {
            await tx.honorConfirmation.delete({
              where: { honorLineId: old.id },
            });
            confirmationReset.push(honor.tutorId);
          }
        } else {
          await tx.honorLine.create({
            data: { recapId: recap.id, tutorId: honor.tutorId, ...data },
          });
        }
      }
    });
    const changedTutorIds = honors
      .filter((honor) => {
        const old = oldLines.get(honor.tutorId);
        return !old || old.total !== (totals.get(honor.tutorId) ?? 0);
      })
      .map((honor) => honor.tutorId);
    const tutorUsers = await this.prisma.tutorProfile.findMany({
      where: { id: { in: changedTutorIds } },
      include: { user: true },
    });
    const resetSet = new Set(confirmationReset);
    await Promise.all(
      tutorUsers.map((tutor) =>
        this.notifications.create(tutor.userId, {
          kind: 'rekap',
          title: resetSet.has(tutor.id)
            ? 'Rekap honor diperbarui'
            : `Rekap honor ${active.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })} siap`,
          body: resetSet.has(tutor.id)
            ? `Total honor berubah menjadi Rp${(totals.get(tutor.id) ?? 0).toLocaleString('id-ID')}. Mohon konfirmasi ulang.`
            : `Rp${(totals.get(tutor.id) ?? 0).toLocaleString('id-ID')} · lihat rincian di PINTARA`,
          to: '/tutor/riwayat',
        }),
      ),
    );
    return {
      tutors: honors.length,
      total: honors.reduce(
        (sum, honor) => sum + (totals.get(honor.tutorId) ?? 0),
        0,
      ),
    };
  }

  async honorDetail(monthParam: string, tutorId: string) {
    const active = parseMonth(monthParam);
    const line = await this.prisma.honorLine.findFirst({
      where: { tutorId, recap: { month: monthKey(active) } },
      include: {
        tutor: { include: { user: true } },
        payments: { orderBy: { paidAt: 'asc' }, include: { proofFile: true } },
        confirmation: true,
        recap: true,
      },
    });
    if (!line) throw ApiException.notFound('Rincian honor tidak ditemukan');
    const sessions = await this.prisma.lessonSession.findMany({
      where: {
        pair: { tutorId },
        start: { gte: active, lte: monthEnd(active) },
        attendance: { finalizedAt: { not: null } },
      },
      include: {
        attendance: true,
        pair: {
          include: {
            student: { include: { parent: true } },
            tutor: { include: { user: true } },
          },
        },
      },
      orderBy: { start: 'asc' },
    });
    return {
      ...serializeHonorLine(line),
      month: line.recap.month,
      status: honorStatus(line),
      sessionList: sessions.map(serializeTutorSession),
    };
  }

  async recordHonorPayment(
    userId: string,
    monthParam: string,
    tutorId: string,
    dto: PayHonorDto,
    file?: Express.Multer.File,
  ) {
    const active = parseMonth(monthParam);
    const line = await this.prisma.honorLine.findFirst({
      where: { tutorId, recap: { month: monthKey(active) } },
    });
    if (!line) throw ApiException.notFound('Rincian honor tidak ditemukan');
    // Temuan #34: frontend masih mengirim `amount` kumulatif (sudah dibayar +
    // pembayaran baru), jadi yang disimpan sebagai baris baru adalah
    // selisihnya. Cicilan sebelumnya tetap tersimpan, dan frontend tidak perlu
    // berubah. Bila kelak FE mengirim nominal per pembayaran, nilainya sama
    // saat pembayaran pertama dan tetap benar untuk cicilan berikutnya hanya
    // bila FE mengirim kumulatif — lihat catatan di docs/API.md.
    const paid = await paidAmountOfLine(this.prisma, line.id);
    const remaining = Math.max(0, line.total - paid);
    const delta = dto.amount - paid;
    if (delta <= 0 || delta > remaining) {
      throw ApiException.badRequest('Nominal pembayaran tidak valid.');
    }
    const saved = file ? await this.storage.save(file, userId) : null;
    await this.prisma.honorPayment.create({
      data: {
        honorLineId: line.id,
        amount: delta,
        method: dto.method,
        paidAt: new Date(dto.paidAt),
        proofFileId: saved?.id ?? null,
        proofName: saved?.name,
        proofSize: saved?.size,
      },
    });
    return this.honorDetail(monthParam, tutorId);
  }

  // =====================================================================
  // Data Master · Tutor & Siswa
  // =====================================================================

  async tutors(filter: {
    query?: string;
    subject?: string;
    district?: string;
    city?: string;
    status?: string;
  }) {
    const rows = await this.prisma.tutorProfile.findMany({
      include: { user: true, subjects: { include: { subject: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const q = filter.query?.trim().toLowerCase();
    const filtered = rows.filter((tutor) => {
      const name = tutor.user?.name ?? '';
      const subjectFilter = filter.subject?.trim().toLowerCase();
      const matchesSubject =
        !subjectFilter ||
        (tutor.subjects ?? []).some(
          (row: any) =>
            row.subjectId === filter.subject ||
            row.subject?.name?.toLowerCase() === subjectFilter,
        );
      return (
        (!q || name.toLowerCase().includes(q)) &&
        matchesSubject &&
        (!filter.district || tutor.district === filter.district) &&
        (!filter.city || tutor.city === filter.city) &&
        (!filter.status || accountStatus(tutor.isActive) === filter.status)
      );
    });
    filtered.sort(byActive);
    return filtered.map(serializeTutorRow);
  }

  async tutor(id: string) {
    const tutor = await this.prisma.tutorProfile.findUnique({
      where: { id },
      include: {
        user: true,
        subjects: { include: { subject: true } },
        pairs: {
          where: { status: 'aktif' },
          include: { sessions: true },
        },
      },
    });
    if (!tutor) throw ApiException.notFound('Tutor tidak ditemukan');
    return serializeTutor(tutor);
  }

  async createTutor(dto: TutorInputDto) {
    const name = normalizeKak(dto.name);
    const email = dto.email?.trim().toLowerCase() || null;
    if (email) await this.assertUniqueAccount(email, undefined);
    const username = await this.uniqueUsername(
      email ? email.split('@')[0] : name,
    );
    // Temuan #36: password acak sementara, dikirim setelah akun tersimpan.
    const passwordHash = await bcrypt.hash(this.credentials.generatePassword(), 10);
    const location = await this.geocoding.resolve({
      lat: dto.lat,
      lng: dto.lng,
      address: dto.address,
    });
    const subjectIds = await this.master.validateSubjectIdsForTutor(
      dto.subjectIds ?? [],
    );
    const created = await this.prisma.tutorProfile.create({
      data: {
        shortName: shortNameOf(name),
        initials: initials(name),
        education: dto.education,
        levels: dto.levels,
        days: dto.days,
        availableFrom: dto.from,
        availableUntil: dto.until,
        address: location.address,
        district: location.district,
        city: location.city,
        lat: location.lat,
        lng: location.lng,
        user: {
          create: {
            name,
            username,
            email,
            whatsapp: dto.phone ?? null,
            passwordHash,
            role: 'tutor',
          },
        },
      },
      include: { user: true },
    });
    if (subjectIds.length) {
      await this.prisma.tutorProfileSubject.createMany({
        data: subjectIds.map((subjectId) => ({
          tutorProfileId: created.id,
          subjectId,
        })),
      });
    }
    const tutor = await this.prisma.tutorProfile.findUnique({
      where: { id: created.id },
      include: {
        user: true,
        subjects: { include: { subject: true } },
        pairs: { where: { status: 'aktif' }, include: { sessions: true } },
      },
    });
    if (!tutor) throw ApiException.notFound('Tutor tidak ditemukan');
    const serialized = serializeTutor(tutor);
    const credentialDelivery = await this.credentials.issue(tutor.user);
    return { ...serialized, credentialDelivery };
  }

  async updateTutor(id: string, dto: TutorInputDto) {
    const existing = await this.prisma.tutorProfile.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!existing) throw ApiException.notFound('Tutor tidak ditemukan');
    const name = normalizeKak(dto.name);
    const email = dto.email?.trim().toLowerCase() || null;
    if (email) await this.assertUniqueAccount(email, undefined, existing.userId);
    const location = await this.geocoding.resolve({
      lat: dto.lat,
      lng: dto.lng,
      address: dto.address,
    });
    const subjectIds = await this.master.validateSubjectIdsForTutor(
      dto.subjectIds ?? [],
    );
    await this.prisma.tutorProfile.update({
      where: { id },
      data: {
        shortName: shortNameOf(name),
        initials: initials(name),
        education: dto.education,
        levels: dto.levels,
        days: dto.days,
        availableFrom: dto.from,
        availableUntil: dto.until,
        address: location.address,
        district: location.district,
        city: location.city,
        lat: location.lat,
        lng: location.lng,
        user: {
          update: {
            name,
            ...(email !== null ? { email } : {}),
            whatsapp: dto.phone ?? null,
          },
        },
      },
    });
    await this.prisma.tutorProfileSubject.deleteMany({
      where: { tutorProfileId: id },
    });
    if (subjectIds.length) {
      await this.prisma.tutorProfileSubject.createMany({
        data: subjectIds.map((subjectId) => ({
          tutorProfileId: id,
          subjectId,
        })),
      });
    }
    const tutor = await this.prisma.tutorProfile.findUnique({
      where: { id },
      include: {
        user: true,
        subjects: { include: { subject: true } },
        pairs: { where: { status: 'aktif' }, include: { sessions: true } },
      },
    });
    if (!tutor) throw ApiException.notFound('Tutor tidak ditemukan');
    const serialized = serializeTutor(tutor);
    // BUG-02: mengubah data tutor tidak boleh menerbitkan kredensial baru;
    // reset password punya aksi sendiri (`resetAccountPassword`).
    return serialized;
  }

  /** ID user dari profil tutor (dipakai unggah foto, temuan #52). */
  async tutorUserId(id: string) {
    const tutor = await this.prisma.tutorProfile.findUnique({
      where: { id },
      select: { userId: true },
    });
    if (!tutor) throw ApiException.notFound('Tutor tidak ditemukan');
    return tutor.userId;
  }

  async setTutorStatus(id: string, status: 'aktif' | 'nonaktif') {
    const tutor = await this.prisma.tutorProfile.findUnique({
      where: { id },
    });
    if (!tutor) throw ApiException.notFound('Tutor tidak ditemukan');
    if (status === 'nonaktif') {
      const schedules = await this.prisma.pairSession.count({
        where: { pair: { tutorId: id, status: 'aktif' } },
      });
      if (schedules > 0) {
        throw ApiException.conflict(
          'active_schedule',
          `Masih ada ${schedules} jadwal les aktif.`,
          { schedules },
        );
      }
    }
    const active = status === 'aktif';
    await this.prisma.$transaction([
      this.prisma.tutorProfile.update({
        where: { id },
        data: { isActive: active },
      }),
      this.prisma.user.update({
        where: { id: tutor.userId },
        data: { isActive: active },
      }),
    ]);
    return this.tutor(id);
  }

  async students(filter: {
    query?: string;
    subject?: string;
    district?: string;
    city?: string;
    status?: string;
  }) {
    const rows = await this.prisma.student.findMany({
      include: {
        parent: true,
        subjects: { include: { subject: true } },
        pairs: {
          include: { tutor: { include: { user: true } } },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    const q = filter.query?.trim().toLowerCase();
    const filtered = rows.filter((student) => {
      const haystack = [student.name, student.parent?.name ?? '']
        .join(' ')
        .toLowerCase();
      const subjectFilter = filter.subject?.trim().toLowerCase();
      const matchesSubject =
        !subjectFilter ||
        (student.subjects ?? []).some(
          (row: any) =>
            row.subjectId === filter.subject ||
            row.subject?.name?.toLowerCase() === subjectFilter,
        );
      return (
        (!q || haystack.includes(q)) &&
        matchesSubject &&
        (!filter.district || student.district === filter.district) &&
        (!filter.city || student.city === filter.city) &&
        (!filter.status || accountStatus(student.isActive) === filter.status)
      );
    });
    filtered.sort(byActive);
    return filtered.map(serializeStudentRow);
  }

  async student(id: string) {
    const student = await this.prisma.student.findUnique({
      where: { id },
      include: {
        parent: { include: { _count: { select: { students: true } } } },
        subjects: { include: { subject: true } },
        // Temuan #36b: `lessons` hanya dari pasangan aktif. Sebelumnya pasangan
        // yang sudah selesai ikut terhitung sehingga frontend memakai
        // `lessons.length` dan salah memblokir penonaktifan siswa.
        pairs: {
          where: { status: 'aktif' },
          include: {
            sessions: true,
            tutor: { include: { user: true } },
          },
        },
      },
    });
    if (!student) throw ApiException.notFound('Siswa tidak ditemukan');
    return serializeStudent(student);
  }

  async setStudentStatus(id: string, status: 'aktif' | 'nonaktif') {
    const student = await this.prisma.student.findUnique({ where: { id } });
    if (!student) throw ApiException.notFound('Siswa tidak ditemukan');
    if (status === 'nonaktif') {
      const schedules = await this.prisma.pairSession.count({
        where: { pair: { studentId: id, status: 'aktif' } },
      });
      if (schedules > 0) {
        throw ApiException.conflict(
          'active_schedule',
          `Masih ada ${schedules} jadwal les aktif.`,
          { schedules },
        );
      }
    }
    const active = status === 'aktif';
    await this.prisma.student.update({
      where: { id },
      data: {
        isActive: active,
        endedAt: active ? null : new Date(),
      },
    });
    return this.student(id);
  }

  /** Perbarui lokasi murid: alamat teks dan/atau koordinat peta. */
  async setStudentLocation(id: string, dto: StudentLocationDto) {
    const student = await this.prisma.student.findUnique({ where: { id } });
    if (!student) throw ApiException.notFound('Siswa tidak ditemukan');
    const location = await this.geocoding.resolve({
      lat: dto.lat,
      lng: dto.lng,
      address: dto.address,
    });
    await this.prisma.student.update({
      where: { id },
      data: {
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
    return this.student(id);
  }

  // =====================================================================
  // Manajemen Akun
  // =====================================================================

  async accounts(filter: { role?: string; query?: string }) {
    const [users, students] = await Promise.all([
      this.prisma.user.findMany({ orderBy: { createdAt: 'asc' } }),
      this.prisma.student.findMany({ select: { id: true, parentId: true } }),
    ]);
    const byParent = new Map<string, string[]>();
    for (const student of students) {
      const list = byParent.get(student.parentId) ?? [];
      list.push(student.id);
      byParent.set(student.parentId, list);
    }
    const q = filter.query?.trim().toLowerCase();
    const match = (user: any) =>
      !q ||
      [user.name, user.email ?? '', user.username].some((value: string) =>
        value.toLowerCase().includes(q),
      );
    const counts: Record<string, number> = {
      wali: 0,
      tutor: 0,
      pengelola: 0,
    };
    for (const user of users) {
      if (match(user) && user.role in counts) counts[user.role] += 1;
    }
    const role = filter.role ?? 'wali';
    const items = users
      .filter((user) => user.role === role && match(user))
      .sort(byActive)
      .map((user) => serializeAccountRow(user, byParent.get(user.id) ?? []));
    return { counts, items };
  }

  async account(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw ApiException.notFound('Akun tidak ditemukan');
    const students =
      user.role === 'wali'
        ? await this.prisma.student.findMany({
            where: { parentId: id },
            orderBy: { name: 'asc' },
          })
        : [];
    return serializeAccountDetail(user, students);
  }

  async createAccount(dto: AccountInputDto) {
    const email = dto.email.trim().toLowerCase();
    const username = dto.username.trim().toLowerCase();
    await this.assertUniqueAccount(email, username);
    const passwordHash = await bcrypt.hash(this.credentials.generatePassword(), 10);
    const name = dto.name.trim();
    const location = await this.geocoding.resolve({
      lat: dto.lat,
      lng: dto.lng,
      address: dto.address,
    });
    const user = await this.prisma.user.create({
      data: {
        role: dto.role,
        name,
        email,
        username,
        whatsapp: dto.phone ?? null,
        address: location.address ?? null,
        district: location.district ?? null,
        city: location.city ?? null,
        lat: location.lat ?? null,
        lng: location.lng ?? null,
        passwordHash,
      },
    });
    if (dto.role === 'wali' && dto.studentIds?.length) {
      await this.prisma.student.updateMany({
        where: { id: { in: dto.studentIds } },
        data: { parentId: user.id },
      });
    }
    if (dto.role === 'tutor') {
      await this.prisma.tutorProfile.create({
        data: {
          userId: user.id,
          shortName: shortNameOf(name),
          initials: initials(name),
          levels: [],
          days: [],
          address: location.address ?? null,
          district: location.district ?? null,
          city: location.city ?? null,
          lat: location.lat ?? null,
          lng: location.lng ?? null,
        },
      });
    }
    const created = await this.account(user.id);
    const credentialDelivery = await this.credentials.issue(user);
    return { ...created, credentialDelivery };
  }

  async updateAccount(id: string, dto: AccountInputDto) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw ApiException.notFound('Akun tidak ditemukan');
    const email = dto.email.trim().toLowerCase();
    const username = dto.username.trim().toLowerCase();
    await this.assertUniqueAccount(email, username, id);
    const name = dto.name.trim();
    const touchesLocation =
      dto.address !== undefined ||
      dto.lat !== undefined ||
      dto.lng !== undefined;
    const location = touchesLocation
      ? await this.geocoding.resolve({
          lat: dto.lat,
          lng: dto.lng,
          address: dto.address,
        })
      : {};
    await this.prisma.user.update({
      where: { id },
      data: {
        // BUG-25: peran tidak boleh diganti lewat ubah akun; perubahan peran
        // meninggalkan profil tutor/pasangan les yang tidak konsisten.
        name,
        email,
        username,
        whatsapp: dto.phone ?? null,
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
    if (dto.role === 'wali' && dto.studentIds?.length) {
      await this.prisma.student.updateMany({
        where: { id: { in: dto.studentIds } },
        data: { parentId: id },
      });
    }
    if (user.role === 'tutor' || dto.role === 'tutor') {
      await this.prisma.tutorProfile.updateMany({
        where: { userId: id },
        data: {
          shortName: shortNameOf(name),
          initials: initials(name),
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
    }
    return this.account(id);
  }

  async resetAccountPassword(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw ApiException.notFound('Akun tidak ditemukan');
    // Temuan #36: password acak baru, wajib diganti, dan benar-benar dikirim.
    // Password sementara tidak pernah dikembalikan API.
    const credentialDelivery = await this.credentials.issue(user, 'direset');
    return { email: user.email, credentialDelivery };
  }

  async setAccountStatus(id: string, status: 'aktif' | 'nonaktif') {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw ApiException.notFound('Akun tidak ditemukan');
    if (status === 'nonaktif' && user.role === 'tutor') {
      const tutor = await this.prisma.tutorProfile.findUnique({
        where: { userId: id },
      });
      if (tutor) {
        const schedules = await this.prisma.pairSession.count({
          where: { pair: { tutorId: tutor.id, status: 'aktif' } },
        });
        if (schedules > 0) {
          throw ApiException.conflict(
            'active_schedule',
            `Masih ada ${schedules} jadwal les aktif.`,
            { schedules },
          );
        }
      }
    }
    const active = status === 'aktif';
    await this.prisma.user.update({
      where: { id },
      data: { isActive: active },
    });
    if (user.role === 'tutor') {
      await this.prisma.tutorProfile.updateMany({
        where: { userId: id },
        data: { isActive: active },
      });
    }
    return this.account(id);
  }

  async linkStudents(id: string, dto: LinkStudentsDto) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw ApiException.notFound('Akun tidak ditemukan');
    if (user.role !== 'wali') {
      throw ApiException.unprocessable(
        'Hanya akun wali yang dapat ditautkan ke siswa',
      );
    }
    if (dto.siswaIds.length) {
      await this.prisma.student.updateMany({
        where: { id: { in: dto.siswaIds } },
        data: { parentId: id },
      });
    }
    return this.account(id);
  }

  async linkableStudents() {
    const rows = await this.prisma.student.findMany({
      where: { isActive: true },
      include: { parent: { select: { id: true, name: true } } },
      orderBy: { name: 'asc' },
    });
    return rows.map(linkedStudent);
  }

  // =====================================================================
  // Rekap & Riwayat Les
  // =====================================================================

  async lessonRecap(filter: {
    month?: string;
    tutorId?: string;
    studentId?: string;
  }) {
    const now = new Date();
    const current = monthStart(now);
    const active = filter.month ? parseMonth(filter.month) : current;
    const pairFilter: any = {};
    if (filter.tutorId) pairFilter.tutorId = filter.tutorId;
    if (filter.studentId) pairFilter.studentId = filter.studentId;
    const where: any = {
      start: { gte: active, lte: monthEnd(active) },
      status: { not: 'dibatalkan' },
    };
    if (Object.keys(pairFilter).length) where.pair = pairFilter;

    const lessons = await this.prisma.lessonSession.findMany({
      where,
      include: {
        attendance: true,
        pair: {
          include: {
            tutor: { include: { user: true } },
            student: true,
          },
        },
      },
      orderBy: { start: 'desc' },
    });

    const sessions = lessons
      .filter((lesson) => lesson.start <= now)
      .map((lesson) => {
        const record = lesson.attendance;
        const status = record
          ? record.held === false
            ? 'tidak_terlaksana'
            : record.validation
          : 'belum_dikumpulkan';
        const topic =
          record && record.held !== false && record.topic ? record.topic : null;
        return {
          id: lesson.id,
          date: lesson.start,
          subject: lesson.subject,
          topic,
          tutorId: lesson.pair.tutorId,
          tutorName: lesson.pair.tutor.user.name,
          studentId: lesson.pair.studentId,
          studentName: lesson.pair.student.name,
          status,
        };
      });

    const held = sessions.filter((s) => s.status !== 'tidak_terlaksana');
    const missed = sessions.filter((s) => s.status === 'tidak_terlaksana');
    const tutorGroups = new Map<string, typeof sessions>();
    const studentGroups = new Map<string, typeof sessions>();
    for (const session of sessions) {
      tutorGroups.set(session.tutorId, [
        ...(tutorGroups.get(session.tutorId) ?? []),
        session,
      ]);
      studentGroups.set(session.studentId, [
        ...(studentGroups.get(session.studentId) ?? []),
        session,
      ]);
    }
    const [tutors, students] = await Promise.all([
      this.prisma.tutorProfile.findMany({
        where: { isActive: true },
        include: { user: true },
      }),
      this.prisma.student.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    return {
      months: [
        current,
        new Date(current.getFullYear(), current.getMonth() - 1, 1),
      ],
      month: active,
      tutorOptions: tutors
        .map((tutor) => ({ id: tutor.id, name: tutor.user.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      studentOptions: students.map((student) => ({
        id: student.id,
        name: student.name,
      })),
      held: held.length,
      missed: missed.length,
      pairs: new Set(
        sessions.map((s) => `${s.tutorId}|${s.studentId}`),
      ).size,
      byTutor: [...tutorGroups.values()]
        .map((list) => ({
          id: list[0].tutorId,
          name: list[0].tutorName,
          sessions: list.filter((s) => s.status !== 'tidak_terlaksana').length,
          missed: list.filter((s) => s.status === 'tidak_terlaksana').length,
          students: new Set(list.map((s) => s.studentId)).size,
        }))
        .sort(
          (a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name),
        ),
      byStudent: [...studentGroups.values()]
        .map((list) => ({
          id: list[0].studentId,
          name: list[0].studentName,
          sessions: list.filter((s) => s.status !== 'tidak_terlaksana').length,
          missed: list.filter((s) => s.status === 'tidak_terlaksana').length,
          tutors: [...new Set(list.map((s) => s.tutorName))],
        }))
        .sort(
          (a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name),
        ),
      sessions: sessions.sort(
        (a, b) =>
          b.date.getTime() - a.date.getTime() ||
          a.studentName.localeCompare(b.studentName),
      ),
    };
  }

  // =====================================================================
  // Laporan Keuangan
  // =====================================================================

  async financeSummary(month?: string) {
    const now = new Date();
    const current = monthStart(now);
    const active = month ? parseMonth(month) : current;
    const months = financeMonths(current);
    const bills = await this.prisma.bill.findMany({
      where: { period: { gte: active, lte: monthEnd(active) } },
      include: {
        items: true,
        payments: true,
        student: { include: { parent: true } },
      },
    });
    if (!bills.length) {
      return { state: 'kosong', months, month: active };
    }
    const statuses = bills.map((bill) => billStatus(bill));
    const allPayments = bills.flatMap((bill) => bill.payments);
    const successful = allPayments.filter(
      (payment) => payment.status === 'berhasil',
    );
    const billsTotal = bills.reduce((sum, bill) => sum + billTotal(bill), 0);
    const recap = await this.prisma.honorRecap.findUnique({
      where: { month: monthKey(active) },
      include: { lines: { include: { payments: { include: { proofFile: true } } } } },
    });

    let honor: {
      total: number;
      sessions: number;
      tutors: number;
      calculated: boolean;
    };
    let honorPaid: { amount: number; tutors: number };
    if (recap) {
      const lines = recap.lines;
      honor = {
        total: lines.reduce((sum, line) => sum + line.total, 0),
        sessions: lines.reduce((sum, line) => sum + line.sessions, 0),
        tutors: lines.length,
        calculated: true,
      };
      honorPaid = {
        amount: lines.reduce(
          (sum, line) => sum + Math.min(paidAmountOf(line), line.total),
          0,
        ),
        tutors: lines.filter((line) => paidAmountOf(line) >= line.total).length,
      };
    } else {
      const finals = await this.finalLessons(active);
      const grouped = new Map<
        string,
        { total: number; sessions: number }
      >();
      for (const lesson of finals) {
        const tutor = lesson.pair.tutor;
        const entry = grouped.get(tutor.id) ?? { total: 0, sessions: 0 };
        entry.sessions += 1;
        entry.total += lesson.tutorHonorPerSession ?? 0;
        grouped.set(tutor.id, entry);
      }
      const entries = [...grouped.values()];
      honor = {
        total: entries.reduce((sum, entry) => sum + entry.total, 0),
        sessions: entries.reduce((sum, entry) => sum + entry.sessions, 0),
        tutors: entries.length,
        calculated: false,
      };
      honorPaid = { amount: 0, tutors: 0 };
    }

    return {
      state: 'ada',
      months,
      month: active,
      bills: {
        total: billsTotal,
        count: bills.length,
        lunas: statuses.filter((status) => status === 'lunas').length,
        sebagian: statuses.filter((status) => status === 'sebagian').length,
        belum: statuses.filter((status) => status === 'belum_bayar').length,
      },
      payments: {
        received: successful.reduce(
          (sum, payment) => sum + payment.amount,
          0,
        ),
        transactions: successful.length,
        failed: allPayments.filter((payment) => payment.status !== 'berhasil')
          .length,
      },
      honor,
      honorPaid,
      institutionShare: billsTotal - honor.total,
    };
  }

  async studentBills(month?: string) {
    const now = new Date();
    const current = monthStart(now);
    const active = month ? parseMonth(month) : current;
    // Temuan #42: kapan periode ini terakhir diterbitkan, agar layar Laporan
    // Keuangan bisa menampilkan "Diterbitkan <tanggal>" / tombol terbitkan.
    const generated = await this.prisma.bill.aggregate({
      where: { period: active },
      _max: { createdAt: true },
    });
    const bills = await this.prisma.bill.findMany({
      where: { period: { gte: active, lte: monthEnd(active) } },
      include: { items: true, payments: true, student: true },
    });
    const rows = bills.map((bill) => {
      const total = billTotal(bill);
      const paid = billPaid(bill);
      return {
        id: bill.id,
        studentName: bill.student.name,
        sessions: bill.items.reduce((sum, item) => sum + item.sessions, 0),
        dueDate: bill.dueDate,
        total,
        remaining: Math.max(total - paid, 0),
        status: billStatus(bill),
      };
    });
    const total = rows.reduce((sum, row) => sum + row.total, 0);
    const remaining = rows.reduce((sum, row) => sum + row.remaining, 0);
    const byRemaining = (a: any, b: any) => b.remaining - a.remaining;
    return {
      months: financeMonths(current),
      month: active,
      generatedAt: generated._max.createdAt ?? null,
      total,
      paid: total - remaining,
      remaining,
      unpaid: rows
        .filter((row) => row.status === 'belum_bayar')
        .sort(byRemaining),
      partial: rows.filter((row) => row.status === 'sebagian').sort(byRemaining),
      paidOff: rows
        .filter((row) => row.status === 'lunas')
        .sort((a, b) => a.studentName.localeCompare(b.studentName)),
    };
  }

  // ---------- Penerbitan tagihan (temuan #42) ----------

  issueBills(month?: string) {
    return this.billing.issue(month);
  }

  async studentBill(id: string) {
    const bill = await this.prisma.bill.findUnique({
      where: { id },
      include: {
        items: true,
        payments: true,
        student: { include: { parent: true } },
      },
    });
    if (!bill) throw ApiException.notFound('Tagihan tidak ditemukan');
    return serializeStudentBill(bill);
  }

  async recordManualPayment(
    userId: string,
    id: string,
    dto: ManualPaymentDto,
    file?: Express.Multer.File,
  ) {
    const bill = await this.prisma.bill.findUnique({
      where: { id },
      include: {
        items: true,
        payments: true,
        student: { include: { parent: true } },
      },
    });
    if (!bill) throw ApiException.notFound('Tagihan tidak ditemukan');
    const total = billTotal(bill);
    const paid = billPaid(bill);
    const remaining = Math.max(total - paid, 0);
    // Temuan #35: kode error disamakan dengan endpoint bayar wali (400).
    if (dto.amount <= 0 || dto.amount > remaining) {
      throw ApiException.badRequest('Nominal pembayaran tidak valid.', {
        remaining,
      });
    }
    // Temuan #35: bukti bisa berupa file multipart `proof` (disimpan lewat
    // storage) atau rujukan `proofFileId` hasil `POST /files`. Bentuk JSON lama
    // `proof: { name, size }` tetap diterima agar frontend lama tidak rusak.
    const savedFile = file ? await this.storage.save(file, userId) : null;
    const linkedFile =
      !savedFile && dto.proofFileId
        ? await this.prisma.file.findUnique({ where: { id: dto.proofFileId } })
        : null;
    const proof = savedFile
      ? { name: savedFile.name, size: savedFile.size, url: savedFile.url }
      : linkedFile
        ? {
            name: linkedFile.originalName,
            size: linkedFile.size,
            url: linkedFile.url,
          }
        : dto.proof
          ? { ...dto.proof }
          : null;
    // Temuan #54: pembayaran manual juga mendapat nomor `TRX-…` agar layar
    // Detail Pembayaran wali tidak menampilkan cuid.
    const paidAt = new Date(dto.paidAt);
    const ymd = `${paidAt.getFullYear()}${String(paidAt.getMonth() + 1).padStart(2, '0')}${String(paidAt.getDate()).padStart(2, '0')}`;
    await withSequentialNumber(
      `TRX-${ymd}-`,
      4,
      (prefix) =>
        this.prisma.paymentTransaction
          .findFirst({
            where: { externalId: { startsWith: prefix } },
            orderBy: { externalId: 'desc' },
            select: { externalId: true },
          })
          .then((row) => (row?.externalId ? { number: row.externalId } : null)),
      (externalId) =>
        this.prisma.paymentTransaction.create({
          data: {
            billId: id,
            billPeriod: bill.period,
            amount: dto.amount,
            method: dto.method,
            status: 'berhasil',
            paidAt,
            externalId,
            source: 'pengelola',
            ...(proof ? { manual: { proof } } : {}),
          },
        }),
    );
    const newPaid = paid + dto.amount;
    const status =
      newPaid >= total ? 'lunas' : newPaid > 0 ? 'sebagian' : 'belum_bayar';
    await this.prisma.bill.update({
      where: { id },
      data: { paid: newPaid, status },
    });
    await this.notifications.create(bill.student.parentId, {
      kind: 'pembayaran',
      title: 'Pembayaran tagihan diterima',
      body: `Rp${dto.amount.toLocaleString('id-ID')} · ${bill.number}`,
      to: '/wali/tagihan',
    });
    return this.studentBill(id);
  }

  async generateReport(userId: string, dto: ReportDto) {
    const active = parseMonth(dto.month);
    const file = await this.reports.generate(active, dto.type, dto.format);
    const saved = await this.storage.saveBuffer(
      file.buffer,
      file.name,
      file.mime,
      userId,
    );
    return { name: saved.name, size: saved.size, url: saved.url };
  }

  // =====================================================================
  // Pengaturan Notifikasi
  // =====================================================================

  async notificationSettings() {
    const rows = await this.prisma.notificationSetting.findMany({
      orderBy: { sortOrder: 'asc' },
    });
    return rows.map(serializeNotificationSetting);
  }

  async notificationSetting(id: string) {
    const row = await this.prisma.notificationSetting.findUnique({
      where: { id },
    });
    if (!row) throw ApiException.notFound('Pengaturan tidak ditemukan');
    return serializeNotificationSetting(row);
  }

  async saveNotificationSetting(id: string, dto: SettingInputDto) {
    const row = await this.prisma.notificationSetting.findUnique({
      where: { id },
    });
    if (!row) throw ApiException.notFound('Pengaturan tidak ditemukan');
    if (dto.template !== undefined) {
      const used = [...dto.template.matchAll(/\{([^{}]*)\}/g)].map((match) =>
        match[1].trim(),
      );
      const unknown = [
        ...new Set(used.filter((name) => !row.variables.includes(name))),
      ];
      if (unknown.length) {
        throw ApiException.unprocessable(
          `Variabel ${unknown.map((name) => `{${name}}`).join(', ')} tidak dikenal.`,
          { variables: unknown },
        );
      }
    }
    const updated = await this.prisma.notificationSetting.update({
      where: { id },
      data: {
        ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
        ...(dto.channel !== undefined ? { channel: dto.channel } : {}),
        ...(dto.timing !== undefined
          ? { timing: dto.timing as unknown as Prisma.InputJsonValue }
          : {}),
        ...(dto.template !== undefined ? { template: dto.template } : {}),
      },
    });
    return serializeNotificationSetting(updated);
  }

  // =====================================================================
  // Riwayat Notifikasi
  // =====================================================================

  async notificationLogs(filter: {
    status?: string;
    kind?: string;
    period?: string;
  }) {
    const rows = await this.prisma.notificationLog.findMany({
      orderBy: { sentAt: 'desc' },
    });
    const now = new Date();
    const period = filter.period ?? 'bulan-ini';
    const list = rows
      .filter(
        (log) =>
          inPeriod(log.resentAt ?? log.sentAt, period, now) &&
          (!filter.kind || log.kind === filter.kind),
      )
      .sort(
        (a, b) =>
          (b.resentAt ?? b.sentAt).getTime() -
          (a.resentAt ?? a.sentAt).getTime(),
      );
    return {
      failed:
        filter.status === 'terkirim'
          ? []
          : list
              .filter((log) => log.status === 'gagal')
              .map(serializeNotificationLog),
      sent:
        filter.status === 'gagal'
          ? []
          : list
              .filter((log) => log.status === 'terkirim')
              .map(serializeNotificationLog),
    };
  }

  async notificationLog(id: string) {
    const row = await this.prisma.notificationLog.findUnique({
      where: { id },
    });
    if (!row) throw ApiException.notFound('Log notifikasi tidak ditemukan');
    return serializeNotificationLog(row);
  }

  async resendNotification(id: string) {
    const row = await this.prisma.notificationLog.findUnique({
      where: { id },
    });
    if (!row) throw ApiException.notFound('Log notifikasi tidak ditemukan');
    const now = new Date();
    if (row.permanent) {
      await this.prisma.notificationLog.update({
        where: { id },
        data: { attempts: row.attempts + 1, lastAttemptAt: now },
      });
      throw ApiException.conflict(
        'resend_failed',
        `Kirim ulang gagal: ${row.reason ?? 'kontak tidak valid'}.`,
        { reason: row.reason ?? 'kontak tidak valid', permanent: true },
      );
    }
    // BUG-03: kirim ulang kredensial tidak boleh memutar pesan lama (password
    // bisa sudah diganti). Terbitkan password sementara baru.
    if (row.kind === 'kredensial-akun') {
      const resent = await this.resendCredentialLog(row, now);
      if (resent) return resent;
    }
    // Temuan #39: kirim ulang benar-benar memanggil penyedia; status diambil
    // dari hasilnya, bukan diasumsikan berhasil.
    const result = await this.notifications.deliverLog(row);
    const updated = await this.prisma.notificationLog.update({
      where: { id },
      data: {
        attempts: row.attempts + 1,
        lastAttemptAt: now,
        status: result.status,
        simulated: result.simulated,
        reason: result.status === 'gagal' ? (result.reason ?? null) : null,
        reasonShort:
          result.status === 'gagal' ? (result.reasonShort ?? null) : null,
        permanent: result.permanent ?? row.permanent,
        resentAt: now,
      },
    });
    if (result.status === 'gagal') {
      throw ApiException.conflict(
        'resend_failed',
        `Kirim ulang gagal: ${result.reason ?? 'penyedia menolak pesan'}.`,
        { reason: result.reason ?? 'Penyedia menolak pesan', permanent: Boolean(updated.permanent) },
      );
    }
    return serializeNotificationLog(updated);
  }

  async resendAllNotifications(dto: ResendAllDto) {
    const now = new Date();
    const rows = await this.prisma.notificationLog.findMany({
      where: { status: 'gagal', ...(dto.jenis ? { kind: dto.jenis } : {}) },
    });
    const targets = dto.periode
      ? rows.filter((log) => inPeriod(log.resentAt ?? log.sentAt, dto.periode!, now))
      : rows;
    const sent: string[] = [];
    let stillFailed = 0;
    for (const log of targets) {
      if (log.permanent) {
        await this.prisma.notificationLog.update({
          where: { id: log.id },
          data: { attempts: log.attempts + 1, lastAttemptAt: now },
        });
        stillFailed += 1;
        continue;
      }
      // Temuan #39: hasil per log mengikuti penyedia.
      const result =
        log.kind === 'kredensial-akun'
          ? await this.resendCredentialLog(log, now)
          : null;
      if (result) {
        if (result.status === 'gagal') stillFailed += 1;
        else
          sent.push(
            (Array.isArray(log.recipients) ? (log.recipients as any[]) : [])
              .map((recipient) => recipient.name)
              .join(', '),
          );
        continue;
      }
      const delivered = await this.notifications.deliverLog(log);
      await this.prisma.notificationLog.update({
        where: { id: log.id },
        data: {
          attempts: log.attempts + 1,
          lastAttemptAt: now,
          status: delivered.status,
          simulated: delivered.simulated,
          reason: delivered.status === 'gagal' ? (delivered.reason ?? null) : null,
          reasonShort:
            delivered.status === 'gagal' ? (delivered.reasonShort ?? null) : null,
          permanent: delivered.permanent ?? log.permanent,
          resentAt: now,
        },
      });
      if (delivered.status === 'gagal') {
        stillFailed += 1;
        continue;
      }
      const recipients = Array.isArray(log.recipients)
        ? (log.recipients as any[])
        : [];
      sent.push(recipients.map((recipient) => recipient.name).join(', '));
    }
    return { sent, stillFailed };
  }

  // =====================================================================
  // Helper akun
  // =====================================================================

  /**
   * BUG-03: kirim ulang log kredensial dengan password sementara baru.
   * Baris log lama diperbarui (bukan dibuat baru) agar riwayat tetap satu.
   */
  private async resendCredentialLog(row: any, now: Date) {
    const recipients = Array.isArray(row.recipients)
      ? (row.recipients as any[])
      : [];
    const accountId = recipients.find((item) => item.accountId)?.accountId;
    if (!accountId) return null;
    const delivery = await this.credentials.resendCredential(accountId);
    if (!delivery) return null;
    // `issue()` mencatat log baru; hapus agar riwayat tidak terduplikasi dan
    // baris lama (yang dikirim ulang) yang diperbarui.
    if (delivery.logId && delivery.logId !== row.id) {
      await this.prisma.notificationLog.delete({ where: { id: delivery.logId } }).catch(() => undefined);
    }
    const updated = await this.prisma.notificationLog.update({
      where: { id: row.id },
      data: {
        attempts: row.attempts + 1,
        lastAttemptAt: now,
        status: delivery.status,
        simulated: delivery.simulated,
        reason: delivery.status === 'gagal' ? (delivery.reason ?? null) : null,
        reasonShort:
          delivery.status === 'gagal' ? (delivery.reason ?? null) : null,
        permanent: false,
        resentAt: now,
      },
    });
    return serializeNotificationLog(updated);
  }

  private async assertUniqueAccount(
    email?: string,
    username?: string,
    excludeId?: string,
  ) {
    if (email) {
      const found = await this.prisma.user.findUnique({ where: { email } });
      if (found && found.id !== excludeId) {
        throw ApiException.conflict(
          'duplicate_field',
          'Email sudah dipakai akun lain.',
          { field: 'email' },
        );
      }
    }
    if (username) {
      const found = await this.prisma.user.findUnique({
        where: { username },
      });
      if (found && found.id !== excludeId) {
        throw ApiException.conflict(
          'duplicate_field',
          'Username sudah dipakai akun lain.',
          { field: 'username' },
        );
      }
    }
  }

  private async uniqueUsername(base: string) {
    const slug =
      base
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '.')
        .replace(/^\.+|\.+$/g, '') || 'pengguna';
    let candidate = slug;
    let suffix = 1;
    while (
      await this.prisma.user.findUnique({ where: { username: candidate } })
    ) {
      candidate = `${slug}${suffix}`;
      suffix += 1;
    }
    return candidate;
  }

  listNotifications(userId: string) {
    return this.notifications.list(userId);
  }

  /** Temuan #37b: jalankan job pengingat sekarang (dipakai uji/operasional). */
  runReminders() {
    return this.reminders.run();
  }

  markRead(userId: string, id: string) {
    return this.notifications.markRead(userId, id);
  }

  markAllRead(userId: string) {
    return this.notifications.markAllRead(userId);
  }

  private async buildOfferDraft(registration: any) {
    const tutor = await this.prisma.tutorProfile.findUnique({
      where: { id: registration.matchedTutorId },
      include: { user: true },
    });
    if (!tutor) throw ApiException.notFound('Tutor tidak ditemukan');
    const distanceKm = resolveTutorDistance(tutor, registration);
    const requestedSlots = registration.days.map(
      (day: string) => `${day} ${registration.startTime}`,
    );
    const slots = await this.prisma.pairSession.findMany({
      where: {
        pair: { tutorId: tutor.id, status: 'aktif' },
        OR: registration.days.map((day: string) => ({
          dayOfWeek: dayIndex(day),
          startTime: registration.startTime,
        })),
      },
    });
    const takenSlot = slots.length ? requestedSlots[0] : null;
    const subjectRows = (registration.subjects ?? []).map((row: any) => ({
      id: row.subjectId,
      name: row.subjectName,
    }));
    return {
      registration: serializePengelolaRegistration(registration),
      registrationId: registration.id,
      student: {
        name: registration.studentName,
        grade: registration.grade,
        level: registration.level,
      },
      tutor: {
        id: tutor.id,
        name: tutor.user.name,
        shortName: tutor.shortName,
      },
      subjectRows,
      subjects: subjectRows.map((row: any) => row.name),
      sessionType: {
        id: registration.sessionTypeId,
        name: registration.sessionTypeName,
        durationMinutes: registration.durationMinutes,
        pricePerSession: registration.pricePerSession,
        tutorHonorPerSession: registration.tutorHonorPerSession,
      },
      schedule: formatRequestedSchedule(registration),
      location: formatShortAddress(registration.address).split(',')[0],
      distanceKm,
      takenSlot,
    };
  }

  private async findScheduleConflict(draft: any, sessions: any[]) {
    // BUG-26: cocokkan siswa berdasarkan ID, bukan nama. Draf baru mungkin
    // hanya membawa offer/pendaftaran, jadi ID-nya diturunkan di sini.
    const studentId =
      draft.studentId ??
      draft.student?.id ??
      (draft.pairId
        ? (
            await this.prisma.pair.findUnique({
              where: { id: draft.pairId },
              select: { studentId: true },
            })
          )?.studentId
        : null) ??
      (draft.registrationId
        ? (
            await this.prisma.registration.findUnique({
              where: { id: draft.registrationId },
              select: { studentId: true },
            })
          )?.studentId
        : null) ??
      (draft.offerId
        ? (
            await this.prisma.tutorOffer.findUnique({
              where: { id: draft.offerId },
              include: { registration: { select: { studentId: true } } },
            })
          )?.registration.studentId
        : null) ??
      null;
    for (let index = 0; index < sessions.length; index += 1) {
      const session = sessions[index];
      for (let prior = 0; prior < index; prior += 1) {
        if (overlaps(sessions[prior], session, BUFFER_MINUTES)) {
          return { index, with: 'sesi', other: sessions[prior] };
        }
      }
    }
    const others = await this.prisma.pair.findMany({
      where: {
        status: 'aktif',
        ...(draft.pairId ? { id: { not: draft.pairId } } : {}),
      },
      include: {
        sessions: true,
        student: true,
        tutor: { include: { user: true } },
      },
    });
    for (let index = 0; index < sessions.length; index += 1) {
      const session = sessions[index];
      for (const pair of others) {
        for (const existing of pair.sessions) {
          if (
            !overlaps(
              {
                start: existing.startTime,
                end: existing.endTime,
                ...{ day: existing.day },
              },
              session,
              BUFFER_MINUTES,
            )
          ) {
            continue;
          }
          if (pair.tutorId === draft.tutor?.id) {
            return {
              index,
              with: 'tutor',
              other: {
                subject: existing.subject,
                day: existing.day,
                start: existing.startTime,
                end: existing.endTime,
                studentName: pair.student.name,
              },
            };
          }
          if (studentId && pair.studentId === studentId) {
            return {
              index,
              with: 'siswa',
              other: {
                subject: existing.subject,
                day: existing.day,
                start: existing.startTime,
                end: existing.endTime,
                tutorName: pair.tutor.user.name,
              },
            };
          }
        }
      }
    }
    return null;
  }

  private async buildChangeReview(request: any) {
    const pair = request.pair;
    const fromSession = {
      subject: request.subject,
      day: dayName(request.fromWeekday),
      start: request.fromStartTime,
      end: addMinutesToTime(request.fromStartTime, request.durationMinutes),
    };
    const toSession = {
      subject: request.subject,
      day: dayName(request.toWeekday),
      start: request.toStartTime,
      end: addMinutesToTime(request.toStartTime, request.durationMinutes),
    };
    const remaining = (pair?.sessions ?? []).filter(
      (session: any) =>
        !(
          session.day === fromSession.day &&
          session.startTime === fromSession.start
        ),
    );
    // Temuan #22: pakai pemeriksaan yang sama dengan PUT /pengelola/jadwal
    // supaya bentrok dengan pasangan lain (tutor/siswa) ikut terdeteksi,
    // bukan hanya bentrok antarsesi di pasangan ini.
    const conflict = await this.findScheduleConflict(
      {
        pairId: pair?.id,
        tutor: pair?.tutorId ? { id: pair.tutorId } : undefined,
        studentId: pair?.studentId ?? request.studentId,
        student: pair?.student
          ? { name: pair.student.name }
          : { name: request.student?.name },
      },
      [...remaining.map(toSchedule), toSession],
    );
    if (conflict) {
      conflict.index = 0;
    }
    return {
      request: serializeChangeRequestForReview(request),
      pair: pair ? serializePair(pair) : undefined,
      fromSession,
      toSession,
      conflict,
    };
  }

  /**
   * BUG-16/BUG-17: buat ulang sesi masa depan dari rutin pasangan.
   *
   * - Hanya sesi `terjadwal` tanpa presensi yang dihapus; sesi `dibatalkan`
   *   (cuti/berhenti) tetap utuh.
   * - Tanggal yang sudah punya sesi `dibatalkan` tidak dibuatkan sesi baru.
   * - `fromDate` opsional membatasi pembuatan ulang mulai tanggal efektif
   *   (dipakai perubahan jadwal "seterusnya"), tanpa mengubah perilaku
   *   pembuatan pasangan baru.
   */
  private async syncLessons(pairId: string, fromDate?: Date) {
    const pair = await this.prisma.pair.findUnique({
      where: { id: pairId },
      include: { sessions: true },
    });
    if (!pair) return;
    const now = new Date();
    const base = fromDate ? startOfDay(fromDate) : startOfDay(now);
    const deleteFrom = base > now ? base : now;
    await this.prisma.lessonSession.deleteMany({
      where: {
        pairId,
        start: { gte: deleteFrom },
        attendance: null,
        status: 'terjadwal',
      },
    });
    const lower =
      pair.effectiveFrom > deleteFrom
        ? startOfDay(pair.effectiveFrom)
        : deleteFrom;
    // Tanggal yang sudah dibatalkan (cuti/berhenti) tidak dibuat ulang.
    const cancelled = await this.prisma.lessonSession.findMany({
      where: {
        pairId,
        start: { gte: lower },
        status: 'dibatalkan',
      },
      select: { start: true },
    });
    const blockedDays = new Set(
      cancelled.map((session) => startOfDay(session.start).getTime()),
    );
    const seenStarts = new Set<number>();
    const rows: any[] = [];
    for (const session of pair.sessions) {
      const first = nextDateForDay(session.dayOfWeek, addDays(lower, -1));
      for (let week = 0; week < 8; week += 1) {
        const date = addDays(first, week * 7);
        const start = dateAtTime(date, session.startTime);
        if (start <= now || start < pair.effectiveFrom) continue;
        if (fromDate && start < fromDate) continue;
        if (blockedDays.has(startOfDay(start).getTime())) continue;
        if (seenStarts.has(start.getTime())) continue;
        seenStarts.add(start.getTime());
        rows.push({
          pairId,
          subjectId: session.subjectId,
          subject: session.subject,
          sessionTypeId: pair.sessionTypeId,
          sessionTypeName: pair.sessionTypeName,
          durationMinutes: pair.durationMinutes,
          pricePerSession: pair.pricePerSession,
          tutorHonorPerSession: pair.tutorHonorPerSession,
          start,
          end: dateAtTime(date, session.endTime),
        });
      }
    }
    if (rows.length) {
      await this.prisma.lessonSession.createMany({ data: rows });
    }
  }

  private async finalLessons(month: Date) {
    return this.prisma.lessonSession.findMany({
      where: {
        start: { gte: month, lte: monthEnd(month) },
        attendance: { finalizedAt: { not: null } },
      },
      include: {
        attendance: true,
        pair: {
          include: {
            tutor: { include: { user: true } },
            student: { include: { parent: true } },
          },
        },
      },
    });
  }

  private async finalProgress(month: Date) {
    const lessons = await this.prisma.lessonSession.findMany({
      where: { start: { gte: month, lte: monthEnd(month) } },
      include: { attendance: true },
    });
    const started = lessons.filter((lesson) => lesson.start <= new Date());
    return {
      final: started.filter((lesson) => lesson.attendance?.finalizedAt).length,
      total: started.length,
    };
  }

  private async attendanceMonths() {
    const lessons = await this.prisma.lessonSession.findMany({
      select: { start: true },
    });
    return uniqueMonths(lessons.map((lesson) => lesson.start));
  }

  private async honorMonths() {
    const recaps = await this.prisma.honorRecap.findMany({
      select: { month: true },
    });
    const lessons = await this.prisma.lessonSession.findMany({
      select: { start: true },
    });
    const keys = new Set<string>([
      monthKey(new Date()),
      ...recaps.map((recap) => recap.month),
      ...lessons.map((lesson) => monthKey(lesson.start)),
    ]);
    return [...keys]
      .sort((a, b) => b.localeCompare(a))
      .map((key) => parseMonth(key));
  }
}

function resolveTutorDistance(tutor: any, registration: any): number {
  const overrides = (tutor.distanceOverrides ?? {}) as Record<string, number>;
  const override = overrides[registration.id];
  if (typeof override === 'number' && Number.isFinite(override)) {
    return override;
  }
  if (
    typeof registration.lat === 'number' &&
    typeof registration.lng === 'number' &&
    typeof tutor.lat === 'number' &&
    typeof tutor.lng === 'number'
  ) {
    return roundKm(
      haversineKm(
        { lat: registration.lat, lng: registration.lng },
        { lat: tutor.lat, lng: tutor.lng },
      ),
    );
  }
  return tutor.defaultDistanceKm ?? 0;
}

function roundKm(value: number): number {
  return Math.round(value * 10) / 10;
}

function evaluateTutor(
  tutor: any,
  registration: any,
  maxDistanceKm = DEFAULT_MAX_DISTANCE_KM,
) {
  const level = registration.level;
  const registrationSubjects = (registration.subjects ?? []) as any[];
  const subjects = registrationSubjects.map((row) => row.subjectName);
  const days = registration.days;
  const startTime = registration.startTime;
  const durationMinutes = registration.durationMinutes ?? 90;
  const teachesLevel = tutor.levels.includes(level);
  const tutorSubjectIds = new Set(
    (tutor.subjects ?? []).map((row: any) => row.subjectId ?? row.subject?.id),
  );
  const covered = teachesLevel
    ? registrationSubjects
        .filter((row) => tutorSubjectIds.has(row.subjectId))
        .map((row) => row.subjectName)
    : [];
  const missing = subjects.filter((subject: string) => !covered.includes(subject));
  const subjectCriterion =
    missing.length === 0
      ? { label: `${joinAnd(subjects)} ${level}`, met: true }
      : covered.length > 0
        ? {
            label: `${joinAnd(covered)} ${level} · belum mengajar ${joinAnd(missing)}`,
            met: false,
          }
        : { label: `Belum mengajar ${joinAnd(subjects)} ${level}`, met: false };
  const start = timeToMinutes(startTime);
  const fitsTime =
    start >= timeToMinutes(tutor.availableFrom) &&
    start + durationMinutes <= timeToMinutes(tutor.availableUntil);
  const availableDays = fitsTime
    ? days.filter((day: string) => tutor.days.includes(day))
    : [];
  // Temuan #19: hari yang tersedia tapi slotnya sudah terisi pasangan aktif
  // ditandai belum cocok, supaya pengelola tidak memilih tutor yang bentrok.
  const requested = {
    start: startTime,
    end: addMinutesToTime(startTime, durationMinutes),
  };
  const bookedDays = new Set<string>(
    (tutor.pairs ?? [])
      .flatMap((pair: any) => pair.sessions ?? [])
      .filter((session: any) =>
        overlaps(
          {
            day: session.day,
            start: session.startTime,
            end: session.endTime,
          },
          { ...requested, day: session.day },
          BUFFER_MINUTES,
        ),
      )
      .map((session: any) => session.day),
  );
  const openDays = availableDays.filter((day: string) => !bookedDays.has(day));
  const dayCriterion =
    openDays.length === days.length
      ? { label: `Tersedia ${joinAnd(days)}, ${startTime}`, met: true }
      : openDays.length > 0
        ? { label: `Hanya tersedia ${joinAnd(openDays)}`, met: false }
        : availableDays.length > 0
          ? { label: `${joinAnd(availableDays)} ${startTime} sudah terisi`, met: false }
          : { label: `Tidak tersedia ${joinAnd(days)}, ${startTime}`, met: false };
  const distance = resolveTutorDistance(tutor, registration);
  const near = distance <= maxDistanceKm;
  const distanceCriterion = near
    ? { label: `Jarak ${km(distance)} km dari alamat les`, met: true }
    : {
        label: `Jarak ${km(distance)} km · di atas batas ${km(maxDistanceKm)} km`,
        met: false,
      };
  const subjectRatio = subjects.length
    ? covered.length / subjects.length
    : 0;
  const dayRatio = days.length ? openDays.length / days.length : 0;
  const distancePoints = near ? 20 - distance * 2 : Math.max(0, 10 - distance);
  const ratingPoints = Math.max(0, (tutor.rating - 4.5) * 20);
  const score = Math.round(
    Math.min(
      100,
      subjectRatio * 40 + dayRatio * 30 + distancePoints + ratingPoints,
    ),
  );
  const criteria = [subjectCriterion, dayCriterion, distanceCriterion];
  return {
    tutorId: tutor.id,
    name: displayName(tutor.user.name),
    shortName: tutor.shortName,
    initials: tutor.initials || initials(tutor.user.name),
    avatarUrl: tutor.user?.avatarUrl ?? null,
    education: tutor.education ?? '',
    rating: tutor.rating,
    activeStudents: tutor.pairs.length,
    criteria,
    score,
    fullMatch: criteria.every((criterion) => criterion.met),
    hidden: subjectCriterion.label.startsWith('Belum mengajar'),
  };
}

function draftFromPair(pair: any) {
  const sessions = pair.sessions.map((session: any) => ({
    subjectId: session.subjectId,
    subject: session.subject,
    day: session.day,
    start: session.startTime,
    end: session.endTime,
  }));
  const next = sessions[0]
    ? nextDateForDay(dayIndex(sessions[0].day))
    : new Date();
  const pairSubjects = (pair.subjects ?? []) as any[];
  return {
    pairId: pair.id,
    offerId: pair.offerId ?? undefined,
    studentId: pair.studentId,
    student: {
      name: pair.student.name,
      grade: pair.student.grade,
      level: pair.student.level,
    },
    parentName: pair.student.parent?.name ?? '',
    tutor: {
      id: pair.tutorId,
      name: pair.tutor.user.name,
      shortName: pair.tutor.shortName,
    },
    subjectIds: pairSubjects.map((row) => row.subjectId),
    subjects: pairSubjects.map((row) => row.subjectName),
    sessionType: {
      id: pair.sessionTypeId,
      name: pair.sessionTypeName,
      durationMinutes: pair.durationMinutes,
      pricePerSession: pair.pricePerSession,
      tutorHonorPerSession: pair.tutorHonorPerSession,
    },
    sessions,
    effectiveFrom: pair.effectiveFrom < new Date() ? next : pair.effectiveFrom,
  };
}

function serializeHonorLine(line: any) {
  const payments = (line.payments ?? []).map(serializeHonorPayment);
  const paidAmount = payments.reduce(
    (sum, payment) => sum + payment.amount,
    0,
  );
  // `payment` tetap dikirim dengan bentuk lama (kumulatif) agar layar yang
  // sudah ada tidak perlu berubah; `payments` menyimpan seluruh riwayat.
  const last = payments[payments.length - 1];
  return {
    tutorId: line.tutorId,
    name: line.name,
    shortName: line.shortName,
    lines: Array.isArray(line.subjectLines) ? line.subjectLines : [],
    sessions: line.sessions,
    total: line.total,
    method: line.method,
    methodNote: line.methodNote ?? undefined,
    paidAmount,
    lastPaidAt: last?.paidAt,
    ...(last
      ? {
          payment: {
            amount: paidAmount,
            method: last.method,
            paidAt: last.paidAt,
            proof: last.proof,
            recordedAt: last.recordedAt,
          },
          payments,
        }
      : {}),
    // Temuan #50: konfirmasi tutor bahwa honor sudah diterima.
    confirmation: line.confirmation
      ? {
          received: Boolean(line.confirmation.received),
          ...(line.confirmation.note ? { note: line.confirmation.note } : {}),
          confirmedAt: line.confirmation.confirmedAt,
        }
      : null,
  };
}

function serializeHonorPayment(payment: any) {
  return {
    id: payment.id,
    amount: payment.amount,
    method: payment.method,
    paidAt: payment.paidAt,
    proof: {
      name: payment.proofName ?? '',
      size: payment.proofSize ?? 0,
      ...(payment.proofFile?.url ? { url: payment.proofFile.url } : {}),
    },
    recordedAt: payment.recordedAt,
  };
}

async function paidAmountOfLine(prisma: PrismaService, honorLineId: string) {
  const history = await prisma.honorPayment.findMany({
    where: { honorLineId },
    select: { amount: true },
  });
  return history.reduce((sum, payment) => sum + payment.amount, 0);
}

function paidAmountOf(line: any) {
  return (line.payments ?? []).reduce(
    (sum: number, payment: any) => sum + payment.amount,
    0,
  );
}

function honorStatus(line: any) {
  const paid = paidAmountOf(line);
  if (!paid) return 'belum_bayar';
  return paid >= line.total ? 'lunas' : 'sebagian';
}

function isPaid(honor: any) {
  return honor.paidAmount >= honor.total;
}

function toSchedule(session: any) {
  return {
    day: session.day,
    start: session.start ?? session.startTime,
    end: session.end ?? session.endTime,
  };
}

const stopDateLabel = (value: Date) =>
  value.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

function serializeStopRequestRow(request: any) {
  return {
    id: request.id,
    studentId: request.studentId,
    studentName: request.student?.name ?? '',
    tutorName: request.tutor?.user?.name ?? '',
    pairId: request.pairId,
    type: request.type,
    effectiveFrom: request.effectiveFrom,
    until: request.until ?? null,
    reason: request.reason,
    status: request.status,
    submittedAt: request.submittedAt,
    ...(request.decidedAt ? { decidedAt: request.decidedAt } : {}),
    ...(request.note ? { note: request.note } : {}),
  };
}

function applyCorrection(changes: Record<string, any>) {
  const data: Record<string, any> = {};
  if (changes.held !== undefined) data.held = Boolean(changes.held);
  if (changes.actualStart !== undefined) data.actualStart = changes.actualStart;
  if (changes.actualEnd !== undefined) data.actualEnd = changes.actualEnd;
  if (changes.studentPresent !== undefined) {
    data.studentPresent = Boolean(changes.studentPresent);
    data.studentAttendance = changes.studentPresent ? 'Hadir' : 'Tidak hadir';
  }
  if (changes.topic !== undefined) data.topic = changes.topic;
  if (changes.notes !== undefined) data.notes = changes.notes;
  if (changes.cancelReason !== undefined) {
    data.cancelReason = changes.cancelReason;
  }
  return data;
}

function serializeCorrection(row: any) {
  const session = row.session;
  const record = session?.attendance;
  return {
    id: row.id,
    sessionId: row.sessionId,
    tutorId: row.tutorId,
    tutorName: session?.pair?.tutor?.user?.name ?? '',
    studentName: session?.pair?.student?.name ?? '',
    subject: session?.subject ?? '',
    start: session?.start ?? null,
    changes: row.changes ?? {},
    reason: row.reason,
    status: row.status,
    submittedAt: row.submittedAt,
    ...(row.decidedAt ? { decidedAt: row.decidedAt } : {}),
    ...(row.note ? { note: row.note } : {}),
    current: record
      ? {
          held: record.held,
          actualStart: record.actualStart,
          actualEnd: record.actualEnd,
          studentPresent: record.studentPresent,
          topic: record.topic,
          notes: record.notes,
          cancelReason: record.cancelReason,
          validation: record.validation,
        }
      : null,
  };
}

function serializeConsultation(row: any) {
  return {
    id: row.id,
    parentName: row.parentName,
    whatsapp: row.whatsapp,
    email: row.email ?? '',
    studentLevel: row.studentLevel ?? '',
    subjectIds: (row.subjects ?? []).map((subject: any) => subject.subjectId),
    subjects: (row.subjects ?? []).map((subject: any) => subject.subjectName),
    district: row.district ?? '',
    message: row.message ?? '',
    status: row.status,
    ...(row.note ? { note: row.note } : {}),
    ...(row.accountId ? { accountId: row.accountId } : {}),
    ...(row.student ? { studentName: row.student.name } : {}),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function parseMonth(value: string) {
  if (/^\d{4}-\d{2}$/.test(value)) {
    const [year, month] = value.split('-').map(Number);
    return new Date(year, month - 1, 1);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw ApiException.unprocessable('Bulan tidak valid');
  }
  return monthStart(date);
}

function uniqueMonths(dates: Date[]) {
  const keys = new Set<number>([
    monthStart(new Date()).getTime(),
    ...dates.map((date) => monthStart(date).getTime()),
  ]);
  return [...keys].sort((a, b) => b - a).map((time) => new Date(time));
}

function displayName(name: string) {
  return /^kak\s/i.test(name) ? name : `Kak ${name}`;
}

function joinAnd(items: string[]) {
  return items.length <= 2
    ? items.join(' & ')
    : `${items.slice(0, -1).join(', ')} & ${items.at(-1)}`;
}

function km(value: number) {
  return value.toLocaleString('id-ID', { maximumFractionDigits: 1 });
}

function byActive(a: any, b: any) {
  if (a.isActive === b.isActive) return 0;
  return a.isActive ? -1 : 1;
}

function normalizeKak(name: string) {
  const trimmed = name.trim();
  return /^kak\s/i.test(trimmed) ? trimmed : `Kak ${trimmed}`;
}

function shortNameOf(name: string) {
  const cleaned = name.replace(/^kak\s+/i, '');
  const first = cleaned.split(/\s+/)[0] ?? cleaned;
  return `Kak ${first}`;
}

function financeMonths(current: Date) {
  return [
    new Date(current.getFullYear(), current.getMonth() + 1, 1),
    current,
    new Date(current.getFullYear(), current.getMonth() - 1, 1),
  ];
}

function serializeNotificationSetting(row: any) {
  return {
    id: row.id,
    group: row.group,
    title: row.title,
    screenTitle: row.screenTitle,
    recipient: row.recipient,
    trigger: row.trigger,
    activeNote: row.activeNote,
    enabled: row.enabled,
    channel: row.channel,
    timing: row.timing,
    template: row.template,
    variables: row.variables,
    sample: row.sample,
    previewNote: row.previewNote,
  };
}

function serializeNotificationLog(row: any) {
  return {
    id: row.id,
    kind: row.kind,
    channel: row.channel,
    recipients: row.recipients,
    sentAt: row.sentAt,
    status: row.status,
    // Temuan #39: FE menandai log "Simulasi" selama penyedia belum ada.
    simulated: Boolean(row.simulated),
    message: row.message,
    attempts: row.attempts,
    lastAttemptAt: row.lastAttemptAt,
    ...(row.reason ? { reason: row.reason } : {}),
    ...(row.reasonShort ? { reasonShort: row.reasonShort } : {}),
    ...(row.permanent ? { permanent: true } : {}),
    ...(row.resentAt ? { resentAt: row.resentAt } : {}),
  };
}

function inPeriod(date: Date, period: string, now = new Date()) {
  if (period === 'hari-ini') return isSameDay(date, now);
  if (period === '7-hari') {
    return date >= addDays(startOfDay(now), -6);
  }
  if (period === 'bulan-ini') {
    return (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth()
    );
  }
  if (period === 'bulan-lalu') {
    const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return (
      date.getFullYear() === previous.getFullYear() &&
      date.getMonth() === previous.getMonth()
    );
  }
  return true;
}
