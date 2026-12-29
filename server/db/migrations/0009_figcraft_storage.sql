CREATE TYPE "public"."audit_result" AS ENUM('success', 'failure', 'denied');--> statement-breakpoint
CREATE TYPE "public"."design_file_source" AS ENUM('created', 'imported_fig', 'imported_figcraft');--> statement-breakpoint
CREATE TYPE "public"."design_version_origin" AS ENUM('save', 'import', 'restore');--> statement-breakpoint
CREATE TYPE "public"."file_share_role" AS ENUM('editor', 'viewer');--> statement-breakpoint
CREATE TYPE "public"."import_source_format" AS ENUM('fig', 'figcraft');--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_logs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_user_id" uuid,
	"session_id" uuid,
	"action" varchar(60) NOT NULL,
	"entity_type" varchar(40),
	"entity_id" text,
	"result" "audit_result" DEFAULT 'success' NOT NULL,
	"ip" "inet",
	"user_agent" text,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "audit_logs_action_format" CHECK ("audit_logs"."action" ~ '^[a-z][a-z_]*(\.[a-z][a-z_]*)+$'),
	CONSTRAINT "audit_logs_details_object" CHECK (jsonb_typeof("audit_logs"."details") = 'object'),
	CONSTRAINT "audit_logs_entity_pair" CHECK (("audit_logs"."entity_type" is null) = ("audit_logs"."entity_id" is null))
);
--> statement-breakpoint
CREATE TABLE "design_file_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"file_id" uuid NOT NULL,
	"version_no" integer NOT NULL,
	"content" "bytea" NOT NULL,
	"size_bytes" bigint NOT NULL,
	"sha256" char(64) NOT NULL,
	"origin" "design_version_origin" DEFAULT 'save' NOT NULL,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "design_file_versions_file_id_uq" UNIQUE("file_id","id"),
	CONSTRAINT "design_file_versions_no_positive" CHECK ("design_file_versions"."version_no" > 0),
	CONSTRAINT "design_file_versions_size" CHECK ("design_file_versions"."size_bytes" >= 0 and "design_file_versions"."size_bytes" = octet_length("design_file_versions"."content")),
	CONSTRAINT "design_file_versions_sha256_hex" CHECK ("design_file_versions"."sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "design_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" varchar(200) NOT NULL,
	"source" "design_file_source" DEFAULT 'created' NOT NULL,
	"current_version_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "design_files_name_present" CHECK (btrim("design_files"."name") <> '')
);
--> statement-breakpoint
CREATE TABLE "figpulu_label_edits" (
	"file_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "figpulu_label_edits_pk" PRIMARY KEY("file_id","user_id"),
	CONSTRAINT "figpulu_label_edits_data_object" CHECK (jsonb_typeof("figpulu_label_edits"."data") = 'object')
);
--> statement-breakpoint
CREATE TABLE "figpulu_prototypes" (
	"file_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "figpulu_prototypes_pk" PRIMARY KEY("file_id","user_id"),
	CONSTRAINT "figpulu_prototypes_data_versioned" CHECK (jsonb_typeof("figpulu_prototypes"."data") = 'object' and coalesce(jsonb_typeof("figpulu_prototypes"."data" -> 'v'), '') = 'number')
);
--> statement-breakpoint
CREATE TABLE "file_shares" (
	"file_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "file_share_role" NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "file_shares_pk" PRIMARY KEY("file_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "import_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"file_id" uuid NOT NULL,
	"version_id" uuid,
	"source_filename" varchar(255) NOT NULL,
	"source_format" "import_source_format" NOT NULL,
	"source_size" bigint NOT NULL,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_reports_source_size" CHECK ("import_reports"."source_size" >= 0),
	CONSTRAINT "import_reports_warnings_array" CHECK (jsonb_typeof("import_reports"."warnings") = 'array'),
	CONSTRAINT "import_reports_filename_present" CHECK (btrim("import_reports"."source_filename") <> '')
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" char(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"ip" "inet",
	"user_agent" text,
	CONSTRAINT "sessions_token_hash_hex" CHECK ("sessions"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "sessions_expiry_after_start" CHECK ("sessions"."expires_at" > "sessions"."created_at")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_login_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "password_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_file_versions" ADD CONSTRAINT "design_file_versions_file_id_design_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."design_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_file_versions" ADD CONSTRAINT "design_file_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_files" ADD CONSTRAINT "design_files_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_files" ADD CONSTRAINT "design_files_current_version_fk" FOREIGN KEY ("id","current_version_id") REFERENCES "public"."design_file_versions"("file_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "figpulu_label_edits" ADD CONSTRAINT "figpulu_label_edits_file_id_design_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."design_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "figpulu_label_edits" ADD CONSTRAINT "figpulu_label_edits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "figpulu_prototypes" ADD CONSTRAINT "figpulu_prototypes_file_id_design_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."design_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "figpulu_prototypes" ADD CONSTRAINT "figpulu_prototypes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_shares" ADD CONSTRAINT "file_shares_file_id_design_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."design_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_shares" ADD CONSTRAINT "file_shares_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_shares" ADD CONSTRAINT "file_shares_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_reports" ADD CONSTRAINT "import_reports_file_id_design_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."design_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_reports" ADD CONSTRAINT "import_reports_version_id_design_file_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."design_file_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_reports" ADD CONSTRAINT "import_reports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_occurred_idx" ON "audit_logs" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_idx" ON "audit_logs" USING btree ("actor_user_id","occurred_at");--> statement-breakpoint
CREATE INDEX "audit_logs_entity_idx" ON "audit_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_logs_action_idx" ON "audit_logs" USING btree ("action","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "design_file_versions_no_uq" ON "design_file_versions" USING btree ("file_id","version_no");--> statement-breakpoint
CREATE INDEX "design_files_owner_idx" ON "design_files" USING btree ("owner_id","updated_at");--> statement-breakpoint
CREATE INDEX "file_shares_user_idx" ON "file_shares" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "import_reports_file_idx" ON "import_reports" USING btree ("file_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_token_hash_uq" ON "sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
-- audit_logs is append-only: an entry, once written, is never changed or removed. These row
-- triggers refuse every UPDATE and DELETE, whoever runs it, so the app cannot rewrite history.
-- actor_user_id uses ON DELETE restrict (people are deactivated, not deleted), so no cascade ever
-- needs to touch a row. TRUNCATE is not refused: it is a database owner's tool (the demo seed
-- --reset empties users with TRUNCATE ... CASCADE), not something the web app runs.
CREATE FUNCTION "audit_logs_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'audit_logs is append-only: an entry is never changed or deleted' USING ERRCODE = 'restrict_violation';
END
$$;--> statement-breakpoint
CREATE TRIGGER "audit_logs_no_update" BEFORE UPDATE ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION "audit_logs_append_only"();--> statement-breakpoint
CREATE TRIGGER "audit_logs_no_delete" BEFORE DELETE ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION "audit_logs_append_only"();
