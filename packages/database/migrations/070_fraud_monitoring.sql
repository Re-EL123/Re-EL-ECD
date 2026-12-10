-- Continuous security monitoring: safe request trail, known devices and
-- reviewable fraud alerts. No request bodies, passwords, tokens, form values,
-- payment account numbers or child records are stored in these tables.

CREATE TABLE activity_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  organisation_id UUID REFERENCES organisations(id) ON DELETE SET NULL,
  session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
  request_id VARCHAR(100),
  method VARCHAR(12) NOT NULL,
  route VARCHAR(255) NOT NULL DEFAULT '/',
  status INTEGER NOT NULL DEFAULT 200,
  ip_address VARCHAR(64),
  user_agent TEXT,
  impersonated_by UUID REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX ix_activity_occurred_at ON activity_events(occurred_at);
CREATE INDEX ix_activity_actor_time ON activity_events(actor_user_id, occurred_at);
CREATE INDEX ix_activity_org_time ON activity_events(organisation_id, occurred_at);
CREATE INDEX ix_activity_org_ip_time ON activity_events(organisation_id, ip_address, occurred_at);
CREATE INDEX ix_activity_route_time ON activity_events(route, occurred_at);
CREATE INDEX ix_activity_organisation_id ON activity_events(organisation_id);

CREATE TABLE known_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_hash VARCHAR(64) NOT NULL,
  device_label VARCHAR(160),
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  first_ip_address VARCHAR(64),
  last_ip_address VARCHAR(64),
  last_user_agent TEXT,
  UNIQUE (user_id, device_hash)
);

CREATE INDEX ix_known_devices_user ON known_devices(user_id);
CREATE INDEX ix_known_devices_first_seen ON known_devices(first_seen_at);

CREATE TABLE fraud_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  detected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  category VARCHAR(60) NOT NULL
    CHECK (category IN (
      'activity_spike', 'new_device', 'payment_destination_change', 'bot_like_signup',
      'failed_login_spike', 'sensitive_action_spike'
    )),
  severity VARCHAR(20) NOT NULL DEFAULT 'medium'
    CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  status VARCHAR(30) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'acknowledged', 'investigating', 'resolved', 'false_positive')),
  organisation_id UUID REFERENCES organisations(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ip_address VARCHAR(64),
  user_agent TEXT,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  evidence JSONB NOT NULL DEFAULT '{}',
  dedupe_key VARCHAR(300) NOT NULL UNIQUE,
  assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
  acknowledged_at TIMESTAMPTZ,
  acknowledged_by UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  resolution_notes TEXT
);

CREATE INDEX ix_fraud_alerts_status_time ON fraud_alerts(status, detected_at);
CREATE INDEX ix_fraud_alerts_org_time ON fraud_alerts(organisation_id, detected_at);
CREATE INDEX ix_fraud_alerts_category ON fraud_alerts(category);
CREATE INDEX ix_fraud_alerts_organisation_id ON fraud_alerts(organisation_id);
CREATE INDEX ix_fraud_alerts_actor ON fraud_alerts(actor_user_id);
CREATE INDEX ix_fraud_alerts_assigned_to ON fraud_alerts(assigned_to);
CREATE INDEX ix_fraud_alerts_ack_by ON fraud_alerts(acknowledged_by);
CREATE INDEX ix_fraud_alerts_resolved_by ON fraud_alerts(resolved_by);

-- Keep existing editable legal pages accurate for newly added monitoring.
UPDATE documents
SET intro = intro || jsonb_build_array(
      'Security and fraud review records include session, IP address, user agent, request route and status, new-device checks, payment-destination change fields, signup patterns and review decisions. No request bodies, passwords, verification codes, full payment account numbers or child information are added by this monitoring.',
      'A random per-browser device token is used for new-device checks; it is not a browser fingerprint.'
    ),
    updated_at = now()
WHERE slug = 'privacy'
  AND NOT intro::text LIKE '%new-device checks%';

UPDATE documents
SET intro = intro || jsonb_build_array(
      'A random per-browser device token supports new-device security checks; it is not a browser fingerprint. Security monitoring records request metadata, IP address, user agent and device token separately from consent-based analytics.'
    ),
    updated_at = now()
WHERE slug = 'cookies'
  AND NOT intro::text LIKE '%random per-browser device token%';
