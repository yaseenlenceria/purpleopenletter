import { Resend } from "resend";
import Stripe from "stripe";

const MIN_PRICE_CENTS = 400;
const MAX_PRICE_CENTS = 50000;
const DEFAULT_PRICE_CENTS = 800;
const KEEPSAKE_PRICE_CENTS = 900;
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

async function sendDraftNotification({
  attempt,
  name,
  location,
  checkoutEmail,
  amountCents,
  addKeepsake,
  armyYear,
  favoriteSong,
  keepsakeTheme,
  message,
}) {
  const apiKey = process.env.RESEND_API_KEY;
  const notifyEmail = process.env.NOTIFY_EMAIL;
  const fromEmail = process.env.RESEND_FROM || "onboarding@resend.dev";

  if (!apiKey || !notifyEmail) {
    return;
  }

  const senderName = name || "Anonymous";
  const senderLoc = location || "Not provided";
  const totalCents = amountCents + (addKeepsake ? KEEPSAKE_PRICE_CENTS : 0);
  const amountUsd = (totalCents / 100).toFixed(2);
  const keepsakeLines = addKeepsake
    ? [
        "Keepsake PDF:    YES (+$9.00)",
        `ARMY Since:      ${armyYear || "Not provided"}`,
        `Favorite Song:   ${favoriteSong || "Not provided"}`,
        `Cover Style:     ${keepsakeTheme || "Midnight Purple & Gold"}`,
      ]
    : ["Keepsake PDF:    No"];

  const textBody = [
    "Checkout Started / Draft Letter (Not Paid Yet)",
    "==============================================",
    `Name / Nickname: ${senderName}`,
    `Age & Location:  ${senderLoc}`,
    `Email:           ${checkoutEmail}`,
    `Selected Amount: $${amountUsd} USD`,
    ...keepsakeLines,
    "",
    "Draft Letter:",
    "-------------",
    message || "(Entered email and left before writing)",
  ].join("\n");

  try {
    const resend = new Resend(apiKey);
    await resend.emails.send(
      {
        from: fromEmail,
        to: notifyEmail,
        subject: `[TRIED / ABANDONED] Open Letter ($${amountUsd}) — ${senderName}`,
        text: textBody,
      },
      {
        idempotencyKey: `purple-sky-draft-${attempt}`,
      },
    );
  } catch (err) {
    console.error("Resend draft error:", err.message || err);
  }
}

