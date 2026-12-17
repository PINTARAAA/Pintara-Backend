import { dayName, initials, monthStart } from '../../common/utils';
import { serializeBillPayment } from './pengelola.serializers';
import { subjectIdsOf, subjectNames } from './master-data.service';

const sessionTypeSnapshot = (row: any) => ({
  id: row.sessionTypeId,
  name: row.sessionTypeName,
  durationMinutes: row.durationMinutes,
  pricePerSession: row.pricePerSession,
  tutorHonorPerSession: row.tutorHonorPerSession,
});

/**
 * Temuan #27: bentuk dokumentasi yang sama dipakai wali dan pengelola.
 * `url` hanya terisi bila record tertaut ke `File` hasil unggah tutor, sehingga
 * record lama (nama + ukuran saja) tetap bisa ditampilkan tanpa tautan.
 */
function serializeAttachment(record: any) {
  if (!record?.attachmentName) return undefined;
  return {
    name: record.attachmentName,
    size: record.attachmentSize ?? 0,
    ...(record.attachment?.url ? { url: record.attachment.url } : {}),
  };
}

export function serializeAttendanceSession(session: any) {
  const record = session.attendance;
  const pair = session.pair;
  const tutorName = pair?.tutor?.user?.name ?? pair?.tutor?.name ?? 'Tutor';
  const attachment = serializeAttachment(record);
  return {
    id: session.id,
    studentId: pair?.student?.id,
    studentName: pair?.student?.name,
    subjectId: session.subjectId,
    subject: session.subject,
    sessionType: session.sessionTypeName ?? '',
    start: session.start,
    end: session.end,
    tutor: {
      name: tutorName,
      initials: initials(tutorName),
      avatarUrl: pair?.tutor?.user?.avatarUrl ?? null,
    },
    tutorAttendance: record?.tutorAttendance ?? 'Hadir',
    studentAttendance:
      record?.studentAttendance ??
      (record?.studentPresent === false ? 'Tidak hadir' : 'Hadir'),
    topic: record?.topic ?? '',
    notes: record?.notes ?? '',
    attachments: record?.attachmentName ? [record.attachmentName] : [],
    ...(attachment ? { attachment } : {}),
    status: record?.validation ?? 'belum_divalidasi',
    // Temuan #30: sesi yang tidak terlaksana selalu punya alasan agar kartu
    // riwayat tidak kosong.
    ...(record?.cancelReason || record?.held === false
      ? { cancelReason: record.cancelReason ?? 'Tidak terlaksana' }
      : {}),
    ...(record?.validatedAt ? { validatedAt: record.validatedAt } : {}),
    ...(record?.objectionAt
      ? {
          objection: {
            reason: record.objectionReason ?? '',
            submittedAt: record.objectionAt,
          },
        }
      : {}),
    ...(record?.reviewSubmittedAt
      ? {
          review: {
            rating: record.reviewRating ?? 5,
            comment: record.reviewComment ?? '',
            submittedAt: record.reviewSubmittedAt,
          },
        }
      : {}),
    // Temuan #46/#47: koreksi dan klarifikasi ikut di detail presensi.
    ...(record?.correction
      ? {
          correction: {
            status: record.correction.status,
            changes: record.correction.changes,
            reason: record.correction.reason,
            submittedAt: record.correction.submittedAt,
            ...(record.correction.decidedAt
              ? { decidedAt: record.correction.decidedAt }
              : {}),
          },
        }
      : {}),
    ...(record?.clarificationAt
      ? {
          clarification: {
            message: record.clarificationMessage ?? '',
            submittedAt: record.clarificationAt,
          },
        }
      : {}),
  };
}

