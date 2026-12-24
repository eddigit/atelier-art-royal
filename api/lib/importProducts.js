import { query } from './db.js';

// CSV product import. The browser parses the file and sends small batches of
// { line, data } rows; every row is validated here and handled on its own, so
// one bad line never blocks the others. Empty cells never erase existing data.

const MAX_ROWS = 50;

export const norm = (s) => String(s ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[’']/g, ' ').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const TEXT = ['sku', 'product_type', 'tax_status', 'tax_class', 'shipping_class', 'customer_note'];
const LISTS = ['sizes', 'tags', 'product_groups'];
const DECIMALS = ['weight', 'length', 'width', 'height'];
const INTEGERS = ['stock_quantity', 'low_stock_threshold'];
const BOOLEANS = ['is_active', 'featured', 'enable_reviews', 'sold_individually', 'allow_backorders'];
const LABELS = {
  weight: 'poids', length: 'longueur', width: 'largeur', height: 'hauteur',
  stock_quantity: 'stock', low_stock_threshold: 'stock faible', is_active: 'publié', featured: 'mis en avant',
  enable_reviews: 'avis clients', sold_individually: 'vendu individuellement', allow_backorders: 'autoriser rupture',
};

const RITE_ALIASES = { reaa: 'rite ecossais ancien et accepte', rer: 'rite ecossais rectifie' };
const OBEDIENCE_ALIASES = {
  godf: 'le grand orient de france', gldf: 'la grande loge de france', glnf: 'la grande loge nationale francaise',
  glff: 'la grande loge feminine de france', dh: 'le droit humain', glmf: 'la grande loge mixte de france',
};

class RowError extends Error {}

/** "1 234,50 €" → 1234.5 ; null when empty ; throws when unreadable or ambiguous. */
export function parseNumber(raw, label) {
  let s = String(raw ?? '').replace(/[\s\u00a0\u202f€]/g, '');
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) {
    // The last separator is the decimal one: 1.234,50 or 1,234.50
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else {
    s = s.replace(',', '.');
  }
  if (!/^\d+(\.\d+)?$/.test(s)) throw new RowError(`${label} illisible : « ${raw} »`);
  const n = Number(s);
  if (n >= 1e8) throw new RowError(`${label} trop grand : « ${raw} »`);
  return n;
}

function parseBoolean(raw, label) {
  const s = norm(raw);
  if (!s) return null;
  if (['1', 'oui', 'yes', 'true', 'vrai', 'publie', 'instock', 'en stock', 'notify'].includes(s)) return true;
  if (['0', 'non', 'no', 'false', 'faux', 'brouillon', 'outofstock', 'rupture'].includes(s)) return false;
  throw new RowError(`${label} : valeur « ${raw} » non comprise (1 = oui, 0 = non)`);
}

/** ISO (2026-12-24…) or French (24/12/2026) date → ISO string. A bare end date covers the whole day. */
export function parseDate(raw, label, endOfDay = false) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/) || s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) throw new RowError(`${label} illisible : « ${raw} »`);
  const [y, mo, d] = m[1].length === 4 ? [+m[1], +m[2], +m[3]] : [+m[3], +m[2], +m[1]];
  const date = new Date(Date.UTC(y, mo - 1, d, ...(endOfDay ? [23, 59, 59] : [])));
  if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) throw new RowError(`${label} illisible : « ${raw} »`);
  return date.toISOString();
}

