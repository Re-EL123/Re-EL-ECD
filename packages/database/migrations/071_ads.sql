-- Platform advertising: admin-managed campaigns with audience targeting,
-- frequency control and per-event analytics. Ads are platform-owned
-- content; events record who saw/clicked/dismissed what, for analytics.

CREATE TABLE ads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(160) NOT NULL,
  kind VARCHAR(24) NOT NULL CHECK (kind IN ('banner', 'popup', 'inline')),
  status VARCHAR(24) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'paused', 'ended')),
  creative_type VARCHAR(16) NOT NULL DEFAULT 'image'
    CHECK (creative_type IN ('image', 'video', 'text')),
  image_url TEXT,
  video_url TEXT,
  link_url TEXT,
  headline VARCHAR(240),
  body_text TEXT,
  audience JSONB NOT NULL DEFAULT '{}'::jsonb,
  priority INTEGER NOT NULL DEFAULT 50 CHECK (priority BETWEEN 0 AND 100),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  frequency_cap_per_day INTEGER NOT NULL DEFAULT 3
    CHECK (frequency_cap_per_day BETWEEN 1 AND 50),
  max_impressions INTEGER CHECK (max_impressions IS NULL OR max_impressions > 0),
  closeable BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at),
  CHECK (
    (creative_type = 'image' AND image_url IS NOT NULL AND image_url <> '')
    OR (creative_type = 'video' AND video_url IS NOT NULL AND video_url <> '')
    OR (creative_type = 'text' AND ((headline IS NOT NULL AND headline <> '') OR (body_text IS NOT NULL AND body_text <> '')))
  )
);

CREATE INDEX ix_ads_status_priority ON ads(status, priority DESC, created_at DESC);
CREATE INDEX ix_ads_schedule ON ads(starts_at, ends_at);

CREATE TABLE ad_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ad_id UUID NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
  event_type VARCHAR(20) NOT NULL
    CHECK (event_type IN ('impression', 'click', 'dismiss', 'video_play', 'video_complete')),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  organisation_id UUID REFERENCES organisations(id) ON DELETE SET NULL,
  role_key VARCHAR(80),
  area VARCHAR(24),
  placement VARCHAR(24),
  device VARCHAR(24),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ix_ad_events_ad_time ON ad_events(ad_id, created_at);
CREATE INDEX ix_ad_events_ad_type_time ON ad_events(ad_id, event_type, created_at);
CREATE INDEX ix_ad_events_user_time ON ad_events(user_id, created_at);
CREATE INDEX ix_ad_events_org_time ON ad_events(organisation_id, created_at);
