CREATE TYPE "public"."free_try" AS ENUM('magazine', 'subject_test', 'full_test');--> statement-breakpoint
CREATE TABLE "free_tries" (
	"owner_id" uuid NOT NULL,
	"kind" "free_try" NOT NULL,
	"attempt_id" uuid,
	"file_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "free_tries_owner_id_kind_pk" PRIMARY KEY("owner_id","kind")
);
--> statement-breakpoint
ALTER TABLE "daily_activity" ADD COLUMN "free_test_answered" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "free_tries" ADD CONSTRAINT "free_tries_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "free_tries" ADD CONSTRAINT "free_tries_attempt_id_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."attempts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "free_tries" ADD CONSTRAINT "free_tries_file_id_magazine_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."magazine_files"("id") ON DELETE cascade ON UPDATE no action;