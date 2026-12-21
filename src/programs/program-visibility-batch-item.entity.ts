import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ProgramVisibilityBatch } from './program-visibility-batch.entity';

/**
 * Un programa que cambió en una operación de visibilidad en bloque, con el canal al que
 * pertenecía en ese momento. Permite revertir la operación por canal: cada item sabe si ya se
 * revirtió.
 *
 * `program_id` y `channel_id` no tienen FK a propósito: es un registro histórico y tiene que
 * sobrevivir a que se borre o se mueva el programa.
 */
@Entity('program_visibility_batch_item')
@Index(
  'UQ_program_visibility_batch_item_batch_program',
  ['batch_id', 'program_id'],
  {
    unique: true,
  },
)
export class ProgramVisibilityBatchItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  batch_id: number;

  @ManyToOne(() => ProgramVisibilityBatch, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'batch_id' })
  batch?: ProgramVisibilityBatch;

  @Column({ type: 'int' })
  program_id: number;

  /** Canal del programa al ocultarlo. Null solo en items migrados cuyo programa ya no existía. */
  @Column({ type: 'int', nullable: true })
  channel_id: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  reverted_at: Date | null;

  @Column({ type: 'int', nullable: true })
  reverted_by: number | null;
}
