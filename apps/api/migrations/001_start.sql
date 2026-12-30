CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Sessions, extension tokens and codes are kept only as SHA-256 hashes,
-- so a copy of the database cannot be used to sign in.
CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE pairing_codes (
  code_hash  bytea PRIMARY KEY,
  user_id    uuid NOT NULL UNIQUE REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE connections (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  token_hash   bytea NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE INDEX connections_user ON connections (user_id);

CREATE TABLE jobs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  title      text NOT NULL,
  company    text NOT NULL,
  location   text NOT NULL,
  salary     text NOT NULL,
  url        text,
  status     text NOT NULL CHECK (status IN ('saved', 'applied', 'interview', 'offer', 'rejected')),
  notes      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Saving the same page twice gives one job.
  UNIQUE (user_id, url)
);
CREATE INDEX jobs_user_created ON jobs (user_id, created_at DESC);
