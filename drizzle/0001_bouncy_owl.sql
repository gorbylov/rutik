CREATE TABLE "home_accidents" (
	"id" serial PRIMARY KEY NOT NULL,
	"happened_at" timestamp with time zone NOT NULL,
	"user_id" integer NOT NULL,
	"place" text NOT NULL,
	"pee_count" smallint NOT NULL,
	"poo_count" smallint NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "home_accidents_place" CHECK ("home_accidents"."place" in ('floor', 'sofa', 'bed')),
	CONSTRAINT "home_accidents_pee_count_range" CHECK ("home_accidents"."pee_count" between 0 and 9),
	CONSTRAINT "home_accidents_poo_count_range" CHECK ("home_accidents"."poo_count" between 0 and 9),
	CONSTRAINT "home_accidents_not_empty" CHECK ("home_accidents"."pee_count" + "home_accidents"."poo_count" >= 1)
);
--> statement-breakpoint
ALTER TABLE "home_accidents" ADD CONSTRAINT "home_accidents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "home_accidents_happened_at_idx" ON "home_accidents" USING btree ("happened_at");