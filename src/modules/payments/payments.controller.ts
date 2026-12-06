import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Post,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators';
import { ApiException } from '../../common/errors';
import { env } from '../../config/env';
import {
  PAYMENT_GATEWAY,
  PaymentGateway,
} from './payment-gateway.interface';
import { PaymentsService } from './payments.service';

/**
 * Notifikasi pembayaran dari gateway.
 *
 * Endpoint ini publik karena gateway tidak memakai JWT. Keaslian payload
 * diverifikasi oleh gateway masing-masing (Midtrans: `signature_key`).
 * `mock` hanya tersedia di luar production agar e2e/Bruno bisa menguji
 * idempotensi tanpa kredensial Midtrans.
 */
@Controller('publik/pembayaran')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  @Public()
  @SkipThrottle()
  @Post('midtrans')
  @HttpCode(200)
  midtrans(@Body() body: Record<string, any>) {
    if (this.gateway.provider !== 'midtrans') {
      throw ApiException.notFound('Notifikasi Midtrans tidak aktif.');
    }
    return this.payments.handleGatewayWebhook(body);
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('mock')
  @HttpCode(200)
  mock(@Body() body: Record<string, any>) {
    if (this.gateway.provider !== 'mock' || env.isProduction) {
      throw ApiException.notFound('Notifikasi mock tidak aktif.');
    }
    return this.payments.handleGatewayWebhook(body);
  }
}
