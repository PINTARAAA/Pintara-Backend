import {
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

/** Temuan #44: formulir minat dari landing page. */
export class ConsultationDto {
  @IsString() @MinLength(1) parentName!: string;
  @IsString() @MinLength(1) whatsapp!: string;
  @IsEmail() @IsOptional() email?: string;
  @IsString() @IsOptional() studentLevel?: string;
  @IsArray() @IsString({ each: true }) @IsOptional() subjectIds?: string[];
  @IsString() @IsOptional() district?: string;
  @IsString() @IsOptional() message?: string;
}

export class UpdateConsultationDto {
  @IsIn(['baru', 'dihubungi', 'jadi_akun', 'ditutup'])
  @IsOptional()
  status?: 'baru' | 'dihubungi' | 'jadi_akun' | 'ditutup';

  @IsString() @IsOptional() note?: string;
}
