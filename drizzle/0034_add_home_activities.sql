CREATE TABLE "home_activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"location" varchar(255) NOT NULL,
	"activity_date" date NOT NULL,
	"type" varchar(40) NOT NULL,
	"type_other" varchar(80),
	"place" varchar(255) NOT NULL,
	"note" text,
	"status" varchar(20) NOT NULL,
	"status_reason" text,
	"status_changed_at" timestamp,
	"status_changed_by" varchar(255),
	"status_changed_by_name_snapshot" varchar(255),
	"created_by" varchar(255) NOT NULL,
	"created_by_name_snapshot" varchar(255) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp,
	"updated_by" varchar(255),
	CONSTRAINT "home_activities_status_check" CHECK ("home_activities"."status" in ('planned', 'done', 'not_done', 'void'))
);
--> statement-breakpoint
CREATE TABLE "home_activity_residents" (
	"activity_id" uuid NOT NULL,
	"resident_id" uuid NOT NULL,
	"resident_name_snapshot" varchar(255) NOT NULL,
	"took_part" boolean NOT NULL,
	CONSTRAINT "home_activity_residents_activity_id_resident_id_pk" PRIMARY KEY("activity_id","resident_id")
);
--> statement-breakpoint
CREATE TABLE "home_activity_week_notes" (
	"location" varchar(255) NOT NULL,
	"week_start" date NOT NULL,
	"reason" varchar(40) NOT NULL,
	"note" text,
	"recorded_by" varchar(255) NOT NULL,
	"recorded_by_name_snapshot" varchar(255) NOT NULL,
	"recorded_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "home_activity_week_notes_location_week_start_pk" PRIMARY KEY("location","week_start")
);
--> statement-breakpoint
ALTER TABLE "home_activity_residents" ADD CONSTRAINT "home_activity_residents_activity_id_home_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."home_activities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_activity_residents" ADD CONSTRAINT "home_activity_residents_resident_id_residents_id_fk" FOREIGN KEY ("resident_id") REFERENCES "public"."residents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "home_activities_location_date_idx" ON "home_activities" USING btree ("location","activity_date");--> statement-breakpoint
CREATE INDEX "home_activity_residents_resident_idx" ON "home_activity_residents" USING btree ("resident_id");