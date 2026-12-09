-- Apply after db/schema.sql. This can also be run against an existing database.
CREATE TABLE IF NOT EXISTS politician_submissions (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  politician_id INTEGER     NOT NULL,
  proposal      JSONB       NOT NULL,
  original      JSONB,
  state         TEXT        NOT NULL DEFAULT 'pending'
                            CHECK (state IN ('pending', 'approved', 'rejected')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_politician_submissions_pending
  ON politician_submissions(id) WHERE state = 'pending';
