CREATE TABLE IF NOT EXISTS purple_sky_letters (
  id SERIAL PRIMARY KEY,
  attempt TEXT NOT NULL UNIQUE,
  stripe_session_id TEXT UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  checkout_email TEXT NOT NULL,
  message TEXT NOT NULL,
  permission_to_share BOOLEAN NOT NULL DEFAULT FALSE,
  amount_cents INTEGER NOT NULL DEFAULT 799,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ,
  notified_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_purple_sky_letters_status
  ON purple_sky_letters (status, created_at);
