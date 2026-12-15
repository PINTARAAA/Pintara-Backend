import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { PengelolaService } from './pengelola.service';
import { AvatarService } from '../auth/avatar.service';
import { MasterDataService } from '../shared/master-data.service';
import {
  CreateSessionTypeDto,
  CreateSubjectDto,
  UpdateSessionTypeDto,
  UpdateSubjectDto,
} from '../shared/master.dto';
import {
  AccountInputDto,
  ChangeDecisionDto,
  CorrectionDecisionDto,
  DeclineOfferDto,
  LinkStudentsDto,
  ManualPaymentDto,
  MonthDto,
  ObjectionReviewDto,
  PayHonorDto,
  ProposeScheduleDto,
  RegistrationEditDto,
  RejectRegistrationDto,
  ReportDto,
  ResendAllDto,
  SaveScheduleDto,
  IssueBillsDto,
  SelectTutorDto,
  SendOfferDto,
  SettingInputDto,
  StatusDto,
  StopDecisionDto,
  StudentLocationDto,
  TutorInputDto,
} from './pengelola.dto';

@Roles('pengelola')
@Controller('pengelola')
export class PengelolaController {
  constructor(
    private readonly pengelola: PengelolaService,
    private readonly avatars: AvatarService,
    private readonly master: MasterDataService,
  ) {}

  @Get('dashboard')
  dashboard(@CurrentUser() user: AuthUser) {
    return this.pengelola.dashboard(user.id);
  }

  @Get('lainnya')
  menu(@CurrentUser() user: AuthUser) {
    return this.pengelola.menu(user.id);
  }

  @Get('pendaftaran')
  registrations(
    @Query('status') status?: string,
    @Query('q') query?: string,
    @Query('level') level?: string,
  ) {
    return this.pengelola.registrations({ status, query, level });
  }

  @Get('pendaftaran/:id')
  registration(@Param('id') id: string) {
    return this.pengelola.registration(id);
  }

  @Post('pendaftaran/:id/verifikasi')
  @HttpCode(200)
  verify(@Param('id') id: string) {
    return this.pengelola.verifyRegistration(id);
  }

  @Post('pendaftaran/:id/tolak')
  @HttpCode(200)
  reject(
    @Param('id') id: string,
    @Body() dto: RejectRegistrationDto,
  ) {
    return this.pengelola.rejectRegistration(id, dto);
  }

  // Perbaiki data pendaftaran sebelum verifikasi (temuan #18)
  @Put('pendaftaran/:id')
  editRegistration(
    @Param('id') id: string,
    @Body() dto: RegistrationEditDto,
  ) {
    return this.pengelola.editRegistration(id, dto);
  }

  /** Temuan #45: usulkan hari/jam lain saat tidak ada tutor cocok. */
  @Post('pendaftaran/:id/usulan-jadwal')
  @HttpCode(200)
  proposeSchedule(
    @Param('id') id: string,
    @Body() dto: ProposeScheduleDto,
  ) {
    return this.pengelola.proposeSchedule(id, dto);
  }

  /** Temuan #49: daftar & keputusan pengajuan berhenti/cuti. */
  @Get('pengajuan-berhenti')
  stopRequests(@Query('status') status?: string) {
    return this.pengelola.stopRequests(status);
  }

  /** TL-3: detail satu pengajuan berhenti/cuti. */
  @Get('pengajuan-berhenti/:id')
  stopRequest(@Param('id') id: string) {
    return this.pengelola.stopRequest(id);
  }

  @Post('pengajuan-berhenti/:id')
  @HttpCode(200)
  decideStopRequest(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: StopDecisionDto,
  ) {
    return this.pengelola.decideStopRequest(user.id, id, dto);
  }

  @Get('pencocokan')
  matchingQueue() {
    return this.pengelola.matchingQueue();
  }

  @Get('pencocokan/:id')
  matchingCandidates(@Param('id') id: string) {
    return this.pengelola.matchingCandidates(id);
  }

  @Post('pencocokan/:id')
  @HttpCode(200)
  selectTutor(@Param('id') id: string, @Body() dto: SelectTutorDto) {
    return this.pengelola.selectTutor(id, dto.tutorId);
  }

  // Lepas tutor terpilih agar siswa kembali ke antrean pencocokan (temuan #20)
  @Delete('pencocokan/:id')
  @HttpCode(200)
  releaseTutor(@Param('id') id: string) {
    return this.pengelola.releaseTutor(id);
  }

