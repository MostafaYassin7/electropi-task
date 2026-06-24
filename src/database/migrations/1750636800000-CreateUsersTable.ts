import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUsersTable1750636800000 implements MigrationInterface {
  name = 'CreateUsersTable1750636800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "public"."users_role_enum" AS ENUM ('admin', 'member')
    `);

    await queryRunner.query(`
      CREATE TABLE "users" (
        "id"        uuid                        NOT NULL DEFAULT gen_random_uuid(),
        "name"      character varying(255)      NOT NULL,
        "email"     character varying(255)      NOT NULL,
        "password"  character varying(255)      NOT NULL,
        "role"      "public"."users_role_enum"  NOT NULL DEFAULT 'member',
        "createdAt" TIMESTAMP WITH TIME ZONE    NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE    NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_users_email"  UNIQUE ("email"),
        CONSTRAINT "PK_users"        PRIMARY KEY ("id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "public"."users_role_enum"`);
  }
}
