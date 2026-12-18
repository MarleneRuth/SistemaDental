import { ASSISTANT_MAX_MESSAGE_CHARS } from '@sistema-dental/contracts';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { trim } from '../patients/patient.dto';

/** `POST /assistant/messages` (V-34). Solo el formato; el resto lo decide el servicio. */
export class AssistantMessageDto {
  @IsOptional()
  @IsUUID('4', { message: 'La conversación no es válida.' })
  sessionId?: string;

  @Transform(trim)
  @IsString({ message: 'Escribe tu pregunta.' })
  @MinLength(1, { message: 'Escribe tu pregunta.' })
  @MaxLength(ASSISTANT_MAX_MESSAGE_CHARS, {
    message: `El mensaje admite hasta ${ASSISTANT_MAX_MESSAGE_CHARS} caracteres.`,
  })
  text!: string;
}
