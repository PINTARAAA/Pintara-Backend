import { Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class ReverseGeocodeDto {
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat!: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng!: number;
}

export class SearchLocationDto {
  @IsString() @MinLength(3) @MaxLength(200) q!: string;
  @Type(() => Number) @IsInt() @IsOptional() @Min(1) @Max(10)
  limit?: number;
}
