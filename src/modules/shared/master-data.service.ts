import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ApiException } from '../../common/errors';

const LEVELS = ['SD', 'SMP', 'SMA'];

export function subjectNames(
  links:
    | Array<{ subjectName?: string; subject?: { name?: string } | null }>
    | undefined
    | null,
): string[] {
  return (links ?? [])
    .map((link) => link.subjectName ?? link.subject?.name ?? '')
    .filter(Boolean);
}

export function subjectIdsOf(
  links:
    | Array<{ subjectId?: string; subject?: { id?: string } | null }>
    | undefined
    | null,
): string[] {
  return (links ?? [])
    .map((link) => link.subjectId ?? link.subject?.id ?? '')
    .filter(Boolean);
}

@Injectable()
export class MasterDataService {
  constructor(private readonly prisma: PrismaService) {}

  private serializeSubject(subject: any) {
    const levels = (subject.levels ?? [])
      .map((row: any) => row.level)
      .sort((a: string, b: string) => LEVELS.indexOf(a) - LEVELS.indexOf(b));
    return {
      id: subject.id,
      name: subject.name,
      levels,
      isActive: subject.isActive,
      sortOrder: subject.sortOrder,
    };
  }

  private serializeSessionType(row: any) {
    return {
      id: row.id,
      name: row.name,
      durationMinutes: row.durationMinutes,
      pricePerSession: row.pricePerSession,
      tutorHonorPerSession: row.tutorHonorPerSession,
      institutionFee: row.pricePerSession - row.tutorHonorPerSession,
      isActive: row.isActive,
      sortOrder: row.sortOrder,
    };
  }

  private assertLevels(levels: string[]) {
    const unique = [...new Set(levels)];
    if (!unique.length) {
      throw ApiException.unprocessable('Jenjang mapel wajib diisi', [
        { field: 'levels', message: `Pilih minimal satu dari: ${LEVELS.join(', ')}` },
      ]);
    }
    const invalid = unique.find((level) => !LEVELS.includes(level));
    if (invalid) {
      throw ApiException.unprocessable('Jenjang mapel tidak dikenal', [
        {
          field: 'levels',
          message: `Jenjang harus salah satu dari: ${LEVELS.join(', ')}`,
        },
      ]);
    }
    return unique;
  }

  // ---------------- Mata pelajaran ----------------

