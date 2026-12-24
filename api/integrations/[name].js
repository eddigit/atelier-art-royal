import { requireAdmin } from '../lib/auth.js';
import { alertFromError } from '../lib/support.js';
import { sendEmail } from '../lib/mailer.js';
import { query } from '../lib/db.js';
import { SITE_URL } from '../lib/emailTemplate.js';

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
}

// Not built yet: answer with a clear error, never with a false success
function unavailable(name) {
  return async (_req, res) => {
    console.log(`[UNAVAILABLE] Integration ${name} called`);
    return res.status(501).json({ error: "Cette fonction n'est pas encore disponible" });
  };
}

async function handleSendEmail(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!requireAdmin(req, res)) return;

  const { to, subject, body, html } = req.body || {};
  if (!to || !subject) return res.status(400).json({ error: 'to and subject required' });

  const result = await sendEmail({
    to,
    subject,
    bodyHtml: html || undefined,
    bodyText: body || undefined,
  });

  return res.status(result.success ? 200 : 500).json(result);
}

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

/** Real type from the file's first bytes: the declared type is never trusted. */
function detectImageType(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

async function handleUploadFile(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const buf = req.body;
  const type = Buffer.isBuffer(buf) ? detectImageType(buf) : null;
  if (!type) return res.status(400).json({ error: 'Image non reconnue : rechargez la page puis envoyez une photo JPG, PNG ou WebP' });
  if (buf.length > MAX_IMAGE_BYTES) return res.status(413).json({ error: 'Image trop lourde (4 Mo maximum)' });

  const r = await query(
    `INSERT INTO uploaded_images (content_type, data, size_bytes, uploaded_by)
     VALUES ($1, $2, $3, (SELECT id FROM users WHERE id::text = $4)) RETURNING id`,
    [type, buf, buf.length, String(admin.id)]
  );
  return res.status(201).json({ success: true, file_url: `${SITE_URL}/api/images/${r.rows[0].id}` });
}

const HANDLERS = {
  'send-email': handleSendEmail,
  'upload-file': handleUploadFile,
  'invoke-llm': unavailable('invoke-llm'),
};

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const name = req.query.name;
    const fn = HANDLERS[name];
    if (!fn) return res.status(404).json({ error: `Unknown integration: ${name}` });
    return await fn(req, res);
  } catch (error) {
    console.error('Integration error:', error);
    await alertFromError(`integration ${req.query?.name || ''}`.trim(), req, error);
    return res.status(500).json({ error: error.message });
  }
}
