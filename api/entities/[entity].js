import { query } from '../lib/db.js';
import { authenticateRequest, requireAuth, requireAdmin } from '../lib/auth.js';
import {
  ENTITY_TABLE_MAP,
  PUBLIC_READ_ENTITIES,
  ADMIN_WRITE_ENTITIES,
  mapToDb,
  mapFromDb,
  buildFilterQuery,
  getTableColumns,
  isSafeColumn,
  PROTECTED_COLUMNS,
} from '../lib/helpers.js';
import { alertFromError } from '../lib/support.js';

// Tables reserved to admins for every method (customer data / back-office)
const ADMIN_ONLY_ENTITIES = new Set(['users', 'production_items', 'business_opportunities']);

// Anonymous visitors may only CREATE rows here (analytics); reading stays admin-only
const PUBLIC_CREATE_ENTITIES = new Set(['page_views']);
const PAGE_VIEW_FIELDS = new Set(['page_name', 'url', 'referrer', 'user_agent', 'country', 'city', 'user_id', 'session_id']);

// Owner column per table: non-admins only see / change their own rows
const OWNER_COLUMN = {
  orders: 'customer_id',
  quotes: 'customer_id',
  cart_items: 'user_id',
  wishlist_items: 'user_id',
  saved_customizations: 'user_id',
  product_reviews: 'user_id',
  loyalty_points: 'user_id',
  lead_requests: 'user_id',
};

// Reviews are readable by every logged-in user (shown on product pages)
const SHARED_READ_ENTITIES = new Set(['product_reviews']);

// Fields a customer may change on his own order (payment status is set server-side)
const CUSTOMER_ORDER_UPDATABLE = new Set(['stripe_payment_id']);

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
}

/** Keep only real, writable columns of the table. */
function sanitizeBody(body, columns) {
  const clean = {};
  for (const [col, val] of Object.entries(body || {})) {
    if (PROTECTED_COLUMNS.has(col)) continue;
    if (!isSafeColumn(col, columns)) continue; // unknown column → ignored instead of SQL error
    if (col === 'images' && Array.isArray(val)) {
      clean[col] = columns.json?.has(col) ? JSON.stringify(val.filter(Boolean)) : val.filter(Boolean);
      continue;
    }
    clean[col] = columns.json?.has(col) && val !== null && typeof val === 'object' ? JSON.stringify(val) : val;
  }
  return clean;
}

/** Recompute order lines and totals from DB prices (never trust client prices). */
async function recomputeOrder(data) {
  let items = data.items;
  if (typeof items === 'string') { try { items = JSON.parse(items); } catch { items = []; } }
  items = Array.isArray(items) ? items : [];
  if (items.length === 0) {
    throw Object.assign(new Error('Order has no items'), { statusCode: 400 });
  }
  const ids = items.map((i) => i.product_id);
  const r = await query(`SELECT id, price, name, sku FROM "products" WHERE id::text = ANY($1)`, [ids]);
  const byId = new Map(r.rows.map((p) => [String(p.id), p]));
  let subtotal = 0;
  const lines = items.map((i) => {
    const p = byId.get(String(i.product_id));
    if (!p) throw Object.assign(new Error(`Unknown product ${i.product_id}`), { statusCode: 400 });
    const qty = Math.max(1, parseInt(i.quantity, 10) || 1);
    const price = Number(p.price) || 0;
    subtotal += price * qty;
    return { ...i, product_name: p.name, product_sku: p.sku || '', quantity: qty, price, total: price * qty };
  });
  // Same rule as Checkout.jsx: pickup = 0, free from 500 EUR, otherwise 15 EUR
  const shipping = subtotal >= 500 || Number(data.shipping_cost) === 0 ? 0 : 15;
  return { ...data, items: lines, subtotal, shipping_cost: shipping, total: subtotal + shipping };
}

/**
 * Quote asked by a customer: only the products and quantities come from the browser.
 * Identity, number, prices, delivery (always charged like a delivery) and validity are set here.
 */
