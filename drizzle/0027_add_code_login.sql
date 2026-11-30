CREATE TABLE "employee_login_codes" (
	"employee_id" uuid PRIMARY KEY NOT NULL,
	"code_hash" varchar(64) NOT NULL,
	"set_at" timestamp DEFAULT now() NOT NULL,
	"set_by" varchar(255) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "secret_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "paired_at" timestamp;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "paired_by" varchar(255);--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "failed_code_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "locked_until" timestamp;--> statement-breakpoint
ALTER TABLE "employee_login_codes" ADD CONSTRAINT "employee_login_codes_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "employee_login_codes_code_hash_uidx" ON "employee_login_codes" USING btree ("code_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "devices_secret_hash_uidx" ON "devices" USING btree ("secret_hash");