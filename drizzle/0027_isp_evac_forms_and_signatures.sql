CREATE TABLE "isp_signatures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"isp_file_id" uuid NOT NULL,
	"resident_id" uuid NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"participant_index" integer,
	"signer_name" varchar(255) NOT NULL,
	"signer_role" varchar(40) NOT NULL,
	"signer_email" varchar(255),
	"required" boolean DEFAULT true NOT NULL,
	"method" varchar(20) NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"signature_kind" varchar(10),
	"signature_image" text,
	"typed_signature" varchar(255),
	"consent_version" varchar(32),
	"consented_at" timestamp,
	"signed_at" timestamp,
	"ip_address" varchar(100),
	"user_agent" text,
	"facilitated_by" varchar(255),
	"facilitated_by_name" varchar(255),
	"device_id" varchar(255),
	"token_hash" varchar(64),
	"token_expires_at" timestamp,
	"otp_hash" varchar(64),
	"otp_expires_at" timestamp,
	"otp_attempts" integer DEFAULT 0 NOT NULL,
	"otp_verified_at" timestamp,
	"sent_count" integer DEFAULT 0 NOT NULL,
	"last_sent_at" timestamp,
	"decline_reason" text,
	"created_by" varchar(255) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"voided_at" timestamp,
	"voided_by" varchar(255),
	CONSTRAINT "isp_signatures_method_check" CHECK ("isp_signatures"."method" in ('in_person', 'remote')),
	CONSTRAINT "isp_signatures_status_check" CHECK ("isp_signatures"."status" in ('pending', 'signed', 'declined', 'voided')),
	CONSTRAINT "isp_signatures_signed_check" CHECK ("isp_signatures"."status" <> 'signed' or ("isp_signatures"."signed_at" is not null and ("isp_signatures"."signature_image" is not null or "isp_signatures"."typed_signature" is not null))),
	CONSTRAINT "isp_signatures_remote_email_check" CHECK ("isp_signatures"."method" <> 'remote' or "isp_signatures"."signer_email" is not null)
);
--> statement-breakpoint
ALTER TABLE "fire_evac" ALTER COLUMN "version" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "isp_files" ALTER COLUMN "file_storage_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "isp_files" ALTER COLUMN "file_name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "isp_files" ALTER COLUMN "file_size" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "isp_files" ALTER COLUMN "content_type" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "fire_evac" ADD COLUMN "status" varchar(20) DEFAULT 'final' NOT NULL;--> statement-breakpoint
ALTER TABLE "fire_evac" ADD COLUMN "completed_at" timestamp;--> statement-breakpoint
ALTER TABLE "fire_evac" ADD COLUMN "form_key" varchar(64);--> statement-breakpoint
ALTER TABLE "fire_evac" ADD COLUMN "form_revision" varchar(32);--> statement-breakpoint
ALTER TABLE "fire_evac" ADD COLUMN "form_data" jsonb;--> statement-breakpoint
ALTER TABLE "fire_evac" ADD COLUMN "finalized_at" timestamp;--> statement-breakpoint
ALTER TABLE "fire_evac" ADD COLUMN "finalized_by" varchar(255);--> statement-breakpoint
ALTER TABLE "fire_evac" ADD COLUMN "content_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "fire_evac" ADD COLUMN "updated_at" timestamp;--> statement-breakpoint
ALTER TABLE "isp_files" ADD COLUMN "form_key" varchar(64);--> statement-breakpoint
ALTER TABLE "isp_files" ADD COLUMN "form_revision" varchar(32);--> statement-breakpoint
ALTER TABLE "isp_files" ADD COLUMN "form_data" jsonb;--> statement-breakpoint
ALTER TABLE "isp_files" ADD COLUMN "finalized_at" timestamp;--> statement-breakpoint
ALTER TABLE "isp_files" ADD COLUMN "finalized_by" varchar(255);--> statement-breakpoint
ALTER TABLE "isp_files" ADD COLUMN "content_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "isp_signatures" ADD CONSTRAINT "isp_signatures_isp_file_id_isp_files_id_fk" FOREIGN KEY ("isp_file_id") REFERENCES "public"."isp_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "isp_signatures" ADD CONSTRAINT "isp_signatures_resident_id_residents_id_fk" FOREIGN KEY ("resident_id") REFERENCES "public"."residents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "isp_signatures_isp_file_idx" ON "isp_signatures" USING btree ("isp_file_id");--> statement-breakpoint
CREATE INDEX "isp_signatures_resident_idx" ON "isp_signatures" USING btree ("resident_id");--> statement-breakpoint
CREATE UNIQUE INDEX "isp_signatures_token_hash_idx" ON "isp_signatures" USING btree ("token_hash");--> statement-breakpoint
ALTER TABLE "fire_evac" ADD CONSTRAINT "fire_evac_status_check" CHECK ("fire_evac"."status" in ('draft', 'final'));--> statement-breakpoint
ALTER TABLE "fire_evac" ADD CONSTRAINT "fire_evac_final_version_check" CHECK ("fire_evac"."status" <> 'final' or "fire_evac"."version" is not null);--> statement-breakpoint
ALTER TABLE "isp_files" ADD CONSTRAINT "isp_files_file_or_form_check" CHECK ("isp_files"."file_storage_id" is not null or "isp_files"."form_data" is not null);