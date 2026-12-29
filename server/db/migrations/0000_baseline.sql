CREATE TABLE "booking" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference_no" text NOT NULL,
	"customer_id" uuid NOT NULL,
	"event_name" text NOT NULL,
	"event_type" text NOT NULL,
	"event_date" date NOT NULL,
	"venue_name" text,
	"venue_address" text,
	"city" text,
	"total_amount" numeric(16, 2) NOT NULL,
	"advance_paid" numeric(16, 2) NOT NULL,
	"status" text NOT NULL,
	"google_cal_event_id" text,
	"delivery_drive_link" text,
	"created_at" timestamp with time zone DEFAULT now(),
	"promo_code_id" uuid,
	"customer_name" text,
	"customer_email" text,
	"customer_phone" text,
	"reschedule_requested_date" date,
	"reschedule_status" text,
	"reminder7_sent" boolean DEFAULT false NOT NULL,
	"reminder1_sent" boolean DEFAULT false NOT NULL,
	"working_drive_link" text,
	"deliverable_revision" integer DEFAULT 0 NOT NULL,
	"contract_signature" text,
	"contract_signer_name" text,
	"contract_signed_at" timestamp with time zone,
	"contract_deadline" timestamp with time zone,
	"submission_key" text,
	"released_at" timestamp with time zone,
	"released_link" text,
	CONSTRAINT "booking_reference_no_unique" UNIQUE("reference_no"),
	CONSTRAINT "booking_submission_key_unique" UNIQUE("submission_key")
);
--> statement-breakpoint
CREATE TABLE "booking_employee" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"role" text NOT NULL,
	"google_cal_event_id" text
);
--> statement-breakpoint
CREATE TABLE "booking_event_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"status" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking_message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"sender_email" text NOT NULL,
	"sender_name" text NOT NULL,
	"sender_role" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "booking_service" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"price_at_booking" numeric(16, 2) NOT NULL,
	"quantity" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calendar_slot" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"status" text NOT NULL,
	"booking_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"capacity" integer DEFAULT 5 NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "checklist_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"milestone" text NOT NULL,
	"responsible_role" text NOT NULL,
	"completed_at" timestamp with time zone,
	"completed_by_id" uuid,
	"note" text,
	"estimated_completion_date" date,
	"sort_order" integer NOT NULL,
	"assigned_to_id" uuid,
	"requires_drive_link" boolean DEFAULT false
);
--> statement-breakpoint
CREATE TABLE "completed_task" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"checklist_item_id" uuid,
	"booking_id" uuid NOT NULL,
	"booking_reference" text NOT NULL,
	"milestone" text NOT NULL,
	"completed_by_name" text,
	"completed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "email_otp" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used" boolean DEFAULT false NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employee_profile" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"designation" text,
	"salary" numeric(16, 2),
	"calendar_id" text,
	"offer_letter_url" text,
	"joined_at" timestamp with time zone DEFAULT now(),
	"photo_url" text
);
--> statement-breakpoint
CREATE TABLE "employee_profile_specialisations" (
	"employee_profile_id" uuid NOT NULL,
	"specialisations" text
);
--> statement-breakpoint
CREATE TABLE "handoff" (
	"id" text PRIMARY KEY NOT NULL,
	"purpose" text NOT NULL,
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_application" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"applicant_name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text NOT NULL,
	"position" text NOT NULL,
	"portfolio_url" text,
	"cv_url" text,
	"experience" integer,
	"city" text,
	"status" text NOT NULL,
	"applied_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "milestone_template" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"milestone" text NOT NULL,
	"responsible_role" text NOT NULL,
	"sort_order" integer NOT NULL,
	"active" boolean DEFAULT true,
	"requires_drive_link" boolean DEFAULT false
);
--> statement-breakpoint
CREATE TABLE "notification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text,
	"title" text,
	"body" text,
	"channel" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now(),
	"read" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "open_position" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"location" text NOT NULL,
	"type" text NOT NULL,
	"experience" text,
	"description" text,
	"active" boolean DEFAULT true,
	"created_at" timestamp with time zone DEFAULT now(),
	"role" text,
	"salary" text,
	"skills" text,
	"eligible_degrees" text,
	"documents_required" text,
	"job_round" text,
	"about_company" text
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" text PRIMARY KEY NOT NULL,
	"booking_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"amount" numeric(16, 2) NOT NULL,
	"status" text DEFAULT 'STARTED' NOT NULL,
	"provider_ref" text,
	"note" text,
	"native" boolean DEFAULT false,
	"created_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "orders_provider_ref_unique" UNIQUE("provider_ref")
);
--> statement-breakpoint
CREATE TABLE "outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dedup" text,
	"kind" text NOT NULL,
	"payload" jsonb NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"due" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'QUEUED' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "outbox_dedup_unique" UNIQUE("dedup")
);
--> statement-breakpoint
CREATE TABLE "page_visit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"path" text,
	"visitor_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"amount" numeric(16, 2) NOT NULL,
	"type" text NOT NULL,
	"status" text NOT NULL,
	"razorpay_order_id" text,
	"razorpay_payment_id" text,
	"paid_at" timestamp with time zone DEFAULT now(),
	"user_id" uuid,
	"customer_name" text,
	"customer_email" text,
	"customer_phone" text,
	"payment_method" text,
	"currency" text DEFAULT 'INR',
	"gateway_response" text,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now(),
	"confirmed_by_admin_id" uuid,
	"confirmed_at" timestamp with time zone,
	"advance_amount" numeric(16, 2),
	"remaining_amount" numeric(16, 2),
	"total_paid_amount" numeric(16, 2),
	"outstanding_amount" numeric(16, 2)
);
--> statement-breakpoint
CREATE TABLE "payment_event_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"payment_type" text NOT NULL,
	"status" text NOT NULL,
	"transaction_reference" text,
	"note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "portfolio_project" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"client_name" text,
	"cover_image_url" text,
	"location" text,
	"services_provided" text,
	"completion_status" text DEFAULT 'COMPLETED' NOT NULL,
	"event_date" date,
	"event_details" text,
	"client_review" text,
	"rating" integer,
	"category" text NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "promo_code" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"discount_type" text NOT NULL,
	"discount_value" numeric(16, 2) NOT NULL,
	"expires_at" timestamp with time zone,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"eligibility_note" text,
	"max_uses" integer,
	"used_count" integer DEFAULT 0 NOT NULL,
	"per_user_limit" integer,
	"min_order_value" numeric(16, 2),
	CONSTRAINT "promo_code_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "refresh_token" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token" text NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refresh_token_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "revision" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"description" text NOT NULL,
	"screenshot_url" text,
	"status" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now(),
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "service_bundle" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"bundle_price" numeric(16, 2) NOT NULL,
	"active" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "service_bundle_services" (
	"service_bundle_id" uuid NOT NULL,
	"services_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"category" text NOT NULL,
	"description" text,
	"price" numeric(16, 2) NOT NULL,
	"duration_hours" integer,
	"active" boolean NOT NULL,
	"image_url" text,
	"created_at" timestamp with time zone DEFAULT now(),
	"daily_capacity" integer,
	CONSTRAINT "services_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "system_audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"action" text NOT NULL,
	"entity_name" text NOT NULL,
	"entity_id" uuid,
	"user_name" text,
	"details" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "testimonial" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_name" text NOT NULL,
	"client_photo_url" text,
	"service_taken" text,
	"rating" integer NOT NULL,
	"location" text,
	"message" text NOT NULL,
	"service_category" text NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'APPROVED' NOT NULL,
	"booking_id" uuid
);
--> statement-breakpoint
CREATE TABLE "user_backup_code" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"used" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"whatsapp" text,
	"role" text NOT NULL,
	"password_hash" text,
	"google_id" text,
	"created_at" timestamp with time zone DEFAULT now(),
	"active" boolean DEFAULT true NOT NULL,
	"requires_password_reset" boolean DEFAULT false NOT NULL,
	"totp_secret" text,
	"totp_enabled" boolean DEFAULT false NOT NULL,
	"address" text,
	"city" text,
	"state" text,
	"pincode" text,
	"avatar" text,
	"session_version" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "waitlist_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"service_id" uuid,
	"event_date" date NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"notified" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallet_credit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"amount" numeric(16, 2) NOT NULL,
	"reason" text NOT NULL,
	"booking_id" uuid,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_customer_id_users_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_promo_code_id_promo_code_id_fk" FOREIGN KEY ("promo_code_id") REFERENCES "public"."promo_code"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_employee" ADD CONSTRAINT "booking_employee_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_employee" ADD CONSTRAINT "booking_employee_employee_id_employee_profile_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employee_profile"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_event_log" ADD CONSTRAINT "booking_event_log_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_service" ADD CONSTRAINT "booking_service_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_service" ADD CONSTRAINT "booking_service_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_slot" ADD CONSTRAINT "calendar_slot_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checklist_item" ADD CONSTRAINT "checklist_item_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checklist_item" ADD CONSTRAINT "checklist_item_completed_by_id_users_id_fk" FOREIGN KEY ("completed_by_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checklist_item" ADD CONSTRAINT "checklist_item_assigned_to_id_users_id_fk" FOREIGN KEY ("assigned_to_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "completed_task" ADD CONSTRAINT "completed_task_checklist_item_id_checklist_item_id_fk" FOREIGN KEY ("checklist_item_id") REFERENCES "public"."checklist_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "completed_task" ADD CONSTRAINT "completed_task_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_profile" ADD CONSTRAINT "employee_profile_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_profile_specialisations" ADD CONSTRAINT "employee_profile_specialisations_employee_profile_id_employee_profile_id_fk" FOREIGN KEY ("employee_profile_id") REFERENCES "public"."employee_profile"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_confirmed_by_admin_id_users_id_fk" FOREIGN KEY ("confirmed_by_admin_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_event_log" ADD CONSTRAINT "payment_event_log_payment_id_payment_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payment"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refresh_token" ADD CONSTRAINT "refresh_token_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revision" ADD CONSTRAINT "revision_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_bundle_services" ADD CONSTRAINT "service_bundle_services_service_bundle_id_service_bundle_id_fk" FOREIGN KEY ("service_bundle_id") REFERENCES "public"."service_bundle"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_bundle_services" ADD CONSTRAINT "service_bundle_services_services_id_services_id_fk" FOREIGN KEY ("services_id") REFERENCES "public"."services"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_backup_code" ADD CONSTRAINT "user_backup_code_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_credit" ADD CONSTRAINT "wallet_credit_customer_id_users_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_credit" ADD CONSTRAINT "wallet_credit_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_booking_customer" ON "booking" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "idx_booking_status" ON "booking" USING btree ("status");--> statement-breakpoint
CREATE INDEX "booking_date" ON "booking" USING btree ("event_date","status");--> statement-breakpoint
CREATE INDEX "idx_booking_message_booking" ON "booking_message" USING btree ("booking_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_checklist_booking" ON "checklist_item" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "idx_email_otp_email" ON "email_otp" USING btree ("email");--> statement-breakpoint
CREATE INDEX "idx_email_otp_expires" ON "email_otp" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "outbox_due" ON "outbox" USING btree ("status","due");--> statement-breakpoint
CREATE INDEX "idx_page_visit_created" ON "page_visit" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_portfolio_category" ON "portfolio_project" USING btree ("category");--> statement-breakpoint
CREATE INDEX "idx_portfolio_order" ON "portfolio_project" USING btree ("display_order");--> statement-breakpoint
CREATE INDEX "idx_refresh_token_user" ON "refresh_token" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_services_category" ON "services" USING btree ("category");--> statement-breakpoint
CREATE INDEX "idx_system_audit_created" ON "system_audit_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_system_audit_entity" ON "system_audit_log" USING btree ("entity_name","entity_id");--> statement-breakpoint
CREATE INDEX "idx_testimonial_category" ON "testimonial" USING btree ("service_category");--> statement-breakpoint
CREATE UNIQUE INDEX "review_once" ON "testimonial" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "idx_backup_code_user" ON "user_backup_code" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_ci_email" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "idx_waitlist_date_notified" ON "waitlist_entry" USING btree ("event_date","notified");--> statement-breakpoint
CREATE UNIQUE INDEX "waiting_once" ON "waitlist_entry" USING btree ("event_date",lower("email")) WHERE not "waitlist_entry"."notified";