CREATE TABLE "walk_schedule" (
	"weekday" smallint NOT NULL,
	"slot" smallint NOT NULL,
	"user_id" integer NOT NULL,
	CONSTRAINT "walk_schedule_weekday_slot_pk" PRIMARY KEY("weekday","slot"),
	CONSTRAINT "walk_schedule_weekday_range" CHECK ("walk_schedule"."weekday" between 0 and 6),
	CONSTRAINT "walk_schedule_slot_range" CHECK ("walk_schedule"."slot" between 0 and 2)
);
--> statement-breakpoint
ALTER TABLE "walk_schedule" ADD CONSTRAINT "walk_schedule_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;