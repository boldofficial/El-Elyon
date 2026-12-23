CREATE TABLE "recreation_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"week_start" date NOT NULL,
	"type" varchar(40) NOT NULL,
	"type_other" varchar(80),
	"place" varchar(255),
	"note" text,
	"locations" jsonb,
	"created_by" varchar(255) NOT NULL,
	"created_by_name_snapshot" varchar(255) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp,
	"updated_by" varchar(255),
	"removed_at" timestamp,
	"removed_by" varchar(255)
);
--> statement-breakpoint
ALTER TABLE "home_activities" ADD COLUMN "suggestion_id" uuid;--> statement-breakpoint
CREATE INDEX "recreation_suggestions_week_idx" ON "recreation_suggestions" USING btree ("week_start");--> statement-breakpoint
ALTER TABLE "home_activities" ADD CONSTRAINT "home_activities_suggestion_id_recreation_suggestions_id_fk" FOREIGN KEY ("suggestion_id") REFERENCES "public"."recreation_suggestions"("id") ON DELETE set null ON UPDATE no action;