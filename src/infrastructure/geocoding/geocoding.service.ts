import { Injectable, Logger } from '@nestjs/common';
import { env } from '../../config/env';
import { RedisService } from '../redis/redis.service';

export interface GeocodedLocation {
  address?: string;
  district?: string;
  city?: string;
}

export interface LocationInput {
  lat?: number | null;
  lng?: number | null;
  address?: string | null;
}

export interface ResolvedLocation {
  lat?: number;
  lng?: number;
  address?: string;
  district?: string;
  city?: string;
}

export interface LocationSuggestion extends GeocodedLocation {
  placeId: string;
  lat: number;
  lng: number;
}

interface NominatimAddress {
  county?: string;
  city?: string;
  municipality?: string;
  state_district?: string;
  city_district?: string;
  district?: string;
}

interface NominatimResponse {
  display_name?: string;
  address?: NominatimAddress;
}

interface NominatimSearchResult extends NominatimResponse {
  place_id?: number | string;
  lat?: string;
  lon?: string;
}

/**
 * Reverse geocoding koordinat -> alamat/distrik/kota memakai Nominatim (OSM).
 *
 * Nominatim mewajibkan User-Agent yang jelas dan maksimal ~1 request/detik.
 * Hasil di-cache di Redis agar titik yang sama tidak memanggil API berulang.
 * Bila provider tidak dikonfigurasi atau gagal, data disimpan apa adanya
 * tanpa menebak.
 */
@Injectable()
export class GeocodingService {
  private readonly logger = new Logger(GeocodingService.name);
  // Nominatim membatasi ~1 request/detik. Antrean sederhana per proses.
  private nextAllowedAt = 0;

  constructor(private readonly redis: RedisService) {}

  get enabled() {
    return Boolean(env.geocoding.url && env.geocoding.userAgent);
  }

  /** Petakan input koordinat/alamat menjadi patch field lokasi. */
  async resolve(input: LocationInput): Promise<ResolvedLocation> {
    const patch: ResolvedLocation = {};
    if (input.lat != null) patch.lat = input.lat;
    if (input.lng != null) patch.lng = input.lng;

    const userAddress = input.address?.trim();
    if (userAddress) patch.address = userAddress;

    if (!this.enabled || input.lat == null || input.lng == null) {
      return patch;
    }

    const geo = await this.reverse(input.lat, input.lng);
    if (!geo) return patch;

    // Alamat yang diketik user diutamakan; hasil geocoding hanya mengisi
    // bila alamat masih kosong.
    if (!patch.address && geo.address) patch.address = geo.address;
    if (geo.district) patch.district = geo.district;
    if (geo.city) patch.city = geo.city;
    return patch;
  }

  async reverse(lat: number, lng: number): Promise<GeocodedLocation | null> {
    if (!this.enabled) return null;

    const key = `geo:reverse:${lat.toFixed(5)},${lng.toFixed(5)}`;
    const cached = await this.redis.getJson<GeocodedLocation>(key);
    if (cached) return cached;

    const url = new URL('/reverse', env.geocoding.url);
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('lat', String(lat));
    url.searchParams.set('lon', String(lng));
    this.applyCommonParams(url);

    const body = await this.fetchJson<NominatimResponse>(
      url,
      `reverse ${lat},${lng}`,
    );
    if (!body) return null;
    const geo = this.map(body);
    if (geo) {
      await this.redis.setJson(key, geo, env.geocoding.cacheTtlSeconds);
    }
    return geo;
  }

  /** Cari alamat (forward geocoding) dari teks. */
  async search(query: string, limit?: number): Promise<LocationSuggestion[]> {
    const q = query.trim();
    if (!this.enabled || q.length < 3) return [];

    const max = Math.min(Math.max(limit ?? env.geocoding.searchLimit, 1), 10);
    const key = `geo:search:${q.toLowerCase()}:${max}`;
    const cached = await this.redis.getJson<LocationSuggestion[]>(key);
    if (cached) return cached;

    const url = new URL('/search', env.geocoding.url);
    url.searchParams.set('q', q);
    url.searchParams.set('limit', String(max));
    this.applyCommonParams(url);
    if (env.geocoding.viewbox) {
      url.searchParams.set('viewbox', env.geocoding.viewbox);
      if (env.geocoding.bounded) url.searchParams.set('bounded', '1');
    }

    const body = await this.fetchJson<NominatimSearchResult[]>(
      url,
      `search "${q}"`,
    );
    if (!body?.length) return [];

    const results = body
      .map((item) => this.mapSuggestion(item))
      .filter((item): item is LocationSuggestion => item !== null);
    if (results.length) {
      await this.redis.setJson(key, results, env.geocoding.cacheTtlSeconds);
    }
    return results;
  }

  private applyCommonParams(url: URL) {
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('accept-language', 'id');
    if (env.geocoding.countryCodes) {
      url.searchParams.set('countrycodes', env.geocoding.countryCodes);
    }
    if (env.geocoding.email) {
      url.searchParams.set('email', env.geocoding.email);
    }
  }

  private async fetchJson<T>(url: URL, label: string): Promise<T | null> {
    await this.waitForRateLimit();
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      env.geocoding.timeoutMs,
    );
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': env.geocoding.userAgent,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      if (!response.ok) {
        this.logger.warn(`Nominatim membalas ${response.status} (${label})`);
        return null;
      }
      return (await response.json()) as T;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Geocoding gagal (${label}): ${reason}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Jaga jarak minimal 1 detik antar panggilan Nominatim. */
  private async waitForRateLimit() {
    const now = Date.now();
    const wait = Math.max(0, this.nextAllowedAt - now);
    this.nextAllowedAt = Math.max(now, this.nextAllowedAt) + 1000;
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }

  private mapSuggestion(
    item: NominatimSearchResult,
  ): LocationSuggestion | null {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const geo = this.map(item) ?? {};
    return {
      placeId: String(item.place_id ?? `${lat},${lng}`),
      lat,
      lng,
      ...geo,
    };
  }

  private map(body: NominatimResponse): GeocodedLocation | null {
    const address = body.display_name?.trim();
    const parts = body.address ?? {};
    const city =
      parts.county ??
      parts.city ??
      parts.municipality ??
      parts.state_district ??
      undefined;
    const district =
      parts.city_district ??
      parts.district ??
      parts.municipality ??
      undefined;

    if (!address && !city && !district) return null;
    return {
      ...(address ? { address } : {}),
      ...(district ? { district: district.trim() } : {}),
      ...(city ? { city: city.trim() } : {}),
    };
  }
}
