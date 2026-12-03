import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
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
  @IsString() @IsOptional() subject?: string;
  @IsString() @MinLength(1) scope!: string;
  @IsString() @MinLength(1) day!: string;
  @IsString() @MinLength(1) startTime!: string;
  @IsString() @MinLength(1) reason!: string;
}

export class TutorReviewDto {
  @IsInt() @Min(1) @Max(5) rating!: number;
  @IsString() @IsOptional() comment?: string;
}
