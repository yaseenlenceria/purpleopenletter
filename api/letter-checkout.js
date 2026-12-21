import { Resend } from "resend";
import Stripe from "stripe";

const LETTER_PRICE_CENTS = 799;
const BOOKING_HOUR_CENTS = 800;
const GIFT_TIERS = {
  10: { cents: 1000, label: "Warm Holiday Cocoa ($10)" },
  20: { cents: 2000, label: "Purple Sky Candle ($20)" },
  50: { cents: 5000, label: "Christmas Miracle Blessing ($50)" },
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CHUNK_SIZE = 500;
const MAX_CHUNKS = 20;

function getStripeClient() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error("Stripe is not configured.");
  }
  return new Stripe(key);
}

function packMessageMetadata(message) {
  const meta = {};
  const trimmed = message.slice(0, CHUNK_SIZE * MAX_CHUNKS);
  let count = 0;
  for (let i = 0; i < trimmed.length; i += CHUNK_SIZE) {
    meta[`m${count}`] = trimmed.slice(i, i + CHUNK_SIZE);
    count += 1;
  }
  meta.chunks = String(count);
  return meta;
}

function unpackMessageMetadata(metadata) {
  const count = Number(metadata?.chunks || 0);
  if (!Number.isFinite(count) || count <= 0) return "";
  let out = "";
  for (let i = 0; i < Math.min(count, MAX_CHUNKS); i += 1) {
    out += metadata[`m${i}`] || "";
  }
  return out;
}

async function sendNotification(session) {
  const apiKey = process.env.RESEND_API_KEY;
  const notifyEmail = process.env.NOTIFY_EMAIL;
  const fromEmail = process.env.RESEND_FROM || "onboarding@resend.dev";

  if (!apiKey || !notifyEmail) {
    return;
  }

  const meta = session.metadata || {};
  const kind = meta.kind === "booking" ? "booking" : meta.kind === "gift" ? "gift" : "letter";
  const senderName = meta.name || "Anonymous";
  const senderLoc = meta.location || "Not provided";
  const senderEmail = meta.email || session.customer_details?.email || session.customer_email || "Not provided";
  const amountUsd = ((session.amount_total || 0) / 100).toFixed(2);
  const message = unpackMessageMetadata(meta);

  let subject;
  let textBody;

  if (kind === "gift") {
    const giftLabel = meta.gift_label || `Christmas Gift ($${amountUsd})`;
    subject = `New Christmas Gift ($${amountUsd}) — ${senderName}`;
    textBody = [
      "New Christmas Gift — Purple Sky Comfort",
      "=======================================",
      `Name / Nickname: ${senderName}`,
      `Age & Location:  ${senderLoc}`,
      `Email:           ${senderEmail}`,
      `Gift Selected:   ${giftLabel}`,
      `Amount Paid:     $${amountUsd} USD`,
      "",
      "Holiday Note:",
      "-------------",
      message || "(No extra note provided)",
    ].join("\n");
  } else if (kind === "booking") {
    const hours = meta.hours || "1";
    const when = meta.preferred_time || "Flexible";
    const method = meta.call_method || "Video / Voice Call";
    subject = `New 1-on-1 Booking ($${amountUsd} • ${hours} hr) — ${senderName}`;
    textBody = [
      "New 1-on-1 Booking — Purple Sky Comfort",
      "======================================",
      `Name / Nickname: ${senderName}`,
      `Age & Location:  ${senderLoc}`,
      `Email:           ${senderEmail}`,
      `Duration:        ${hours} hour(s)`,
      `Amount Paid:     $${amountUsd} USD`,
      `Preferred Time:  ${when}`,
      `Call Method:     ${method}`,
      "",
      "Notes / What They Would Like to Talk About:",
      "-------------------------------------------",
      message || "(No extra notes provided)",
    ].join("\n");
  } else {
    const shareChoice =
      meta.share === "1"
        ? "Yes — okay to share anonymously in a Purple Sky Comfort video"
        : "No — private for you to read only";
    subject = `New Open Letter ($${amountUsd}) — ${senderName}`;
    textBody = [
      "New Open Letter — Purple Sky Comfort",
      "====================================",
      `Name / Nickname: ${senderName}`,
      `Age & Location:  ${senderLoc}`,
      `Checkout Email:  ${senderEmail}`,
      `Amount Paid:     $${amountUsd} USD`,
      `Sharing Choice:  ${shareChoice}`,
      "",
      "Letter:",
      "-------",
      message,
    ].join("\n");
  }

  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send(
    {
      from: fromEmail,
      to: notifyEmail,
      subject,
      text: textBody,
    },
    {
      idempotencyKey: `purple-sky-${kind}-${session.id}`,
    },
  );

  if (error) {
    console.error("Resend error:", error.message || error);
  }
}

