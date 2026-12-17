import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export class PendaftaranDto {
  @IsString() @MinLength(1) parentName!: string;
  @IsString() @MinLength(1) parentPhone!: string;
  // Temuan #17: opsional; frontend boleh mengirim sapaan pilihan pengguna.
  @IsString() @IsOptional() parentSalutation?: string;
  @IsString() @MinLength(1) studentName!: string;
  @IsString() @MinLength(1) grade!: string;
  @IsString() @MinLength(1) school!: string;
  @IsString() @MinLength(1) address!: string;
  @Type(() => Number) @IsNumber() @IsOptional() @Min(-90) @Max(90) lat?: number;
  @Type(() => Number) @IsNumber() @IsOptional() @Min(-180) @Max(180) lng?: number;
  @IsArray() @IsString({ each: true }) subjectIds!: string[];
  @IsString() @MinLength(1) sessionTypeId!: string;
  @IsString() @MinLength(1) frequency!: string;
  @IsString() @IsOptional() notes?: string;
  @IsArray() @IsString({ each: true }) days!: string[];
  @IsString() @MinLength(1) startTime!: string;
}

export class SubmitChangeDto {
  @IsString() @MinLength(1) routineId!: string;
  @IsString() @MinLength(1) scope!: string;
  @IsString() @MinLength(1) day!: string;
  @IsString() @MinLength(1) startTime!: string;
  @IsString() @MinLength(1) reason!: string;
}

export class ObjectionDto {
  @IsString() @MinLength(1) reason!: string;
}

export class ReviewDto {
  @IsInt() @Min(1) @Max(5) rating!: number;
  @IsString() @IsOptional() comment?: string;
}

export class PayBillDto {
  @IsNumber() @Min(1) nominal!: number;
  @IsBoolean() @IsOptional() simulateFailure?: boolean;
  /**
   * Hanya untuk mock gateway: transaksi dibuat `menunggu` agar webhook dan
   * idempotensi bisa diuji tanpa akun Midtrans. Diabaikan pada mode Midtrans.
   */
  @IsBoolean() @IsOptional() simulatePending?: boolean;
}

/** Temuan #48: wali memperbarui kontak sendiri. */
export class WaliAccountDto {
  @IsString() @IsOptional() whatsapp?: string;
  @IsEmail() @IsOptional() email?: string;
  @IsString() @IsOptional() address?: string;
  @Type(() => Number) @IsNumber() @IsOptional() @Min(-90) @Max(90) lat?: number;
  @Type(() => Number) @IsNumber() @IsOptional() @Min(-180) @Max(180) lng?: number;
}

/** Temuan #45: usulan jadwal dari pengelola / jawaban wali. */
export class ProposalInputDto {
  @IsArray() @IsString({ each: true }) days!: string[];
  @IsString() @MinLength(1) startTime!: string;
  @IsString() @IsOptional() note?: string;
}

export class ProposalDecisionDto {
  @IsString() @IsOptional() note?: string;
}

/** Temuan #49: pengajuan berhenti atau cuti les. */
export class StopRequestDto {
  @IsIn(['berhenti', 'cuti']) type!: 'berhenti' | 'cuti';
  @IsString() @MinLength(1) effectiveFrom!: string;
  @IsString() @IsOptional() until?: string | null;
  @IsString() @MinLength(1) reason!: string;
}

export class BelumDigunakanDto {
  @IsOptional() _?: string;
}
