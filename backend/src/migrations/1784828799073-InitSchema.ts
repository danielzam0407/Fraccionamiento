import { MigrationInterface, QueryRunner } from "typeorm";

export class InitSchema1784828799073 implements MigrationInterface {
    name = 'InitSchema1784828799073'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
        await queryRunner.query(`CREATE TABLE "houses" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "address" character varying NOT NULL, "section" character varying, CONSTRAINT "UQ_87e2850c767fe119be45b4bd9b7" UNIQUE ("address"), CONSTRAINT "PK_ee6cacb502a4b8590005eb3dc8d" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."users_role_enum" AS ENUM('resident', 'guard', 'admin')`);
        await queryRunner.query(`CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "email" character varying NOT NULL, "passwordHash" character varying NOT NULL, "fullName" character varying NOT NULL, "phone" character varying, "role" "public"."users_role_enum" NOT NULL DEFAULT 'resident', "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "houseId" uuid, CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."visits_type_enum" AS ENUM('single', 'recurring')`);
        await queryRunner.query(`CREATE TYPE "public"."visits_status_enum" AS ENUM('pending', 'checked_in', 'checked_out', 'expired', 'cancelled')`);
        await queryRunner.query(`CREATE TABLE "visits" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "visitorName" character varying NOT NULL, "visitorPhone" character varying, "qrToken" character varying NOT NULL, "type" "public"."visits_type_enum" NOT NULL DEFAULT 'single', "status" "public"."visits_status_enum" NOT NULL DEFAULT 'pending', "validFrom" TIMESTAMP WITH TIME ZONE NOT NULL, "validUntil" TIMESTAMP WITH TIME ZONE NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "houseId" uuid, "invitedById" uuid, CONSTRAINT "UQ_de7d11b448a10f6bc770b9a478d" UNIQUE ("qrToken"), CONSTRAINT "PK_0b0b322289a41015c6ea4e8bf30" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."access_logs_direction_enum" AS ENUM('in', 'out')`);
        await queryRunner.query(`CREATE TABLE "access_logs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "direction" "public"."access_logs_direction_enum" NOT NULL, "gateName" character varying, "photoUrl" character varying, "timestamp" TIMESTAMP NOT NULL DEFAULT now(), "visitId" uuid, "registeredById" uuid, CONSTRAINT "PK_73016a99e25b421f7bca271ca86" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "users" ADD CONSTRAINT "FK_2735f0f46d5ffa988230f05a3ba" FOREIGN KEY ("houseId") REFERENCES "houses"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "visits" ADD CONSTRAINT "FK_139389a944f76748bddfef93761" FOREIGN KEY ("houseId") REFERENCES "houses"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "visits" ADD CONSTRAINT "FK_e6686ac19a6b1fc68a475d3d6fc" FOREIGN KEY ("invitedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "access_logs" ADD CONSTRAINT "FK_b223e99e9f86ab7d5b4a89cdfa6" FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "access_logs" ADD CONSTRAINT "FK_cd5895099b7654d2a70a1e43bf3" FOREIGN KEY ("registeredById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "access_logs" DROP CONSTRAINT "FK_cd5895099b7654d2a70a1e43bf3"`);
        await queryRunner.query(`ALTER TABLE "access_logs" DROP CONSTRAINT "FK_b223e99e9f86ab7d5b4a89cdfa6"`);
        await queryRunner.query(`ALTER TABLE "visits" DROP CONSTRAINT "FK_e6686ac19a6b1fc68a475d3d6fc"`);
        await queryRunner.query(`ALTER TABLE "visits" DROP CONSTRAINT "FK_139389a944f76748bddfef93761"`);
        await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "FK_2735f0f46d5ffa988230f05a3ba"`);
        await queryRunner.query(`DROP TABLE "access_logs"`);
        await queryRunner.query(`DROP TYPE "public"."access_logs_direction_enum"`);
        await queryRunner.query(`DROP TABLE "visits"`);
        await queryRunner.query(`DROP TYPE "public"."visits_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."visits_type_enum"`);
        await queryRunner.query(`DROP TABLE "users"`);
        await queryRunner.query(`DROP TYPE "public"."users_role_enum"`);
        await queryRunner.query(`DROP TABLE "houses"`);
    }

}