  @Get('penawaran')
  offers() {
    return this.pengelola.offers();
  }

  @Get('penawaran/draf/:registrationId')
  offerDraft(@Param('registrationId') registrationId: string) {
    return this.pengelola.offerDraft(registrationId);
  }

  @Post('penawaran')
  @HttpCode(200)
  sendOffer(@Body() dto: SendOfferDto) {
    return this.pengelola.sendOffer(dto);
  }

  @Get('penawaran/:id')
  offer(@Param('id') id: string) {
    return this.pengelola.offer(id);
  }

  @Post('penawaran/:id/diterima')
  @HttpCode(200)
  acceptOffer(@Param('id') id: string) {
    return this.pengelola.acceptOffer(id);
  }

  @Post('penawaran/:id/ditolak')
  @HttpCode(200)
  declineOffer(@Param('id') id: string, @Body() dto: DeclineOfferDto) {
    return this.pengelola.declineOffer(id, dto);
  }

  @Get('jadwal')
  scheduleBoard() {
    return this.pengelola.scheduleBoard();
  }

  @Get('jadwal/draf/:offerId')
  scheduleDraft(@Param('offerId') offerId: string) {
    return this.pengelola.scheduleDraft(offerId);
  }

  @Get('jadwal/:pairId')
  pairDraft(@Param('pairId') pairId: string) {
    return this.pengelola.pairDraft(pairId);
  }

  @Put('jadwal')
  saveSchedule(@Body() dto: SaveScheduleDto) {
    return this.pengelola.saveSchedule(dto);
  }

  @Get('pengajuan-jadwal/:id')
  changeReview(@Param('id') id: string) {
    return this.pengelola.changeReview(id);
  }

  @Post('pengajuan-jadwal/:id')
  @HttpCode(200)
  decideChange(@Param('id') id: string, @Body() dto: ChangeDecisionDto) {
    return this.pengelola.decideChange(id, dto);
  }

  @Get('presensi')
  attendanceOverview(@Query('bulan') month?: string) {
    return this.pengelola.attendanceOverview(month);
  }

  @Post('presensi/final')
  @HttpCode(200)
  finalize(@Body() dto: MonthDto) {
    return this.pengelola.finalizeAttendance(dto.bulan);
  }

  /** Temuan #46: daftar & keputusan pengajuan koreksi presensi tutor. */
  @Get('koreksi-presensi')
  corrections(@Query('status') status?: string) {
    return this.pengelola.corrections(status);
  }

  /** TL-4: detail satu pengajuan koreksi presensi. */
  @Get('koreksi-presensi/:id')
  correction(@Param('id') id: string) {
    return this.pengelola.correction(id);
  }

  @Post('koreksi-presensi/:id')
  @HttpCode(200)
  decideCorrection(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CorrectionDecisionDto,
  ) {
    return this.pengelola.decideCorrection(user.id, id, dto);
  }

  @Get('presensi/:id/keberatan')
  objection(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.pengelola.objection(user.id, id);
  }

  @Post('presensi/:id/keberatan')
  @HttpCode(200)
  reviewObjection(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ObjectionReviewDto,
  ) {
    return this.pengelola.reviewObjection(user.id, id, dto);
  }

  @Get('honor')
  honorRecap(@Query('bulan') month?: string) {
    return this.pengelola.honorRecap(month);
  }

  @Post('honor/hitung')
  @HttpCode(200)
  calculateHonor(@Body() dto: MonthDto) {
    return this.pengelola.calculateHonor(dto.bulan);
  }

  @Get('honor/:bulan/:tutorId')
  honorDetail(
    @Param('bulan') month: string,
    @Param('tutorId') tutorId: string,
  ) {
    return this.pengelola.honorDetail(month, tutorId);
  }

