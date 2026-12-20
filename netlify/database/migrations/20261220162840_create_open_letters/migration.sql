CREATE TABLE "open_letters" (
	"id" uuid PRIMARY KEY,
	"name" text NOT NULL,
	"location" text NOT NULL,
	"email" text NOT NULL,
	"message" text NOT NULL,
	"permission_to_share" boolean NOT NULL,
	"return_origin" text NOT NULL,
	"stripe_session_id" text UNIQUE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"next_check_at" timestamp with time zone DEFAULT now() NOT NULL,
	"received_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "open_letters_reconcile" ON "open_letters" ("received_at","next_check_at");