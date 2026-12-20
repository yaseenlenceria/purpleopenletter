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
  attempt: string,
): Promise<void> {
  const apiKey = Netlify.env.get("RESEND_API_KEY");
  const notifyEmail = Netlify.env.get("NOTIFY_EMAIL");
  const fromEmail = Netlify.env.get("RESEND_FROM") || "onboarding@resend.dev";

  if (!apiKey || !notifyEmail) {
    return;
  }

  const claimed = await db.sql`
    UPDATE purple_sky_letters
    SET notified_at = NOW()
    WHERE attempt = ${attempt}
      AND status = 'received'
      AND notified_at IS NULL
    RETURNING attempt, name, location, checkout_email, message, permission_to_share, amount_cents, paid_at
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
  const amountUsd = ((Number(row.amount_cents) || PRICE_CENTS) / 100).toFixed(2);

  const textBody = [
    "New Open Letter — Purple Sky Comfort",
    "====================================",
    `Name / Nickname: ${senderName}`,
    `Age & Location:  ${senderLoc}`,
    `Checkout Email:  ${row.checkout_email}`,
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
        idempotencyKey: `purple-sky-letter-${attempt}`,
      },
    );
    if (error) {
      throw new Error(error.message || "Resend error");
    }
  } catch (err) {
    console.error("Resend notification failed for attempt:", attempt, err instanceof Error ? err.message : "unknown");
    await db.sql`
      UPDATE purple_sky_letters
      SET notified_at = NULL
      WHERE attempt = ${attempt}
    `;
  }
}

export async function verifyAndFinalizeAttempt(
  db: ReturnType<typeof getDatabase>,
  stripe: Stripe,
  attempt: string,
  isCancel = false,
): Promise<"received" | "pending" | "expired"> {
  const rows = await db.sql`
    SELECT attempt, stripe_session_id, amount_cents, status
    FROM purple_sky_letters
    WHERE attempt = ${attempt}
    LIMIT 1
  `;

  if (rows.length === 0) {
    return "expired";
  }

  const row = rows[0];
  if (row.status === "received") {
    await notifyLetterOnce(db, attempt);
    return "received";
  }
  if (row.status === "expired") {
    return "expired";
  }

  const sessionId = row.stripe_session_id as string | null;
  if (!sessionId) {
    if (isCancel) {
      await db.sql`UPDATE purple_sky_letters SET status = 'expired' WHERE attempt = ${attempt}`;
      return "expired";
    }
    return "pending";
  }

  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const expectedAmount = Number(row.amount_cents) || PRICE_CENTS;

  if (
    session.payment_status === "paid" &&
    session.amount_total === expectedAmount &&
    session.metadata?.attempt === attempt
  ) {
    await db.sql`
      UPDATE purple_sky_letters
      SET status = 'received', paid_at = COALESCE(paid_at, NOW())
      WHERE attempt = ${attempt}
    `;
    await notifyLetterOnce(db, attempt);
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
    await db.sql`
      UPDATE purple_sky_letters
      SET status = 'expired'
      WHERE attempt = ${attempt} AND status = 'pending'
    `;
    return "expired";
  }

  return "pending";
}
