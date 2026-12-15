import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthUser, CurrentUser, Public, Roles } from '../../common/decorators';
import { ConsultationDto, UpdateConsultationDto } from './publik.dto';
import { PengelolaService } from '../pengelola/pengelola.service';
import { env } from '../../config/env';
import { MasterDataService } from '../shared/master-data.service';

/**
 * Temuan #44: formulir konsultasi calon wali dari landing page.
 *
 * Satu-satunya endpoint publik baru di luar auth/health. Dibatasi rate limit
 * agar tidak dipakai untuk spam.
 */
@Controller('publik')
export class PublikController {
  constructor(
    private readonly pengelola: PengelolaService,
    private readonly master: MasterDataService,
  ) {}

  @Public()
  @Get('mata-pelajaran')
  subjects(@Query('level') level?: string) {
    return this.master.subjects(true, level);
  }

  @Public()
  @Get('jenis-sesi')
  sessionTypes() {
    return this.master.sessionTypes(true);
  }

  @Public()
  @Throttle({
    auth: { limit: 5, ttl: env.throttleTtlMs },
  })
  @Post('konsultasi')
  @HttpCode(201)
  create(@Body() dto: ConsultationDto) {
    return this.pengelola.createConsultation(dto);
  }
}

/** Endpoint pengelola untuk menindaklanjuti konsultasi. */
@Roles('pengelola')
@Controller('pengelola')
export class ConsultationController {
  constructor(
    private readonly pengelola: PengelolaService,
    private readonly master: MasterDataService,
  ) {}

  @Get('konsultasi')
  list(@Query('status') status?: string) {
    return this.pengelola.consultations(status);
  }

  @Patch('konsultasi/:id')
  update(@Param('id') id: string, @Body() dto: UpdateConsultationDto) {
    return this.pengelola.updateConsultation(id, dto);
  }

  @Post('konsultasi/:id/akun')
  @HttpCode(201)
  createAccount(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.pengelola.createAccountFromConsultation(user.id, id);
  }
}