/** WooCommerce descriptions are HTML; the site displays plain text. */
export function htmlToText(raw) {
  return String(raw ?? '')
    .replace(/\\n/g, '\n')
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, '')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\s*li[^>]*>/gi, '\n• ')
    .replace(/<\/\s*(p|div|h[1-6]|ul|ol)\s*>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&nbsp;/gi, ' ').replace(/&#0?39;|&rsquo;|&apos;/gi, "'").replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Prices: "1.234" could mean 1234 or 1.23, so it is refused rather than guessed. */
export function parsePrice(raw, label) {
  if (/^\D*\d{1,3}[.,]\d{3}\D*$/.test(String(raw ?? ''))) {
    throw new RowError(`${label} ambigu : « ${raw} » (écrivez 1234 ou 1234,00)`);
  }
  return parseNumber(raw, label);
}

const splitList = (raw) => [...new Set(String(raw ?? '').split(/[,|;]/).map((s) => s.trim()).filter(Boolean))];

/** Names → ids of a reference list. A part may contain several names ("Compagnon Maître"). */
export function findRefs(raw, list, aliases = {}) {
  const ids = new Set();
  const unknown = [];
  for (const part of String(raw ?? '').split(/[,|;>]/).map((s) => s.trim()).filter(Boolean)) {
    let rest = ` ${norm(part)} `;
    for (const [short, full] of Object.entries(aliases)) rest = rest.replace(` ${short} `, ` ${full} `);
    let found = false;
    // Longest names first: "Vénérable Maître" must not also count as "Maître"
    for (const ref of list) {
      if (ref.key && rest.includes(` ${ref.key} `)) {
        ids.add(ref.id);
        rest = rest.replace(` ${ref.key} `, '  ');
        found = true;
      }
    }
    if (!found) unknown.push(part);
  }
  return { ids: [...ids], unknown };
}

async function loadRefs(table) {
  const r = await query(`SELECT id, name FROM "${table}"`);
  return r.rows.map((x) => ({ id: String(x.id), key: norm(x.name) })).sort((a, b) => b.key.length - a.key.length);
}

function indexProducts(rows) {
  const idx = { id: new Map(), sku: new Map(), name: new Map() };
  const push = (map, key, id) => key && map.set(key, [...(map.get(key) || []), id]);
  for (const p of rows) {
    const id = String(p.id);
    push(idx.id, id, id);
    push(idx.id, p.old_id, id);
    push(idx.sku, String(p.sku || '').trim().toLowerCase(), id);
    push(idx.name, norm(p.name), id);
  }
  return idx;
}

/** Existing product for this row: id, then reference, then exact name when the row has no reference. */
function matchProduct(data, idx) {
  const rawId = String(data.product_id ?? '').trim();
  if (rawId && idx.id.has(rawId)) return idx.id.get(rawId)[0];
  const sku = String(data.sku ?? '').trim().toLowerCase();
  const hits = sku ? idx.sku.get(sku) : idx.name.get(norm(data.name));
  if (hits?.length > 1) {
    throw new RowError(`${hits.length} produits du site ont déjà ${sku ? `la référence « ${data.sku} »` : 'ce nom'} : ligne ignorée pour ne pas modifier le mauvais`);
  }
  return hits?.[0] || null;
}

function buildProduct(data, refs, isNew, warn) {
  const out = {};
  const name = String(data.name ?? '').trim();
  if (name) out.name = name;
  else if (isNew) throw new RowError('nom du produit manquant');

  for (const f of TEXT) if (String(data[f] ?? '').trim()) out[f] = String(data[f]).trim();
  for (const f of ['description', 'short_description']) {
    const text = htmlToText(data[f]);
    if (text) out[f] = text;
  }
  for (const f of LISTS) {
    const values = splitList(data[f]);
    if (values.length) out[f] = values;
  }
  for (const f of DECIMALS) {
    const n = parseNumber(data[f], LABELS[f]);
    if (n !== null) out[f] = n;
  }
  for (const f of INTEGERS) {
    const n = parseNumber(data[f], LABELS[f]);
    if (n !== null) out[f] = Math.floor(n);
  }
  for (const f of BOOLEANS) {
    // WooCommerce: -1 = draft, i.e. not published
    const b = parseBoolean(f === 'is_active' && String(data[f] ?? '').trim() === '-1' ? '0' : data[f], LABELS[f]);
    if (b !== null) out[f] = b;
  }

  const start = parseDate(data.promo_start_date, 'date de début de promo');
  const end = parseDate(data.promo_end_date, 'date de fin de promo', true);
  if (start) out.promo_start_date = start;
  if (end) out.promo_end_date = end;

  // The site sells at `price` and shows a higher `compare_at_price` crossed out.
  const regular = parsePrice(data.price, 'prix');
  const promo = parsePrice(data.compare_at_price, 'prix promo');
  if (regular !== null) {
    const now = Date.now();
    const running = (!start || Date.parse(start) <= now) && (!end || Date.parse(end) >= now);
    out.price = regular;
    if (promo && promo < regular && running) {
      out.price = promo;
      out.compare_at_price = regular;
    } else {
      out.compare_at_price = null;
      if (promo && promo < regular) warn('promotion hors dates : prix normal gardé');
      else if (promo && promo > regular) warn('prix promo supérieur au prix normal : promo ignorée');
    }
  } else if (promo !== null) {
    throw new RowError('prix promo sans prix normal');
  } else if (isNew) {
    throw new RowError('prix manquant');
  }

  const images = splitList(data.images);
  const links = images.filter((u) => /^https?:\/\/\S+$/i.test(u));
  if (links.length) out.images = links;
  if (links.length < images.length) warn(`${images.length - links.length} photo(s) ignorée(s) : adresse web attendue`);

  const link = (raw, list, column, label, aliases) => {
    if (!String(raw ?? '').trim()) return;
    const { ids, unknown } = findRefs(raw, list, aliases);
    if (ids.length) out[column] = ids;
    if (unknown.length) warn(`${label} inconnu(e) sur le site : ${unknown.join(', ')}`);
  };
  link(data.category_id, refs.categories, 'category_ids', 'famille');
  link(data.grade_hint, refs.degrees, 'degree_order_ids', 'degré');
  // The old shop mixed rites and obediences in one column: look in both lists
  if (String(data.rite_hint ?? '').trim()) {
    const rites = findRefs(data.rite_hint, refs.rites, RITE_ALIASES);
    const obediences = findRefs(data.rite_hint, refs.obediences, OBEDIENCE_ALIASES);
    if (rites.ids.length) out.rite_ids = rites.ids;
    if (obediences.ids.length) out.obedience_ids = obediences.ids;
    const unknown = rites.unknown.filter((u) => obediences.unknown.includes(u));
    if (unknown.length) warn(`rite ou obédience inconnu(e) sur le site : ${unknown.join(', ')}`);
  }

  // "En stock ?" only matters when no quantity is given
  if (out.stock_quantity === undefined && String(data.stock_status ?? '').trim()) {
    if (parseBoolean(data.stock_status, 'en stock') === false) out.stock_quantity = 0;
  }
  return out;
}

async function save(id, product) {
  const cols = Object.keys(product);
  const values = Object.values(product);
  if (id) {
    if (cols.length) await query(`UPDATE products SET ${cols.map((c, i) => `"${c}" = $${i + 1}`).join(', ')} WHERE id = $${cols.length + 1}`, [...values, id]);
    return id;
  }
  const r = await query(
    `INSERT INTO products (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    values
  );
  return String(r.rows[0].id);
}

/** body: { rows: [{ line, data }], dry_run }. Nothing is written when dry_run is not exactly false. */
export async function importProductRows(body) {
  const rows = body?.rows;
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_ROWS) {
    throw Object.assign(new Error(`Entre 1 et ${MAX_ROWS} lignes par envoi`), { statusCode: 400 });
  }
  const dryRun = body.dry_run !== false;
  const [categories, rites, obediences, degrees, products] = await Promise.all([
    loadRefs('categories'), loadRefs('rites'), loadRefs('obediences'), loadRefs('degree_orders'),
    query('SELECT id, old_id, sku, name FROM products'),
  ]);
  const refs = { categories, rites, obediences, degrees };
  const idx = indexProducts(products.rows);
  const result = { dry_run: dryRun, imported: 0, updated: 0, skipped: 0, errors: [], warnings: [] };

  for (const row of rows) {
    const data = row?.data && typeof row.data === 'object' ? row.data : {};
    const label = `Ligne ${Number(row?.line) || '?'}${data.name ? ` (${String(data.name).slice(0, 60)})` : ''}`;
    try {
      if (norm(data.woo_type).split(' ').includes('variation')) {
        result.skipped += 1;
        continue;
      }
      const id = matchProduct(data, idx);
      const notes = [];
      const product = buildProduct(data, refs, !id, (w) => notes.push(w));
      if (!dryRun) await save(id, product);
      result[id ? 'updated' : 'imported'] += 1;
      for (const n of notes) result.warnings.push(`${label} : ${n}`);
    } catch (err) {
      if (!(err instanceof RowError)) console.error('importProducts row error:', err);
      result.errors.push(`${label} : ${err instanceof RowError ? err.message : "erreur d'enregistrement"}`);
    }
  }
  return result;
}
