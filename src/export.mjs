import fs from 'node:fs/promises';
import path from 'node:path';

const CSV_COLUMNS = ['offerId', 'title', 'shop', 'moq', 'stock', 'brand', 'url', 'inspectedAt'];

const escapeCsv = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function writeJson(file, payload) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(payload, null, 2), 'utf8');
}

export async function writeCsv(file, rows) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const head = CSV_COLUMNS.join(',');
  const body = rows.map((r) => CSV_COLUMNS.map((c) => escapeCsv(r[c])).join(','));
  // BOM so Excel opens UTF-8 Chinese correctly
  await fs.writeFile(file, '\uFEFF' + [head, ...body].join('\r\n'), 'utf8');
}

export { CSV_COLUMNS };