export function serializeTutorSession(session: any) {
  const record = session.attendance;
  const pair = session.pair;
  const tutorName = pair?.tutor?.user?.name ?? '';
  const attachment = serializeAttachment(record);
  return {
    id: session.id,
    subjectId: session.subjectId,
    subject: session.subject,
    sessionType: session.sessionTypeName ?? '',
    // Dipakai layar pengelola yang melihat presensi semua tutor (temuan #31).
    ...(tutorName
      ? { tutor: { name: tutorName, initials: initials(tutorName) } }
      : {}),
    student: {
      name: pair?.student?.name ?? '',
      parentName: pair?.student?.parent?.name ?? '',
      parentSalutation: guessSalutation(
        pair?.student?.parent?.name,
        pair?.student?.salutation,
      ),
    },
    start: session.start,
    end: session.end,
    record: record
      ? {
          held: record.held,
          ...(record.actualStart ? { actualStart: record.actualStart } : {}),
          ...(record.actualEnd ? { actualEnd: record.actualEnd } : {}),
          ...(record.studentPresent !== null
            ? { studentPresent: record.studentPresent }
            : {}),
          ...(record.topic ? { topic: record.topic } : {}),
          ...(record.notes ? { notes: record.notes } : {}),
          ...(attachment ? { attachment } : {}),
          ...(record.cancelReason ? { cancelReason: record.cancelReason } : {}),
          submittedAt: record.submittedAt,
          validation: record.validation,
          ...(record.objectionAt
            ? {
                objection: {
                  reason: record.objectionReason ?? '',
                  at: record.objectionAt,
                },
              }
            : {}),
          ...(record.validatedAt ? { validatedAt: record.validatedAt } : {}),
          ...(record.objectionCorrected !== null && record.objectionCorrected !== undefined
            ? {
                review: {
                  corrected: record.objectionCorrected,
                  note: record.objectionNote ?? '',
                  at: record.validatedAt ?? record.updatedAt,
                },
              }
            : {}),
          ...(record.finalizedAt ? { finalAt: record.finalizedAt } : {}),
          // Temuan #46: pengajuan koreksi presensi terakhir.
          ...(record.correction
            ? {
                correction: {
                  id: record.correction.id,
                  status: record.correction.status,
                  changes: record.correction.changes,
                  reason: record.correction.reason,
                  submittedAt: record.correction.submittedAt,
                  ...(record.correction.decidedAt
                    ? { decidedAt: record.correction.decidedAt }
                    : {}),
                  ...(record.correction.note
                    ? { note: record.correction.note }
                    : {}),
                },
              }
            : {}),
          // Temuan #47: klarifikasi tutor atas keberatan wali.
          ...(record.clarificationAt
            ? {
                clarification: {
                  message: record.clarificationMessage ?? '',
                  submittedAt: record.clarificationAt,
                },
              }
            : {}),
        }
      : null,
  };
}

export function serializeRegistrationForWali(registration: any, contact: any) {
  const stage =
    registration.status === 'ditolak'
      ? 'ditolak'
      : registration.pair
        ? 'selesai'
        : registration.matchedTutorId
          ? 'pencocokan_tutor'
          : registration.status === 'terverifikasi'
            ? 'pencocokan_tutor'
            : 'menunggu_verifikasi';

  const firstSession = registration.pair?.lessons?.[0];
  return {
    id: registration.id,
    number: registration.number,
    studentName: registration.studentName,
    grade: `${registration.grade} ${registration.level}`,
    subjectIds: subjectIdsOf(registration.subjects),
    subjects: subjectNames(registration.subjects),
    sessionType: sessionTypeSnapshot(registration),
    days: registration.days,
    startTime: registration.startTime,
    ...(registration.lat != null ? { lat: registration.lat } : {}),
    ...(registration.lng != null ? { lng: registration.lng } : {}),
    ...(registration.district ? { district: registration.district } : {}),
    ...(registration.city ? { city: registration.city } : {}),
    stage,
    submittedAt: registration.submittedAt,
    ...(registration.verifiedAt ? { verifiedAt: registration.verifiedAt } : {}),
    ...(registration.matchedTutor
      ? {
          match: {
            tutorName: registration.matchedTutor.user?.name ?? '',
            matchedAt: registration.matchedAt,
          },
        }
      : {}),
    ...(firstSession
      ? {
          firstSession: {
            start: firstSession.start,
            confirmedAt: registration.matchedAt ?? firstSession.createdAt,
          },
        }
      : {}),
    ...(registration.rejectedAt
      ? {
          rejection: {
            reason: registration.rejectionMessage ?? '',
            rejectedAt: registration.rejectedAt,
          },
        }
      : {}),
    // Temuan #45: usulan hari/jam lain dari pengelola.
    ...(registration.proposalStatus
      ? {
          scheduleProposal: {
            days: registration.proposalDays ?? [],
            startTime: registration.proposalStartTime ?? '',
            ...(registration.proposalNote
              ? { note: registration.proposalNote }
              : {}),
            status: registration.proposalStatus,
            proposedAt: registration.proposalAt,
            ...(registration.proposalDecisionAt
              ? { decidedAt: registration.proposalDecisionAt }
              : {}),
            ...(registration.proposalDecisionNote
              ? { decisionNote: registration.proposalDecisionNote }
              : {}),
          },
        }
      : {}),
  };
}

