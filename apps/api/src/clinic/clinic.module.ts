import { Module } from '@nestjs/common';
import { AdminClinicController, PublicClinicController } from './clinic.controller';
import { ClinicImagesService } from './clinic-images.service';
import { ClinicService } from './clinic.service';

@Module({
  controllers: [PublicClinicController, AdminClinicController],
  providers: [ClinicService, ClinicImagesService],
  exports: [ClinicService],
})
export class ClinicModule {}
