import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class RejectRegistrationDto {
  @IsString() @MinLength(1) reason!: string;
  @IsString() @MinLength(1) message!: string;
}

export class SelectTutorDto {
  @IsString() @MinLength(1) tutorId!: string;
}

export class SendOfferDto {
  @IsString() @MinLength(1) registrationId!: string;
  @IsString() @IsOptional() message?: string;
}

export class TariffRateDto {
  @IsString() @MinLength(1) level!: string;
  @IsString() @IsOptional() subject?: string | null;
  @IsInt() @Min(1) pricePerSession!: number;
}

export class SaveTariffsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TariffRateDto)
  rates!: TariffRateDto[];
}

export class IssueBillsDto {
  @IsString() @IsOptional() month?: string;
}

export class DeclineOfferDto {
  @IsString() @MinLength(1) reason!: string;
  @IsString() @IsOptional() note?: string;
}

export class ScheduleSessionDto {
  @IsString() @MinLength(1) subject!: string;
  @IsString() @MinLength(1) day!: string;
  @IsString() @MinLength(1) start!: string;
  @IsString() @MinLength(1) end!: string;
}

export class SaveScheduleDto {
  @IsObject() draft!: Record<string, any>;
  @IsArray() @ValidateNested({ each: true }) @Type(() => ScheduleSessionDto)
  sessions!: ScheduleSessionDto[];
  @IsString() @MinLength(1) effectiveFrom!: string;
}

/** Temuan #46: keputusan pengelola atas koreksi presensi tutor. */
export class CorrectionDecisionDto {
  @IsIn(['setujui', 'tolak']) decision!: 'setujui' | 'tolak';
  @IsString() @IsOptional() note?: string;
}

/** Temuan #45: usulan hari/jam lain saat tidak ada tutor cocok. */
export class ProposeScheduleDto {
  @IsArray() @IsString({ each: true }) days!: string[];
  @IsString() @MinLength(1) startTime!: string;
  @IsString() @IsOptional() note?: string;
}

/** Temuan #49: keputusan pengelola atas pengajuan berhenti/cuti. */
export class StopDecisionDto {
  @IsIn(['setujui', 'tolak']) decision!: 'setujui' | 'tolak';
  @IsString() @IsOptional() note?: string;
}

export class ChangeDecisionDto {
  @IsBoolean() approved!: boolean;
}

export class ObjectionReviewDto {
  @IsBoolean() corrected!: boolean;
  @IsString() @IsOptional() actualStart?: string;
  @IsString() @IsOptional() actualEnd?: string;
  @IsString() @IsOptional() note?: string;
}

export class MonthDto {
  @IsString() @IsOptional() bulan?: string;
}

export class PayHonorDto {
  @IsString() @MinLength(1) method!: string;
  @IsString() @MinLength(1) paidAt!: string;
  @Type(() => Number) @IsNumber() @Min(1) amount!: number;
}

export class RegistrationEditDto {
  @IsString() @IsOptional() studentName?: string;
  @IsString() @IsOptional() grade?: string;
  @IsString() @IsOptional() school?: string;
  @IsString() @IsOptional() address?: string;
  @Type(() => Number) @IsNumber() @IsOptional() @Min(-90) @Max(90) lat?: number;
  @Type(() => Number) @IsNumber() @IsOptional() @Min(-180) @Max(180) lng?: number;
  @IsString() @IsOptional() parentName?: string;
  // Temuan #17: sapaan boleh diperbaiki manual, tidak ditebak dari nama.
  @IsString() @IsOptional() parentSalutation?: string;
  @IsString() @IsOptional() parentPhone?: string;
  @IsArray() @IsString({ each: true }) @IsOptional() subjects?: string[];
  @IsArray() @IsString({ each: true }) @IsOptional() days?: string[];
  @IsString() @IsOptional() startTime?: string;
  @IsString() @IsOptional() frequency?: string;
  @IsString() @IsOptional() notes?: string;
}

export class StatusDto {
  @IsIn(['aktif', 'nonaktif']) status!: 'aktif' | 'nonaktif';
}

export class TutorInputDto {
  @IsString() @MinLength(1) name!: string;
  @IsString() @IsOptional() phone?: string;
  // Temuan #8: password sementara dikirim lewat email, jadi email wajib.
  @IsString() @MinLength(1) email!: string;
  @IsString() @IsOptional() education?: string;
  @IsArray() @IsString({ each: true }) subjects!: string[];
  @IsArray() @IsString({ each: true }) levels!: string[];
  @IsArray() @IsString({ each: true }) days!: string[];
  @IsString() @MinLength(1) from!: string;
  @IsString() @MinLength(1) until!: string;
  @IsString() @IsOptional() address?: string;
  @Type(() => Number) @IsNumber() @IsOptional() @Min(-90) @Max(90) lat?: number;
  @Type(() => Number) @IsNumber() @IsOptional() @Min(-180) @Max(180) lng?: number;
  @Type(() => Number) @IsNumber() @Min(0) rate!: number;
}

