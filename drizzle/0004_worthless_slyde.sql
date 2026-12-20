CREATE TABLE "training_checks" (
	"stage" smallint NOT NULL,
	"item" smallint NOT NULL,
	CONSTRAINT "training_checks_stage_item_pk" PRIMARY KEY("stage","item")
);
--> statement-breakpoint
CREATE TABLE "training_cues" (
	"local_date" date PRIMARY KEY NOT NULL,
	"ok" integer NOT NULL,
	"total" integer NOT NULL,
	CONSTRAINT "training_cues_ok_le_total" CHECK ("training_cues"."ok" <= "training_cues"."total")
);
--> statement-breakpoint
CREATE TABLE "training_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_id" uuid NOT NULL,
	"stage" smallint NOT NULL,
	"user_id" integer NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	"exits" jsonb NOT NULL,
	CONSTRAINT "training_sessions_client_id_unique" UNIQUE("client_id"),
	CONSTRAINT "training_sessions_stage_range" CHECK ("training_sessions"."stage" between 0 and 7)
);
--> statement-breakpoint
CREATE TABLE "training_state" (
	"id" smallint PRIMARY KEY NOT NULL,
	"stage" smallint DEFAULT 0 NOT NULL,
	"goal_sec" integer DEFAULT 14400 NOT NULL,
	"cut" boolean DEFAULT false NOT NULL,
	"stage_since" timestamp with time zone NOT NULL,
	CONSTRAINT "training_state_singleton" CHECK ("training_state"."id" = 1),
	CONSTRAINT "training_state_stage_range" CHECK ("training_state"."stage" between 0 and 7),
	CONSTRAINT "training_state_goal_range" CHECK ("training_state"."goal_sec" between 3600 and 28800)
);
--> statement-breakpoint
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "training_sessions_started_at_idx" ON "training_sessions" USING btree ("started_at");