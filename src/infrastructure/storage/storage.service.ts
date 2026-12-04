import { Injectable, Logger } from '@nestjs/common';
import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { env } from '../../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { ApiException } from '../../common/errors';

export interface UploadedFileResponse {
  id: string;
  name: string;
  size: number;
  url: string;
  mimeType: string;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private s3: S3Client | null = null;

  constructor(private readonly prisma: PrismaService) {
    if (env.storageDriver === 's3') {
      this.s3 = new S3Client({
        region: env.s3.region,
        endpoint: env.s3.endpoint,
        forcePathStyle: env.s3.forcePathStyle,
        credentials:
          env.s3.accessKeyId && env.s3.secretAccessKey
            ? {
                accessKeyId: env.s3.accessKeyId,
                secretAccessKey: env.s3.secretAccessKey,
              }
            : undefined,
      });
    }
  }

  async save(
    file: Express.Multer.File | undefined,
    uploadedById?: string,
    options?: { mimeTypes?: string[]; maxBytes?: number },
  ): Promise<UploadedFileResponse> {
    if (!file) throw ApiException.badRequest('File wajib diunggah');
    const allowed = options?.mimeTypes ?? [
      'image/jpeg',
      'image/png',
      'application/pdf',
    ];
    const maxBytes = options?.maxBytes ?? 5 * 1024 * 1024;
    const label = options?.mimeTypes
      ? 'JPG, PNG, atau WEBP maks. 2 MB'
      : 'JPG, PNG, atau PDF maks. 5 MB';
    if (!allowed.includes(file.mimetype)) {
      throw ApiException.unprocessable(
        `Format tidak didukung. Gunakan ${label}.`,
      );
    }
    if (file.size > maxBytes) {
      throw ApiException.unprocessable(
        `Format tidak didukung. Gunakan ${label}.`,
      );
    }
    // BUG-15: tipe tidak cukup dipercaya dari header multipart kiriman klien.
    assertSignature(file.buffer, file.mimetype);

    // BUG-15: ekstensi hanya dari tipe yang sudah divalidasi, bukan nama asli.
    const ext = mimeExt(file.mimetype);
    const key = `${randomUUID()}${ext}`;
    let url: string;

    if (env.storageDriver === 's3' && this.s3) {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: env.s3.bucket,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
        }),
      );
      url = env.s3.publicBaseUrl
        ? `${env.s3.publicBaseUrl.replace(/\/$/, '')}/${key}`
        : `${env.s3.endpoint ?? ''}/${env.s3.bucket}/${key}`;
    } else {
      const dir = join(process.cwd(), env.storageLocalDir);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, key), file.buffer);
      url = `/uploads/${key}`;
    }

    const saved = await this.prisma.file.create({
      data: {
        filename: key,
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        driver: env.storageDriver,
        key,
        url,
        uploadedById: uploadedById ?? null,
      },
    });

    return {
      id: saved.id,
      name: saved.originalName,
      size: saved.size,
      url: saved.url,
      mimeType: saved.mimeType,
    };
  }

  /** Simpan buffer hasil generate (mis. laporan PDF/XLSX) tanpa upload Multer. */
  async saveBuffer(
    buffer: Buffer,
    originalName: string,
    mimeType: string,
    uploadedById?: string,
  ): Promise<UploadedFileResponse> {
    // BUG-15: ekstensi dari MIME dan isi diverifikasi sebelum ditulis.
    assertSignature(buffer, mimeType);
    const ext = mimeExt(mimeType);
    const key = `${randomUUID()}${ext}`;
    let url: string;

    if (env.storageDriver === 's3' && this.s3) {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: env.s3.bucket,
          Key: key,
          Body: buffer,
          ContentType: mimeType,
        }),
      );
      url = env.s3.publicBaseUrl
        ? `${env.s3.publicBaseUrl.replace(/\/$/, '')}/${key}`
        : `${env.s3.endpoint ?? ''}/${env.s3.bucket}/${key}`;
    } else {
      const dir = join(process.cwd(), env.storageLocalDir);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, key), buffer);
      url = `/uploads/${key}`;
    }

    const saved = await this.prisma.file.create({
      data: {
        filename: key,
        originalName,
        mimeType,
        size: buffer.length,
        driver: env.storageDriver,
        key,
        url,
        uploadedById: uploadedById ?? null,
      },
    });

    return {
      id: saved.id,
      name: saved.originalName,
      size: saved.size,
      url: saved.url,
      mimeType: saved.mimeType,
    };
  }

  async removeByKey(key: string) {
    try {
      if (env.storageDriver === 's3' && this.s3) {
        await this.s3.send(
          new DeleteObjectCommand({ Bucket: env.s3.bucket, Key: key }),
        );
      } else {
        await unlink(join(process.cwd(), env.storageLocalDir, key));
      }
    } catch (error) {
      this.logger.warn(`Gagal menghapus file ${key}: ${(error as Error).message}`);
    }
  }
}

/**
 * BUG-15: validasi magic bytes tanpa dependency tambahan (`file-type` ESM-only
 * berisiko di build CJS). Tipe tanpa signature dikenal dilewati agar
 * kompatibilitas tetap terjaga.
 */
const SIGNATURES: Record<string, (buffer: Buffer) => boolean> = {
  'image/jpeg': (buffer) =>
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff,
  'image/png': (buffer) =>
    buffer.length >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47,
  'image/webp': (buffer) =>
    buffer.length >= 12 &&
    buffer.toString('latin1', 0, 4) === 'RIFF' &&
    buffer.toString('latin1', 8, 12) === 'WEBP',
  'application/pdf': (buffer) =>
    buffer.length >= 4 && buffer.toString('latin1', 0, 4) === '%PDF',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': (
    buffer,
  ) =>
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04,
};

function assertSignature(buffer: Buffer, mime: string) {
  const check = SIGNATURES[mime];
  if (check && !check(buffer)) {
    throw ApiException.unprocessable(
      'Isi berkas tidak sesuai dengan format yang didukung.',
    );
  }
}

function mimeExt(mime: string) {
  if (mime === 'image/png') return '.png';
  if (mime === 'image/webp') return '.webp';
  if (mime === 'application/pdf') return '.pdf';
  if (
    mime ===
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    return '.xlsx';
  }
  return '.jpg';
}