async function sendLetterNotification(session) {
  const apiKey = process.env.RESEND_API_KEY;
  const notifyEmail = process.env.NOTIFY_EMAIL;
  const fromEmail = process.env.RESEND_FROM || "onboarding@resend.dev";

  if (!apiKey || !notifyEmail) {
    return;
  }

  const meta = session.metadata || {};
  const senderName = meta.name || "Anonymous";
  const senderLoc = meta.location || "Not provided";
  const senderEmail = meta.email || session.customer_details?.email || session.customer_email || "Not provided";
  const shareChoice =
    meta.share === "1"
      ? "Yes — okay to share anonymously in a Purple Sky Comfort video"
      : "No — private for you to read only";
  const hasKeepsake = meta.keepsake === "1";
  const keepsakeLines = hasKeepsake
    ? [
        "Keepsake PDF:    YES (+$9.00) — CREATE & ATTACH 6-PAGE PDF",
        `ARMY Since:      ${meta.army_year || "Not provided"}`,
        `Favorite Song:   ${meta.favorite_song || "Not provided"}`,
        `Cover Style:     ${meta.keepsake_theme || "Midnight Purple & Gold"}`,
      ]
    : ["Keepsake PDF:    No"];
  const amountUsd = ((session.amount_total || 0) / 100).toFixed(2);
  const message = unpackMessageMetadata(meta);

  const textBody = [
    "New Christmas Open Letter",
    "=========================",
    `Name / Nickname: ${senderName}`,
    `Age & Location:  ${senderLoc}`,
    `Checkout Email:  ${senderEmail}`,
    `Amount Paid:     $${amountUsd} USD`,
    ...keepsakeLines,
    `Sharing Choice:  ${shareChoice}`,
    "",
    "Letter:",
    "-------",
    message,
  ].join("\n");

  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send(
    {
      from: fromEmail,
      to: notifyEmail,
      subject: `[PAID / SUBMITTED] Open Letter ($${amountUsd}) — ${senderName}`,
      text: textBody,
    },
    {
      idempotencyKey: `purple-sky-letter-${session.id}`,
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
      const expectedCents = Number(session.metadata?.expected_cents || DEFAULT_PRICE_CENTS);
      if (
        session.payment_status === "paid" &&
        session.amount_total === expectedCents &&
        session.metadata?.attempt === attempt
      ) {
        await sendLetterNotification(session);
        return res.status(200).json({ state: "received" });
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

  if (action === "draft") {
    const name = String(body.name || "").trim().slice(0, 120);
    const location = String(body.location || "").trim().slice(0, 160);
    const checkoutEmail = String(body.checkout_email || "").trim().slice(0, 254);
    const message = String(body.message || "").trim().slice(0, 10000);
    const addKeepsake = Boolean(body.add_keepsake);
    const armyYear = String(body.army_year || "").trim().slice(0, 20);
    const favoriteSong = String(body.favorite_song || "").trim().slice(0, 80);
    const keepsakeTheme = String(body.keepsake_theme || "Midnight Purple & Gold").trim().slice(0, 40);
    const rawAmount = Number(body.amount_usd ?? 8);
    const amountCents = Number.isFinite(rawAmount) && rawAmount >= 4 && rawAmount <= 500
      ? Math.round(rawAmount * 100)
      : DEFAULT_PRICE_CENTS;

    if (!EMAIL_RE.test(checkoutEmail)) {
      return res.status(200).json({ ok: false });
    }

    await sendDraftNotification({
      attempt,
      name,
      location,
      checkoutEmail,
      amountCents,
      addKeepsake,
      armyYear,
      favoriteSong,
      keepsakeTheme,
      message,
    });
    return res.status(200).json({ ok: true });
  }

  if (action !== "start") {
    return res.status(400).json({ error: "Unsupported action." });
  }

  const name = String(body.name || "").trim().slice(0, 120);
  const location = String(body.location || "").trim().slice(0, 160);
  const checkoutEmail = String(body.checkout_email || "").trim().slice(0, 254);
  const message = String(body.message || "").trim().slice(0, 10000);
  const permissionToShare = Boolean(body.permission_to_share);
  const addKeepsake = Boolean(body.add_keepsake);
  const armyYear = String(body.army_year || "").trim().slice(0, 20);
  const favoriteSong = String(body.favorite_song || "").trim().slice(0, 80);
  const keepsakeTheme = String(body.keepsake_theme || "Midnight Purple & Gold").trim().slice(0, 40);
  const rawAmount = Number(body.amount_usd ?? 8);
  const amountCents = Math.round(rawAmount * 100);
  const expectedCents = amountCents + (addKeepsake ? KEEPSAKE_PRICE_CENTS : 0);

  if (!EMAIL_RE.test(checkoutEmail)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  if (!Number.isFinite(rawAmount) || amountCents < MIN_PRICE_CENTS || amountCents > MAX_PRICE_CENTS) {
    return res.status(400).json({ error: "Please choose an amount of at least $4." });
  }
  if (message.length < 3) {
    return res.status(400).json({ error: "Please write your letter before continuing." });
  }

  const origin = getOrigin(req);
  const lineItems = [
    {
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: amountCents,
        product_data: {
          name: "Christmas Open Letter",
          description: "Personal open letter & holiday gift",
        },
      },
    },
  ];
  if (addKeepsake) {
    lineItems.push({
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: KEEPSAKE_PRICE_CENTS,
        product_data: {
          name: "Custom 6-Page Keepsake PDF Booklet",
          description: `Private printable booklet (${keepsakeTheme})`,
        },
      },
    });
  }

  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: checkoutEmail,
      line_items: lineItems,
      metadata: {
        attempt,
        expected_cents: String(expectedCents),
        name,
        location,
        email: checkoutEmail,
        share: permissionToShare ? "1" : "0",
        keepsake: addKeepsake ? "1" : "0",
        army_year: addKeepsake ? armyYear : "",
        favorite_song: addKeepsake ? favoriteSong : "",
        keepsake_theme: addKeepsake ? keepsakeTheme : "",
        ...packMessageMetadata(message),
      },
      success_url: `${origin}/openletter?checkout=confirm&attempt=${attempt}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/openletter?checkout=cancel&attempt=${attempt}&session_id={CHECKOUT_SESSION_ID}`,
    });

    await sendDraftNotification({
      attempt,
      name,
      location,
      checkoutEmail,
      amountCents,
      addKeepsake,
      armyYear,
      favoriteSong,
      keepsakeTheme,
      message,
    });

    return res.status(200).json({ url: session.url, session_id: session.id, state: "pending" });
  } catch (err) {
    console.error("Stripe create error:", err.message || err);
    return res.status(500).json({ error: "Unable to start Stripe checkout. Please try again." });
  }
}