function getOrigin(req) {
  const proto = req.headers["x-forwarded-proto"] || "https";
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  return `${proto}://${host}`;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const action = String(body.action || "");
  const attempt = String(body.attempt || "").trim();
  const sessionId = String(body.session_id || "").trim();

  if (!UUID_RE.test(attempt)) {
    return res.status(400).json({ error: "Invalid checkout attempt." });
  }

  let stripe;
  try {
    stripe = getStripeClient();
  } catch (err) {
    return res.status(500).json({ error: err.message || "Stripe is not configured." });
  }

  if (action === "confirm" || action === "cancel") {
    if (!sessionId) {
      return res.status(200).json({ state: action === "cancel" ? "expired" : "pending" });
    }

    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      const expectedCents = Number(session.metadata?.expected_cents || LETTER_PRICE_CENTS);
      if (
        session.payment_status === "paid" &&
        session.amount_total === expectedCents &&
        session.metadata?.attempt === attempt
      ) {
        await sendNotification(session);
        const k = session.metadata?.kind;
        return res.status(200).json({
          state: "received",
          kind: k === "booking" ? "booking" : k === "gift" ? "gift" : "letter",
        });
      }

      if (action === "cancel" || session.status === "expired") {
        if (session.status === "open") {
          try {
            await stripe.checkout.sessions.expire(sessionId);
          } catch {
            // Ignore if already expired or completed concurrently
          }
        }
        return res.status(200).json({ state: "expired" });
      }

      return res.status(200).json({ state: "pending" });
    } catch (err) {
      console.error("Stripe retrieve error:", err.message || err);
      return res.status(500).json({ error: "Unable to verify checkout session." });
    }
  }

  if (action !== "start") {
    return res.status(400).json({ error: "Unsupported action." });
  }

  const kind = body.kind === "booking" ? "booking" : body.kind === "gift" ? "gift" : "letter";
  const name = String(body.name || "").trim().slice(0, 120);
  const location = String(body.location || "").trim().slice(0, 160);
  const checkoutEmail = String(body.checkout_email || "").trim().slice(0, 254);

  if (!EMAIL_RE.test(checkoutEmail)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }

  const origin = getOrigin(req);

  if (kind === "gift") {
    const tierKey = Number(body.gift_tier || 20);
    const tier = GIFT_TIERS[tierKey] || GIFT_TIERS[20];
    const note = String(body.message || "").trim().slice(0, 10000);

    try {
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: checkoutEmail,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: tier.cents,
              product_data: {
                name: `Purple Sky Comfort — ${tier.label}`,
                description: "Christmas gift for Purple Sky Comfort",
              },
            },
          },
        ],
        metadata: {
          kind: "gift",
          attempt,
          expected_cents: String(tier.cents),
          gift_label: tier.label,
          name,
          location,
          email: checkoutEmail,
          ...packMessageMetadata(note),
        },
        success_url: `${origin}/?checkout=confirm&kind=gift&attempt=${attempt}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/?checkout=cancel&kind=gift&attempt=${attempt}&session_id={CHECKOUT_SESSION_ID}`,
      });

      return res.status(200).json({ url: session.url, session_id: session.id, state: "pending" });
    } catch (err) {
      console.error("Stripe gift create error:", err.message || err);
      return res.status(500).json({ error: "Unable to start gift checkout. Please try again." });
    }
  }

  if (kind === "booking") {
    const hoursRaw = Number(body.hours || 1);
    const hours = Number.isInteger(hoursRaw) && hoursRaw >= 1 && hoursRaw <= 4 ? hoursRaw : 1;
    const expectedCents = hours * BOOKING_HOUR_CENTS;
    const preferredTime = String(body.preferred_time || "").trim().slice(0, 200);
    const callMethod = String(body.call_method || "Video Call").trim().slice(0, 80);
    const notes = String(body.message || "").trim().slice(0, 10000);

    if (preferredTime.length < 2) {
      return res.status(400).json({ error: "Please share your preferred day and time." });
    }

    try {
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: checkoutEmail,
        line_items: [
          {
            quantity: hours,
            price_data: {
              currency: "usd",
              unit_amount: BOOKING_HOUR_CENTS,
              product_data: {
                name: "Purple Sky Comfort — 1-on-1 Time ($8/hr)",
                description: `${hours} hour(s) private 1-on-1 conversation with Purple Sky Comfort`,
              },
            },
          },
        ],
        metadata: {
          kind: "booking",
          attempt,
          expected_cents: String(expectedCents),
          hours: String(hours),
          name,
          location,
          email: checkoutEmail,
          preferred_time: preferredTime,
          call_method: callMethod,
          ...packMessageMetadata(notes),
        },
        success_url: `${origin}/?checkout=confirm&kind=booking&attempt=${attempt}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/?checkout=cancel&kind=booking&attempt=${attempt}&session_id={CHECKOUT_SESSION_ID}`,
      });

      return res.status(200).json({ url: session.url, session_id: session.id, state: "pending" });
    } catch (err) {
      console.error("Stripe booking create error:", err.message || err);
      return res.status(500).json({ error: "Unable to start booking checkout. Please try again." });
    }
  }

  const message = String(body.message || "").trim().slice(0, 10000);
  const permissionToShare = Boolean(body.permission_to_share);

  if (message.length < 3) {
    return res.status(400).json({ error: "Please write your letter before continuing." });
  }

  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: checkoutEmail,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: LETTER_PRICE_CENTS,
            product_data: {
              name: "Purple Sky Comfort — Open Letter Submission",
              description: "Personal open letter read directly by Purple Sky Comfort",
            },
          },
        },
      ],
      metadata: {
        kind: "letter",
        attempt,
        expected_cents: String(LETTER_PRICE_CENTS),
        name,
        location,
        email: checkoutEmail,
        share: permissionToShare ? "1" : "0",
        ...packMessageMetadata(message),
      },
      success_url: `${origin}/?checkout=confirm&kind=letter&attempt=${attempt}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?checkout=cancel&kind=letter&attempt=${attempt}&session_id={CHECKOUT_SESSION_ID}`,
    });

    return res.status(200).json({ url: session.url, session_id: session.id, state: "pending" });
  } catch (err) {
    console.error("Stripe create error:", err.message || err);
    return res.status(500).json({ error: "Unable to start Stripe checkout. Please try again." });
  }
}
