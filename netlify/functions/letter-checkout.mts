import type { Config } from "@netlify/functions";
import {
  PRICE_CENTS,
  getDb,
  getStripeClient,
  verifyAndFinalizeAttempt,
} from "./lib/letters.mts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default async (req: Request) => {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed." }, { status: 405 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const action = String(body.action || "");
  const attempt = String(body.attempt || "").trim();
  if (!UUID_RE.test(attempt)) {
    return Response.json({ error: "Invalid checkout attempt." }, { status: 400 });
  }

  const db = getDb();
  const stripe = getStripeClient();

  if (action === "confirm" || action === "cancel") {
    const state = await verifyAndFinalizeAttempt(db, stripe, attempt, action === "cancel");
    return Response.json({ state });
  }

  if (action !== "start") {
    return Response.json({ error: "Unsupported action." }, { status: 400 });
  }

  const name = String(body.name || "").trim().slice(0, 120);
  const location = String(body.location || "").trim().slice(0, 160);
  const checkoutEmail = String(body.checkout_email || "").trim().slice(0, 254);
  const message = String(body.message || "").trim().slice(0, 10000);
  const permissionToShare = Boolean(body.permission_to_share);

  if (!EMAIL_RE.test(checkoutEmail)) {
    return Response.json({ error: "Please enter a valid email address." }, { status: 400 });
  }
  if (message.length < 3) {
    return Response.json({ error: "Please write your letter before continuing." }, { status: 400 });
  }

  const existing = await db.sql`
    SELECT stripe_session_id, status
    FROM purple_sky_letters
    WHERE attempt = ${attempt}
    LIMIT 1
  `;

  if (existing.length > 0) {
    if (existing[0].status === "received") {
      return Response.json({ state: "received" });
    }
    if (existing[0].status === "pending" && existing[0].stripe_session_id) {
      const session = await stripe.checkout.sessions.retrieve(String(existing[0].stripe_session_id));
      if (session.payment_status === "paid") {
        const state = await verifyAndFinalizeAttempt(db, stripe, attempt, false);
        return Response.json({ state });
      }
      if (session.status === "open" && session.url) {
        return Response.json({ url: session.url, state: "pending" });
      }
    }
  }

  await db.sql`
    INSERT INTO purple_sky_letters (
      attempt, name, location, checkout_email, message, permission_to_share, amount_cents, status
    )
    VALUES (
      ${attempt}, ${name}, ${location}, ${checkoutEmail}, ${message}, ${permissionToShare}, ${PRICE_CENTS}, 'pending'
    )
    ON CONFLICT (attempt) DO UPDATE SET
      name = EXCLUDED.name,
      location = EXCLUDED.location,
      checkout_email = EXCLUDED.checkout_email,
      message = EXCLUDED.message,
      permission_to_share = EXCLUDED.permission_to_share,
      amount_cents = EXCLUDED.amount_cents
  `;

  const reqUrl = new URL(req.url);
  const origin = `${reqUrl.protocol}//${reqUrl.host}`;

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer_email: checkoutEmail,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: PRICE_CENTS,
          product_data: {
            name: "Purple Sky Comfort — Open Letter Submission",
            description: "Personal open letter read directly by Purple Sky Comfort",
          },
        },
      },
    ],
    metadata: { attempt },
    success_url: `${origin}/?checkout=confirm&attempt=${attempt}`,
    cancel_url: `${origin}/?checkout=cancel&attempt=${attempt}`,
  });

  await db.sql`
    UPDATE purple_sky_letters
    SET stripe_session_id = ${session.id}
    WHERE attempt = ${attempt}
  `;

  return Response.json({ url: session.url, state: "pending" });
};

export const config: Config = {
  path: "/api/letter-checkout",
};
