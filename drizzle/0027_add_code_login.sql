ALTER TABLE "devices" ADD COLUMN "secret_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "paired_at" timestamp;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "paired_by" varchar(255);--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "failed_code_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "locked_until" timestamp;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "login_code_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "login_code_set_at" timestamp;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "login_code_set_by" varchar(255);--> statement-breakpoint
CREATE UNIQUE INDEX "devices_secret_hash_uidx" ON "devices" USING btree ("secret_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "employees_login_code_hash_uidx" ON "employees" USING btree ("login_code_hash");