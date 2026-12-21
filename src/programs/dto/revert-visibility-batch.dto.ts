import { ApiProperty } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsInt, IsOptional } from 'class-validator';

export class RevertVisibilityBatchDto {
  @ApiProperty({
    required: false,
    type: [Number],
    description:
      'Canales a revertir. Si se omite, se revierte todo lo que quede pendiente de la operación.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  channel_ids?: number[];
}
