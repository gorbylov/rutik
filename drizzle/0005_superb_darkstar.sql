CREATE TABLE "health_doses" (
	"item_id" integer NOT NULL,
	"key_date" date NOT NULL,
	"key_idx" smallint NOT NULL,
	"given_date" date NOT NULL,
	"user_id" integer NOT NULL,
	"note" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "health_doses_item_id_key_date_key_idx_pk" PRIMARY KEY("item_id","key_date","key_idx"),
	CONSTRAINT "health_doses_key_idx_range" CHECK ("health_doses"."key_idx" between 0 and 3)
);
--> statement-breakpoint
CREATE TABLE "health_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"note" text NOT NULL,
	"start_date" date NOT NULL,
	"times" jsonb NOT NULL,
	"rec" jsonb,
	"notify" jsonb NOT NULL,
	"active_from" date,
	"continued_at" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "health_items_kind" CHECK ("health_items"."kind" in ('pill', 'vaccine'))
);
--> statement-breakpoint
CREATE TABLE "health_overrides" (
	"item_id" integer NOT NULL,
	"key_date" date NOT NULL,
	"key_idx" smallint NOT NULL,
	"cancelled" boolean NOT NULL,
	"date" date NOT NULL,
	"time" text,
	"title" text NOT NULL,
	"booked" boolean NOT NULL,
	CONSTRAINT "health_overrides_item_id_key_date_key_idx_pk" PRIMARY KEY("item_id","key_date","key_idx"),
	CONSTRAINT "health_overrides_key_idx_range" CHECK ("health_overrides"."key_idx" between 0 and 3)
);
--> statement-breakpoint
CREATE TABLE "health_reminders_sent" (
	"item_id" integer NOT NULL,
	"key_date" date NOT NULL,
	"key_idx" smallint NOT NULL,
	"due_at" text NOT NULL,
	"reminder" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	CONSTRAINT "health_reminders_sent_item_id_key_date_key_idx_due_at_reminder_pk" PRIMARY KEY("item_id","key_date","key_idx","due_at","reminder"),
	CONSTRAINT "health_reminders_sent_key_idx_range" CHECK ("health_reminders_sent"."key_idx" between 0 and 3)
);
--> statement-breakpoint
ALTER TABLE "health_doses" ADD CONSTRAINT "health_doses_item_id_health_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."health_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_doses" ADD CONSTRAINT "health_doses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_overrides" ADD CONSTRAINT "health_overrides_item_id_health_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."health_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_reminders_sent" ADD CONSTRAINT "health_reminders_sent_item_id_health_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."health_items"("id") ON DELETE cascade ON UPDATE no action;