-- Versioned tenant acceptance of the Terms and the operator/DPA.
CREATE TABLE IF NOT EXISTS legal_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  document_slug VARCHAR(60) NOT NULL,
  version INTEGER NOT NULL,
  accepted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ip_address VARCHAR(64),
  UNIQUE (organisation_id, document_slug, version)
);
CREATE INDEX IF NOT EXISTS ix_legal_acceptances_org ON legal_acceptances(organisation_id, document_slug);
