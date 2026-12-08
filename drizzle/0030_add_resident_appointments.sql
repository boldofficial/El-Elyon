CREATE TABLE "resident_appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"resident_id" uuid NOT NULL,
	"location" varchar(255) NOT NULL,
	"appointment_date" date NOT NULL,
	"appointment_time" varchar(5) NOT NULL,
	"type" varchar(40) NOT NULL,
	"purpose" text NOT NULL,
	"place_name" varchar(255) NOT NULL,
	"address" text NOT NULL,
	"phone" varchar(40),
	"escort_staff_id" varchar(255),
	"escort_name_snapshot" varchar(255),
	"transport" varchar(40),
	"notes" text,
	"status" varchar(20) DEFAULT 'scheduled' NOT NULL,
	"status_reason" text,
	"called_off_by" varchar(20),
	"outcome_note" text,
	"status_changed_at" timestamp,
	"status_changed_by" varchar(255),
	"status_changed_by_name_snapshot" varchar(255),
	"rescheduled_from_id" uuid,
	"follow_up_task_id" uuid,
	"created_by" varchar(255) NOT NULL,
	"created_by_name_snapshot" varchar(255) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp,
	"updated_by" varchar(255),
	CONSTRAINT "resident_appointments_status_check" CHECK ("resident_appointments"."status" in ('scheduled', 'attended', 'rescheduled', 'postponed', 'cancelled', 'missed')),
	CONSTRAINT "resident_appointments_called_off_by_check" CHECK ("resident_appointments"."called_off_by" is null or "resident_appointments"."called_off_by" in ('provider', 'home', 'resident', 'family', 'other'))
);
--> statement-breakpoint
ALTER TABLE "resident_appointments" ADD CONSTRAINT "resident_appointments_resident_id_residents_id_fk" FOREIGN KEY ("resident_id") REFERENCES "public"."residents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resident_appointments" ADD CONSTRAINT "resident_appointments_rescheduled_from_id_resident_appointments_id_fk" FOREIGN KEY ("rescheduled_from_id") REFERENCES "public"."resident_appointments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resident_appointments" ADD CONSTRAINT "resident_appointments_follow_up_task_id_tasks_id_fk" FOREIGN KEY ("follow_up_task_id") REFERENCES "public"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "resident_appointments_location_date_idx" ON "resident_appointments" USING btree ("location","appointment_date");--> statement-breakpoint
CREATE INDEX "resident_appointments_resident_date_idx" ON "resident_appointments" USING btree ("resident_id","appointment_date");