async function buildCustomerQuote(body, userId) {
  const u = await query('SELECT email, full_name FROM users WHERE id::text = $1', [String(userId)]);
  if (!u.rows[0]) throw Object.assign(new Error('Unknown customer'), { statusCode: 400 });
  const { items, shipping_cost, total } = await recomputeOrder({ items: body.items });
  const subtotal = Math.round((total / 1.2) * 100) / 100;
  return {
    quote_number: `WEB-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    customer_id: userId,
    customer_name: u.rows[0].full_name,
    customer_email: u.rows[0].email,
    status: 'draft',
    items: items.map((i) => ({
      product_id: i.product_id, product_name: i.product_name, product_sku: i.product_sku,
      quantity: i.quantity, price: i.price, total: i.total,
    })),
    subtotal, shipping_cost, discount: 0, tax_rate: 20,
    tax_amount: Math.round((total - subtotal) * 100) / 100,
    total,
    valid_until: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    notes: 'Devis valable 30 jours. Paiement à la commande.',
  };
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const entityName = req.query.entity;
    const tableName = ENTITY_TABLE_MAP[entityName];
    if (!tableName) {
      return res.status(404).json({ error: `Unknown entity: ${entityName}` });
    }

    const columns = await getTableColumns(query, tableName);
    const isPublicRead = PUBLIC_READ_ENTITIES.has(tableName);
    const isAdminWrite = ADMIN_WRITE_ENTITIES.has(tableName);
    const authUser = authenticateRequest(req);
    const isAdmin = authUser?.role === 'admin';
    const ownerCol = OWNER_COLUMN[tableName];

    // Back-office tables: admin only, whatever the method
    if (PUBLIC_CREATE_ENTITIES.has(tableName) && req.method !== 'POST') {
      const user = requireAdmin(req, res);
      if (!user) return;
    }

    if (ADMIN_ONLY_ENTITIES.has(tableName)) {
      const user = requireAdmin(req, res);
      if (!user) return;
    }

    // -----------------------------------------------------------------------
    // GET - list / filter
    // -----------------------------------------------------------------------
    if (req.method === 'GET') {
      if (!isPublicRead) {
        const user = requireAuth(req, res);
        if (!user) return;
      }

      let filters = {};
      if (req.query.filter) {
        try {
          filters = JSON.parse(req.query.filter);
        } catch {
          return res.status(400).json({ error: 'Invalid filter JSON' });
        }
      }
      // Support ?id=... (used by Entity.get)
      if (req.query.id && !filters.id) filters.id = req.query.id;

      // Non-admins only read their own rows
      if (!isAdmin && ownerCol && !SHARED_READ_ENTITIES.has(tableName) && columns.has(ownerCol)) {
        filters[ownerCol] = authUser.id;
      }

      const sort = req.query.sort || '-created_date';
      const limit = req.query.limit || 100;
      const { text, values } = buildFilterQuery(tableName, filters, sort, limit, columns);
      const result = await query(text, values);
      return res.status(200).json(result.rows.map(mapFromDb));
    }

    // -----------------------------------------------------------------------
    // POST - create
    // -----------------------------------------------------------------------
    if (req.method === 'POST' && PUBLIC_CREATE_ENTITIES.has(tableName)) {
      // Visitor analytics: whitelisted short fields, location from Vercel edge headers (no third party, no IP stored)
      const src = req.body || {};
      const row = {};
      for (const k of PAGE_VIEW_FIELDS) {
        if (src[k] != null && columns.has(k)) {
          // Addresses are stored without query string or fragment (they may carry reset tokens or emails)
          const v = String(src[k]);
          row[k] = (k === 'url' || k === 'referrer' ? v.split(/[?#]/)[0] : v).slice(0, 500);
        }
      }
      const decode = (v) => { try { return v ? decodeURIComponent(String(v)) : null; } catch { return null; } };
      if (columns.has('country')) row.country = req.headers['x-vercel-ip-country'] || null;
      if (columns.has('city')) row.city = decode(req.headers['x-vercel-ip-city']);
      if (columns.has('user_id')) row.user_id = authUser?.id || null;
      const cols = Object.keys(row);
      if (cols.length === 0) return res.status(400).json({ error: 'Request body is empty' });
      await query(
        `INSERT INTO "${tableName}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
        Object.values(row)
      );
      return res.status(204).end();
    }
    if (req.method === 'POST') {
      if (isAdminWrite) {
        if (!requireAdmin(req, res)) return;
      } else if (!requireAuth(req, res)) {
        return;
      }

      let body = sanitizeBody(mapToDb(req.body), columns);
      if (!isAdmin && ownerCol && columns.has(ownerCol)) body[ownerCol] = authUser.id;
      if (!isAdmin && tableName === 'orders') {
        body = await recomputeOrder(body);
        body.status = 'pending';
        body.payment_status = 'pending';
        body = sanitizeBody(body, columns);
      }
      if (!isAdmin && tableName === 'quotes') body = sanitizeBody(await buildCustomerQuote(body, authUser.id), columns);
      if (Object.keys(body).length === 0) {
        return res.status(400).json({ error: 'Request body is empty' });
      }

      const cols = Object.keys(body);
      const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
      const colNames = cols.map((c) => `"${c}"`).join(', ');
      const text = `INSERT INTO "${tableName}" (${colNames}) VALUES (${placeholders}) RETURNING *`;
      const result = await query(text, Object.values(body));
      return res.status(201).json(mapFromDb(result.rows[0]));
    }

    // -----------------------------------------------------------------------
    // PUT - update
    // -----------------------------------------------------------------------
    if (req.method === 'PUT') {
      if (isAdminWrite) {
        if (!requireAdmin(req, res)) return;
      } else if (!requireAuth(req, res)) {
        return;
      }

      // Only the shop changes a quote (status, prices)
      if (!isAdmin && tableName === 'quotes') return res.status(403).json({ error: 'Admin access required' });

      const { id, ...rest } = req.body || {};
      if (!id) return res.status(400).json({ error: 'Missing id in request body' });

      let data = sanitizeBody(mapToDb(rest), columns);
      if (!isAdmin && ownerCol) delete data[ownerCol];
      if (!isAdmin && tableName === 'orders') {
        data = Object.fromEntries(Object.entries(data).filter(([k]) => CUSTOMER_ORDER_UPDATABLE.has(k)));
      }
      const cols = Object.keys(data);
      if (cols.length === 0) return res.status(400).json({ error: 'No fields to update' });

      const setClauses = cols.map((c, i) => `"${c}" = $${i + 1}`).join(', ');
      const values = [...Object.values(data), id];
      const touch = columns.has('updated_at') ? `, "updated_at" = NOW()` : '';
      let text = `UPDATE "${tableName}" SET ${setClauses}${touch} WHERE id = $${values.length}`;
      if (!isAdmin && ownerCol && columns.has(ownerCol)) {
        values.push(authUser.id);
        text += ` AND "${ownerCol}"::text = $${values.length}::text`;
      }
      const result = await query(`${text} RETURNING *`, values);
      if (result.rows.length === 0) return res.status(404).json({ error: 'Record not found' });
      return res.status(200).json(mapFromDb(result.rows[0]));
    }

    // -----------------------------------------------------------------------
    // DELETE
    // -----------------------------------------------------------------------
    if (req.method === 'DELETE') {
      if (isAdminWrite || tableName === 'orders' || tableName === 'quotes') {
        if (!requireAdmin(req, res)) return;
      } else if (!requireAuth(req, res)) {
        return;
      }

      const { id } = req.body || {};
      if (!id) return res.status(400).json({ error: 'Missing id in request body' });

      const values = [id];
      let text = `DELETE FROM "${tableName}" WHERE id = $1`;
      if (!isAdmin && ownerCol && columns.has(ownerCol)) {
        values.push(authUser.id);
        text += ` AND "${ownerCol}"::text = $2::text`;
      }
      const result = await query(`${text} RETURNING id`, values);
      if (result.rows.length === 0) return res.status(404).json({ error: 'Record not found' });
      return res.status(200).json({ success: true, id });
    }

    return res.status(405).json({ error: `Method ${req.method} not allowed` });
  } catch (error) {
    const status = error.statusCode || 500;
    if (status === 500) {
      console.error('Entity API error:', error);
      await alertFromError(`api ${req.query?.entity || ''}`.trim(), req, error);
    }
    return res.status(status).json({ error: error.message || 'Internal server error', code: error.code });
  }
}
