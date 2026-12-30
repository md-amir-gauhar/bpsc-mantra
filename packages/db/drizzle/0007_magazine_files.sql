CREATE TABLE "magazine_file_progress" (
	"owner_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"page" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "magazine_file_progress_owner_id_file_id_pk" PRIMARY KEY("owner_id","file_id")
);
--> statement-breakpoint
CREATE TABLE "magazine_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"magazine_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ready_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "magazine_file_progress" ADD CONSTRAINT "magazine_file_progress_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magazine_file_progress" ADD CONSTRAINT "magazine_file_progress_file_id_magazine_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."magazine_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magazine_files" ADD CONSTRAINT "magazine_files_magazine_id_magazines_id_fk" FOREIGN KEY ("magazine_id") REFERENCES "public"."magazines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "magazine_files_magazine_idx" ON "magazine_files" USING btree ("magazine_id");