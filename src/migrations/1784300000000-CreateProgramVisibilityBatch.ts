import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProgramVisibilityBatch1784300000000
  implements MigrationInterface
{
  name = 'CreateProgramVisibilityBatch1784300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // One row per bulk show/hide of programs, holding the IDs that actually
    // changed, so the operation can be reverted from the backoffice without
    // touching programs that were already hidden beforehand.
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "program_visibility_batch" (
        "id" SERIAL PRIMARY KEY,
        "is_visible" boolean NOT NULL,
        "channel_ids" integer[] NOT NULL DEFAULT '{}',
        "program_ids" integer[] NOT NULL,
        "created_by" integer,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "reverted_at" timestamptz,
        "reverted_by" integer
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_program_visibility_batch_created_at"
      ON "program_visibility_batch" ("created_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "program_visibility_batch"`);
  }
}
