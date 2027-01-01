CREATE TYPE "public"."plan_product" AS ENUM('current_affairs', 'general_studies', 'both');--> statement-breakpoint
ALTER TABLE "daily_activity" ADD COLUMN "gs_answered" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "daily_activity" ADD COLUMN "gs_reviews_done" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "paid_plans" ADD COLUMN "product" "plan_product";--> statement-breakpoint
ALTER TABLE "paid_plans" ADD COLUMN "offer_paise" integer;--> statement-breakpoint
ALTER TABLE "paid_plans" ADD COLUMN "offer_until" date;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "product" "plan_product" DEFAULT 'both' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "current_affairs_until" date;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "general_studies_until" date;--> statement-breakpoint
CREATE UNIQUE INDEX "paid_plans_product_months_idx" ON "paid_plans" USING btree ("product","months");--> statement-breakpoint
-- Time bought before there were products opened everything, so it still does.
UPDATE "users" SET "current_affairs_until" = "pro_until", "general_studies_until" = "pro_until" WHERE "pro_until" IS NOT NULL;--> statement-breakpoint
-- Earlier plans stay only for their payments. The price list replaces them.
UPDATE "paid_plans" SET "on_sale" = false;--> statement-breakpoint
INSERT INTO "paid_plans" ("name", "product", "months", "price_paise", "offer_paise") VALUES
	('Current Affairs, 1 month', 'current_affairs', 1, 14900, NULL),
	('Current Affairs, 3 months', 'current_affairs', 3, 29900, NULL),
	('Current Affairs, 1 year', 'current_affairs', 12, 79900, NULL),
	('General Studies, 1 month', 'general_studies', 1, 14900, NULL),
	('General Studies, 3 months', 'general_studies', 3, 29900, NULL),
	('General Studies, 1 year', 'general_studies', 12, 79900, NULL),
	('Both, 1 month', 'both', 1, 24900, NULL),
	('Both, 3 months', 'both', 3, 49900, NULL),
	('Both, 1 year', 'both', 12, 129900, 99900);
