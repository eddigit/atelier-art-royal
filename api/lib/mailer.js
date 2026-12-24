/**
 * E-mail sending for Atelier Art Royal — OVH mailbox over SMTP only.
 *
 * Vercel environment variables:
 *   SMTP_HOST  smtp.mail.ovh.net
 *   SMTP_PORT  465 (SSL/TLS)
 *   SMTP_USER  full mailbox address (also used as sender)
 *   SMTP_PASS  mailbox password
 */
import nodemailer from 'nodemailer';

const SMTP_HOST = process.env.SMTP_HOST;
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
const SMTP_PORT = Number(process.env.SMTP_PORT || 465);
const FROM_NAME = 'Atelier Art Royal';

let transport = null;
function getTransport() {
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null;
  if (!transport) {
    transport = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_PORT === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });
  }
  return transport;
}

// Optional hook called when a send fails (set by lib/support.js → alert)
let emailFailureHook = null;
export function setEmailFailureHook(fn) {
  emailFailureHook = fn;
}

async function failed(result, to, subject, noAlert) {
  if (!noAlert && emailFailureHook) {
    try {
      await emailFailureHook({ to, subject, error: result.error });
    } catch {
      /* never break sending */
    }
  }
  return result;
}

/** Never throws. Returns { success, messageId? , error? }. */
export async function sendEmail({ to, subject, bodyHtml, bodyText, replyTo, attachments, noAlert = false }) {
  const smtp = getTransport();
  if (!smtp) {
    console.error('SMTP not configured (SMTP_HOST / SMTP_USER / SMTP_PASS)');
    return failed({ success: false, error: 'SMTP non configuré' }, to, subject, noAlert);
  }
  try {
    const info = await smtp.sendMail({
      from: `"${FROM_NAME}" <${SMTP_USER}>`,
      to,
      subject,
      html: bodyHtml || undefined,
      text: bodyText || undefined,
      replyTo: replyTo || undefined,
      attachments: attachments || undefined,
    });
    console.log(`Email sent via SMTP: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (err) {
    console.error(`SMTP error: ${err.message}`);
    return failed({ success: false, error: `SMTP: ${err.message}` }, to, subject, noAlert);
  }
}
