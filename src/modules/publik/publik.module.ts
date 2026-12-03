import { Module } from '@nestjs/common';
import { SharedModule } from '../shared/shared.module';
import { PengelolaModule } from '../pengelola/pengelola.module';
import { ConsultationController, PublikController } from './publik.controller';

@Module({
  imports: [SharedModule, PengelolaModule],
  controllers: [PublikController, ConsultationController],
})
export class PublikModule {}
