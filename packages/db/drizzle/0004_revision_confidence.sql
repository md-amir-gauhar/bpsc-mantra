CREATE TYPE "public"."confidence" AS ENUM('guessed', 'unsure', 'sure');--> statement-breakpoint
ALTER TABLE "review_logs" ADD COLUMN "confidence" "confidence";