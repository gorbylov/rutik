CREATE TABLE "reminders_sent" (
	"local_date" date NOT NULL,
	"slot" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	CONSTRAINT "reminders_sent_local_date_slot_pk" PRIMARY KEY("local_date","slot")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"google_sub" text NOT NULL,
	"display_name" text NOT NULL,
	"picture_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "walks" (
	"id" serial PRIMARY KEY NOT NULL,
	"walked_at" timestamp with time zone NOT NULL,
	"user_id" integer NOT NULL,
	"pee_count" smallint NOT NULL,
	"poo_count" smallint NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "walks_pee_count_range" CHECK ("walks"."pee_count" between 0 and 9),
	CONSTRAINT "walks_poo_count_range" CHECK ("walks"."poo_count" between 0 and 9)
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walks" ADD CONSTRAINT "walks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "walks_walked_at_idx" ON "walks" USING btree ("walked_at");