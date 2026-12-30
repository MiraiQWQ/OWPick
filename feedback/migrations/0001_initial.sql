CREATE TABLE IF NOT EXISTS feedback (
 id TEXT PRIMARY KEY NOT NULL,
 received_at TEXT NOT NULL,
 category TEXT NOT NULL CHECK(category IN ('Bug','克制数据','功能建议')),
 version TEXT NOT NULL CHECK(length(version) BETWEEN 1 AND 40),
 message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 2000),
 context_json TEXT
);
CREATE INDEX IF NOT EXISTS feedback_received_at ON feedback(received_at);
