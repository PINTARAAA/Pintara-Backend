import { Module } from '@nestjs/common';
import { LokasiController } from './lokasi.controller';

@Module({
  controllers: [LokasiController],
})
export class LokasiModule {}
