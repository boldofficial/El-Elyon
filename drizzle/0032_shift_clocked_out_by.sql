ALTER TABLE "shifts" ADD COLUMN IF NOT EXISTS "clocked_out_by" varchar(255);--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN IF NOT EXISTS "clocked_out_at" timestamp;