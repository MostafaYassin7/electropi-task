import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProjectsTable1750636860000 implements MigrationInterface {
  name = 'CreateProjectsTable1750636860000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "public"."projects_status_enum" AS ENUM ('active', 'archived')
    `);

    await queryRunner.query(`
      CREATE TABLE "projects" (
        "id"          uuid                            NOT NULL DEFAULT gen_random_uuid(),
        "title"       character varying(255)          NOT NULL,
        "description" text                            ,
        "status"      "public"."projects_status_enum" NOT NULL DEFAULT 'active',
        "ownerId"     uuid                            NOT NULL,
        "createdAt"   TIMESTAMP WITH TIME ZONE        NOT NULL DEFAULT now(),
        "updatedAt"   TIMESTAMP WITH TIME ZONE        NOT NULL DEFAULT now(),
        CONSTRAINT "PK_projects" PRIMARY KEY ("id"),
        CONSTRAINT "FK_projects_ownerId"
          FOREIGN KEY ("ownerId")
          REFERENCES "users"("id")
          ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_projects_ownerId" ON "projects" ("ownerId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_projects_status" ON "projects" ("status")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_projects_status"`);
    await queryRunner.query(`DROP INDEX "IDX_projects_ownerId"`);
    await queryRunner.query(`DROP TABLE "projects"`);
    await queryRunner.query(`DROP TYPE "public"."projects_status_enum"`);
  }
}
