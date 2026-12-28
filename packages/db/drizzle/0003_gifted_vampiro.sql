ALTER TABLE "magazine_srs" DROP CONSTRAINT "magazine_srs_pkey";--> statement-breakpoint
ALTER TABLE "magazine_srs" ADD CONSTRAINT "magazine_srs_owner_id_magazine_id_pk" PRIMARY KEY("owner_id","magazine_id");--> statement-breakpoint
ALTER TABLE "review_states" ADD COLUMN "times_correct" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "review_states" ADD COLUMN "total_time_ms" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_admin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "review_states" AS r
SET "times_correct" = q."times_correct", "total_time_ms" = q."total_time_ms"
FROM "questions" AS q
WHERE r."question_id" = q."id" AND r."owner_id" = q."owner_id";--> statement-breakpoint
INSERT INTO "users" ("id", "firebase_uid", "email", "display_name", "reminders_enabled", "streak_nudge_enabled")
VALUES ('00000000-0000-4000-8000-000000000001', 'mantra:catalog', 'catalog@mantra.invalid', 'Shared catalog', false, false);