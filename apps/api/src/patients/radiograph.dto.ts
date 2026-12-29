import {
  RADIOGRAPH_DESCRIPTION_MAX_LENGTH,
  RADIOGRAPH_KINDS,
  type RadiographKind,
  type UpdateRadiographRequest,
  type UploadRadiographFields,
} from '@sistema-dental/contracts';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { trimOrNull } from './patient.dto';

const KIND_MESSAGE = 'Elige el tipo de radiografía.';
const DATE_MESSAGE = 'La fecha debe tener el formato AAAA-MM-DD.';
const DESCRIPTION_MESSAGE = `La descripción admite hasta ${RADIOGRAPH_DESCRIPTION_MAX_LENGTH} caracteres.`;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Campos del formulario de subida (llegan como texto en el multipart). */
export class UploadRadiographDto implements UploadRadiographFields {
  @IsIn(RADIOGRAPH_KINDS, { message: KIND_MESSAGE })
  kind!: RadiographKind;

  @IsString({ message: DATE_MESSAGE })
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  takenOn!: string;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString({ message: DESCRIPTION_MESSAGE })
  @MaxLength(RADIOGRAPH_DESCRIPTION_MAX_LENGTH, { message: DESCRIPTION_MESSAGE })
  description?: string | null;
}

/** Solo los datos; el archivo no se reemplaza. */
export class UpdateRadiographDto implements UpdateRadiographRequest {
  @IsOptional()
  @IsIn(RADIOGRAPH_KINDS, { message: KIND_MESSAGE })
  kind?: RadiographKind;

  @IsOptional()
  @IsString({ message: DATE_MESSAGE })
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  takenOn?: string;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString({ message: DESCRIPTION_MESSAGE })
  @MaxLength(RADIOGRAPH_DESCRIPTION_MAX_LENGTH, { message: DESCRIPTION_MESSAGE })
  description?: string | null;
}
