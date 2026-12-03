import { Module } from '@nestjs/common';
import { SharedModule } from '../shared/shared.module';
import { WaliController } from './wali.controller';
import { WaliService } from './wali.service';
import { ReceiptService } from './receipt.service';

@Module({
  imports: [SharedModule],
  controllers: [WaliController],
  providers: [WaliService, ReceiptService],
})
export class WaliModule {}
