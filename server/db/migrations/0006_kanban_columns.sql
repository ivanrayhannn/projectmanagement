ALTER TYPE "public"."activity_entity" ADD VALUE 'board';--> statement-breakpoint
CREATE TABLE "kanban_columns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"mapped_status" "task_status" NOT NULL,
	"label" varchar(24) NOT NULL,
	"order_index" integer NOT NULL,
	"wip_limit" integer,
	"is_hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kanban_columns_label_present" CHECK (btrim("kanban_columns"."label") <> '' and "kanban_columns"."label" = btrim("kanban_columns"."label")),
	CONSTRAINT "kanban_columns_order_index" CHECK ("kanban_columns"."order_index" >= 0),
	CONSTRAINT "kanban_columns_wip_limit" CHECK ("kanban_columns"."wip_limit" is null or "kanban_columns"."wip_limit" between 1 and 99)
);
--> statement-breakpoint
ALTER TABLE "kanban_columns" ADD CONSTRAINT "kanban_columns_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "kanban_columns_status_uq" ON "kanban_columns" USING btree ("project_id","mapped_status");--> statement-breakpoint
CREATE UNIQUE INDEX "kanban_columns_label_uq" ON "kanban_columns" USING btree ("project_id",lower("label"));--> statement-breakpoint
CREATE INDEX "kanban_columns_order_idx" ON "kanban_columns" USING btree ("project_id","order_index");