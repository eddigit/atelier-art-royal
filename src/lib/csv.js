// Small CSV reader for the product import (Excel and WooCommerce exports).

/** Bytes → text. Excel on Windows often saves in windows-1252 rather than UTF-8. */
export function decodeCsv(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

function detectDelimiter(text) {
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (const c of text) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === '\n' || c === '\r')) break;
    else if (!quoted && c in counts) counts[c] += 1;
  }
  return Object.keys(counts).reduce((best, d) => (counts[d] > counts[best] ? d : best), ',');
}

/** → { headers: string[], rows: [{ line, cells }] } ; quoted cells may contain separators and line breaks. */
export function parseCsv(input) {
  const text = input.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(text);
  const records = [];
  let cells = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let startLine = 1;
  const endRecord = () => {
    cells.push(cell);
    if (cells.some((c) => c.trim())) records.push({ line: startLine, cells });
    cells = [];
    cell = '';
  };
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '\n') line += 1;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i += 1; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delimiter) { cells.push(cell); cell = ''; }
    else if (c === '\n') { endRecord(); startLine = line; }
    else if (c !== '\r') cell += c;
  }
  if (quoted) throw new Error(`Fichier CSV abîmé : un guillemet n'est jamais refermé (ligne ${startLine})`);
  endRecord();
  if (records.length < 2) throw new Error('Le fichier ne contient aucune ligne de produit');
  return { headers: records[0].cells.map((h) => h.trim()), rows: records.slice(1) };
}

const REF = (s) => String(s || '').trim().toLowerCase();

/** Apply the column mapping. A reference repeated in the file is reported and only its first line is kept. */
export function mapRows(rows, headers, mapping) {
  const seen = new Map();
  const errors = [];
  const mapped = [];
  for (const { line, cells } of rows) {
    const data = {};
    headers.forEach((h, i) => {
      const field = mapping[h];
      if (field && field !== 'ignore' && cells[i]?.trim() && !data[field]) data[field] = cells[i].trim();
    });
    const sku = REF(data.sku);
    if (sku && seen.has(sku)) errors.push(`Ligne ${line} : référence « ${data.sku} » déjà présente ligne ${seen.get(sku)}, ligne ignorée`);
    else {
      if (sku) seen.set(sku, line);
      mapped.push({ line, data });
    }
  }
  return { rows: mapped, errors };
}
