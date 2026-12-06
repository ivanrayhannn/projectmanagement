CREATE TYPE "public"."company_type" AS ENUM('in-house', 'vendor');--> statement-breakpoint
CREATE TYPE "public"."global_role" AS ENUM('admin', 'pm', 'member', 'vendor', 'viewer');--> statement-breakpoint
CREATE TYPE "public"."project_category" AS ENUM('after-order', 'before-order', 'cr');--> statement-breakpoint
CREATE TYPE "public"."project_methodology" AS ENUM('Waterfall', 'Agile', 'Hybrid');--> statement-breakpoint
CREATE TYPE "public"."project_role" AS ENUM('pm', 'ba', 'dev', 'qa', 'vendor', 'viewer');--> statement-breakpoint
CREATE TYPE "public"."project_status" AS ENUM('on-track', 'at-risk', 'delayed', 'closed');--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"email" varchar(254) NOT NULL,
	"password_hash" text,
	"global_role" "global_role" DEFAULT 'member' NOT NULL,
	"job_title" varchar(80),
	"company" varchar(120),
	"company_type" "company_type" DEFAULT 'in-house' NOT NULL,
	"skills" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"capacity_hours_per_day" numeric(4, 1) DEFAULT 8 NOT NULL,
	"avatar_url" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"timezone" varchar(64) DEFAULT 'Asia/Jakarta' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_capacity_range" CHECK ("users"."capacity_hours_per_day" > 0 and "users"."capacity_hours_per_day" <= 24),
	CONSTRAINT "users_email_lowercase" CHECK ("users"."email" = lower("users"."email"))
);
--> statement-breakpoint
CREATE TABLE "project_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"project_role" "project_role" NOT NULL,
	"allocation_percent" numeric(5, 2) DEFAULT 100 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_members_project_user_uq" UNIQUE("project_id","user_id"),
	CONSTRAINT "project_members_allocation_range" CHECK ("project_members"."allocation_percent" > 0 and "project_members"."allocation_percent" <= 100)
);
--> statement-breakpoint
CREATE TABLE "project_progress_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"snapshot_date" date NOT NULL,
	"plan_percent" numeric(5, 2) NOT NULL,
	"actual_percent" numeric(5, 2) NOT NULL,
	"tasks_total" integer DEFAULT 0 NOT NULL,
	"tasks_overdue" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_progress_snapshots_project_date_uq" UNIQUE("project_id","snapshot_date"),
	CONSTRAINT "project_progress_snapshots_plan_range" CHECK ("project_progress_snapshots"."plan_percent" between 0 and 100),
	CONSTRAINT "project_progress_snapshots_actual_range" CHECK ("project_progress_snapshots"."actual_percent" between 0 and 100),
	CONSTRAINT "project_progress_snapshots_tasks" CHECK ("project_progress_snapshots"."tasks_total" >= 0 and "project_progress_snapshots"."tasks_overdue" between 0 and "project_progress_snapshots"."tasks_total")
);
--> statement-breakpoint
CREATE TABLE "project_recovery_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"order_index" integer NOT NULL,
	"action" text NOT NULL,
	"is_done" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_recovery_actions_order_uq" UNIQUE("project_id","order_index"),
	CONSTRAINT "project_recovery_actions_action_length" CHECK (char_length("project_recovery_actions"."action") between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(24) NOT NULL,
	"name" varchar(160) NOT NULL,
	"description" text,
	"methodology" "project_methodology" NOT NULL,
	"category" "project_category" DEFAULT 'after-order' NOT NULL,
	"status" "project_status" DEFAULT 'on-track' NOT NULL,
	"status_note" text,
	"pic_id" uuid NOT NULL,
	"start_date" date NOT NULL,
	"target_go_live" date NOT NULL,
	"progress_percent" numeric(5, 2) DEFAULT 0 NOT NULL,
	"currency" varchar(3) DEFAULT 'IDR' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_code_unique" UNIQUE("code"),
	CONSTRAINT "projects_code_format" CHECK ("projects"."code" ~ '^[A-Z0-9][A-Z0-9-]{1,23}$'),
	CONSTRAINT "projects_dates_order" CHECK ("projects"."target_go_live" >= "projects"."start_date"),
	CONSTRAINT "projects_progress_range" CHECK ("projects"."progress_percent" between 0 and 100),
	CONSTRAINT "projects_currency_format" CHECK ("projects"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_progress_snapshots" ADD CONSTRAINT "project_progress_snapshots_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_recovery_actions" ADD CONSTRAINT "project_recovery_actions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_pic_id_users_id_fk" FOREIGN KEY ("pic_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_members_user_idx" ON "project_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "project_progress_snapshots_date_idx" ON "project_progress_snapshots" USING btree ("snapshot_date");--> statement-breakpoint
CREATE INDEX "projects_status_idx" ON "projects" USING btree ("status");--> statement-breakpoint
CREATE INDEX "projects_pic_idx" ON "projects" USING btree ("pic_id");