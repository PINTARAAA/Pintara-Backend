import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { WaliService } from './wali.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { ConfirmChangeDto } from '../shared/schedule-change.dto';
import { ReceiptService } from './receipt.service';
import { MasterDataService } from '../shared/master-data.service';
import {
  ObjectionDto,
  PayBillDto,
  PendaftaranDto,
  ProposalDecisionDto,
  ReviewDto,
  StopRequestDto,
  SubmitChangeDto,
  WaliAccountDto,
} from './wali.dto';

@Roles('wali')
@Controller('wali')
export class WaliController {
  constructor(
    private readonly wali: WaliService,
    private readonly receipts: ReceiptService,
    private readonly storage: StorageService,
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
  dashboard(
    @CurrentUser() user: AuthUser,
    @Query('siswa') studentId?: string,
  ) {
    return this.wali.dashboard(user.id, studentId);
  }

  @Get('profil')
  profile(@CurrentUser() user: AuthUser) {
    return this.wali.profile(user.id);
  }

  @Get('akun')
  account(@CurrentUser() user: AuthUser) {
    return this.wali.account(user.id);
  }

  /** Temuan #48: perbarui kontak sendiri. */
  @Put('akun')
  updateAccount(
    @CurrentUser() user: AuthUser,
    @Body() dto: WaliAccountDto,
  ) {
    return this.wali.updateAccount(user.id, dto);
  }

  @Get('pendaftaran/defaults')
  registrationDefaults(@CurrentUser() user: AuthUser) {
    return this.wali.registrationDefaults(user.id);
  }

  @Post('pendaftaran')
  @HttpCode(200)
  submitRegistration(
    @CurrentUser() user: AuthUser,
    @Body() dto: PendaftaranDto,
  ) {
    return this.wali.submitRegistration(user.id, dto);
  }

  @Get('pendaftaran/terbaru')
  latestRegistration(@CurrentUser() user: AuthUser) {
    return this.wali.registrationStatus(user.id);
  }

  @Get('pendaftaran')
  registrations(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
  ) {
    return this.wali.registrations(user.id, status);
  }

  @Get('pendaftaran/:id')
  registrationStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.wali.registrationStatus(user.id, id);
  }

  /** Temuan #45: jawaban wali atas usulan jadwal pengelola. */
  @Post('pendaftaran/:id/usulan-jadwal/terima')
  @HttpCode(200)
  acceptProposal(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.wali.acceptProposal(user.id, id);
  }

  @Post('pendaftaran/:id/usulan-jadwal/tolak')
  @HttpCode(200)
  declineProposal(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ProposalDecisionDto,
  ) {
    return this.wali.declineProposal(user.id, id, dto.note);
  }

  /** Temuan #49: ajukan berhenti/cuti per sesi rutin. */
  @Post('jadwal/:routineId/berhenti')
  @HttpCode(200)
  stopRequest(
    @CurrentUser() user: AuthUser,
    @Param('routineId') routineId: string,
    @Body() dto: StopRequestDto,
  ) {
    return this.wali.submitStopRequest(user.id, routineId, dto);
  }

  @Get('jadwal')
  schedule(
    @CurrentUser() user: AuthUser,
    @Query('siswa') studentId?: string,
  ) {
    return this.wali.schedule(user.id, studentId);
  }

  /** TL-1: daftar pengajuan berhenti/cuti milik wali. */
  @Get('pengajuan-berhenti')
  stopRequests(
    @CurrentUser() user: AuthUser,
    @Query('siswa') studentId?: string,
  ) {
    return this.wali.stopRequests(user.id, studentId);
  }

