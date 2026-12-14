import { Controller, Get, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { GeocodingService } from '../../infrastructure/geocoding/geocoding.service';
import { ReverseGeocodeDto, SearchLocationDto } from './lokasi.dto';

/**
 * Pratinjau lokasi untuk peta: reverse geocode (pin -> alamat) dan pencarian
 * alamat (teks -> kandidat + koordinat). Tidak menyimpan apa pun; penyimpanan
 * tetap lewat endpoint fitur masing-masing.
 */
@Controller('lokasi')
export class LokasiController {
  constructor(private readonly geocoding: GeocodingService) {}

  @Get('reverse')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  async reverse(@Query() dto: ReverseGeocodeDto) {
    const geo = await this.geocoding.reverse(dto.lat, dto.lng);
    return {
      address: geo?.address ?? null,
      district: geo?.district ?? null,
      city: geo?.city ?? null,
      lat: dto.lat,
      lng: dto.lng,
    };
  }

  @Get('search')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  search(@Query() dto: SearchLocationDto) {
    return this.geocoding.search(dto.q, dto.limit);
  }
}