export function serializePengelolaRegistration(registration: any) {
  return {
    id: registration.id,
    number: registration.number,
    student: {
      name: registration.studentName,
      grade: registration.grade,
      level: registration.level,
      school: registration.school ?? '',
      address: registration.address ?? '',
      district: registration.district ?? '',
      city: registration.city ?? '',
      lat: registration.lat ?? null,
      lng: registration.lng ?? null,
    },
    parent: {
      name: registration.parentName,
      salutation: registration.parentSalutation ?? 'Bapak/Ibu',
      whatsapp: registration.parentWhatsapp ?? '',
      email: registration.parentEmail ?? registration.parent?.email ?? '',
    },
    needs: {
      subjectIds: subjectIdsOf(registration.subjects),
      subjects: subjectNames(registration.subjects),
      sessionType: sessionTypeSnapshot(registration),
      perWeek: registration.perWeek,
      days: registration.days,
      startTime: registration.startTime,
      ...(registration.notes ? { notes: registration.notes } : {}),
    },
    submittedAt: registration.submittedAt,
    status: registration.status,
    ...(registration.verifiedAt ? { verifiedAt: registration.verifiedAt } : {}),
    ...(registration.rejectedAt
      ? {
          rejection: {
            reason: registration.rejectionReason ?? 'lainnya',
            message: registration.rejectionMessage ?? '',
            at: registration.rejectedAt,
          },
        }
      : {}),
    ...(registration.matchedTutor
      ? {
          match: {
            tutorId: registration.matchedTutorId,
            tutorName: registration.matchedTutor.user?.name ?? '',
            at: registration.matchedAt,
          },
        }
      : {}),
    ...(registration.declinedTutorIds?.length
      ? { declinedTutorIds: registration.declinedTutorIds }
      : {}),
    // Temuan #45: pengelola melihat usulan jadwal yang sedang menunggu.
    ...(registration.proposalStatus
      ? {
          scheduleProposal: {
            days: registration.proposalDays ?? [],
            startTime: registration.proposalStartTime ?? '',
            ...(registration.proposalNote
              ? { note: registration.proposalNote }
              : {}),
            status: registration.proposalStatus,
            proposedAt: registration.proposalAt,
            ...(registration.proposalDecisionAt
              ? { decidedAt: registration.proposalDecisionAt }
              : {}),
            ...(registration.proposalDecisionNote
              ? { decisionNote: registration.proposalDecisionNote }
              : {}),
          },
        }
      : {}),
  };
}

