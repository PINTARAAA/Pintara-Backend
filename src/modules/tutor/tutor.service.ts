import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AccessService } from '../shared/access.service';
import { NotificationsService } from '../shared/notifications.service';
import { OffersService, DeclineInput } from '../shared/offers.service';
import { HonorService } from '../shared/honor.service';
import { SettingsService } from '../shared/settings.service';
import { ScheduleChangeService } from '../shared/schedule-change.service';
import type { ConfirmChangeDto } from '../shared/schedule-change.dto';
import { StorageService } from '../../infrastructure/storage/storage.service';
import {
  serializeChangeRequest,
  serializeTutorSession,
} from '../shared/serializers';
import { GeocodingService } from '../../infrastructure/geocoding/geocoding.service';
import { ApiException } from '../../common/errors';
import { MasterDataService, subjectNames } from '../shared/master-data.service';
import {
  addDays,
  DAY_NAMES,
  dayName,
  findRoutine,
  initials,
  isSameDay,
  monthEnd,
  monthStart,
  nextDateForDay,
  startOfDay,
  timeToMinutes,
} from '../../common/utils';
import {
  AttendanceDto,
  ClarificationDto,
  CorrectionDto,
  TutorChangeDto,
  TutorReviewDto,
} from './tutor.dto';

@Injectable()
export class TutorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
    private readonly storage: StorageService,
    private readonly offers: OffersService,
    private readonly honor: HonorService,
    private readonly geocoding: GeocodingService,
    private readonly master: MasterDataService,
    private readonly scheduleChanges: ScheduleChangeService,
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
        tutor: { include: { user: true } },
        sessions: true,
        subjects: true,
      },
    },
  } as const;

  async dashboard(userId: string) {
    const tutor = await this.access.tutorProfile(userId);
    const now = new Date();
    const lessons = await this.prisma.lessonSession.findMany({
      where: {
        pair: { tutorId: tutor.id, status: 'aktif' },
        // BUG-16: sesi cuti/berhenti yang dibatalkan tidak ditampilkan.
        status: { not: 'dibatalkan' },
      },
      include: this.lessonInclude,
      orderBy: { start: 'asc' },
    });
    const next = lessons.find((lesson) => lesson.start > now) ?? null;
    const toFill = lessons.filter(
      (lesson) => !lesson.attendance && lesson.start <= now,
    );
    const disputed = lessons.filter(
      (lesson) => lesson.attendance?.validation === 'keberatan',
    );
    const upcoming = lessons
      .filter(
        (lesson) =>
          lesson.start > now &&
          // Temuan #40b: jangan ulang sesi yang sudah jadi nextSession.
          lesson.id !== next?.id,
      )
      .slice(0, 4)
      .map((lesson) => ({
        id: lesson.id,
        subject: lesson.subject,
        studentName: lesson.pair.student.name,
        start: lesson.start,
        end: lesson.end,
      }));

    const activeMonth = monthStart(now);
    const inMonth = lessons.filter(
      (lesson) =>
        lesson.start >= activeMonth &&
        lesson.start <= monthEnd(now) &&
        lesson.start <= now,
    );
    const held = inMonth.filter((lesson) => lesson.attendance?.held);
    const validated = inMonth.filter(
      (lesson) => lesson.attendance?.validation === 'sudah_divalidasi',
    );
    const waiting = inMonth.filter(
      (lesson) => lesson.attendance?.validation === 'belum_divalidasi',
    );
    const disputedMonth = inMonth.filter(
      (lesson) => lesson.attendance?.validation === 'keberatan',
    );

    const tasks: any[] = [];
    if (toFill.length) {
      const first = toFill[0];
      tasks.push({
        id: 'presensi',
        icon: 'clipboard',
        title: `Isi presensi ${toFill.length} sesi`,
        description: `${first.subject} · ${first.pair.student.name} · ${first.start.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' })}`,
        actionLabel: 'Isi Presensi',
        primary: true,
        to: '/tutor/presensi',
      });
    }
    if (disputed.length) {
      tasks.push({
        id: 'keberatan',
        icon: 'alert',
        title: `${disputed.length} presensi dikeberatan wali`,
        description: `${disputed[0].subject} · ${disputed[0].pair.student.name}`,
        actionLabel: 'Tinjau',
        urgent: true,
        to: '/tutor/presensi',
      });
    }
    // Temuan #41: penawaran yang belum dijawab tampil di Beranda tutor.
    const offerTask = await this.offers.dashboardTask(tutor.id);
    if (offerTask) tasks.push(offerTask);

    // Perubahan jadwal dari wali menunggu konfirmasi tutor.
    const pendingChange = await this.prisma.scheduleChangeRequest.findFirst({
      where: { tutorId: tutor.id, status: 'konfirmasi_tutor' },
      include: { student: true },
      orderBy: { reviewedAt: 'asc' },
    });
    if (pendingChange) {
      tasks.push({
        id: 'konfirmasi-jadwal',
        icon: 'calendar',
        title: 'Konfirmasi perubahan jadwal',
        description: `${pendingChange.student.name} · ${dayName(pendingChange.toWeekday)} ${pendingChange.toStartTime}`,
        actionLabel: 'Tinjau',
        urgent: true,
        to: '/tutor/jadwal',
      });
    }

    const student = next?.pair.student;
    return {
      tutor: { name: displayName(tutor.user.name) },
      nextSession: next
        ? {
            id: next.id,
            // Temuan #40a: ID sesi rutin untuk tautan perubahan jadwal.
            routineId: next.pair.sessions?.find(
              (session: any) => session.subject === next.subject,
            )?.id,
            subject: next.subject,
            start: next.start,
            end: next.end,
            student: {
              name: student?.name ?? '',
              initials: initials(student?.name ?? ''),
              grade: `Kelas ${student?.grade ?? ''}`,
              // Temuan #52: foto wali tampil di Beranda tutor bila ada.
              avatarUrl: student?.parent?.avatarUrl ?? null,
            },
            address: student?.address ?? '',
          }
        : null,
      tasks,
      upcoming,
      recap: {
        month: now.toLocaleDateString('id-ID', { month: 'long' }),
        held: held.length,
        validated: validated.length,
        waitingParent: waiting.length,
        disputed: disputedMonth.length,
      },
    };
  }

  async account(userId: string) {
    const [tutor, contact, version] = await Promise.all([
      this.access.tutorProfile(userId),
      this.settings.lbbContact(),
      this.settings.appVersion(),
    ]);
    return {
      name: displayName(tutor.user.name),
      initials: tutor.initials || initials(tutor.user.name),
      role: 'Tutor',
      email: tutor.user.email ?? '',
      // Temuan #48/#52: kontak dan foto bisa diubah sendiri.
      whatsapp: tutor.user.whatsapp ?? '',
      username: tutor.user.username ?? '',
      address: tutor.address ?? '',
      district: tutor.district ?? '',
      city: tutor.city ?? '',
      lat: tutor.lat ?? null,
      lng: tutor.lng ?? null,
      avatarUrl: tutor.user.avatarUrl ?? null,
      availability: {
        days: tutor.days,
        availableFrom: tutor.availableFrom,
        availableUntil: tutor.availableUntil,
        subjectIds: tutor.subjects.map((row: any) => row.subjectId),
        subjects: subjectNames(tutor.subjects),
        levels: tutor.levels,
      },
      teaching: {
        subjectIds: tutor.subjects.map((row: any) => row.subjectId),
        subjects: subjectNames(tutor.subjects),
        levels: tutor.levels.join('–'),
        availability: `${tutor.days.join('–')}, ${tutor.availableFrom}–${tutor.availableUntil}`,
      },
      lbbContact: contact,
      appVersion: version,
    };
  }

  async sessions(userId: string) {
    const tutor = await this.access.tutorProfile(userId);
    const now = new Date();
    const lessons = await this.prisma.lessonSession.findMany({
      where: {
        pair: { tutorId: tutor.id, status: 'aktif' },
        // BUG-16: sesi cuti/berhenti yang dibatalkan tidak ditampilkan.
        status: { not: 'dibatalkan' },
      },
      include: this.lessonInclude,
      orderBy: { start: 'asc' },
    });
    const toFill = lessons
      .filter((lesson) => !lesson.attendance && lesson.start <= now)
      .sort((a, b) => a.start.getTime() - b.start.getTime());
    const laterToday = lessons
      .filter(
        (lesson) =>
          !lesson.attendance && lesson.start > now && isSameDay(lesson.start, now),
      )
      .sort((a, b) => a.start.getTime() - b.start.getTime());
    const filled = lessons
      .filter((lesson) => lesson.attendance)
      .sort((a, b) => b.start.getTime() - a.start.getTime());
    return {
      toFill: toFill.map(serializeTutorSession),
      laterToday: laterToday.map(serializeTutorSession),
      filled: filled.map(serializeTutorSession),
    };
  }

  async status(userId: string, month?: string) {
    const tutor = await this.access.tutorProfile(userId);
    const now = new Date();
    const active = month ? monthStart(new Date(month)) : monthStart(now);
    const lessons = await this.prisma.lessonSession.findMany({
      where: {
        pair: { tutorId: tutor.id },
        // BUG-16: sesi cuti/berhenti yang dibatalkan tidak ditampilkan.
        status: { not: 'dibatalkan' },
      },
      include: this.lessonInclude,
      orderBy: { start: 'desc' },
    });
    const months = uniqueMonths(lessons.map((lesson) => lesson.start), now);
    const started = lessons.filter(
      (lesson) =>
        lesson.start >= active &&
        lesson.start <= monthEnd(active) &&
        lesson.start <= now,
    );
    const withStatus = (status: string) =>
      started
        .filter((lesson) => lesson.attendance?.validation === status)
        .map(serializeTutorSession);
    return {
      months,
      month: active,
      total: started.length,
      disputed: withStatus('keberatan'),
      waiting: withStatus('belum_divalidasi'),
      notCollected: started
        .filter((lesson) => !lesson.attendance)
        .map(serializeTutorSession),
      verified: withStatus('sudah_divalidasi'),
    };
  }

  async history(userId: string, month?: string, studentName?: string) {
    const tutor = await this.access.tutorProfile(userId);
    const now = new Date();
    const active = month ? monthStart(new Date(month)) : monthStart(now);
    const lessons = await this.prisma.lessonSession.findMany({
      where: {
        pair: { tutorId: tutor.id },
        // BUG-16: sesi cuti/berhenti yang dibatalkan tidak ditampilkan.
        status: { not: 'dibatalkan' },
      },
      include: this.lessonInclude,
      orderBy: { start: 'desc' },
    });
    const students = [
      ...new Set(lessons.map((lesson) => lesson.pair.student.name)),
    ].sort();
    const selected =
      studentName && students.includes(studentName) ? studentName : null;
    const inMonth = lessons.filter(
      (lesson) =>
        lesson.start >= active &&
        lesson.start <= monthEnd(active) &&
        lesson.start <= now &&
        (!selected || lesson.pair.student.name === selected),
    );
    const held = inMonth.filter((lesson) => lesson.attendance?.held);
    const byStudent = new Map<string, number>();
    held.forEach((lesson) =>
      byStudent.set(
        lesson.pair.student.name,
        (byStudent.get(lesson.pair.student.name) ?? 0) + 1,
      ),
    );
    return {
      months: uniqueMonths(lessons.map((lesson) => lesson.start), now),
      month: active,
      students,
      student: selected,
      sessions: inMonth.map(serializeTutorSession),
      summary: {
        held: held.length,
        cancelled: inMonth.filter(
          (lesson) => lesson.attendance && !lesson.attendance.held,
        ).length,
        studentCount: new Set(inMonth.map((lesson) => lesson.pair.student.name))
          .size,
        byStudent: [...byStudent]
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      },
    };
  }

  async session(userId: string, id: string) {
    const tutor = await this.access.tutorProfile(userId);
    const session = await this.prisma.lessonSession.findUnique({
      where: { id },
      include: this.lessonInclude,
    });
    if (!session || session.pair.tutorId !== tutor.id) {
      throw ApiException.notFound('Sesi tidak ditemukan');
    }
    const parent = session.pair.student.parent;
    const previous = await this.prisma.lessonSession.findFirst({
      where: {
        pair: { studentId: session.pair.studentId },
        start: { lt: session.start },
        attendance: { held: true },
      },
      include: { attendance: true },
      orderBy: { start: 'desc' },
    });
    // Temuan #23: detail sesi tutor perlu kelas, alamat, dan routineId (ID
    // PairSession, bukan ID pasangan) agar tautan "Ajukan perubahan" benar.
    const routine = findRoutine(session);
    return {
      ...serializeTutorSession(session),
      routineId: routine?.id,
      grade: `Kelas ${session.pair.student.grade} ${session.pair.student.level}`,
      address: session.pair.student.address ?? '',
      shortAddress: (session.pair.student.address ?? '').split(',')[0],
      student: {
        ...serializeTutorSession(session).student,
        grade: `Kelas ${session.pair.student.grade} ${session.pair.student.level}`,
      },
      parent: {
        name: parent?.name ?? '',
        phone: parent?.whatsapp ?? '',
        whatsapp: (parent?.whatsapp ?? '').replace(/\D/g, '').replace(/^0/, '62'),
      },
      previous: previous
        ? {
            date: previous.start,
            subject: previous.subject,
            ...(previous.attendance?.topic
              ? { topic: previous.attendance.topic }
              : {}),
            ...(previous.attendance?.notes
              ? { notes: previous.attendance.notes }
              : {}),
          }
        : null,
    };
  }

  async submitAttendance(userId: string, id: string, dto: AttendanceDto) {
    const tutor = await this.access.tutorProfile(userId);
    const session = await this.prisma.lessonSession.findUnique({
      where: { id },
      include: this.lessonInclude,
    });
    if (!session || session.pair.tutorId !== tutor.id) {
      throw ApiException.notFound('Sesi tidak ditemukan');
    }
    if (session.attendance) {
      throw ApiException.conflict(
        'already_filled',
        'Presensi sesi ini sudah diisi',
      );
    }
    if (session.start > new Date()) {
      throw ApiException.badRequest(
        'not_started',
        'Sesi belum dimulai',
      );
    }
    if (!dto.held && !dto.cancelReason?.trim()) {
      throw ApiException.unprocessable(
        'Alasan pembatalan wajib diisi',
      );
    }
    // Temuan #27: tautkan file dokumentasi bila frontend mengirim id/url.
    // BUG-15: hanya berkas milik tutor ini yang boleh ditautkan; rujukan yang
    // tidak ditemukan diabaikan agar metadata file orang lain tidak tersimpan.
    const attachmentRef = dto.attachment?.id || dto.attachment?.url;
    const attachedFile = dto.attachment?.id
      ? await this.prisma.file.findFirst({
          where: { id: dto.attachment.id, uploadedById: userId },
        })
      : dto.attachment?.url
        ? await this.prisma.file.findFirst({
            where: { url: dto.attachment.url, uploadedById: userId },
          })
        : null;
    const attachment = attachmentRef
      ? attachedFile
        ? {
            id: attachedFile.id,
            name:
              dto.attachment?.name ?? attachedFile.originalName ?? null,
            size: dto.attachment?.size ?? attachedFile.size ?? null,
          }
        : null
      : dto.attachment
        ? { id: null, name: dto.attachment.name, size: dto.attachment.size }
        : null;
    const record = await this.prisma.attendanceRecord.create({
      data: dto.held
        ? {
            sessionId: id,
            held: true,
            actualStart: dto.actualStart ?? null,
            actualEnd: dto.actualEnd ?? null,
            studentPresent: dto.studentPresent ?? true,
            studentAttendance: dto.studentPresent === false ? 'Tidak hadir' : 'Hadir',
            tutorAttendance: 'Hadir',
            topic: dto.topic?.trim() ?? null,
            notes: dto.notes?.trim() ?? null,
            attachmentId: attachment?.id ?? null,
            attachmentName: attachment?.name ?? null,
            attachmentSize: attachment?.size ?? null,
            validation: 'belum_divalidasi',
          }
        : {
            sessionId: id,
            held: false,
            cancelReason: dto.cancelReason?.trim() ?? null,
            validation: 'belum_divalidasi',
          },
    });
    const parentId = session.pair.student.parentId;
    await this.notifications.create(parentId, {
      kind: 'validasi',
      title: 'Presensi baru perlu divalidasi',
      body: `${session.subject} · ${session.pair.student.name}`,
      to: `/wali/absensi/${session.id}`,
    });
    return serializeTutorSession({
      ...session,
      // Temuan #27: ikutkan berkas agar `attachment.url` langsung tersedia.
      attendance: { ...record, attachment: attachedFile },
    });
  }

  // =====================================================================
  // Koreksi presensi (temuan #46) & klarifikasi keberatan (temuan #47)
  // =====================================================================

  async submitCorrection(userId: string, id: string, dto: CorrectionDto) {
    const tutor = await this.access.tutorProfile(userId);
    const session = await this.prisma.lessonSession.findUnique({
      where: { id },
      include: {
        attendance: { include: { correction: true } },
        pair: true,
      },
    });
    if (!session || session.pair.tutorId !== tutor.id) {
      throw ApiException.notFound('Sesi tidak ditemukan');
    }
    const record = session.attendance;
    if (!record) {
      throw ApiException.conflict(
        'not_filled',
        'Presensi sesi ini belum diisi.',
      );
    }
    if (record.finalizedAt) {
      throw ApiException.conflict(
        'already_finalized',
        'Presensi sudah final dan tidak dapat dikoreksi.',
      );
    }
    if (record.correction?.status === 'menunggu') {
      throw ApiException.conflict(
        'correction_pending',
        'Masih ada pengajuan koreksi yang menunggu keputusan.',
      );
    }
    const changes = filterCorrectionChanges(dto.changes ?? {});
    if (!Object.keys(changes).length) {
      throw ApiException.unprocessable('Tidak ada perubahan yang diajukan', [
        { field: 'changes', message: 'Isi minimal satu field presensi' },
      ]);
    }
    const correction = await this.prisma.attendanceCorrection.create({
      data: {
        sessionId: session.id,
        tutorId: tutor.id,
        changes,
        reason: dto.reason.trim(),
      },
    });
    // Temuan #46: tautkan pengajuan terbaru ke presensi agar status
    // `menunggu` tampil di serialisasi dan duplikat bisa dicegah.
    await this.prisma.attendanceRecord.update({
      where: { id: record.id },
      data: { correctionId: correction.id },
    });
    await this.notifications.notifyRole('pengelola', {
      kind: 'presensi',
      title: 'Pengajuan koreksi presensi',
      body: `${session.subject} · ${dto.reason.trim()}`,
      to: `/pengelola/koreksi-presensi/${correction.id}`,
    });
    return this.session(userId, id);
  }

  async submitClarification(
    userId: string,
    id: string,
    dto: ClarificationDto,
  ) {
    const tutor = await this.access.tutorProfile(userId);
    const session = await this.prisma.lessonSession.findUnique({
      where: { id },
      include: { attendance: true, pair: true },
    });
    if (!session || session.pair.tutorId !== tutor.id) {
      throw ApiException.notFound('Sesi tidak ditemukan');
    }
    const record = session.attendance;
    if (!record || record.validation !== 'keberatan') {
      throw ApiException.conflict(
        'not_objected',
        'Sesi ini tidak sedang dalam keberatan wali.',
      );
    }
    if (record.objectionCorrected !== null && record.objectionCorrected !== undefined) {
      throw ApiException.conflict(
        'already_processed',
        'Keberatan sudah diputuskan pengelola.',
      );
    }
    if (record.clarificationAt) {
      throw ApiException.conflict(
        'already_filled',
        'Klarifikasi untuk sesi ini sudah dikirim.',
      );
    }
    await this.prisma.attendanceRecord.update({
      where: { id: record.id },
      data: {
        clarificationMessage: dto.message.trim(),
        clarificationAt: new Date(),
      },
    });
    await this.notifications.notifyRole('pengelola', {
      kind: 'keberatan',
      title: 'Klarifikasi tutor atas keberatan',
      body: `${session.subject} · ${dto.message.trim().slice(0, 80)}`,
      to: `/pengelola/presensi/keberatan/${session.id}`,
    });
    return this.session(userId, id);
  }

  async uploadDocumentation(userId: string, file: Express.Multer.File) {
    const saved = await this.storage.save(file, userId);
    return { name: saved.name, size: saved.size, url: saved.url };
  }

  async schedule(userId: string, week = 0) {
    const tutor = await this.access.tutorProfile(userId);
    const now = new Date();
    const active = Math.min(Math.max(Math.trunc(week) || 0, 0), 3);
    const weeks = Array.from({ length: 4 }, (_, index) => {
      const from = addDays(startOfDay(now), index * 7);
      return { from, to: addDays(from, 6) };
    });
    const from = weeks[active].from;
    const to = addDays(from, 7);
    const lessons = await this.prisma.lessonSession.findMany({
      where: {
        pair: { tutorId: tutor.id, status: 'aktif' },
        start: { gte: from, lt: to },
        // BUG-16: sesi cuti/berhenti yang dibatalkan tidak ditampilkan.
        status: { not: 'dibatalkan' },
      },
      include: this.lessonInclude,
      orderBy: { start: 'asc' },
    });
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = addDays(from, index);
      const sessions = lessons
        .filter((lesson) => isSameDay(lesson.start, date))
        .map((lesson) => ({
          id: lesson.id,
          // Temuan #25: `routineId` = ID PairSession (sesi rutin), bukan ID
          // pasangan, supaya pengajuan perubahan memindah sesi yang benar.
          routineId: findRoutine(lesson)?.id ?? lesson.pairId,
          subject: lesson.subject,
          start: lesson.start,
          end: lesson.end,
          student: {
            name: lesson.pair.student.name,
            grade: `Kelas ${lesson.pair.student.grade} ${lesson.pair.student.level}`,
            // TL-9: foto wali selalu ikut (null bila tidak ada).
            avatarUrl: lesson.pair.student.parent?.avatarUrl ?? null,
          },
          address: lesson.pair.student.address ?? '',
          shortAddress: (lesson.pair.student.address ?? '').split(',')[0],
        }));
      return { date, sessions };
    });
    return {
      week: active,
      weeks,
      days: days.filter((day) => day.sessions.length > 0),
      freeDays: days
        .filter((day) => day.sessions.length === 0)
        .map((day) => dayName(day.date.getDay())),
    };
  }

  async scheduleSession(userId: string, id: string) {
    return this.session(userId, id);
  }

  async submitChange(userId: string, dto: TutorChangeDto) {
    const tutor = await this.access.tutorProfile(userId);
    if (!dto.routineId && !dto.sessionId) {
      throw ApiException.badRequest('Sesi yang dipindah belum dipilih.');
    }
    // Temuan #25: `routineId` dari frontend saat ini adalah ID pasangan
    // (legacy), sedangkan kontrak yang benar adalah ID PairSession. Terima
    // keduanya: `sessionId` bila dikirim, lalu `routineId` sebagai ID
    // PairSession, terakhir sebagai ID pasangan.
    const pair = await this.prisma.pair.findFirst({
      where: {
        tutorId: tutor.id,
        ...(dto.sessionId
          ? { sessions: { some: { id: dto.sessionId } } }
          : dto.routineId
            ? { OR: [{ sessions: { some: { id: dto.routineId } } }, { id: dto.routineId }] }
            : {}),
      },
      include: {
        student: { include: { parent: true } },
        sessions: true,
        subjects: true,
      },
    });
    if (!pair) throw ApiException.notFound('Jadwal tidak ditemukan');
    // Sesi asal: eksplisit bila dipilih, selain itu mapel yang diminta
    // (frontend boleh mengirim `subject`), terakhir sesi pertama pasangan.
    const routine =
      pair.sessions.find(
        (session) => session.id === (dto.sessionId ?? dto.routineId),
      ) ??
      (dto.subjectId
        ? pair.sessions.find(
            (session) =>
              session.subjectId === dto.subjectId ||
              session.subject === dto.subjectId,
          )
        : undefined) ??
      pair.sessions.find(
        (session) => session.subject === subjectNames(pair.subjects)[0],
      ) ??
      pair.sessions[0];
    // Satu pengajuan terbuka per sesi, sama seperti wali.
    if (routine) {
      const open = await this.prisma.scheduleChangeRequest.findFirst({
        where: {
          tutorId: tutor.id,
          pairId: pair.id,
          routineId: routine.id,
          status: {
            in: ['ditinjau_pengelola', 'konfirmasi_tutor', 'konfirmasi_wali'],
          },
        },
      });
      if (open) {
        throw ApiException.conflict(
          'already_processed',
          'Sudah ada pengajuan berjalan untuk sesi ini.',
          { requestId: open.id },
        );
      }
    }
    const toWeekday = dayIndexFromName(dto.day);
    const fromWeekday = routine?.dayOfWeek ?? toWeekday;
    const fromStartTime = routine?.startTime ?? dto.startTime;
    const request = await this.prisma.scheduleChangeRequest.create({
      data: {
        pairId: pair.id,
        routineId: routine?.id ?? null,
        studentId: pair.studentId,
        tutorId: tutor.id,
        subjectId: routine?.subjectId ?? pair.sessions[0]?.subjectId ?? (pair.subjects[0]?.subjectId ?? ''),
        subject: routine?.subject ?? subjectNames(pair.subjects)[0] ?? '',
        durationMinutes: routine
          ? timeToMinutes(routine.endTime) - timeToMinutes(routine.startTime)
          : 90,
        fromWeekday,
        fromStartTime,
        toWeekday,
        toStartTime: dto.startTime,
        scope: dto.scope,
        // Temuan #25: berlaku mulai sesi asal berikutnya, bukan hari tujuan.
        effectiveDate: nextSessionDate(fromWeekday, fromStartTime),
        reason: dto.reason.trim(),
        initiatedByRole: 'tutor',
        tutorConfirmedAt: new Date(),
      },
      include: {
        tutor: { include: { user: true } },
        student: { include: { parent: true } },
      },
    });
    await this.notifications.notifyRole('pengelola', {
      kind: 'perubahan-jadwal',
      title: 'Pengajuan perubahan jadwal dari tutor',
      body: `${request.student.name} · ${dayName(request.toWeekday)} ${request.toStartTime}`,
      to: `/pengelola/les/jadwal/pengajuan/${request.id}`,
    });
    return serializeChangeRequest(request);
  }

  async changeRequest(userId: string, id: string) {
    const tutor = await this.access.tutorProfile(userId);
    const request = await this.prisma.scheduleChangeRequest.findFirst({
      where: { id, tutorId: tutor.id },
      include: {
        tutor: { include: { user: true } },
        student: { include: { parent: true } },
        pair: { include: { sessions: true } },
      },
    });
    if (!request) throw ApiException.notFound('Pengajuan tidak ditemukan');
    return serializeChangeRequest(request);
  }

  async confirmChange(userId: string, id: string, dto: ConfirmChangeDto) {
    return this.scheduleChanges.confirm('tutor', userId, id, dto);
  }

  // =====================================================================
  // Penawaran (temuan #41)
  // =====================================================================

  async offerList(userId: string) {
    const tutor = await this.access.tutorProfile(userId);
    return this.offers.tutorOffers(tutor.id);
  }

  async offerDetail(userId: string, id: string) {
    const tutor = await this.access.tutorProfile(userId);
    return this.offers.tutorOffer(tutor.id, id);
  }

  async acceptOffer(userId: string, id: string) {
    const tutor = await this.access.tutorProfile(userId);
    await this.offers.teacherOwned(tutor.id, id);
    return this.offers.accept(id, 'tutor');
  }

  async declineOffer(userId: string, id: string, dto: DeclineInput) {
    const tutor = await this.access.tutorProfile(userId);
    await this.offers.teacherOwned(tutor.id, id);
    return this.offers.decline(id, 'tutor', dto);
  }

  // =====================================================================
  // Data diri tutor (temuan #48)
  // =====================================================================

  /** Perbarui kontak tutor; email harus tetap unik untuk login & kredensial. */
  async updateAccount(
    userId: string,
    dto: {
      whatsapp?: string;
      email?: string;
      address?: string;
      lat?: number;
      lng?: number;
    },
  ) {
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
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.whatsapp !== undefined
          ? { whatsapp: dto.whatsapp.trim() || null }
          : {}),
        ...(email ? { email } : {}),
      },
    });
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
      await this.prisma.tutorProfile.updateMany({
        where: { userId },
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
    }
    return this.account(userId);
  }

  /**
   * Temuan #48: perbarui ketersediaan mengajar.
   *
   * Ketersediaan baru tidak boleh membuat jadwal aktif yang sudah ada jadi
   * tidak bisa diajar lagi (`409 active_schedule` + daftar jadwal bentrok),
   * karena data ini dipakai pencocokan tutor.
   */
  async updateAvailability(
    userId: string,
    dto: {
      days?: string[];
      availableFrom?: string;
      availableUntil?: string;
      subjectIds?: string[];
      levels?: string[];
    },
  ) {
    const tutor = await this.access.tutorProfile(userId);
    const days = dto.days
      ? dto.days.map((day) => day.trim()).filter(Boolean)
      : tutor.days;
    const from = dto.availableFrom?.trim() || tutor.availableFrom;
    const until = dto.availableUntil?.trim() || tutor.availableUntil;

    const unknown = days.filter((day) => !DAY_NAMES.includes(day as any));
    if (unknown.length) {
      throw ApiException.unprocessable('Hari ketersediaan tidak dikenal', [
        { field: 'days', message: `Hari tidak dikenal: ${unknown.join(', ')}` },
      ]);
    }
    const start = timeToMinutes(from);
    const end = timeToMinutes(until);
    if (Number.isNaN(start) || Number.isNaN(end)) {
      throw ApiException.unprocessable('Jam ketersediaan tidak valid', [
        { field: 'availableFrom', message: 'Gunakan format HH.MM' },
      ]);
    }
    if (end <= start) {
      throw ApiException.unprocessable(
        'Jam selesai harus setelah jam mulai',
        [
          {
            field: 'availableUntil',
            message: 'Jam selesai harus setelah jam mulai',
          },
        ],
      );
    }

    const schedules = await this.prisma.pairSession.findMany({
      where: { pair: { tutorId: tutor.id, status: 'aktif' } },
      include: {
        pair: { include: { student: true, sessions: true } },
      },
    });
    const conflicts = schedules.filter(
      (session) =>
        !days.includes(session.day) ||
        timeToMinutes(session.startTime) < start ||
        timeToMinutes(session.endTime) > end,
    );
    if (conflicts.length) {
      throw ApiException.conflict(
        'active_schedule',
        'Ketersediaan baru bentrok dengan jadwal les aktif.',
        {
          schedules: conflicts.map((session) => ({
            id: session.id,
            day: session.day,
            startTime: session.startTime,
            endTime: session.endTime,
            // TL-8: subject harus selalu berisi mapel. Utamakan
            // `PairSession.subject`; data lama yang kosong jatuh ke mapel
            // pasangan, lalu ke sesi yang cocok, agar tidak pernah "".
            subject: subjectForSession(session),
            studentName: session.pair?.student?.name ?? '',
          })),
        },
      );
    }

    const subjectIds = dto.subjectIds
      ? await this.master.validateSubjectIdsForTutor(dto.subjectIds)
      : null;
    await this.prisma.$transaction(async (tx) => {
      await tx.tutorProfile.update({
        where: { id: tutor.id },
        data: {
          days,
          availableFrom: from,
          availableUntil: until,
          ...(dto.levels ? { levels: dto.levels } : {}),
        },
      });
      if (subjectIds) {
        await tx.tutorProfileSubject.deleteMany({
          where: { tutorProfileId: tutor.id },
        });
        if (subjectIds.length) {
          await tx.tutorProfileSubject.createMany({
            data: subjectIds.map((subjectId) => ({
              tutorProfileId: tutor.id,
              subjectId,
            })),
          });
        }
      }
    });
    await this.notifications.notifyRole('pengelola', {
      kind: 'akun',
      title: 'Ketersediaan tutor diperbarui',
      body: `${displayName(tutor.user.name)} · ${days.join(', ')} ${from}–${until}`,
      to: `/pengelola/tutor/${tutor.id}`,
    });
    return this.account(userId);
  }

  // =====================================================================
  // Honor (temuan #50)
  // =====================================================================

  async honorList(userId: string) {
    const tutor = await this.access.tutorProfile(userId);
    return this.honor.list(tutor.id);
  }

  async honorDetail(userId: string, month: string) {
    const tutor = await this.access.tutorProfile(userId);
    return this.honor.detail(tutor.id, month);
  }

  async confirmHonor(
    userId: string,
    month: string,
    dto: { received: boolean; note?: string },
  ) {
    const tutor = await this.access.tutorProfile(userId);
    return this.honor.confirm(tutor.id, month, dto);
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

/**
 * Temuan #46: hanya field presensi yang boleh dikoreksi. Nilai lain diabaikan
 * agar `changes` tidak bisa dipakai mengubah kolom internal.
 */
const CORRECTABLE_FIELDS = [
  'held',
  'actualStart',
  'actualEnd',
  'studentPresent',
  'topic',
  'notes',
  'cancelReason',
] as const;

function filterCorrectionChanges(input: Record<string, any>) {
  const output: Record<string, any> = {};
  for (const field of CORRECTABLE_FIELDS) {
    if (input[field] !== undefined && input[field] !== null) {
      output[field] =
        typeof input[field] === 'string' ? input[field].trim() : input[field];
    }
  }
  return output;
}

function displayName(name: string) {
  return /^kak\s/i.test(name) ? name : `Kak ${name}`;
}

/**
 * TL-8: mapel untuk item `details.schedules` pada `409 active_schedule`.
 * Utamakan `PairSession.subject`; bila kosong (data lama/impor) pakai mapel
 * sesi rutin lain yang cocok, lalu mapel pasangan. Tidak pernah mengembalikan
 * string kosong agar baris bentrok di FE selalu menyebut mapelnya.
 */
function subjectForSession(session: any): string {
  const own = (session.subject ?? '').trim();
  if (own) return own;
  const siblings: any[] = session.pair?.sessions ?? [];
  const sameSlot = siblings.find(
    (item: any) =>
      (item.subject ?? '').trim() &&
      item.day === session.day &&
      item.startTime === session.startTime &&
      item.endTime === session.endTime,
  );
  const sibling = sameSlot ?? siblings.find((item: any) => (item.subject ?? '').trim());
  const fromSibling = (sibling?.subject ?? '').trim();
  if (fromSibling) return fromSibling;
  const pairSubjects = subjectNames(session.pair?.subjects).map((subject) =>
    subject.trim(),
  ).filter(Boolean);
  return pairSubjects[0] ?? 'Mata pelajaran';
}

function uniqueMonths(dates: Date[], now: Date) {
  const current = monthStart(now).getTime();
  // Temuan #26: bulan setelah bulan berjalan belum punya rekap, jadi jangan
  // ditawarkan di pemilih bulan.
  const keys = new Set<number>([current]);
  for (const date of dates) {
    const key = monthStart(date).getTime();
    if (key <= current) keys.add(key);
  }
  return [...keys].sort((a, b) => b - a).map((time) => new Date(time));
}

function dayIndexFromName(name: string) {
  const map: Record<string, number> = {
    minggu: 0,
    senin: 1,
    selasa: 2,
    rabu: 3,
    kamis: 4,
    jumat: 5,
    sabtu: 6,
  };
  const key = name.trim().toLowerCase();
  if (!(key in map)) throw ApiException.unprocessable('Hari tidak valid');
  return map[key];
}

function nextSessionDate(dayOfWeek: number, startTime: string) {
  const date = nextDateForDay(dayOfWeek);
  const [hours, minutes] = startTime.split('.').map(Number);
  date.setHours(hours || 16, minutes || 0, 0, 0);
  return date;
}
