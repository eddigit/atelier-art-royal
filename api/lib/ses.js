/**
 * Send email via AWS SES using raw HTTPS (no SDK needed).
 * Works on Vercel serverless without extra dependencies.
 */
import crypto from 'crypto';
import nodemailer from 'nodemailer';

// Preferred transport: the shop's own OVH mailbox over SMTP (no Amazon account needed).
// Enabled as soon as SMTP_HOST / SMTP_USER / SMTP_PASS are set in Vercel; SES stays as fallback.
const SMTP_HOST = process.env.SMTP_HOST;
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
const SMTP_PORT = Number(process.env.SMTP_PORT || 465);
let smtpTransport = null;
function getSmtp() {
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null;
  if (!smtpTransport) {
    smtpTransport = nodemailer.createTransport({
      host: SMTP_HOST, port: SMTP_PORT, secure: SMTP_PORT === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000,
    });
  }
  return smtpTransport;
}

const REGION = process.env.AWS_SES_REGION || 'eu-north-1';
const ACCESS_KEY = process.env.AWS_SES_ACCESS_KEY_ID;
const SECRET_KEY = process.env.AWS_SES_SECRET_ACCESS_KEY;
const FROM_EMAIL = process.env.SES_FROM_EMAIL || 'contact@artroyal.fr';

function hmac(key, data, encoding) {
  return crypto.createHmac('sha256', key).update(data).digest(encoding);
}

function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function getSignatureKey(key, dateStamp, region, service) {
  const kDate = hmac('AWS4' + key, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
}

// Optional hook called when a send fails (set by lib/support.js → e-mail alert)
let emailFailureHook = null;
export function setEmailFailureHook(fn) { emailFailureHook = fn; }
async function failed(result, to, subject, noAlert) {
  if (!noAlert && emailFailureHook) {
    try { await emailFailureHook({ to, subject, error: result.error }); } catch { /* never break sending */ }
  }
  return result;
}

/**
 * Send an email via SES API (v1 Action=SendEmail)
 */
export async function sendEmail({ to, subject, bodyHtml, bodyText, from, replyTo, noAlert = false }) {
  const smtp = getSmtp();
  if (smtp) {
    try {
      const info = await smtp.sendMail({
        from: `"Atelier Art Royal" <${SMTP_USER}>`, to, subject,
        html: bodyHtml || undefined, text: bodyText || undefined, replyTo: replyTo || undefined,
      });
      console.log(`Email sent via SMTP: ${info.messageId}`);
      return { success: true, messageId: info.messageId, transport: 'smtp' };
    } catch (err) {
      console.error(`SMTP error: ${err.message}`);
      return failed({ success: false, error: `SMTP: ${err.message}` }, to, subject, noAlert);
    }
  }
  if (!ACCESS_KEY || !SECRET_KEY) {
    console.error('SES credentials not configured');
    return failed({ success: false, error: 'SES not configured' }, to, subject, noAlert);
  }

  const fromAddr = from || FROM_EMAIL;
  const host = `email.${REGION}.amazonaws.com`;
  const endpoint = `https://${host}/`;
  const method = 'POST';

  // Build form body
  const params = new URLSearchParams();
  params.append('Action', 'SendEmail');
  params.append('Source', fromAddr);
  params.append('Destination.ToAddresses.member.1', to);
  params.append('Message.Subject.Data', subject);
  params.append('Message.Subject.Charset', 'UTF-8');

  if (bodyHtml) {
    params.append('Message.Body.Html.Data', bodyHtml);
    params.append('Message.Body.Html.Charset', 'UTF-8');
  }
  if (bodyText) {
    params.append('Message.Body.Text.Data', bodyText);
    params.append('Message.Body.Text.Charset', 'UTF-8');
  }
  if (replyTo) {
    params.append('ReplyToAddresses.member.1', replyTo);
  }

  const body = params.toString();

  // AWS Signature V4
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const contentType = 'application/x-www-form-urlencoded; charset=utf-8';

  const canonicalHeaders = `content-type:${contentType}\nhost:${host}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-date';
  const payloadHash = sha256(body);
  const canonicalRequest = `${method}\n/\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;

  const credentialScope = `${dateStamp}/${REGION}/ses/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${sha256(canonicalRequest)}`;

  const signingKey = getSignatureKey(SECRET_KEY, dateStamp, REGION, 'ses');
  const signature = hmac(signingKey, stringToSign, 'hex');

  const authHeader = `AWS4-HMAC-SHA256 Credential=${ACCESS_KEY}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  try {
    const response = await fetch(endpoint, {
      method,
      headers: {
        'Content-Type': contentType,
        'X-Amz-Date': amzDate,
        'Authorization': authHeader,
      },
      body,
    });

    const text = await response.text();
    if (response.ok) {
      const messageId = text.match(/<MessageId>([^<]+)<\/MessageId>/)?.[1];
      console.log(`Email sent to ${to}: ${messageId}`);
      return { success: true, messageId };
    } else {
      const errorMsg = text.match(/<Message>([^<]+)<\/Message>/)?.[1] || text.slice(0, 200);
      console.error(`SES error: ${errorMsg}`);
      return failed({ success: false, error: errorMsg }, to, subject, noAlert);
    }
  } catch (err) {
    console.error('SES fetch error:', err);
    return failed({ success: false, error: err.message }, to, subject, noAlert);
  }
}
