CREATE TABLE habit_pomodoros (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES habit_users(id) ON DELETE CASCADE,
  state JSONB NOT NULL
);
CREATE UNIQUE INDEX habit_pomodoros_active ON habit_pomodoros(user_id)
  WHERE state->>'endedAt' IS NULL;
CREATE INDEX habit_pomodoros_history ON habit_pomodoros(user_id, ((state->>'endedAt')::bigint) DESC, id DESC);
