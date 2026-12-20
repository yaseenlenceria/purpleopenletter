import type { Config } from "@netlify/functions";
import {
  getDb,
  getStripeClient,
  notifyLetterOnce,
  verifyAndFinalizeAttempt,
} from "./lib/letters.mts";

export default async () => {
  const db = getDb();
  const stripe = getStripeClient();

  const pendingRows = await db.sql`
    SELECT attempt
    FROM purple_sky_letters
    WHERE status = 'pending'
      AND created_at < NOW() - INTERVAL '2 minutes'
      AND created_at > NOW() - INTERVAL '48 hours'
    ORDER BY created_at ASC
    LIMIT 25
  `;

  for (const row of pendingRows) {
    try {
      await verifyAndFinalizeAttempt(db, stripe, String(row.attempt), false);
    } catch (err) {
      console.error("Reconcile error for attempt:", row.attempt, err instanceof Error ? err.message : "unknown");
    }
  }

  const unnotified = await db.sql`
    SELECT attempt
    FROM purple_sky_letters
    WHERE status = 'received'
      AND notified_at IS NULL
    ORDER BY paid_at ASC NULLS LAST
    LIMIT 25
  `;

  for (const row of unnotified) {
    try {
      await notifyLetterOnce(db, String(row.attempt));
    } catch (err) {
      console.error("Notification retry error for attempt:", row.attempt, err instanceof Error ? err.message : "unknown");
    }
  }
};

export const config: Config = {
  schedule: "*/5 * * * *",
};
