-- Photos envoyées depuis l'admin, servies par /api/images/<id> (additif, sans risque pour l'existant)
CREATE TABLE IF NOT EXISTS uploaded_images (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content_type TEXT NOT NULL,
  data         BYTEA NOT NULL,
  size_bytes   INTEGER NOT NULL,
  uploaded_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ DEFAULT now()
);
