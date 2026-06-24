import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTasksTable1750636920000 implements MigrationInterface {
  name = 'CreateTasksTable1750636920000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "public"."tasks_status_enum" AS ENUM ('pending', 'in_progress', 'done')
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."tasks_priority_enum" AS ENUM ('low', 'medium', 'high')
    `);

    await queryRunner.query(`
      CREATE TABLE "tasks" (
        "id"          uuid                             NOT NULL DEFAULT gen_random_uuid(),
        "title"       character varying(255)           NOT NULL,
        "description" text                             ,
        "status"      "public"."tasks_status_enum"     NOT NULL DEFAULT 'pending',
        "priority"    "public"."tasks_priority_enum"   NOT NULL DEFAULT 'medium',
        "dueDate"     TIMESTAMP WITH TIME ZONE         ,
        "projectId"   uuid                             NOT NULL,
        "createdAt"   TIMESTAMP WITH TIME ZONE         NOT NULL DEFAULT now(),
        "updatedAt"   TIMESTAMP WITH TIME ZONE         NOT NULL DEFAULT now(),
        CONSTRAINT "PK_tasks" PRIMARY KEY ("id"),
        CONSTRAINT "FK_tasks_projectId"
          FOREIGN KEY ("projectId")
          REFERENCES "projects"("id")
          ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_tasks_projectId" ON "tasks" ("projectId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_tasks_status" ON "tasks" ("status")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_tasks_priority" ON "tasks" ("priority")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_tasks_priority"`);
    await queryRunner.query(`DROP INDEX "IDX_tasks_status"`);
    await queryRunner.query(`DROP INDEX "IDX_tasks_projectId"`);
    await queryRunner.query(`DROP TABLE "tasks"`);
    await queryRunner.query(`DROP TYPE "public"."tasks_priority_enum"`);
    await queryRunner.query(`DROP TYPE "public"."tasks_status_enum"`);
  }
}
