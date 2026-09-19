CREATE TABLE "magazine_srs" (
	"magazine_id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"box" integer DEFAULT 0 NOT NULL,
	"last_reviewed_at" timestamp with time zone,
	"next_due_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "magazines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"title" text NOT NULL,
	"month" integer NOT NULL,
	"year" integer NOT NULL,
	"pdf_key" text,
	"page_count" integer,
	"last_page" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "magazine_id" uuid;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "magazine_id" uuid;--> statement-breakpoint
ALTER TABLE "magazine_srs" ADD CONSTRAINT "magazine_srs_magazine_id_magazines_id_fk" FOREIGN KEY ("magazine_id") REFERENCES "public"."magazines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magazine_srs" ADD CONSTRAINT "magazine_srs_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magazines" ADD CONSTRAINT "magazines_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "magazine_srs_owner_due_idx" ON "magazine_srs" USING btree ("owner_id","next_due_at");--> statement-breakpoint
CREATE UNIQUE INDEX "magazines_owner_year_month_title_idx" ON "magazines" USING btree ("owner_id","year","month","title");--> statement-breakpoint
CREATE INDEX "magazines_owner_idx" ON "magazines" USING btree ("owner_id","year","month");--> statement-breakpoint
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_magazine_id_magazines_id_fk" FOREIGN KEY ("magazine_id") REFERENCES "public"."magazines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_magazine_id_magazines_id_fk" FOREIGN KEY ("magazine_id") REFERENCES "public"."magazines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attempts_magazine_idx" ON "attempts" USING btree ("magazine_id");--> statement-breakpoint
CREATE INDEX "questions_magazine_idx" ON "questions" USING btree ("magazine_id");