import { Module } from '@nestjs/common';
import { ClinicalHistoryService } from './clinical-history.service';
import { AdminPatientsController } from './patients.controller';
import { PatientRecordService } from './patient-record.service';
import { PatientsService } from './patients.service';
import { AdminRadiographsController } from './radiographs.controller';
import { RadiographsService } from './radiographs.service';

@Module({
  controllers: [AdminPatientsController, AdminRadiographsController],
  providers: [PatientsService, PatientRecordService, ClinicalHistoryService, RadiographsService],
  exports: [PatientsService],
})
export class PatientsModule {}
