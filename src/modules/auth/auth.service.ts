import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CredentialsService } from '../shared/credentials.service';
import { ApiException } from '../../common/errors';
import { ChangePasswordDto, LoginDto } from './login.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly credentials: CredentialsService,
  ) {}

  async login(dto: LoginDto) {
    const identifier = dto.identifier.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { username: identifier },
          { email: identifier },
        ],
      },
    });

    if (!user) {
      throw new ApiException(401, 'invalid_credentials', 'Email atau password salah');
    }
    if (!user.isActive) {
      throw new ApiException(403, 'account_inactive', 'Akun Anda sedang dinonaktifkan');
    }
    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    // BUG-04: kredensial sementara dari lupa-password berlaku berdampingan
    // dengan password lama, bukan menimpanya.
    const validTemporary =
      !valid &&
      Boolean(user.temporaryPasswordHash) &&
      (!user.temporaryPasswordExpiresAt ||
        user.temporaryPasswordExpiresAt.getTime() > Date.now()) &&
      (await bcrypt.compare(dto.password, user.temporaryPasswordHash!));
    if (!valid && !validTemporary) {
      throw new ApiException(401, 'invalid_credentials', 'Email atau password salah');
    }

    const token = await this.jwt.signAsync({
      sub: user.id,
      role: user.role,
      name: user.name,
    });

    await this.prisma.user.update({
      where: { id: user.id },
      // BUG-28: bila masuk memakai password sementara, promosikan kredensial
      // itu menjadi password utama lalu kosongkan kolom sementara. Password
      // lama baru gugur di titik ini, jadi BUG-04 tetap tertutup.
      data: validTemporary
        ? {
            lastLoginAt: new Date(),
            passwordHash: user.temporaryPasswordHash!,
            temporaryPasswordHash: null,
            temporaryPasswordExpiresAt: null,
            mustChangePassword: true,
          }
        : { lastLoginAt: new Date() },
    });

    return {
      id: user.id,
      name: user.name,
      role: user.role,
      username: user.username,
      email: user.email,
      whatsapp: user.whatsapp,
      avatarUrl: user.avatarUrl,
      // Temuan #36: FE membuka layar Ganti Password setelah login. `user` masih
      // nilai lama, jadi cabang sementara harus melaporkan `true` eksplisit.
      mustChangePassword: validTemporary ? true : user.mustChangePassword,
      token,
    };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw ApiException.unauthorized('Akun tidak ditemukan');
    return {
      id: user.id,
      name: user.name,
      role: user.role,
      username: user.username,
      email: user.email,
      whatsapp: user.whatsapp,
      avatarUrl: user.avatarUrl,
      mustChangePassword: user.mustChangePassword,
    };
  }

  async logout() {
    return { ok: true };
  }

  /** Temuan #36: ganti password sendiri, semua peran. */
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw ApiException.unauthorized('Akun tidak ditemukan');
    const validCurrent = await bcrypt.compare(
      dto.currentPassword,
      user.passwordHash,
    );
    // BUG-28: jaring pengaman bila password sementara belum dipromosikan lewat
    // login. Password sementara yang belum kedaluwarsa boleh dipakai sebagai
    // "password saat ini" lalu dipromosikan ke password utama.
    const validTemporary =
      !validCurrent &&
      Boolean(user.temporaryPasswordHash) &&
      (!user.temporaryPasswordExpiresAt ||
        user.temporaryPasswordExpiresAt.getTime() > Date.now()) &&
      (await bcrypt.compare(dto.currentPassword, user.temporaryPasswordHash!));
    if (!validCurrent && !validTemporary) {
      throw new ApiException(
        400,
        'invalid_password',
        'Password saat ini salah',
      );
    }
    if (dto.newPassword.length < 8) {
      throw ApiException.unprocessable('Password baru minimal 8 karakter', [
        { field: 'newPassword', message: 'Password baru minimal 8 karakter' },
      ]);
    }
    if (dto.newPassword === dto.currentPassword) {
      throw ApiException.unprocessable(
        'Password baru harus berbeda dari password lama',
        [
          {
            field: 'newPassword',
            message: 'Password baru harus berbeda dari password lama',
          },
        ],
      );
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: await bcrypt.hash(dto.newPassword, 10),
        mustChangePassword: false,
        // Kredensial sementara tidak boleh bertahan setelah password diganti.
        temporaryPasswordHash: null,
        temporaryPasswordExpiresAt: null,
      },
    });
    return { ok: true };
  }

  /**
   * Temuan #36: lupa password. Selalu 204 agar keberadaan akun tidak terbuka.
   *
   * BUG-04: tidak menimpa password lama. Kredensial sementara diterbitkan
   * berdampingan dan kedaluwarsa, sehingga orang lain tidak bisa mengunci
   * pemilik akun dengan memicunya berulang kali.
   */
  async forgotPassword(identifier: string) {
    const value = identifier.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ username: value }, { email: value }], isActive: true },
    });
    if (user) {
      await this.credentials.issueTemporary(user, 'lupa-password');
    }
    return null;
  }
}
