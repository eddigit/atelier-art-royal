import { query } from '../lib/db.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** GET /api/images/<uuid> — public, an image never changes once stored (CDN-cached for a year). */
export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { id } = req.query;
  if (!UUID_RE.test(String(id))) return res.status(404).json({ error: 'Image not found' });
  try {
    const r = await query('SELECT content_type, data FROM uploaded_images WHERE id = $1', [id]);
    if (r.rows.length === 0) return res.status(404).json({ error: 'Image not found' });
    res.setHeader('Content-Type', r.rows[0].content_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
    return res.status(200).send(r.rows[0].data);
  } catch (error) {
    console.error('Image read error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
