ALTER TABLE "survey_versions" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "survey_versions" ADD COLUMN "published_by" uuid;--> statement-breakpoint
ALTER TABLE "survey_versions" ADD CONSTRAINT "survey_versions_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "survey_versions_one_draft_idx" ON "survey_versions" USING btree ("survey_id") WHERE "survey_versions"."published_at" is null;