export class AccountInputDto {
  @IsIn(['wali', 'tutor', 'pengelola']) role!: 'wali' | 'tutor' | 'pengelola';
  @IsString() @MinLength(1) name!: string;
  @IsString() @MinLength(1) email!: string;
  @IsString() @MinLength(1) username!: string;
  @IsString() @IsOptional() phone?: string;
  // Lokasi akun (wali/pengelola/admin). Tutor punya lokasi di profil tutor.
  @IsString() @IsOptional() address?: string;
  @Type(() => Number) @IsNumber() @IsOptional() @Min(-90) @Max(90) lat?: number;
  @Type(() => Number) @IsNumber() @IsOptional() @Min(-180) @Max(180) lng?: number;
  @IsArray() @IsString({ each: true }) @IsOptional() studentIds?: string[];
}

/** Lokasi murid diperbarui pengelola (alamat teks + koordinat peta). */
export class StudentLocationDto {
  @IsString() @IsOptional() address?: string;
  @Type(() => Number) @IsNumber() @IsOptional() @Min(-90) @Max(90) lat?: number;
  @Type(() => Number) @IsNumber() @IsOptional() @Min(-180) @Max(180) lng?: number;
}

export class LinkStudentsDto {
  @IsArray() @IsString({ each: true }) siswaIds!: string[];
}

export class ManualPaymentDto {
  @Type(() => Number) @IsNumber() @Min(1) amount!: number;
  @IsString() @MinLength(1) paidAt!: string;
  @IsIn(['Tunai di LBB', 'Transfer bank']) method!: string;
  // Bentuk lama (JSON): hanya nama + ukuran. Bila file dikirim sebagai
  // multipart `proof`, nilai ini diabaikan.
  @IsOptional() @IsObject() proof?: { name?: string; size?: number };
  // Temuan #35: rujukan file yang sudah diunggah (`POST /files`).
  @IsString() @IsOptional() proofFileId?: string;
}

export class ReportDto {
  @IsString() @MinLength(1) month!: string;
  @IsIn(['ringkasan', 'tagihan', 'honor', 'lengkap']) type!:
    | 'ringkasan'
    | 'tagihan'
    | 'honor'
    | 'lengkap';
  @IsIn(['pdf', 'xlsx']) format!: 'pdf' | 'xlsx';
}

export class SettingTimingDto {
  @IsIn(['sebelum_sesi', 'setelah_sesi', 'kejadian']) kind!: string;
  // Temuan #39a: tiap bentuk `timing` punya field wajibnya sendiri.
  // sebelum_sesi: hoursBefore 1–72 jam.
  @ValidateIf((dto: SettingTimingDto) => dto.kind === 'sebelum_sesi')
  @Type(() => Number) @IsInt({ message: 'hoursBefore wajib diisi angka 1–72' })
  @Min(1, { message: 'hoursBefore wajib diisi angka 1–72' })
  @Max(72, { message: 'hoursBefore wajib diisi angka 1–72' })
  hoursBefore?: number;
  // setelah_sesi: daysAfter, time HH.mm, maxRepeat.
  @ValidateIf((dto: SettingTimingDto) => dto.kind === 'setelah_sesi')
  @Type(() => Number) @IsInt({ message: 'daysAfter wajib diisi angka ≥ 1' })
  @Min(1, { message: 'daysAfter wajib diisi angka ≥ 1' })
  @Max(30, { message: 'daysAfter maksimal 30' })
  daysAfter?: number;
  @ValidateIf((dto: SettingTimingDto) => dto.kind === 'setelah_sesi')
  @Matches(/^([01]\d|2[0-3])\.[0-5]\d$/, {
    message: 'time wajib berformat HH.mm',
  })
  time?: string;
  @ValidateIf((dto: SettingTimingDto) => dto.kind === 'setelah_sesi')
  @Type(() => Number) @IsInt({ message: 'maxRepeat wajib diisi angka ≥ 1' })
  @Min(1, { message: 'maxRepeat wajib diisi angka ≥ 1' })
  @Max(10, { message: 'maxRepeat maksimal 10' })
  maxRepeat?: number;
}

export class SettingInputDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsIn(['whatsapp', 'email', 'aplikasi']) channel?: string;
  @IsOptional() @ValidateNested() @Type(() => SettingTimingDto)
  timing?: SettingTimingDto;
  @IsOptional() @IsString() @MaxLength(500) template?: string;
}

export class ResendAllDto {
  @IsOptional() @IsString() jenis?: string;
  @IsOptional()
  @IsIn(['hari-ini', '7-hari', 'bulan-ini', 'bulan-lalu'])
  periode?: 'hari-ini' | '7-hari' | 'bulan-ini' | 'bulan-lalu';
}
