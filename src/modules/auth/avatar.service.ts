import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { ApiException } from '../../common/errors';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

/**
 * Temuan #52: unggah/hapus foto profil.
 *
 * Foto lama dihapus dari storage saat diganti agar tidak menumpuk. Pemotongan
 * persegi 256×256 disarankan laporan; FE sudah menampilkan avatar dalam kotak
 * dengan `object-fit: cover`, jadi berkas asli disimpan apa adanya.
 */
@Injectable()
export class AvatarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async upload(userId: string, file?: Express.Multer.File) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw ApiException.unauthorized('Akun tidak ditemukan');
    if (!file) throw ApiException.badRequest('Berkas foto wajib diunggah');
    if (!IMAGE_TYPES.includes(file.mimetype)) {
      throw ApiException.unprocessable(
        'Format foto tidak didukung. Gunakan JPG, PNG, atau WEBP maks. 2 MB.',
      );
    }
    if (file.size > MAX_AVATAR_BYTES) {
      throw ApiException.unprocessable(
        'Format foto tidak didukung. Gunakan JPG, PNG, atau WEBP maks. 2 MB.',
      );
    }

    const saved = await this.storage.save(file, userId, {
      mimeTypes: IMAGE_TYPES,
      maxBytes: MAX_AVATAR_BYTES,
    });

    await this.prisma.user.update({
      where: { id: userId },
      data: { avatarUrl: saved.url, avatarFileId: saved.id },
    });
    await this.dropFile(user.avatarFileId);

    return { avatarUrl: saved.url };
  }

  /** Unggah foto untuk akun lain (dipakai pengelola dari Data Master). */
  async uploadFor(targetUserId: string, file?: Express.Multer.File) {
    return this.upload(targetUserId, file);
  }

  async remove(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw ApiException.unauthorized('Akun tidak ditemukan');
    await this.prisma.user.update({
      where: { id: userId },
      data: { avatarUrl: null, avatarFileId: null },
    });
    await this.dropFile(user.avatarFileId);
  }

  async removeFor(targetUserId: string) {
    return this.remove(targetUserId);
  }

  private async dropFile(fileId?: string | null) {
    if (!fileId) return;
    const file = await this.prisma.file.findUnique({ where: { id: fileId } });
    if (!file) return;
    await this.storage.removeByKey(file.key);
    await this.prisma.file.delete({ where: { id: fileId } }).catch(() => undefined);
  }
}
