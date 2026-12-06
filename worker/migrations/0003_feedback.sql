-- SPDX-License-Identifier: AGPL-3.0-or-later
-- Copyright (C) 2026 Swapwick contributors
-- Landing-page notes. The Worker also runs this CREATE on the first POST /feedback.

CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  contact TEXT
);

CREATE INDEX IF NOT EXISTS feedback_created ON feedback (created_at);
