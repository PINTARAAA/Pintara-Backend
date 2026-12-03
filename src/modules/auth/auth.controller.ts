import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { AvatarService } from './avatar.service';
import { ChangePasswordDto, ForgotPasswordDto, LoginDto } from './login.dto';
import { CurrentUser, Public, AuthUser } from '../../common/decorators';
import { env } from '../../config/env';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly avatars: AvatarService,
  ) {}

  @Public()
  @Throttle({
    auth: { limit: env.authThrottleLimit, ttl: env.throttleTtlMs },
  })
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.authService.me(user.id);
  }

  @Post('logout')
  logout() {
    return this.authService.logout();
  }

  /** Temuan #36: semua peran dapat mengganti password sendiri. */
  @Post('ganti-password')
  @HttpCode(204)
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
  ) {
    await this.authService.changePassword(user.id, dto);
  }

  /** Temuan #36: tanpa token; selalu 204 agar akun tidak bisa ditebak. */
  @Public()
  @Throttle({
    auth: { limit: env.authThrottleLimit, ttl: env.throttleTtlMs },
  })
  @Post('lupa-password')
  @HttpCode(204)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.authService.forgotPassword(dto.identifier);
  }

  /** Temuan #52: unggah foto profil sendiri. */
  @Put('me/foto')
  @UseInterceptors(FileInterceptor('file'))
  uploadAvatar(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.avatars.upload(user.id, file);
  }

  @Delete('me/foto')
  @HttpCode(204)
  async deleteAvatar(@CurrentUser() user: AuthUser) {
    await this.avatars.remove(user.id);
  }
}
