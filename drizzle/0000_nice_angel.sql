CREATE TABLE "cron_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"slot" text NOT NULL,
	"date" text NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cron_runs_scope_slot_date_unique" UNIQUE("scope","slot","date")
);
--> statement-breakpoint
CREATE TABLE "members" (
	"id" serial PRIMARY KEY NOT NULL,
	"backlog_user_id" integer NOT NULL,
	"display_name" text NOT NULL,
	"chat_user_id" text,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "members_backlog_user_id_unique" UNIQUE("backlog_user_id")
);
--> statement-breakpoint
CREATE TABLE "project_members" (
	"project_id" integer NOT NULL,
	"member_id" integer NOT NULL,
	"role" text DEFAULT 'dev' NOT NULL,
	CONSTRAINT "project_members_project_id_member_id_pk" PRIMARY KEY("project_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" serial PRIMARY KEY NOT NULL,
	"backlog_project_key" text NOT NULL,
	"backlog_project_id" integer NOT NULL,
	"name" text NOT NULL,
	"chat_space_name" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"status_map" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "projects_backlog_project_key_unique" UNIQUE("backlog_project_key")
);
--> statement-breakpoint
CREATE TABLE "reminders" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"issue_key" text NOT NULL,
	"date" text NOT NULL,
	"attempt" integer NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"assignee_id" integer
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"date" text PRIMARY KEY NOT NULL,
	"digest_text" text NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"backlog_space_url" text DEFAULT '' NOT NULL,
	"backlog_api_key_enc" text,
	"working_days" integer[] DEFAULT '{1,2,3,4,5}' NOT NULL,
	"holidays" text[] DEFAULT '{}' NOT NULL,
	"pm_chat_user_id" text
);
--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;