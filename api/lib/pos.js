import { query } from './db.js';
import { sendEmail } from './mailer.js';
import { emailLayout } from './emailTemplate.js';

// Point-of-sale back-end: customer creation and sending of quotes / invoices.
// Callers must have checked that the user is an admin.

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const MAX_PDF_BYTES = 3 * 1024 * 1024;
const TEXT_FIELDS = ['phone', 'lodge_number', 'lodge_name', 'lodge_city', 'rite_id', 'obedience_id', 'degree_order_id'];

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** No password is set: the customer can create one later with "mot de passe oublié". No e-mail is sent. */
export async function createCustomer(body) {
  const fullName = clean(body?.full_name);
  const email = clean(body?.email).toLowerCase();
  if (!fullName) throw fail(400, 'Le nom est obligatoire');
  if (!EMAIL.test(email)) throw fail(400, 'Adresse email non valide');

  const address = {};
  for (const k of ['street', 'postal_code', 'city', 'country']) address[k] = clean(body.address?.[k]);
  const hasAddress = address.street || address.postal_code || address.city;

  const row = { full_name: fullName, email, role: 'user', customer_source: 'pos', address: hasAddress ? JSON.stringify(address) : null };
  for (const f of TEXT_FIELDS) row[f] = clean(body[f]) || null;
  const cols = Object.keys(row);
  const r = await query(
    `INSERT INTO users (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})
     ON CONFLICT (email) DO NOTHING RETURNING id, full_name, email`,
    Object.values(row)
  );
  if (!r.rows[0]) throw fail(409, 'Un client existe déjà avec cet email : recherchez-le dans la liste');
  return r.rows[0];
}

/**
 * Sends the PDF built in the admin's browser. The recipient always comes from
 * the database (the customer of the quote / order), never from the request.
 */
export async function sendDocument({ type, id, pdf } = {}) {
  if (!['order', 'quote'].includes(type) || !UUID.test(String(id))) throw fail(400, 'Document inconnu');
  const content = Buffer.from(String(pdf || ''), 'base64');
  if (content.subarray(0, 5).toString('latin1') !== '%PDF-') throw fail(400, 'PDF non valide');
  if (content.length > MAX_PDF_BYTES) throw fail(413, 'PDF trop lourd');

  const table = type === 'order' ? 'orders' : 'quotes';
  const r = await query(
    `SELECT d.*, u.email AS to_email, u.full_name AS to_name FROM ${table} d LEFT JOIN users u ON u.id = d.customer_id WHERE d.id = $1`,
    [id]
  );
  const doc = r.rows[0];
  if (!doc) throw fail(404, 'Document introuvable');
  if (!doc.to_email) throw fail(400, "Ce client n'a pas d'adresse email");

  const number = type === 'order' ? doc.order_number : doc.quote_number;
  const label = type === 'quote' ? 'devis' : doc.payment_status === 'paid' ? 'facture' : 'bon de commande';
  const your = label === 'facture' ? 'votre facture' : `votre ${label}`;
  const total = `${Number(doc.total || 0).toFixed(2).replace('.', ',')} €`;
  const validity = type === 'quote' && doc.valid_until
    ? `Ce devis est valable jusqu'au ${new Date(doc.valid_until).toLocaleDateString('fr-FR', { timeZone: 'UTC' })}.` : '';

  const sent = await sendEmail({
    to: doc.to_email,
    subject: `${your[0].toUpperCase()}${your.slice(1)} ${number || ''} — Atelier Art Royal`.replace('  ', ' '),
    replyTo: 'contact@artroyal.fr',
    bodyHtml: emailLayout({
      title: `${your[0].toUpperCase()}${your.slice(1)}`,
      body: `<p>Bonjour${doc.to_name ? ` <strong>${esc(doc.to_name)}</strong>` : ''},</p>
        <p>Vous trouverez ci-joint ${your} <strong>${esc(number)}</strong>, d'un montant de <strong>${total}</strong> TTC.</p>
        ${validity ? `<p>${validity}</p>` : ''}
        <p>Pour toute question, répondez simplement à cet email ou appelez-nous au +33 6 46 68 36 10.</p>`,
    }),
    bodyText: `Bonjour,\n\nVous trouverez ci-joint ${your} ${number || ''}, d'un montant de ${total} TTC.\n${validity}\n\nAtelier Art Royal\ncontact@artroyal.fr`,
    attachments: [{ filename: `${label.replace(/ /g, '-')}-${String(number || id).replace(/[^\w.-]/g, '_')}.pdf`, content, contentType: 'application/pdf' }],
  });
  if (!sent.success) throw fail(502, "L'email n'est pas parti. Réessayez dans quelques minutes.");
  if (type === 'quote') await query(`UPDATE quotes SET status = 'sent' WHERE id = $1 AND status = 'draft'`, [id]);
  return { success: true, to: doc.to_email, label };
}
