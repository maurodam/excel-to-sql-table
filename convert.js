// Lettura dei file Excel e generazione dello script SQL. Nessun accesso alla pagina.
const errorText = (error) => (error instanceof Error ? error.message : String(error));

const quote = (value) => value.replaceAll("'", "''");

function identifier(value) {
  // SQL Server conta i caratteri in unità UTF-16, come String.length.
  if (!value || value.length > 128 || /\p{Cc}/u.test(value)) {
    throw new Error('Nome SQL vuoto, troppo lungo o con caratteri di controllo.');
  }
  return `[${value.replaceAll(']', ']]')}]`;
}

function columnIdentifiers(headers) {
  if (!headers.length) throw new Error('Nessuna colonna da convertire.');
  const seen = new Set();
  return headers.map((header) => {
    const key = header.toLowerCase();
    if (seen.has(key)) throw new Error(`Colonna duplicata: ${header}`);
    seen.add(key);
    return identifier(header);
  });
}

/** Lancia un errore se le intestazioni non sono utilizzabili come colonne SQL. */
function validateHeaders(headers) {
  columnIdentifiers(headers);
}

function generateSql(table, tableName, options = {}) {
  const { transaction = false, includeSelect = false, dropExisting = false } = options;
  const columns = columnIdentifiers(table.headers);
  const rawName = tableName.trim() || '#temp';
  const temporary = rawName.startsWith('#');
  if (temporary && rawName.length > 116) throw new Error('Nome tabella temporanea: massimo 116 caratteri.');
  const name = identifier(rawName);

  const output = [];
  if (transaction) output.push('BEGIN TRANSACTION;\n\n');
  if (dropExisting) {
    const lookup = quote(temporary ? `tempdb..${name}` : name);
    output.push(`IF OBJECT_ID(N'${lookup}', N'U') IS NOT NULL DROP TABLE ${name};\nGO\n\n`);
  }
  output.push(
    `CREATE TABLE ${name} (\n  ${columns.map((column) => `${column} NVARCHAR(MAX) NULL`).join(',\n  ')}\n);\n\n`,
  );
  if (dropExisting) output.push('GO\n\n');
  const insert = `INSERT INTO ${name} (${columns.join(', ')}) VALUES (`;
  for (const row of table.rows) {
    if (row.length !== columns.length) throw new Error('Numero celle diverso dal numero colonne.');
    output.push(insert, row.map((cell) => (cell === null ? 'NULL' : `N'${quote(cell)}'`)).join(', '), ');\n');
  }
  if (includeSelect) output.push(`\nSELECT * FROM ${name};\n`);
  if (transaction) output.push('\nROLLBACK TRANSACTION;\n');
  return output.join('');
}

/** Numero in notazione decimale, senza esponente (1e21 → 1000000000000000000000). */
function plainNumber(value) {
  const text = String(value);
  const match = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(text);
  if (!match) return text;
  const [, sign, integer, fraction = '', exponent] = match;
  const digits = integer + fraction;
  const point = 1 + Number(exponent);
  return sign + (point <= 0 ? `0.${'0'.repeat(-point)}${digits}` : digits.padEnd(point, '0'));
}

/** Seriale Excel → "AAAA-MM-GG hh:mm:ss[.mmm]", senza passare dal fuso orario locale. */
function serialToText(serial, date1904) {
  let days = date1904 ? serial + 1462 : serial;
  if (days < 60) days += 1; // Excel considera bisestile il 1900: prima del 1° marzo manca un giorno.
  const date = new Date(Date.UTC(1899, 11, 30) + Math.round(days * 86_400_000));
  if (Number.isNaN(date.getTime())) return plainNumber(serial);
  return date
    .toISOString()
    .replace('T', ' ')
    .replace(/(\.000)?Z$/, '');
}

function cellText(cell, date1904) {
  if (!cell || cell.t === 'z') return null;
  if (cell.t === 'e') throw new Error(`Errore Excel: ${cell.w ?? 'valore non valido'}`);
  if (cell.v === undefined) return null;
  if (typeof cell.v !== 'number') return String(cell.v);
  return typeof cell.z === 'string' && XLSX.SSF.is_date(cell.z) ? serialToText(cell.v, date1904) : plainNumber(cell.v);
}

function readSheet(name, data, date1904) {
  // Intervallo usato: dal primo all'ultimo valore, ignorando le celle solo formattate.
  let top = -1,
    bottom = -1,
    left = Infinity,
    right = -1;
  data.forEach((row, r) =>
    row?.forEach((cell, c) => {
      if (!cell || cell.t === 'z') return;
      if (top < 0) top = r;
      bottom = r;
      left = Math.min(left, c);
      right = Math.max(right, c);
    }),
  );
  if (top < 0) return { name, headers: [], rows: [], warnings: [] };

  const readRow = (r) => {
    try {
      return Array.from({ length: right - left + 1 }, (_, i) => cellText(data[r]?.[left + i], date1904));
    } catch (error) {
      throw new Error(`Foglio ${name}, riga ${r + 1}: ${errorText(error)}`);
    }
  };
  const warnings = [];
  const headers = readRow(top).map((header, i) => {
    if (header?.trim()) return header;
    warnings.push(`Colonna ${i + 1} senza intestazione: assegnato Colonna_${i + 1}.`);
    return `Colonna_${i + 1}`;
  });
  try {
    validateHeaders(headers);
  } catch (error) {
    throw new Error(`Foglio ${name}: ${errorText(error)}`);
  }
  const rows = [];
  for (let r = top + 1; r <= bottom; r++) rows.push(readRow(r));
  return { name, headers, rows, warnings };
}

function readWorkbook(fileName, bytes) {
  if (!/\.xlsx?$/i.test(fileName)) throw new Error('Seleziona un file .xls o .xlsx.');
  // SheetJS accetta anche CSV, HTML e altri formati: qui servono solo ZIP (.xlsx) e OLE (.xls).
  const signature = Array.from(bytes.subarray(0, 4), (byte) => byte.toString(16).padStart(2, '0')).join('');
  if (signature !== '504b0304' && signature !== 'd0cf11e0') {
    throw new Error('Impossibile leggere il file: il contenuto non è una cartella di lavoro Excel.');
  }
  let workbook;
  try {
    // cellFormula: false lascia vuote le formule senza risultato salvato, invece di leggerle come 0.
    workbook = XLSX.read(bytes, { type: 'array', dense: true, cellNF: true, cellFormula: false, cellHTML: false });
  } catch (error) {
    throw new Error(`Impossibile leggere il file: ${errorText(error)}`);
  }
  const date1904 = Boolean(workbook.Workbook?.WBProps?.date1904);
  const sheets = workbook.SheetNames.flatMap((name) => {
    const sheet = workbook.Sheets[name];
    const type = sheet?.['!type'];
    return !sheet || (type && type !== 'sheet') ? [] : [readSheet(name, sheet['!data'] ?? [], date1904)];
  });
  if (!sheets.length) throw new Error('Il file non contiene fogli.');
  return sheets;
}
