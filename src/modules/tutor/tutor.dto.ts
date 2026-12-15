import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsInt,
  IsObject,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

class AttachmentDto {
  @IsString() @MinLength(1) name!: string;
  @IsNumber() @Min(1) size!: number;
  // Temuan #27: frontend boleh mengirim referensi file hasil unggah agar
  // backend menyimpan `attachmentId`, bukan sekadar nama + ukuran.
  @IsString() @IsOptional() id?: string;
  @IsString() @IsOptional() url?: string;
}

export class AttendanceDto {
  @IsBoolean() held!: boolean;
  @IsString() @IsOptional() actualStart?: string;
  @IsString() @IsOptional() actualEnd?: string;
  @IsBoolean() @IsOptional() studentPresent?: boolean;
  @IsString() @IsOptional() topic?: string;
  @IsString() @IsOptional() notes?: string;
  @IsOptional() @ValidateNested() @Type(() => AttachmentDto)
  attachment?: AttachmentDto;
  @IsString() @IsOptional() cancelReason?: string;
}

export class TutorChangeDto {
  // Legacy: ID pasangan (dipakai frontend saat ini). Kontrak baru: ID
  // PairSession. Salah satu wajib ada.
  @IsString() @IsOptional() routineId?: string;
  @IsString() @IsOptional() sessionId?: string;
  @IsString() @IsOptional() subjectId?: string;
  @IsString() @MinLength(1) scope!: string;
  @IsString() @MinLength(1) day!: string;
  @IsString() @MinLength(1) startTime!: string;
  @IsString() @MinLength(1) reason!: string;
}

/** Temuan #48: tutor memperbarui kontak sendiri. */
export class TutorAccountDto {
  @IsString() @IsOptional() whatsapp?: string;
  @IsEmail() @IsOptional() email?: string;
  @IsString() @IsOptional() address?: string;
  @Type(() => Number) @IsNumber() @IsOptional() @Min(-90) @Max(90) lat?: number;
  @Type(() => Number) @IsNumber() @IsOptional() @Min(-180) @Max(180) lng?: number;
}

/** Temuan #48: hari/jam/mapel/jenjang yang bersedia diajar. */
export class TutorAvailabilityDto {
  @IsArray() @IsString({ each: true }) @IsOptional() days?: string[];
  @IsString() @IsOptional() availableFrom?: string;
  @IsString() @IsOptional() availableUntil?: string;
  @IsArray() @IsString({ each: true }) @IsOptional() subjectIds?: string[];
  @IsArray() @IsString({ each: true }) @IsOptional() levels?: string[];
}

/** Temuan #50: konfirmasi honor diterima / laporan selisih. */
export class HonorConfirmDto {
  @IsBoolean() received!: boolean;
  @IsString() @IsOptional() note?: string;
}

/** Temuan #46: pengajuan koreksi presensi oleh tutor. */
export class CorrectionDto {
  @IsObject() changes!: Record<string, any>;
  @IsString() @MinLength(1) reason!: string;
}

/** Temuan #47: klarifikasi tutor atas keberatan wali. */
export class ClarificationDto {
  @IsString() @MinLength(1) message!: string;
}

/** Temuan #41: alasan penolakan penawaran mengikuti pilihan di frontend. */
export class DeclineOfferTutorDto {
  @IsString() @MinLength(1) reason!: string;
  @IsString() @IsOptional() note?: string;
}

export class TutorReviewDto {
  @IsInt() @Min(1) @Max(5) rating!: number;
  @IsString() @IsOptional() comment?: string;
}
