CREATE TYPE "public"."dependency_type" AS ENUM('FS', 'SS', 'FF');--> statement-breakpoint
CREATE TYPE "public"."revision_status" AS ENUM('Pending', 'Approved', 'Rejected');--> statement-breakpoint
CREATE TYPE "public"."schedule_phase" AS ENUM('Requirement', 'Design', 'Development', 'SIT', 'UAT', 'Go-Live', 'Hypercare');--> statement-breakpoint
CREATE TABLE "gantt_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"phase" "schedule_phase" NOT NULL,
	"name" varchar(160) NOT NULL,
	"order_index" integer DEFAULT 0 NOT NULL,
	"function_id" uuid,
	"task_id" uuid,
	"baseline_start" date NOT NULL,
	"baseline_end" date NOT NULL,
	"actual_start" date,
	"actual_end" date,
	"duration_days" integer,
	"progress_percent" numeric(5, 2) DEFAULT 0 NOT NULL,
	"is_milestone" boolean DEFAULT false NOT NULL,
	"depends_on_id" uuid,
	"dependency_type" "dependency_type",
	"is_critical_path" boolean DEFAULT false NOT NULL,
	"baseline_version" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gantt_items_project_id_uq" UNIQUE("project_id","id"),
	CONSTRAINT "gantt_items_name_present" CHECK (btrim("gantt_items"."name") <> ''),
	CONSTRAINT "gantt_items_order_index" CHECK ("gantt_items"."order_index" >= 0),
	CONSTRAINT "gantt_items_one_link" CHECK (num_nonnulls("gantt_items"."function_id", "gantt_items"."task_id") <= 1),
	CONSTRAINT "gantt_items_baseline_order" CHECK ("gantt_items"."baseline_end" >= "gantt_items"."baseline_start"),
	CONSTRAINT "gantt_items_actual_order" CHECK ("gantt_items"."actual_end" is null or ("gantt_items"."actual_start" is not null and "gantt_items"."actual_end" >= "gantt_items"."actual_start")),
	CONSTRAINT "gantt_items_milestone_day" CHECK (not "gantt_items"."is_milestone" or ("gantt_items"."baseline_start" = "gantt_items"."baseline_end" and ("gantt_items"."actual_end" is null or "gantt_items"."actual_end" = "gantt_items"."actual_start") and coalesce("gantt_items"."duration_days", 0) = 0)),
	CONSTRAINT "gantt_items_duration" CHECK ("gantt_items"."duration_days" >= 0),
	CONSTRAINT "gantt_items_progress_range" CHECK ("gantt_items"."progress_percent" between 0 and 100),
	CONSTRAINT "gantt_items_finished_progress" CHECK ("gantt_items"."function_id" is not null or "gantt_items"."task_id" is not null or "gantt_items"."actual_end" is null or "gantt_items"."progress_percent" = 100),
	CONSTRAINT "gantt_items_dependency_complete" CHECK (("gantt_items"."depends_on_id" is null) = ("gantt_items"."dependency_type" is null)),
	CONSTRAINT "gantt_items_not_own_predecessor" CHECK ("gantt_items"."depends_on_id" <> "gantt_items"."id"),
	CONSTRAINT "gantt_items_baseline_version" CHECK ("gantt_items"."baseline_version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "holidays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"holiday_date" date NOT NULL,
	"name" varchar(120) NOT NULL,
	"is_national" boolean DEFAULT true NOT NULL,
	"project_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "holidays_name_present" CHECK (btrim("holidays"."name") <> ''),
	CONSTRAINT "holidays_national_company_wide" CHECK (not "holidays"."is_national" or "holidays"."project_id" is null)
);
--> statement-breakpoint
CREATE TABLE "schedule_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"reason" text NOT NULL,
	"status" "revision_status" DEFAULT 'Pending' NOT NULL,
	"changes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"requested_by" uuid NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_revisions_project_version_uq" UNIQUE("project_id","version"),
	CONSTRAINT "schedule_revisions_version" CHECK ("schedule_revisions"."version" >= 1),
	CONSTRAINT "schedule_revisions_reason_present" CHECK (btrim("schedule_revisions"."reason") <> ''),
	CONSTRAINT "schedule_revisions_changes_array" CHECK (jsonb_typeof("schedule_revisions"."changes") = 'array'),
	CONSTRAINT "schedule_revisions_decision" CHECK (("schedule_revisions"."status" = 'Pending') = ("schedule_revisions"."decided_by" is null) and ("schedule_revisions"."status" = 'Pending') = ("schedule_revisions"."decided_at" is null))
);
--> statement-breakpoint
ALTER TABLE "gantt_items" ADD CONSTRAINT "gantt_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gantt_items" ADD CONSTRAINT "gantt_items_function_fk" FOREIGN KEY ("project_id","function_id") REFERENCES "public"."functions"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gantt_items" ADD CONSTRAINT "gantt_items_task_fk" FOREIGN KEY ("project_id","task_id") REFERENCES "public"."tasks"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gantt_items" ADD CONSTRAINT "gantt_items_depends_on_fk" FOREIGN KEY ("project_id","depends_on_id") REFERENCES "public"."gantt_items"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gantt_items" ADD CONSTRAINT "gantt_items_baseline_fk" FOREIGN KEY ("project_id","baseline_version") REFERENCES "public"."schedule_revisions"("project_id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_revisions" ADD CONSTRAINT "schedule_revisions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_revisions" ADD CONSTRAINT "schedule_revisions_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_revisions" ADD CONSTRAINT "schedule_revisions_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gantt_items_project_phase_idx" ON "gantt_items" USING btree ("project_id","phase","order_index");--> statement-breakpoint
CREATE INDEX "gantt_items_function_idx" ON "gantt_items" USING btree ("function_id");--> statement-breakpoint
CREATE INDEX "gantt_items_task_idx" ON "gantt_items" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "gantt_items_depends_on_idx" ON "gantt_items" USING btree ("depends_on_id");--> statement-breakpoint
CREATE UNIQUE INDEX "holidays_company_date_uq" ON "holidays" USING btree ("holiday_date") WHERE "holidays"."project_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "holidays_project_date_uq" ON "holidays" USING btree ("project_id","holiday_date") WHERE "holidays"."project_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_revisions_one_pending_uq" ON "schedule_revisions" USING btree ("project_id") WHERE "schedule_revisions"."status" = 'Pending';--> statement-breakpoint
CREATE INDEX "schedule_revisions_requested_by_idx" ON "schedule_revisions" USING btree ("requested_by");--> statement-breakpoint
CREATE INDEX "schedule_revisions_decided_by_idx" ON "schedule_revisions" USING btree ("decided_by");