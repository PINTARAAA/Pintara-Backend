import { Module } from '@nestjs/common';
import { env } from '../../config/env';
import { SharedModule } from '../shared/shared.module';
import { MidtransGateway } from './midtrans.gateway';
import { MockGateway } from './mock.gateway';
import { PAYMENT_GATEWAY } from './payment-gateway.interface';
import { PaymentsController } from './payments.controller';
import { PaymentsScheduler } from './payments.scheduler';
import { PaymentsService } from './payments.service';

/**
 * Modul pembayaran gateway.
 *
 * Provider dipilih sekali saat boot dari `PAYMENT_PROVIDER`. Default `mock`
 * agar lokal/CI tetap berjalan tanpa kredensial Midtrans. WaliService dan
 * webhook publik memakai `PaymentsService`, bukan SDK gateway secara langsung.
 */
@Module({
  imports: [SharedModule],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    PaymentsScheduler,
    MockGateway,
    MidtransGateway,
    {
      provide: PAYMENT_GATEWAY,
      inject: [MockGateway, MidtransGateway],
      useFactory: (mock: MockGateway, midtrans: MidtransGateway) =>
        env.payment.provider === 'midtrans' ? midtrans : mock,
    },
  ],
  exports: [PaymentsService],
})
export class PaymentsModule {}
