import { requireAdmin } from '../lib/auth.js';
import { alertFromError } from '../lib/support.js';
import { sendEmail } from '../lib/mailer.js';

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
}

function stub(name) {
  return async (_req, res) => {
    console.log(`[STUB] Integration ${name} called`);
    return res.status(200).json({ success: true, message: `${name}: not configured yet` });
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

const HANDLERS = {
  'send-email': handleSendEmail,
  'upload-file': stub('upload-file'),
  'invoke-llm': stub('invoke-llm'),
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
