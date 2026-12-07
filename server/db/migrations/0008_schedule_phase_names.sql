CREATE TABLE "schedule_phase_names" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"phase" "schedule_phase" NOT NULL,
	"label" varchar(40) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_phase_names_label_present" CHECK (btrim("schedule_phase_names"."label") <> '' and "schedule_phase_names"."label" = btrim("schedule_phase_names"."label"))
);
--> statement-breakpoint
ALTER TABLE "schedule_phase_names" ADD CONSTRAINT "schedule_phase_names_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_phase_names_phase_uq" ON "schedule_phase_names" USING btree ("project_id","phase");--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_phase_names_label_uq" ON "schedule_phase_names" USING btree ("project_id",lower("label"));