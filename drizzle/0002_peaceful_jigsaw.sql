CREATE TABLE "game_scores" (
	"user_id" integer PRIMARY KEY NOT NULL,
	"best" smallint NOT NULL,
	"best_at" timestamp with time zone NOT NULL,
	"games" integer NOT NULL,
	CONSTRAINT "game_scores_best_range" CHECK ("game_scores"."best" between 0 and 9999)
);
--> statement-breakpoint
ALTER TABLE "game_scores" ADD CONSTRAINT "game_scores_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;