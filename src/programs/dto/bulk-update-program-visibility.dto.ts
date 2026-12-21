import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  ValidateIf,
} from 'class-validator';

/**
 * Cambia `is_visible` de muchos programas en una sola operación.
 *
 * Se elige el alcance con `channel_ids` (todos los programas de esos canales) o con
 * `program_ids` (programas puntuales). Se puede mandar uno de los dos o ambos; los
 * resultados se unen.
 *
 * Uso típico: ocultar la programación de algunos canales durante las fiestas, guardar los
 * `program_ids` que devuelve la respuesta y, a la vuelta, re-mostrar exactamente esos con
 * `program_ids` (así no se re-activan programas que ya estaban ocultos antes).
 */
export class BulkUpdateProgramVisibilityDto {
  @ApiProperty({ description: 'Nuevo valor de is_visible para los programas' })
  @IsBoolean()
  is_visible: boolean;

  @ApiProperty({
    required: false,
    description: 'IDs de canales: afecta a todos sus programas',
    type: [Number],
  })
  @ValidateIf((o: BulkUpdateProgramVisibilityDto) => !o.program_ids?.length)
  @IsArray()
  @ArrayMinSize(1, {
    message: 'Hay que indicar channel_ids o program_ids',
  })
  @IsInt({ each: true })
  channel_ids?: number[];

  @ApiProperty({
    required: false,
    description: 'IDs de programas puntuales',
    type: [Number],
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  program_ids?: number[];
}
