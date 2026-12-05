import { IsBoolean, IsOptional, IsString } from 'class-validator';

/**
 * Konfirmasi pihak lawan pengaju atas perubahan jadwal.
 *
 * Wali mengonfirmasi pengajuan tutor, dan tutor mengonfirmasi pengajuan wali.
 */
export class ConfirmChangeDto {
  @IsBoolean() approved!: boolean;
  @IsString() @IsOptional() note?: string;
}
