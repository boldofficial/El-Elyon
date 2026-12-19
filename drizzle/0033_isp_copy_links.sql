CREATE TABLE "isp_copy_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"isp_file_id" uuid NOT NULL,
	"resident_id" uuid NOT NULL,
	"signature_id" uuid NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"recipient_name" varchar(255) NOT NULL,
	"recipient_email" varchar(255) NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"expires_at" timestamp NOT NULL,
	"otp_hash" varchar(64),
	"otp_expires_at" timestamp,
	"otp_attempts" integer DEFAULT 0 NOT NULL,
	"otp_verified_at" timestamp,
	"sent_by" varchar(255) NOT NULL,
	"sent_at" timestamp DEFAULT now() NOT NULL,
	"revoked_at" timestamp,
	"last_viewed_at" timestamp,
	"view_count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "isp_copy_links" ADD CONSTRAINT "isp_copy_links_isp_file_id_isp_files_id_fk" FOREIGN KEY ("isp_file_id") REFERENCES "public"."isp_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "isp_copy_links" ADD CONSTRAINT "isp_copy_links_resident_id_residents_id_fk" FOREIGN KEY ("resident_id") REFERENCES "public"."residents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "isp_copy_links" ADD CONSTRAINT "isp_copy_links_signature_id_isp_signatures_id_fk" FOREIGN KEY ("signature_id") REFERENCES "public"."isp_signatures"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "isp_copy_links_isp_file_idx" ON "isp_copy_links" USING btree ("isp_file_id");--> statement-breakpoint
CREATE INDEX "isp_copy_links_signature_idx" ON "isp_copy_links" USING btree ("signature_id");--> statement-breakpoint
CREATE UNIQUE INDEX "isp_copy_links_token_hash_idx" ON "isp_copy_links" USING btree ("token_hash");