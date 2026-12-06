import { Module } from '@nestjs/common';
import { SharedModule } from '../shared/shared.module';
import { PengelolaModule } from '../pengelola/pengelola.module';
import { PaymentsModule } from '../payments/payments.module';
import { ConsultationController, PublikController } from './publik.controller';

@Module({
  imports: [SharedModule, PengelolaModule, PaymentsModule],
  controllers: [PublikController, ConsultationController],
})
export class PublikModule {}
