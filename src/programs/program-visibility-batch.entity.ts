import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Registro de cada cambio de visibilidad en bloque (PATCH /programs/visibility).
 *
 * Existe para poder revertir: guarda exactamente los programas que cambiaron, así revertir
 * no re-activa programas que ya estaban ocultos antes ni depende de que el cliente se haya
 * guardado la respuesta.
 */
@Entity('program_visibility_batch')
@Index('IDX_program_visibility_batch_created_at', ['created_at'])
export class ProgramVisibilityBatch {
  @PrimaryGeneratedColumn()
  id: number;

  /** Valor que se aplicó. Revertir aplica el contrario. */
  @Column({ type: 'boolean' })
  is_visible: boolean;

  /** Canales pedidos (solo informativo; vacío si se pidió por program_ids). */
  @Column({ type: 'int', array: true, default: '{}' })
  channel_ids: number[];

  /** Programas que efectivamente cambiaron. */
  @Column({ type: 'int', array: true })
  program_ids: number[];

  @Column({ type: 'int', nullable: true })
  created_by: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @Column({ type: 'timestamptz', nullable: true })
  reverted_at: Date | null;

  @Column({ type: 'int', nullable: true })
  reverted_by: number | null;
}