  @Post('honor/:bulan/:tutorId/bayar')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('proof'))
  payHonor(
    @CurrentUser() user: AuthUser,
    @Param('bulan') month: string,
    @Param('tutorId') tutorId: string,
    @Body() dto: PayHonorDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.pengelola.recordHonorPayment(
      user.id,
      month,
      tutorId,
      dto,
      file,
    );
  }

  // ---------- Data Master · Tutor & Siswa ----------

  @Get('tutor')
  tutors(
    @Query('query') query?: string,
    @Query('subject') subject?: string,
    @Query('district') district?: string,
    @Query('city') city?: string,
    @Query('status') status?: string,
  ) {
    return this.pengelola.tutors({ query, subject, district, city, status });
  }

  @Post('tutor')
  createTutor(@Body() dto: TutorInputDto) {
    return this.pengelola.createTutor(dto);
  }

  @Get('tutor/:id')
  tutor(@Param('id') id: string) {
    return this.pengelola.tutor(id);
  }

  @Put('tutor/:id')
  updateTutor(@Param('id') id: string, @Body() dto: TutorInputDto) {
    return this.pengelola.updateTutor(id, dto);
  }

  /** Temuan #52 (opsional): pengelola mengunggah foto tutor. */
  @Put('tutor/:id/foto')
  @UseInterceptors(FileInterceptor('file'))
  async uploadTutorAvatar(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const userId = await this.pengelola.tutorUserId(id);
    return this.avatars.uploadFor(userId, file);
  }

  @Patch('tutor/:id/status')
  setTutorStatus(@Param('id') id: string, @Body() dto: StatusDto) {
    return this.pengelola.setTutorStatus(id, dto.status);
  }

  @Get('siswa')
  students(
    @Query('query') query?: string,
    @Query('subject') subject?: string,
    @Query('district') district?: string,
    @Query('city') city?: string,
    @Query('status') status?: string,
  ) {
    return this.pengelola.students({ query, subject, district, city, status });
  }

  @Get('siswa/:id')
  student(@Param('id') id: string) {
    return this.pengelola.student(id);
  }

  @Patch('siswa/:id/status')
  setStudentStatus(@Param('id') id: string, @Body() dto: StatusDto) {
    return this.pengelola.setStudentStatus(id, dto.status);
  }

  @Patch('siswa/:id/lokasi')
  setStudentLocation(@Param('id') id: string, @Body() dto: StudentLocationDto) {
    return this.pengelola.setStudentLocation(id, dto);
  }

  // ---------- Manajemen Akun ----------

  @Get('akun/siswa')
  linkableStudents() {
    return this.pengelola.linkableStudents();
  }

  @Get('akun')
  accounts(@Query('peran') role?: string, @Query('q') query?: string) {
    return this.pengelola.accounts({ role, query });
  }

  @Post('akun')
  createAccount(@Body() dto: AccountInputDto) {
    return this.pengelola.createAccount(dto);
  }

  @Get('akun/:id')
  account(@Param('id') id: string) {
    return this.pengelola.account(id);
  }

  @Put('akun/:id')
  updateAccount(@Param('id') id: string, @Body() dto: AccountInputDto) {
    return this.pengelola.updateAccount(id, dto);
  }

  @Post('akun/:id/reset-password')
  @HttpCode(200)
  resetAccountPassword(@Param('id') id: string) {
    return this.pengelola.resetAccountPassword(id);
  }

  @Patch('akun/:id/status')
  setAccountStatus(@Param('id') id: string, @Body() dto: StatusDto) {
    return this.pengelola.setAccountStatus(id, dto.status);
  }

  @Put('akun/:id/siswa')
  linkStudents(@Param('id') id: string, @Body() dto: LinkStudentsDto) {
    return this.pengelola.linkStudents(id, dto);
  }

  // ---------- Rekap & Riwayat Les ----------

  @Get('riwayat-les')
  lessonRecap(
    @Query('bulan') month?: string,
    @Query('tutorId') tutorId?: string,
    @Query('siswaId') studentId?: string,
  ) {
    return this.pengelola.lessonRecap({ month, tutorId, studentId });
  }

  // ---------- Laporan Keuangan ----------

  @Get('laporan-keuangan')
  financeSummary(@Query('bulan') month?: string) {
    return this.pengelola.financeSummary(month);
  }

  @Post('laporan-keuangan/unduh')
  @HttpCode(200)
  generateReport(@CurrentUser() user: AuthUser, @Body() dto: ReportDto) {
    return this.pengelola.generateReport(user.id, dto);
  }

  // ---------- Data master: mata pelajaran & jenis sesi ----------

  @Get('mata-pelajaran')
  subjects(@Query('level') level?: string) {
    return this.master.subjects(false, level);
  }

  @Post('mata-pelajaran')
  createSubject(@Body() dto: CreateSubjectDto) {
    return this.master.createSubject(dto);
  }

  @Put('mata-pelajaran/:id')
  updateSubject(@Param('id') id: string, @Body() dto: UpdateSubjectDto) {
    return this.master.updateSubject(id, dto);
  }

  @Delete('mata-pelajaran/:id')
  deleteSubject(@Param('id') id: string) {
    return this.master.deleteSubject(id);
  }

  @Get('jenis-sesi')
  sessionTypes() {
    return this.master.sessionTypes(false);
  }

  @Post('jenis-sesi')
  createSessionType(@Body() dto: CreateSessionTypeDto) {
    return this.master.createSessionType(dto);
  }

  @Put('jenis-sesi/:id')
  updateSessionType(
    @Param('id') id: string,
    @Body() dto: UpdateSessionTypeDto,
  ) {
    return this.master.updateSessionType(id, dto);
  }

  @Delete('jenis-sesi/:id')
  deleteSessionType(@Param('id') id: string) {
    return this.master.deleteSessionType(id);
  }

  // ---------- Penerbitan tagihan (temuan #42) ----------

  @Post('tagihan/terbitkan')
  @HttpCode(200)
  issueBills(@Body() dto: IssueBillsDto) {
    return this.pengelola.issueBills(dto.month);
  }

  @Get('tagihan')
  studentBills(
    @Query('periode') periode?: string,
    @Query('bulan') month?: string,
  ) {
    return this.pengelola.studentBills(periode ?? month);
  }

  @Get('tagihan/:id')
  studentBill(@Param('id') id: string) {
    return this.pengelola.studentBill(id);
  }

  @Post('tagihan/:id/pembayaran')
  @HttpCode(200)
  // Temuan #35: bukti pembayaran boleh dikirim sebagai multipart `proof`
  // (seperti honor). JSON lama tanpa file tetap diterima.
  @UseInterceptors(FileInterceptor('proof'))
  manualPayment(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ManualPaymentDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.pengelola.recordManualPayment(user.id, id, dto, file);
  }

  /** Temuan #37b: jalankan job pengingat tanpa menunggu jadwal cron. */
  @Post('pengingat/jalankan')
  @HttpCode(200)
  runReminders() {
    return this.pengelola.runReminders();
  }

  // ---------- Pengaturan Notifikasi ----------

  @Get('pengaturan-notifikasi')
  notificationSettings() {
    return this.pengelola.notificationSettings();
  }

  @Get('pengaturan-notifikasi/:id')
  notificationSetting(@Param('id') id: string) {
    return this.pengelola.notificationSetting(id);
  }

  @Put('pengaturan-notifikasi/:id')
  saveNotificationSetting(
    @Param('id') id: string,
    @Body() dto: SettingInputDto,
  ) {
    return this.pengelola.saveNotificationSetting(id, dto);
  }

  // ---------- Riwayat Notifikasi ----------

  @Get('riwayat-notifikasi')
  notificationLogs(
    @Query('status') status?: string,
    @Query('jenis') jenis?: string,
    @Query('periode') periode?: string,
  ) {
    return this.pengelola.notificationLogs({ status, kind: jenis, period: periode });
  }

  @Post('riwayat-notifikasi/kirim-ulang')
  @HttpCode(200)
  resendAllNotifications(@Body() dto: ResendAllDto) {
    return this.pengelola.resendAllNotifications(dto);
  }

  @Get('riwayat-notifikasi/:id')
  notificationLog(@Param('id') id: string) {
    return this.pengelola.notificationLog(id);
  }

  @Post('riwayat-notifikasi/:id/kirim-ulang')
  @HttpCode(200)
  resendNotification(@Param('id') id: string) {
    return this.pengelola.resendNotification(id);
  }

  @Get('notifikasi')
  notifications(@CurrentUser() user: AuthUser) {
    return this.pengelola.listNotifications(user.id);
  }

  @Post('notifikasi/:id/dibaca')
  @HttpCode(200)
  markRead(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.pengelola.markRead(user.id, id);
  }

  @Post('notifikasi/dibaca-semua')
  @HttpCode(200)
  markAllRead(@CurrentUser() user: AuthUser) {
    return this.pengelola.markAllRead(user.id);
  }

  @Post('notifikasi/:id/read')
  @HttpCode(200)
  markReadAlias(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.pengelola.markRead(user.id, id);
  }

  @Post('notifikasi/read-all')
  @HttpCode(200)
  markAllReadAlias(@CurrentUser() user: AuthUser) {
    return this.pengelola.markAllRead(user.id);
  }
}
