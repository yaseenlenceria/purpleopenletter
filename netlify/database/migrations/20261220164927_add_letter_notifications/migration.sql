ALTER TABLE "open_letters" ADD COLUMN "notified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "open_letters" ADD COLUMN "next_notification_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "open_letters_notification_due" ON "open_letters" ("next_notification_at") WHERE ("next_notification_at" is not null);