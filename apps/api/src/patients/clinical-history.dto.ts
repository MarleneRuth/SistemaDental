import {
  CLINICAL_ANAMNESIS_MAX_LENGTH,
  CLINICAL_DIAGNOSIS_MAX_LENGTH,
  CLINICAL_INDEX_MAX_LENGTH,
  clinicalChartError,
  type ClinicalChart,
  type SaveClinicalVersionRequest,
} from '@sistema-dental/contracts';
import { IsString, MaxLength, ValidateBy } from 'class-validator';

/** La ficha (T-16) se valida completa con la regla compartida de los contratos. */
function IsClinicalChart(): PropertyDecorator {
  return ValidateBy({
    name: 'isClinicalChart',
    validator: {
      validate: (value: unknown) => clinicalChartError(value) === null,
      defaultMessage: (args) =>
        clinicalChartError(args?.value) ?? 'La ficha clínica no tiene el formato esperado.',
    },
  });
}

/** Solo revisa el formato: textos (pueden ir vacíos) con su largo máximo y la ficha estructurada. */
export class SaveClinicalVersionDto implements SaveClinicalVersionRequest {
  @IsString({ message: 'La anamnesis debe ser texto.' })
  @MaxLength(CLINICAL_ANAMNESIS_MAX_LENGTH, { message: 'La anamnesis es demasiado larga.' })
  anamnesis!: string;

  @IsString({ message: 'El tipo de índice debe ser texto.' })
  @MaxLength(CLINICAL_INDEX_MAX_LENGTH, { message: 'El tipo de índice es demasiado largo.' })
  dentalIndexType!: string;

  @IsString({ message: 'El valor del índice debe ser texto.' })
  @MaxLength(CLINICAL_INDEX_MAX_LENGTH, { message: 'El valor del índice es demasiado largo.' })
  dentalIndexValue!: string;

  @IsString({ message: 'El diagnóstico debe ser texto.' })
  @MaxLength(CLINICAL_DIAGNOSIS_MAX_LENGTH, { message: 'El diagnóstico es demasiado largo.' })
  diagnosis!: string;

  @IsClinicalChart()
  chart!: ClinicalChart;
}