export function serializeOffer(offer: any) {
  return {
    id: offer.id,
    registrationId: offer.registrationId,
    student: {
      name: offer.studentName,
      grade: offer.grade,
      level: offer.level,
    },
    tutor: {
      id: offer.tutorId,
      name: offer.tutor?.user?.name ?? '',
      shortName: offer.tutor?.shortName ?? '',
      avatarUrl: offer.tutor?.user?.avatarUrl ?? null,
    },
    subjectIds: subjectIdsOf(offer.subjects),
    subjects: subjectNames(offer.subjects),
    sessionType: sessionTypeSnapshot(offer),
    schedule: offer.schedule,
    location: offer.location,
    distanceKm: offer.distanceKm,
    ...(offer.message ? { message: offer.message } : {}),
    sentAt: offer.sentAt,
    status: offer.status,
    ...(offer.answeredAt ? { answeredAt: offer.answeredAt } : {}),
    // Temuan #41: siapa yang menjawab — tutor lewat aplikasi atau pengelola.
    ...(offer.answeredAt && offer.answeredBy
      ? { answeredBy: offer.answeredBy }
      : {}),
    ...(offer.declineReason
      ? {
          decline: {
            reason: offer.declineReason,
            ...(offer.declineNote ? { note: offer.declineNote } : {}),
          },
        }
      : {}),
  };
}

export function serializePair(pair: any) {
  return {
    id: pair.id,
    student: {
      name: pair.student?.name ?? '',
      grade: pair.student?.grade ?? '',
      level: pair.student?.level ?? '',
    },
    parentName: pair.student?.parent?.name ?? '',
    tutor: {
      id: pair.tutorId,
      name: pair.tutor?.user?.name ?? '',
      shortName: pair.tutor?.shortName ?? '',
      avatarUrl: pair.tutor?.user?.avatarUrl ?? null,
    },
    subjectIds: subjectIdsOf(pair.subjects),
    subjects: subjectNames(pair.subjects),
    sessionType: sessionTypeSnapshot(pair),
    sessions: (pair.sessions ?? []).map((session: any) => ({
      subjectId: session.subjectId,
      subject: session.subject,
      day: session.day ?? dayName(session.dayOfWeek),
      start: session.startTime,
      end: session.endTime,
    })),
    effectiveFrom: pair.effectiveFrom,
    ...(pair.offerId ? { offerId: pair.offerId } : {}),
  };
}

export function serializeChangeRequest(request: any) {
  return {
    id: request.id,
    routineId: request.routineId ?? request.pair?.sessions?.[0]?.id ?? request.pairId,
    studentId: request.studentId,
    subjectId: request.subjectId,
    subject: request.subject,
    tutor: {
      name: request.tutor?.user?.name ?? '',
      shortName: request.tutor?.shortName ?? '',
      avatarUrl: request.tutor?.user?.avatarUrl ?? null,
    },
    durationMinutes: request.durationMinutes,
    from: { weekday: request.fromWeekday, startTime: request.fromStartTime },
    to: { weekday: request.toWeekday, startTime: request.toStartTime },
    scope: request.scope,
    effectiveDate: request.effectiveDate,
    reason: request.reason,
    initiatedByRole: request.initiatedByRole ?? 'wali',
    confirmations: {
      wali: request.waliConfirmedAt ?? null,
      tutor: request.tutorConfirmedAt ?? null,
    },
    status: request.status,
    submittedAt: request.submittedAt,
    ...(request.reviewedAt ? { reviewedAt: request.reviewedAt } : {}),
    ...(request.decisionNote ? { decisionNote: request.decisionNote } : {}),
  };
}

export function serializeChangeRequestForReview(request: any) {
  return {
    ...serializeChangeRequest(request),
    studentName: request.student?.name ?? '',
    parentName: request.student?.parent?.name ?? '',
  };
}

export function serializeBill(bill: any) {
  return {
    id: bill.id,
    number: bill.number,
    studentName: bill.student?.name ?? '',
    period: monthStart(bill.period),
    dueDate: bill.dueDate,
    items: (bill.items ?? []).map((item: any) => ({
      subject: item.subject,
      sessionType: item.sessionTypeName ?? '',
      sessions: item.sessions,
      unitPrice: item.unitPrice,
    })),
    total: bill.total,
    paid: bill.paid,
    // Temuan #54: riwayat transaksi tagihan ini, dipakai layar Detail
    // Pembayaran wali untuk melihat sisa setelah transaksi.
    payments: (bill.payments ?? []).map(serializeBillPayment),
  };
}

