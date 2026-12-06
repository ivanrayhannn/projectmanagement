CREATE TYPE "public"."document_kind" AS ENUM('FSD', 'UISS', 'TSD');--> statement-breakpoint
CREATE TYPE "public"."function_complexity" AS ENUM('Low', 'Medium', 'High');--> statement-breakpoint
CREATE TYPE "public"."function_status" AS ENUM('not-started', 'in-progress', 'in-review', 'done');--> statement-breakpoint
CREATE TYPE "public"."function_type" AS ENUM('Screen', 'Report', 'Batch', 'Interface');--> statement-breakpoint
CREATE TYPE "public"."task_priority" AS ENUM('Urgent', 'High', 'Medium', 'Low');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('open', 'progress', 'pending', 'done');--> statement-breakpoint
CREATE TYPE "public"."task_type" AS ENUM('Epic', 'Story', 'Task', 'Sub-task', 'Bug', 'Change Request');--> statement-breakpoint
CREATE TABLE "functions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"module_id" uuid NOT NULL,
	"parent_function_id" uuid,
	"function_code" varchar(24) NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"type" "function_type" NOT NULL,
	"complexity" "function_complexity" NOT NULL,
	"estimate_mandays" numeric(5, 1) DEFAULT 0 NOT NULL,
	"pic_id" uuid NOT NULL,
	"status" "function_status" DEFAULT 'not-started' NOT NULL,
	"progress_percent" numeric(5, 2) DEFAULT 0 NOT NULL,
	"doc_kind" "document_kind",
	"doc_name" varchar(200),
	"doc_version" varchar(16),
	"doc_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "functions_project_id_uq" UNIQUE("project_id","id"),
	CONSTRAINT "functions_project_code_uq" UNIQUE("project_id","function_code"),
	CONSTRAINT "functions_code_format" CHECK ("functions"."function_code" ~ '^[A-Z0-9][A-Z0-9.-]{1,23}$'),
	CONSTRAINT "functions_name_present" CHECK (btrim("functions"."name") <> ''),
	CONSTRAINT "functions_not_own_parent" CHECK ("functions"."parent_function_id" <> "functions"."id"),
	CONSTRAINT "functions_mandays" CHECK ("functions"."estimate_mandays" between 0 and 250 and "functions"."estimate_mandays" * 2 = trunc("functions"."estimate_mandays" * 2)),
	CONSTRAINT "functions_progress_range" CHECK ("functions"."progress_percent" between 0 and 100),
	CONSTRAINT "functions_status_progress" CHECK (("functions"."status" <> 'done' or "functions"."progress_percent" = 100) and ("functions"."status" <> 'not-started' or "functions"."progress_percent" = 0)),
	CONSTRAINT "functions_doc_complete" CHECK (("functions"."doc_kind" is null) = ("functions"."doc_name" is null) and ("functions"."doc_kind" is null) = ("functions"."doc_version" is null)),
	CONSTRAINT "functions_doc_version_format" CHECK ("functions"."doc_version" ~ '^[0-9]+(\.[0-9]+){0,2}$')
);
--> statement-breakpoint
CREATE TABLE "modules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text,
	"order_index" integer DEFAULT 0 NOT NULL,
	"progress_percent" numeric(5, 2) DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "modules_project_id_uq" UNIQUE("project_id","id"),
	CONSTRAINT "modules_name_present" CHECK (btrim("modules"."name") <> ''),
	CONSTRAINT "modules_order_index" CHECK ("modules"."order_index" >= 0),
	CONSTRAINT "modules_progress_range" CHECK ("modules"."progress_percent" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(24) NOT NULL,
	"project_id" uuid NOT NULL,
	"function_id" uuid,
	"parent_task_id" uuid,
	"type" "task_type" DEFAULT 'Task' NOT NULL,
	"title" varchar(200) NOT NULL,
	"description" text,
	"acceptance_criteria" text,
	"status" "task_status" DEFAULT 'open' NOT NULL,
	"priority" "task_priority" DEFAULT 'Medium' NOT NULL,
	"assignee_id" uuid,
	"reporter_id" uuid,
	"estimate_hours" numeric(7, 1),
	"actual_hours" numeric(7, 1) DEFAULT 0 NOT NULL,
	"story_point" integer,
	"due_date" date,
	"progress_percent" numeric(5, 2) DEFAULT 0 NOT NULL,
	"blocker" text,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_code_unique" UNIQUE("code"),
	CONSTRAINT "tasks_project_id_uq" UNIQUE("project_id","id"),
	CONSTRAINT "tasks_code_format" CHECK ("tasks"."code" ~ '^[A-Z][A-Z0-9]{1,9}-[0-9]{1,10}$'),
	CONSTRAINT "tasks_title_present" CHECK (btrim("tasks"."title") <> ''),
	CONSTRAINT "tasks_not_own_parent" CHECK ("tasks"."parent_task_id" <> "tasks"."id"),
	CONSTRAINT "tasks_hours" CHECK ("tasks"."estimate_hours" >= 0 and "tasks"."actual_hours" >= 0),
	CONSTRAINT "tasks_story_point" CHECK ("tasks"."story_point" >= 0),
	CONSTRAINT "tasks_progress_range" CHECK ("tasks"."progress_percent" between 0 and 100),
	CONSTRAINT "tasks_closed_when_done" CHECK (("tasks"."status" = 'done') = ("tasks"."closed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "functions" ADD CONSTRAINT "functions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "functions" ADD CONSTRAINT "functions_pic_id_users_id_fk" FOREIGN KEY ("pic_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "functions" ADD CONSTRAINT "functions_module_fk" FOREIGN KEY ("project_id","module_id") REFERENCES "public"."modules"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "functions" ADD CONSTRAINT "functions_parent_fk" FOREIGN KEY ("project_id","parent_function_id") REFERENCES "public"."functions"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modules" ADD CONSTRAINT "modules_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_function_fk" FOREIGN KEY ("project_id","function_id") REFERENCES "public"."functions"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_parent_fk" FOREIGN KEY ("project_id","parent_task_id") REFERENCES "public"."tasks"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "functions_module_idx" ON "functions" USING btree ("module_id");--> statement-breakpoint
CREATE INDEX "functions_parent_idx" ON "functions" USING btree ("parent_function_id");--> statement-breakpoint
CREATE INDEX "functions_pic_idx" ON "functions" USING btree ("pic_id");--> statement-breakpoint
CREATE UNIQUE INDEX "modules_project_name_uq" ON "modules" USING btree ("project_id",lower("name"));--> statement-breakpoint
CREATE INDEX "modules_project_order_idx" ON "modules" USING btree ("project_id","order_index");--> statement-breakpoint
CREATE INDEX "tasks_project_status_idx" ON "tasks" USING btree ("project_id","status");--> statement-breakpoint
CREATE INDEX "tasks_function_idx" ON "tasks" USING btree ("function_id");--> statement-breakpoint
CREATE INDEX "tasks_parent_idx" ON "tasks" USING btree ("parent_task_id");--> statement-breakpoint
CREATE INDEX "tasks_assignee_status_idx" ON "tasks" USING btree ("assignee_id","status");--> statement-breakpoint
CREATE INDEX "tasks_due_open_idx" ON "tasks" USING btree ("due_date") WHERE "tasks"."status" <> 'done';