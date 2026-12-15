import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export const STUDY_LEVELS = ['SD', 'SMP', 'SMA'] as const;

export class CreateSubjectDto {
  @IsString() @MinLength(1) name!: string;
  @IsArray() @IsIn(STUDY_LEVELS, { each: true }) levels!: string[];
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(9999) sortOrder?: number;
}

export class UpdateSubjectDto {
  @IsOptional() @IsString() @MinLength(1) name?: string;
  @IsOptional() @IsArray() @IsIn(STUDY_LEVELS, { each: true }) levels?: string[];
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(9999) sortOrder?: number;
}

export class CreateSessionTypeDto {
  @IsString() @MinLength(1) name!: string;
  @IsOptional() @IsInt() @Min(15) @Max(600) durationMinutes?: number;
  @IsInt() @Min(1) pricePerSession!: number;
  @IsInt() @Min(0) tutorHonorPerSession!: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(9999) sortOrder?: number;
}

export class UpdateSessionTypeDto {
  @IsOptional() @IsString() @MinLength(1) name?: string;
  @IsOptional() @IsInt() @Min(15) @Max(600) durationMinutes?: number;
  @IsOptional() @IsInt() @Min(1) pricePerSession?: number;
  @IsOptional() @IsInt() @Min(0) tutorHonorPerSession?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(9999) sortOrder?: number;
}