  /** TL-2: detail satu pengajuan berhenti/cuti milik wali. */
  @Get('pengajuan-berhenti/:id')
  stopRequestDetail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.wali.stopRequest(user.id, id);
  }

  @Get('jadwal/rutin/:id')
  routine(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.wali.routine(user, id);
  }

  // Alias sesuai kontrak frontend: getRoutine(id) -> GET /wali/jadwal/:id
  @Get('jadwal/:id')
  routineAlias(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.wali.routine(user, id);
  }

  @Post('pengajuan-jadwal')
  @HttpCode(200)
  submitChange(
    @CurrentUser() user: AuthUser,
    @Body() dto: SubmitChangeDto,
  ) {
    return this.wali.submitChange(user, dto);
  }

  @Get('pengajuan-jadwal/:id')
  changeRequest(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.wali.changeRequest(user, id);
  }

  /** Konfirmasi pengajuan perubahan jadwal yang diajukan tutor. */
  @Post('pengajuan-jadwal/:id/konfirmasi')
  @HttpCode(200)
  confirmChange(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ConfirmChangeDto,
  ) {
    return this.wali.confirmChange(user, id, dto);
  }

  @Get('presensi')
  attendance(
    @CurrentUser() user: AuthUser,
    @Query('siswa') studentId?: string,
  ) {
    return this.wali.attendance(user.id, studentId);
  }

  @Get('presensi/:id')
  session(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.wali.session(user, id);
  }

  @Post('presensi/:id/setujui')
  @HttpCode(200)
  approve(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.wali.approveSession(user, id);
  }

  @Post('presensi/:id/keberatan')
  @HttpCode(200)
  objection(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ObjectionDto,
  ) {
    return this.wali.objection(user, id, dto);
  }

  @Post('presensi/:id/ulasan')
  @HttpCode(200)
  review(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ReviewDto,
  ) {
    return this.wali.reviewSession(user, id, dto);
  }

  @Get('riwayat-les')
  lessonHistory(
    @CurrentUser() user: AuthUser,
    @Query('siswa') studentId?: string,
    @Query('bulan') month?: string,
  ) {
    return this.wali.lessonHistory(user.id, studentId, month);
  }

  @Get('tagihan')
  bills(@CurrentUser() user: AuthUser) {
    return this.wali.bills(user.id);
  }

  @Get('tagihan/:id')
  bill(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.wali.bill(user.id, id);
  }

  @Post('tagihan/:id/pembayaran')
  @HttpCode(200)
  pay(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: PayBillDto,
  ) {
    return this.wali.createPayment(user.id, id, dto);
  }

  // Alias sesuai kontrak frontend: createPayment -> POST /wali/tagihan/:id/bayar
  @Post('tagihan/:id/bayar')
  @HttpCode(200)
  payAlias(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: PayBillDto,
  ) {
    return this.wali.createPayment(user.id, id, dto);
  }

  @Get('pembayaran')
  payments(@CurrentUser() user: AuthUser) {
    return this.wali.payments(user.id);
  }

  @Get('pembayaran/:trxId')
  paymentResult(
    @CurrentUser() user: AuthUser,
    @Param('trxId') trxId: string,
  ) {
    return this.wali.paymentResult(user.id, trxId);
  }

  /** Temuan #54 (opsional): unduh kuitansi PDF satu transaksi. */
  @Get('pembayaran/:trxId/kuitansi')
  async receipt(
    @CurrentUser() user: AuthUser,
    @Param('trxId') trxId: string,
  ) {
    const file = await this.receipts.build(user.id, trxId);
    const saved = await this.storage.saveBuffer(
      file.buffer,
      file.name,
      file.mime,
      user.id,
    );
    return { name: saved.name, size: saved.size, url: saved.url };
  }

  @Get('notifikasi')
  notifications(@CurrentUser() user: AuthUser) {
    return this.wali.listNotifications(user.id);
  }

  @Post('notifikasi/:id/read')
  @HttpCode(200)
  markRead(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.wali.markRead(user.id, id);
  }

  @Post('notifikasi/read-all')
  @HttpCode(200)
  markAllRead(@CurrentUser() user: AuthUser) {
    return this.wali.markAllRead(user.id);
  }

  @Post('notifikasi/:id/dibaca')
  @HttpCode(200)
  markReadAlias(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.wali.markRead(user.id, id);
  }

  @Post('notifikasi/dibaca-semua')
  @HttpCode(200)
  markAllReadAlias(@CurrentUser() user: AuthUser) {
    return this.wali.markAllRead(user.id);
  }
}
