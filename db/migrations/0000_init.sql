CREATE SCHEMA "app";
--> statement-breakpoint
CREATE TYPE "app"."attribution_touch" AS ENUM('first', 'last');--> statement-breakpoint
CREATE TYPE "app"."category_source" AS ENUM('interim', 'gbp');--> statement-breakpoint
CREATE TYPE "app"."consent_purpose" AS ENUM('marketing_email', 'transactional_report');--> statement-breakpoint
CREATE TYPE "app"."data_mode" AS ENUM('fixture', 'live');--> statement-breakpoint
CREATE TYPE "app"."delivery_channel" AS ENUM('email');--> statement-breakpoint
CREATE TYPE "app"."delivery_kind" AS ENUM('free_report', 'premium_report');--> statement-breakpoint
CREATE TYPE "app"."delivery_status" AS ENUM('queued', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "app"."intake_status" AS ENUM('active', 'submitted', 'expired');--> statement-breakpoint
CREATE TYPE "app"."membership_role" AS ENUM('owner', 'member');--> statement-breakpoint
CREATE TYPE "app"."org_kind" AS ENUM('prospect', 'customer');--> statement-breakpoint
CREATE TYPE "app"."outbox_status" AS ENUM('pending', 'processing', 'done', 'dead');--> statement-breakpoint
CREATE TYPE "app"."report_request_status" AS ENUM('pending', 'scanning', 'ready', 'failed');--> statement-breakpoint
CREATE TYPE "app"."scan_run_status" AS ENUM('queued', 'running', 'partial', 'complete', 'failed');--> statement-breakpoint
CREATE TABLE "app"."app_user" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auth_subject" text,
	"email" text NOT NULL,
	"email_normalized" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_user_auth_subject_unique" UNIQUE("auth_subject"),
	CONSTRAINT "app_user_email_normalized_unique" UNIQUE("email_normalized")
);
--> statement-breakpoint
CREATE TABLE "app"."attribution" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"touch" "app"."attribution_touch" NOT NULL,
	"utm_source" text,
	"utm_medium" text,
	"utm_campaign" text,
	"utm_term" text,
	"utm_content" text,
	"gclid" text,
	"gbraid" text,
	"wbraid" text,
	"fbclid" text,
	"landing_path" text,
	"referrer_host" text,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."business" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"website" text,
	"category_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "business_org_id_key" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "app"."category" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"label" text NOT NULL,
	"source" "app"."category_source" NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "category_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "app"."consent" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"purpose" "app"."consent_purpose" NOT NULL,
	"granted" boolean NOT NULL,
	"text_version" text NOT NULL,
	"source" text NOT NULL,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."delivery" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"report_snapshot_id" uuid NOT NULL,
	"channel" "app"."delivery_channel" DEFAULT 'email' NOT NULL,
	"kind" "app"."delivery_kind" NOT NULL,
	"status" "app"."delivery_status" DEFAULT 'queued' NOT NULL,
	"provider_message_id" text,
	"link_token_hash" text,
	"expires_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_link_token_hash_unique" UNIQUE("link_token_hash")
);
--> statement-breakpoint
CREATE TABLE "app"."intake_session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"status" "app"."intake_status" DEFAULT 'active' NOT NULL,
	"step" text DEFAULT 'business' NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "intake_session_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "app"."integration_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"kind" text NOT NULL,
	"dedupe_key" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "app"."outbox_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp with time zone,
	"last_error_code" text,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integration_event_dedupe_key_unique" UNIQUE("dedupe_key")
);
--> statement-breakpoint
CREATE TABLE "app"."lead" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"email" text NOT NULL,
	"email_normalized" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_organization_id_unique" UNIQUE("organization_id"),
	CONSTRAINT "lead_email_normalized_unique" UNIQUE("email_normalized"),
	CONSTRAINT "lead_org_id_key" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "app"."location" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"street_address" text,
	"city" text NOT NULL,
	"region" text NOT NULL,
	"postal_code" text NOT NULL,
	"country" text DEFAULT 'US' NOT NULL,
	"service_area" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "location_org_id_key" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "app"."membership" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "app"."membership_role" DEFAULT 'owner' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "membership_org_user_key" UNIQUE("organization_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "app"."organization" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "app"."org_kind" DEFAULT 'prospect' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."rate_limit_bucket" (
	"key_hash" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rate_limit_bucket_pk" PRIMARY KEY("key_hash","window_start")
);
--> statement-breakpoint
CREATE TABLE "app"."report_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"report_target_id" uuid NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" "app"."report_request_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_request_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "report_request_org_id_key" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "app"."report_snapshot" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"report_request_id" uuid NOT NULL,
	"scan_run_id" uuid NOT NULL,
	"schema_version" integer NOT NULL,
	"data_mode" "app"."data_mode" NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_snapshot_scan_run_id_unique" UNIQUE("scan_run_id"),
	CONSTRAINT "report_snapshot_org_id_key" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "app"."report_target" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_target_org_id_key" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "app"."scan_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"report_request_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"data_mode" "app"."data_mode" NOT NULL,
	"status" "app"."scan_run_status" DEFAULT 'queued' NOT NULL,
	"current_step" text,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error_code" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scan_run_org_id_key" UNIQUE("organization_id","id")
);
--> statement-breakpoint
ALTER TABLE "app"."attribution" ADD CONSTRAINT "attribution_lead_fk" FOREIGN KEY ("organization_id","lead_id") REFERENCES "app"."lead"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."business" ADD CONSTRAINT "business_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."business" ADD CONSTRAINT "business_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "app"."category"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."consent" ADD CONSTRAINT "consent_lead_fk" FOREIGN KEY ("organization_id","lead_id") REFERENCES "app"."lead"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."delivery" ADD CONSTRAINT "delivery_snapshot_fk" FOREIGN KEY ("organization_id","report_snapshot_id") REFERENCES "app"."report_snapshot"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."intake_session" ADD CONSTRAINT "intake_session_lead_fk" FOREIGN KEY ("organization_id","lead_id") REFERENCES "app"."lead"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."integration_event" ADD CONSTRAINT "integration_event_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."lead" ADD CONSTRAINT "lead_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."location" ADD CONSTRAINT "location_business_fk" FOREIGN KEY ("organization_id","business_id") REFERENCES "app"."business"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."membership" ADD CONSTRAINT "membership_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."membership" ADD CONSTRAINT "membership_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."report_request" ADD CONSTRAINT "report_request_target_fk" FOREIGN KEY ("organization_id","report_target_id") REFERENCES "app"."report_target"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."report_snapshot" ADD CONSTRAINT "report_snapshot_request_fk" FOREIGN KEY ("organization_id","report_request_id") REFERENCES "app"."report_request"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."report_snapshot" ADD CONSTRAINT "report_snapshot_scan_run_fk" FOREIGN KEY ("organization_id","scan_run_id") REFERENCES "app"."scan_run"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."report_target" ADD CONSTRAINT "report_target_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "app"."category"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."report_target" ADD CONSTRAINT "report_target_business_fk" FOREIGN KEY ("organization_id","business_id") REFERENCES "app"."business"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."report_target" ADD CONSTRAINT "report_target_location_fk" FOREIGN KEY ("organization_id","location_id") REFERENCES "app"."location"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."scan_run" ADD CONSTRAINT "scan_run_request_fk" FOREIGN KEY ("organization_id","report_request_id") REFERENCES "app"."report_request"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attribution_lead_idx" ON "app"."attribution" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "consent_lead_purpose_idx" ON "app"."consent" USING btree ("lead_id","purpose","captured_at");--> statement-breakpoint
CREATE INDEX "integration_event_due_idx" ON "app"."integration_event" USING btree ("status","next_attempt_at");