ALTER TABLE "project_progress_snapshots" ALTER COLUMN "tasks_total" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "project_progress_snapshots" ALTER COLUMN "tasks_total" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "project_progress_snapshots" ALTER COLUMN "tasks_overdue" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "project_progress_snapshots" ALTER COLUMN "tasks_overdue" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "project_progress_snapshots" ADD CONSTRAINT "project_progress_snapshots_tasks_recorded" CHECK (("project_progress_snapshots"."tasks_total" is null) = ("project_progress_snapshots"."tasks_overdue" is null));