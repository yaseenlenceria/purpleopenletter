import { getDatabase } from "@netlify/database";
import { Resend } from "resend";
import Stripe from "stripe";

export const PRICE_CENTS = 799;

export function getStripeClient(): Stripe {
  const key = Netlify.env.get("STRIPE_SECRET_KEY");
  if (!key) {
    throw new Error("Stripe is not configured.");
  }
  return new Stripe(key);
}

export function getDb() {
  return getDatabase();
}

export async function notifyLetterOnce(
  db: ReturnType<typeof getDatabase>,
  attemptId: string,
): Promise<void> {
  const apiKey = Netlify.env.get("RESEND_API_KEY");
  const notifyEmail = Netlify.env.get("NOTIFY_EMAIL");
  const fromEmail = Netlify.env.get("RESEND_FROM") || "onboarding@resend.dev";

  if (!apiKey || !notifyEmail) {
    return;
  }

  const claimed = await db.sql`
    UPDATE open_letters
    SET notified_at = NOW(), next_notification_at = NULL
    WHERE id = ${attemptId}::uuid
      AND received_at IS NOT NULL
      AND notified_at IS NULL
    RETURNING id, name, location, email, message, permission_to_share, received_at
  `;

  if (claimed.length === 0) {
    return;
  }

  const row = claimed[0];
  const senderName = (row.name as string) || "Anonymous";
  const senderLoc = (row.location as string) || "Not provided";
  const shareChoice = row.permission_to_share
    ? "Yes — okay to share anonymously in a Purple Sky Comfort video"
    : "No — private for you to read only";
  const amountUsd = (PRICE_CENTS / 100).toFixed(2);

  const textBody = [
    "New Open Letter — Purple Sky Comfort",
    "====================================",
    `Name / Nickname: ${senderName}`,
    `Age & Location:  ${senderLoc}`,
    `Checkout Email:  ${row.email}`,
    `Amount Paid:     $${amountUsd} USD`,
    `Sharing Choice:  ${shareChoice}`,
    "",
    "Letter:",
    "-------",
    String(row.message || ""),
  ].join("\n");

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send(
      {
        from: fromEmail,
        to: notifyEmail,
        subject: `New Open Letter ($${amountUsd}) — ${senderName}`,
        text: textBody,
      },
      {
        idempotencyKey: `purple-sky-letter-${attemptId}`,
      },
    );
    if (error) {
      throw new Error(error.message || "Resend error");
    }
  } catch (err) {
    console.error("Resend notification failed for attempt:", attemptId, err instanceof Error ? err.message : "unknown");
    await db.sql`
      UPDATE open_letters
      SET notified_at = NULL,
          next_notification_at = NOW() + INTERVAL '5 minutes'
      WHERE id = ${attemptId}::uuid
    `;
  }
}

export async function verifyAndFinalizeAttempt(
  db: ReturnType<typeof getDatabase>,
  stripe: Stripe,
  attemptId: string,
  isCancel = false,
): Promise<"received" | "pending" | "expired"> {
  const rows = await db.sql`
    SELECT id, stripe_session_id, received_at
    FROM open_letters
    WHERE id = ${attemptId}::uuid
    LIMIT 1
  `;

  if (rows.length === 0) {
    return "expired";
  }

  const row = rows[0];
  if (row.received_at) {
    await notifyLetterOnce(db, attemptId);
    return "received";
  }

  const sessionId = row.stripe_session_id as string | null;
  if (!sessionId) {
    return isCancel ? "expired" : "pending";
  }

  const session = await stripe.checkout.sessions.retrieve(sessionId);

  if (
    session.payment_status === "paid" &&
    session.amount_total === PRICE_CENTS &&
    session.metadata?.attempt === attemptId
  ) {
    await db.sql`
      UPDATE open_letters
      SET received_at = COALESCE(received_at, NOW()),
          next_notification_at = COALESCE(next_notification_at, NOW())
      WHERE id = ${attemptId}::uuid
    `;
    await notifyLetterOnce(db, attemptId);
    return "received";
  }

  if (isCancel || session.status === "expired") {
    if (session.status === "open") {
      try {
        await stripe.checkout.sessions.expire(sessionId);
      } catch {
        // Ignore if already expired or completed concurrently
      }
    }
    return "expired";
  }

  return "pending";
}
