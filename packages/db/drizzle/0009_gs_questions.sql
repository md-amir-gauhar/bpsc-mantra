CREATE TYPE "public"."question_type" AS ENUM('direct_pyq', 'pyq_based', 'fresh');--> statement-breakpoint
ALTER TABLE "labels" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "code" text;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "question_type" "question_type";--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "pyq_exam" text;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "pyq_year" integer;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "keep_option_order" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "labels" ADD CONSTRAINT "labels_parent_id_labels_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."labels"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "questions_owner_code_idx" ON "questions" USING btree ("owner_id","code");--> statement-breakpoint
-- The starting list of General Studies subjects. Admins change it from here on. Anything already there is kept.
INSERT INTO "label_groups" ("owner_id", "name", "position")
SELECT '00000000-0000-4000-8000-000000000001', wanted.name, wanted.position
FROM (VALUES ('Subject', 0), ('Topic', 1)) AS wanted (name, position)
WHERE NOT EXISTS (
	SELECT 1 FROM "label_groups"
	WHERE "owner_id" = '00000000-0000-4000-8000-000000000001' AND lower("label_groups"."name") = lower(wanted.name)
);--> statement-breakpoint
INSERT INTO "labels" ("owner_id", "group_id", "name")
SELECT subject_group."owner_id", subject_group."id", wanted.name
FROM (VALUES
	('Ancient History'), ('Medieval History'), ('Modern History'), ('World History'), ('Geography'), ('Environment'),
	('Indian Polity and Constitution'), ('Indian Economy'), ('Indian Art and Culture'), ('Science'), ('Miscellany')
) AS wanted (name)
JOIN "label_groups" AS subject_group
	ON subject_group."owner_id" = '00000000-0000-4000-8000-000000000001' AND lower(subject_group."name") = 'subject'
WHERE NOT EXISTS (
	SELECT 1 FROM "labels" WHERE "labels"."group_id" = subject_group."id" AND lower("labels"."name") = lower(wanted.name)
);--> statement-breakpoint
WITH wanted AS (
	SELECT section.name, subject."id" AS parent_id, topic_group."id" AS group_id, topic_group."owner_id"
	FROM (VALUES
		('World History', 'Ancient'), ('World History', 'Medieval'), ('World History', 'Modern'),
		('Geography', 'Physical'), ('Geography', 'Human'), ('Geography', 'Mapping'),
		('Science', 'Physics'), ('Science', 'Chemistry'), ('Science', 'Biology')
	) AS section (subject, name)
	JOIN "label_groups" AS subject_group
		ON subject_group."owner_id" = '00000000-0000-4000-8000-000000000001' AND lower(subject_group."name") = 'subject'
	JOIN "labels" AS subject ON subject."group_id" = subject_group."id" AND lower(subject."name") = lower(section.subject)
	JOIN "label_groups" AS topic_group
		ON topic_group."owner_id" = subject_group."owner_id" AND lower(topic_group."name") = 'topic'
), adopted AS (
	UPDATE "labels" SET "parent_id" = wanted.parent_id
	FROM wanted WHERE "labels"."group_id" = wanted.group_id AND lower("labels"."name") = lower(wanted.name)
	RETURNING "labels"."group_id", lower("labels"."name") AS name
)
INSERT INTO "labels" ("owner_id", "group_id", "name", "parent_id")
SELECT wanted."owner_id", wanted.group_id, wanted.name, wanted.parent_id
FROM wanted
WHERE NOT EXISTS (SELECT 1 FROM adopted WHERE adopted.group_id = wanted.group_id AND adopted.name = lower(wanted.name));