/**
 * Temuan #54: detail riwayat pembayaran wali.
 *
 * `balanceAfter` dihitung dari seluruh transaksi berhasil pada tagihan yang
 * sama sampai `paidAt` transaksi ini (termasuk transaksi ini), sehingga wali
 * bisa melihat sisa tagihan tepat setelah membayar.
 */
export function serializePayment(payment: any) {
  const number = payment.externalId ?? legacyNumber(payment);
  const proof = paymentProof(payment);
  return {
    id: payment.externalId ?? payment.id,
    number,
    billId: payment.billId,
    billPeriod: monthStart(payment.billPeriod),
    ...(payment.bill?.student?.name
      ? { studentName: payment.bill.student.name }
      : {}),
    amount: payment.amount,
    method: payment.method,
    status: payment.status,
    createdAt: payment.createdAt,
    paidAt: payment.paidAt ?? null,
    source: payment.source === 'pengelola' ? 'pengelola' : 'aplikasi',
    // Payment gateway: field tambahan hanya muncul untuk transaksi gateway,
    // sehingga bentuk transaksi lama/manual tidak berubah.
    ...(payment.provider && payment.provider !== 'manual'
      ? { provider: payment.provider }
      : {}),
    ...(payment.channel ? { channel: payment.channel } : {}),
    ...(payment.paymentUrl ? { paymentUrl: payment.paymentUrl } : {}),
    ...(payment.snapToken ? { token: payment.snapToken } : {}),
    ...(payment.expiresAt ? { expiresAt: payment.expiresAt } : {}),
    ...(payment.failureReason
      ? { failureReason: payment.failureReason }
      : {}),
    ...(typeof payment.bill?.total === 'number'
      ? { balanceAfter: balanceAfter(payment) }
      : {}),
    ...(proof ? { proof } : {}),
  };
}

function balanceAfter(payment: any) {
  const total = Number(payment.bill?.total ?? 0);
  const paidUntil = (payment.bill?.payments ?? [])
    .filter(
      (row: any) =>
        row.status === 'berhasil' &&
        (!payment.paidAt ||
          !row.paidAt ||
          new Date(row.paidAt).getTime() <= new Date(payment.paidAt).getTime()),
    )
    .reduce((sum: number, row: any) => sum + row.amount, 0);
  return Math.max(total - paidUntil, 0);
}

function paymentProof(payment: any) {
  const manual = payment.manual as
    | { proof?: { name?: string; url?: string } }
    | null;
  if (manual?.proof?.url) {
    return {
      name: manual.proof.name ?? 'Bukti pembayaran',
      url: manual.proof.url,
    };
  }
  if (payment.proofFile?.url) {
    return {
      name: payment.proofFile.originalName ?? 'Bukti pembayaran',
      url: payment.proofFile.url,
    };
  }
  return null;
}

/**
 * Nomor tampilan untuk transaksi lama yang belum punya `externalId` (mis.
 * pembayaran manual sebelum temuan #54). Stabil karena diturunkan dari id.
 */
function legacyNumber(payment: any) {
  const date = new Date(payment.createdAt ?? Date.now());
  const ymd = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  const digits = String(payment.id ?? '')
    .replace(/[^0-9a-zA-Z]/g, '')
    .slice(-4)
    .toUpperCase();
  return `TRX-${ymd}-${digits || '0000'}`;
}

export function guessSalutation(
  name?: string | null,
  salutation?: string | null,
): string {
  if (salutation) return salutation;
  if (!name) return 'Bapak/Ibu';
  if (/^ibu\b/i.test(name) || /\bibu\b/i.test(name)) return 'Ibu';
  return 'Bapak';
}
