import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { ConfirmChangeDto } from '../shared/schedule-change.dto';
import { TutorService } from './tutor.service';
import { MasterDataService } from '../shared/master-data.service';
import {
  AttendanceDto,
  ClarificationDto,
  CorrectionDto,
  DeclineOfferTutorDto,
  HonorConfirmDto,
  TutorAccountDto,
  TutorAvailabilityDto,
  TutorChangeDto,
} from './tutor.dto';

@Roles('tutor')
@Controller('tutor')
export class TutorController {
  constructor(
    private readonly tutor: TutorService,
    private readonly master: MasterDataService,
  ) {}

  @Get('mata-pelajaran')
  subjects(@Query('level') level?: string) {
    return this.master.subjects(true, level);
  }

  @Get('jenis-sesi')
  sessionTypes() {
    return this.master.sessionTypes(true);
  }

  @Get('dashboard')
  dashboard(@CurrentUser() user: AuthUser) {
    return this.tutor.dashboard(user.id);
  }

  @Get('akun')
  account(@CurrentUser() user: AuthUser) {
    return this.tutor.account(user.id);
  }

  /** Temuan #48: tutor memperbarui kontak sendiri. */
  @Put('akun')
  updateAccount(
    @CurrentUser() user: AuthUser,
    @Body() dto: TutorAccountDto,
  ) {
    return this.tutor.updateAccount(user.id, dto);
  }

  /** Temuan #48: hari/jam/mapel/jenjang yang bersedia diajar. */
  @Put('ketersediaan')
  updateAvailability(
    @CurrentUser() user: AuthUser,
    @Body() dto: TutorAvailabilityDto,
  ) {
    return this.tutor.updateAvailability(user.id, dto);
  }

  @Get('presensi')
  sessions(@CurrentUser() user: AuthUser) {
    return this.tutor.sessions(user.id);
  }

  @Get('presensi/status')
  status(
    @CurrentUser() user: AuthUser,
    @Query('bulan') month?: string,
  ) {
    return this.tutor.status(user.id, month);
  }

  @Get('presensi/:id')
  session(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.tutor.session(user.id, id);
  }

  @Post('presensi/:id')
  @HttpCode(200)
  submit(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: AttendanceDto,
  ) {
    return this.tutor.submitAttendance(user.id, id, dto);
  }

  /** Temuan #46: ajukan koreksi presensi selama belum final. */
  @Post('presensi/:id/koreksi')
  @HttpCode(200)
  correct(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CorrectionDto,
  ) {
    return this.tutor.submitCorrection(user.id, id, dto);
  }

  /** Temuan #47: klarifikasi tutor atas keberatan wali. */
  @Post('presensi/:id/klarifikasi')
  @HttpCode(200)
  clarify(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ClarificationDto,
  ) {
    return this.tutor.submitClarification(user.id, id, dto);
  }

  @Post('dokumentasi')
  @UseInterceptors(FileInterceptor('file'))
  upload(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.tutor.uploadDocumentation(user.id, file);
  }

  @Get('riwayat')
  history(
    @CurrentUser() user: AuthUser,
    @Query('bulan') month?: string,
    @Query('siswa') student?: string,
  ) {
    return this.tutor.history(user.id, month, student);
  }

  @Get('jadwal')
  schedule(
    @CurrentUser() user: AuthUser,
    @Query('minggu') week?: string,
  ) {
    return this.tutor.schedule(user.id, Number(week ?? 0));
  }

  @Get('jadwal/:id')
  scheduleSession(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.tutor.scheduleSession(user.id, id);
  }

  @Post('pengajuan-jadwal')
  @HttpCode(200)
  submitChange(
    @CurrentUser() user: AuthUser,
    @Body() dto: TutorChangeDto,
  ) {
    return this.tutor.submitChange(user.id, dto);
  }

  @Get('pengajuan-jadwal/:id')
  changeRequest(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.tutor.changeRequest(user.id, id);
  }

  /** Konfirmasi pengajuan perubahan jadwal yang diajukan wali. */
  @Post('pengajuan-jadwal/:id/konfirmasi')
  @HttpCode(200)
  confirmChange(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ConfirmChangeDto,
  ) {
    return this.tutor.confirmChange(user.id, id, dto);
  }

  // ---------- Honor (temuan #50) ----------

  @Get('honor')
  honorList(@CurrentUser() user: AuthUser) {
    return this.tutor.honorList(user.id);
  }

  @Get('honor/:bulan')
  honorDetail(@CurrentUser() user: AuthUser, @Param('bulan') bulan: string) {
    return this.tutor.honorDetail(user.id, bulan);
  }

  @Post('honor/:bulan/konfirmasi')
  @HttpCode(200)
  confirmHonor(
    @CurrentUser() user: AuthUser,
    @Param('bulan') bulan: string,
    @Body() dto: HonorConfirmDto,
  ) {
    return this.tutor.confirmHonor(user.id, bulan, dto);
  }

  // ---------- Penawaran (temuan #41) ----------

  @Get('penawaran')
  offers(@CurrentUser() user: AuthUser) {
    return this.tutor.offerList(user.id);
  }

  @Get('penawaran/:id')
  offer(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.tutor.offerDetail(user.id, id);
  }

  @Post('penawaran/:id/terima')
  @HttpCode(200)
  acceptOffer(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.tutor.acceptOffer(user.id, id);
  }

  @Post('penawaran/:id/tolak')
  @HttpCode(200)
  declineOffer(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: DeclineOfferTutorDto,
  ) {
    return this.tutor.declineOffer(user.id, id, dto);
  }

  @Get('notifikasi')
  notifications(@CurrentUser() user: AuthUser) {
    return this.tutor.listNotifications(user.id);
  }

  @Post('notifikasi/:id/dibaca')
  @HttpCode(200)
  markRead(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.tutor.markRead(user.id, id);
  }

  @Post('notifikasi/dibaca-semua')
  @HttpCode(200)
  markAllRead(@CurrentUser() user: AuthUser) {
    return this.tutor.markAllRead(user.id);
  }

  @Post('notifikasi/:id/read')
  @HttpCode(200)
  markReadAlias(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.tutor.markRead(user.id, id);
  }

  @Post('notifikasi/read-all')
  @HttpCode(200)
  markAllReadAlias(@CurrentUser() user: AuthUser) {
    return this.tutor.markAllRead(user.id);
  }
}
