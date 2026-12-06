CREATE TYPE "public"."board_swimlane" AS ENUM('none', 'assignee', 'module', 'priority');--> statement-breakpoint
CREATE TABLE "board_preferences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"swimlane" "board_swimlane" DEFAULT 'none' NOT NULL,
	"collapsed_lanes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_preferences_collapsed_array" CHECK (jsonb_typeof("board_preferences"."collapsed_lanes") = 'array'),
	CONSTRAINT "board_preferences_nothing_folded_without_lanes" CHECK ("board_preferences"."swimlane" <> 'none' or "board_preferences"."collapsed_lanes" = '[]'::jsonb)
);
--> statement-breakpoint
ALTER TABLE "board_preferences" ADD CONSTRAINT "board_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_preferences" ADD CONSTRAINT "board_preferences_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_preferences_person_uq" ON "board_preferences" USING btree ("user_id","project_id");