  async subjects(activeOnly = false, level?: string) {
    const rows = await this.prisma.subject.findMany({
      where: {
        ...(activeOnly ? { isActive: true } : {}),
        ...(level ? { levels: { some: { level: level.toUpperCase() } } } : {}),
      },
      include: { levels: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map((row) => this.serializeSubject(row));
  }

  private async subjectOrThrow(id: string) {
    const subject = await this.prisma.subject.findUnique({
      where: { id },
      include: { levels: true },
    });
    if (!subject) throw ApiException.notFound('Mata pelajaran tidak ditemukan');
    return subject;
  }

  async createSubject(input: {
    name: string;
    levels: string[];
    isActive?: boolean;
    sortOrder?: number;
  }) {
    const name = input.name.trim();
    const levels = this.assertLevels(input.levels ?? []);
    const duplicate = await this.prisma.subject.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });
    if (duplicate) {
      throw ApiException.conflict(
        'duplicate_subject',
        'Mata pelajaran sudah ada.',
      );
    }
    const created = await this.prisma.subject.create({
      data: {
        name,
        isActive: input.isActive ?? true,
        sortOrder: input.sortOrder ?? 0,
        levels: { create: levels.map((level) => ({ level })) },
      },
      include: { levels: true },
    });
    return this.serializeSubject(created);
  }

  async updateSubject(
    id: string,
    input: {
      name?: string;
      levels?: string[];
      isActive?: boolean;
      sortOrder?: number;
    },
  ) {
    const existing = await this.subjectOrThrow(id);
    const data: Record<string, any> = {};
    if (input.name !== undefined) {
      const name = input.name.trim();
      const duplicate = await this.prisma.subject.findFirst({
        where: {
          id: { not: id },
          name: { equals: name, mode: 'insensitive' },
        },
      });
      if (duplicate) {
        throw ApiException.conflict(
          'duplicate_subject',
          'Mata pelajaran sudah ada.',
        );
      }
      data.name = name;
    }
    if (input.isActive !== undefined) data.isActive = input.isActive;
    if (input.sortOrder !== undefined) data.sortOrder = input.sortOrder;
    const levels = input.levels !== undefined ? this.assertLevels(input.levels) : null;
    const updated = await this.prisma.$transaction(async (tx) => {
      if (Object.keys(data).length) {
        await tx.subject.update({ where: { id }, data });
      }
      if (levels) {
        await tx.subjectLevel.deleteMany({ where: { subjectId: id } });
        await tx.subjectLevel.createMany({
          data: levels.map((level) => ({ subjectId: id, level })),
        });
      }
      return tx.subject.findUnique({
        where: { id: existing.id },
        include: { levels: true },
      });
    });
    return this.serializeSubject(updated);
  }

  async deleteSubject(id: string) {
    await this.subjectOrThrow(id);
    const updated = await this.prisma.subject.update({
      where: { id },
      data: { isActive: false },
      include: { levels: true },
    });
    return this.serializeSubject(updated);
  }

  // ---------------- Jenis sesi ----------------

  async sessionTypes(activeOnly = false) {
    const rows = await this.prisma.sessionType.findMany({
      where: activeOnly ? { isActive: true } : undefined,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map((row) => this.serializeSessionType(row));
  }

  private async sessionTypeOrThrow(id: string) {
    const row = await this.prisma.sessionType.findUnique({ where: { id } });
    if (!row) throw ApiException.notFound('Jenis sesi tidak ditemukan');
    return row;
  }

  private assertSessionTypeNumbers(
    pricePerSession: number,
    tutorHonorPerSession: number,
  ) {
    if (!Number.isInteger(pricePerSession) || pricePerSession <= 0) {
      throw ApiException.unprocessable('Tarif sesi tidak valid', [
        {
          field: 'pricePerSession',
          message: 'Tarif per sesi harus bilangan bulat lebih dari 0',
        },
      ]);
    }
    if (
      !Number.isInteger(tutorHonorPerSession) ||
      tutorHonorPerSession < 0 ||
      tutorHonorPerSession > pricePerSession
    ) {
      throw ApiException.unprocessable('Honor tutor tidak valid', [
        {
          field: 'tutorHonorPerSession',
          message: 'Honor tutor harus 0 sampai dengan tarif per sesi',
        },
      ]);
    }
  }

  async createSessionType(input: {
    name: string;
    durationMinutes?: number;
    pricePerSession: number;
    tutorHonorPerSession: number;
    isActive?: boolean;
    sortOrder?: number;
  }) {
    const name = input.name.trim();
    this.assertSessionTypeNumbers(
      input.pricePerSession,
      input.tutorHonorPerSession,
    );
    const duplicate = await this.prisma.sessionType.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });
    if (duplicate) {
      throw ApiException.conflict('duplicate_session_type', 'Jenis sesi sudah ada.');
    }
    const created = await this.prisma.sessionType.create({
      data: {
        name,
        durationMinutes: input.durationMinutes ?? 90,
        pricePerSession: input.pricePerSession,
        tutorHonorPerSession: input.tutorHonorPerSession,
        isActive: input.isActive ?? true,
        sortOrder: input.sortOrder ?? 0,
      },
    });
    return this.serializeSessionType(created);
  }

  async updateSessionType(
    id: string,
    input: {
      name?: string;
      durationMinutes?: number;
      pricePerSession?: number;
      tutorHonorPerSession?: number;
      isActive?: boolean;
      sortOrder?: number;
    },
  ) {
    const existing = await this.sessionTypeOrThrow(id);
    const data: Record<string, any> = {};
    if (input.name !== undefined) {
      const name = input.name.trim();
      const duplicate = await this.prisma.sessionType.findFirst({
        where: {
          id: { not: id },
          name: { equals: name, mode: 'insensitive' },
        },
      });
      if (duplicate) {
        throw ApiException.conflict(
          'duplicate_session_type',
          'Jenis sesi sudah ada.',
        );
      }
      data.name = name;
    }
    if (input.durationMinutes !== undefined) {
      data.durationMinutes = input.durationMinutes;
    }
    if (input.isActive !== undefined) data.isActive = input.isActive;
    if (input.sortOrder !== undefined) data.sortOrder = input.sortOrder;
    const price = input.pricePerSession ?? existing.pricePerSession;
    const honor = input.tutorHonorPerSession ?? existing.tutorHonorPerSession;
    if (
      input.pricePerSession !== undefined ||
      input.tutorHonorPerSession !== undefined
    ) {
      this.assertSessionTypeNumbers(price, honor);
      data.pricePerSession = price;
      data.tutorHonorPerSession = honor;
    }
    const updated = await this.prisma.sessionType.update({
      where: { id },
      data,
    });
    return this.serializeSessionType(updated);
  }

  async deleteSessionType(id: string) {
    await this.sessionTypeOrThrow(id);
    const updated = await this.prisma.sessionType.update({
      where: { id },
      data: { isActive: false },
    });
    return this.serializeSessionType(updated);
  }

  // ---------------- Validasi relasi untuk transaksi ----------------

  async resolveSubjects(ids: string[], level?: string) {
    const unique = [...new Set((ids ?? []).filter(Boolean))];
    if (!unique.length) {
      throw ApiException.unprocessable('Mata pelajaran wajib dipilih', [
        { field: 'subjectIds', message: 'Pilih minimal satu mata pelajaran' },
      ]);
    }
    const rows = await this.prisma.subject.findMany({
      where: { id: { in: unique } },
      include: { levels: true },
    });
    if (rows.length !== unique.length) {
      throw ApiException.unprocessable('Mata pelajaran tidak ditemukan', [
        { field: 'subjectIds', message: 'Ada mata pelajaran yang tidak dikenal' },
      ]);
    }
    const inactive = rows.find((row) => !row.isActive);
    if (inactive) {
      throw ApiException.unprocessable('Mata pelajaran tidak aktif', [
        {
          field: 'subjectIds',
          message: `${inactive.name} sudah nonaktif`,
        },
      ]);
    }
    if (level) {
      const mismatched = rows.find(
        (row) => !row.levels.some((entry) => entry.level === level),
      );
      if (mismatched) {
        throw ApiException.unprocessable('Mata pelajaran tidak sesuai jenjang', [
          {
            field: 'subjectIds',
            message: `${mismatched.name} tidak tersedia untuk jenjang ${level}`,
          },
        ]);
      }
    }
    return unique.map((id) => {
      const row = rows.find((item) => item.id === id)!;
      return { id: row.id, name: row.name };
    });
  }

  async resolveSessionType(id: string) {
    if (!id) {
      throw ApiException.unprocessable('Jenis sesi wajib dipilih', [
        { field: 'sessionTypeId', message: 'Pilih jenis sesi' },
      ]);
    }
    const row = await this.prisma.sessionType.findUnique({ where: { id } });
    if (!row) {
      throw ApiException.unprocessable('Jenis sesi tidak ditemukan', [
        { field: 'sessionTypeId', message: 'Jenis sesi tidak dikenal' },
      ]);
    }
    if (!row.isActive) {
      throw ApiException.unprocessable('Jenis sesi tidak aktif', [
        { field: 'sessionTypeId', message: `${row.name} sudah nonaktif` },
      ]);
    }
    return row;
  }

  async validateSubjectIdsForTutor(ids: string[]) {
    const unique = [...new Set((ids ?? []).filter(Boolean))];
    if (!unique.length) return [];
    const rows = await this.prisma.subject.findMany({
      where: { id: { in: unique } },
    });
    if (rows.length !== unique.length) {
      throw ApiException.unprocessable('Mata pelajaran tidak ditemukan', [
        { field: 'subjectIds', message: 'Ada mata pelajaran yang tidak dikenal' },
      ]);
    }
    const inactive = rows.find((row) => !row.isActive);
    if (inactive) {
      throw ApiException.unprocessable('Mata pelajaran tidak aktif', [
        { field: 'subjectIds', message: `${inactive.name} sudah nonaktif` },
      ]);
    }
    return unique;
  }
}
