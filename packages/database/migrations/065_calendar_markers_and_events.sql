-- Calendar markers: turn scheduled_activities into a general day planner that
-- also carries events, celebrations, billing dates, closures and circle-time
-- cues. Existing activity rows keep their defaults.
ALTER TABLE scheduled_activities
  ADD COLUMN IF NOT EXISTS event_kind VARCHAR(40) NOT NULL DEFAULT 'activity',
  ADD COLUMN IF NOT EXISTS visibility VARCHAR(20) NOT NULL DEFAULT 'all',
  ADD COLUMN IF NOT EXISTS colour VARCHAR(20) NOT NULL DEFAULT 'sky',
  ADD COLUMN IF NOT EXISTS all_day BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ends_on DATE,
  ADD COLUMN IF NOT EXISTS photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS source_announcement_id UUID REFERENCES announcements(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS learner_id UUID REFERENCES learners(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS ix_scheduled_org_kind_date ON scheduled_activities(organisation_id, event_kind, starts_at);
CREATE INDEX IF NOT EXISTS ix_scheduled_org_visibility ON scheduled_activities(organisation_id, visibility, starts_at);
CREATE INDEX IF NOT EXISTS ix_scheduled_announcement ON scheduled_activities(source_announcement_id);

-- Announcements may optionally carry an event date and appear on the calendar.
ALTER TABLE announcements
  ADD COLUMN IF NOT EXISTS event_date DATE,
  ADD COLUMN IF NOT EXISTS event_end_date DATE,
  ADD COLUMN IF NOT EXISTS event_kind VARCHAR(40),
  ADD COLUMN IF NOT EXISTS event_colour VARCHAR(20),
  ADD COLUMN IF NOT EXISTS event_visibility VARCHAR(20) NOT NULL DEFAULT 'parents',
  ADD COLUMN IF NOT EXISTS learner_id UUID REFERENCES learners(id) ON DELETE SET NULL;
