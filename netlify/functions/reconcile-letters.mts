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
    SELECT id
    FROM open_letters
    WHERE received_at IS NULL
      AND stripe_session_id IS NOT NULL
      AND next_check_at <= NOW()
      AND created_at > NOW() - INTERVAL '48 hours'
    ORDER BY next_check_at ASC
    LIMIT 25
  `;

  for (const row of pendingRows) {
    try {
      await verifyAndFinalizeAttempt(db, stripe, String(row.id), false);
      await db.sql`
        UPDATE open_letters
        SET next_check_at = NOW() + INTERVAL '5 minutes'
        WHERE id = ${String(row.id)}::uuid AND received_at IS NULL
      `;
    } catch (err) {
      console.error("Reconcile error for attempt:", row.id, err instanceof Error ? err.message : "unknown");
    }
  }

  const unnotified = await db.sql`
    SELECT id
    FROM open_letters
    WHERE received_at IS NOT NULL
      AND notified_at IS NULL
      AND (next_notification_at IS NULL OR next_notification_at <= NOW())
    ORDER BY received_at ASC
    LIMIT 25
  `;

  for (const row of unnotified) {
    try {
      await notifyLetterOnce(db, String(row.id));
    } catch (err) {
      console.error("Notification retry error for attempt:", row.id, err instanceof Error ? err.message : "unknown");
    }
  }
};

export const config: Config = {
  schedule: "*/5 * * * *",
};
