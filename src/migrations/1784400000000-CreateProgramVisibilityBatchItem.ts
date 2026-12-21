import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProgramVisibilityBatchItem1784400000000
  implements MigrationInterface
{
  name = 'CreateProgramVisibilityBatchItem1784400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // One row per program changed by a bulk visibility batch, with the channel
    // it belonged to, so a batch can be reverted channel by channel.
    //
    // program_id / channel_id have no FK on purpose: this is history and must
    // survive the program being deleted or moved to another channel.
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "program_visibility_batch_item" (
        "id" SERIAL PRIMARY KEY,
        "batch_id" integer NOT NULL,
        "program_id" integer NOT NULL,
        "channel_id" integer,
        "reverted_at" timestamptz,
        "reverted_by" integer,
        CONSTRAINT "FK_cb1829abaa85374945544ba34db" FOREIGN KEY ("batch_id")
          REFERENCES "program_visibility_batch" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_program_visibility_batch_item_batch_program"
      ON "program_visibility_batch_item" ("batch_id", "program_id")
    `);

    // Backfill the batches created before this table existed (1.49.0). The
    // channel is the program's current one: the best we have, and programs
    // rarely move. A program deleted since then gets a null channel; it can
    // still be reverted with the "revert everything" path. Items inherit the
    // batch's revert state.
    await queryRunner.query(`
      INSERT INTO "program_visibility_batch_item"
        ("batch_id", "program_id", "channel_id", "reverted_at", "reverted_by")
      SELECT b."id", pid, p."channel_id", b."reverted_at", b."reverted_by"
      FROM "program_visibility_batch" b
      CROSS JOIN LATERAL unnest(b."program_ids") AS pid
      LEFT JOIN "program" p ON p."id" = pid
      ON CONFLICT ("batch_id", "program_id") DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "program_visibility_batch_item"`,
    );
  }
}
