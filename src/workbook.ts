import { read, SSF, type CellObject } from 'xlsx';
import { validateHeaders, type Cell } from './sql.ts';

export type Sheet = { name: string; headers: string[]; rows: Cell[][]; warnings: string[] };

const message = (error: unknown) => error instanceof Error ? error.message : String(error);

/** Numero in notazione decimale, senza esponente (1e21 → 1000000000000000000000). */
function plainNumber(value: number): string {
  const text = String(value);
  const match = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(text);
  if (!match) return text;
  const [, sign, integer, fraction = '', exponent] = match;
  const digits = integer + fraction;
  const point = 1 + Number(exponent);
  return sign + (point <= 0 ? `0.${'0'.repeat(-point)}${digits}` : digits.padEnd(point, '0'));
}

/** Seriale Excel → "AAAA-MM-GG hh:mm:ss[.mmm]", senza passare dal fuso orario locale. */
function serialToText(serial: number, date1904: boolean): string {
  let days = date1904 ? serial + 1462 : serial;
  if (days < 60) days += 1; // Excel considera bisestile il 1900: prima del 1° marzo manca un giorno.
  const date = new Date(Date.UTC(1899, 11, 30) + Math.round(days * 86_400_000));
  if (Number.isNaN(date.getTime())) return plainNumber(serial);
  return date.toISOString().replace('T', ' ').replace(/(\.000)?Z$/, '');
}

function cellText(cell: CellObject | undefined, date1904: boolean): Cell {
  if (!cell || cell.t === 'z') return null;
  if (cell.t === 'e') throw new Error(`Errore Excel: ${cell.w ?? 'valore non valido'}`);
  if (cell.v === undefined) return null;
  if (typeof cell.v !== 'number') return String(cell.v);
  return typeof cell.z === 'string' && SSF.is_date(cell.z) ? serialToText(cell.v, date1904) : plainNumber(cell.v);
}

function readSheet(name: string, data: CellObject[][], date1904: boolean): Sheet {
  // Intervallo usato: dal primo all'ultimo valore, ignorando le celle solo formattate.
  let top = -1, bottom = -1, left = Infinity, right = -1;
  data.forEach((row, r) => row?.forEach((cell, c) => {
    if (!cell || cell.t === 'z') return;
    if (top < 0) top = r;
    bottom = r;
    left = Math.min(left, c);
    right = Math.max(right, c);
  }));
  if (top < 0) return { name, headers: [], rows: [], warnings: [] };

  const readRow = (r: number): Cell[] => {
    try {
      return Array.from({ length: right - left + 1 }, (_, i) => cellText(data[r]?.[left + i], date1904));
    } catch (error) {
      throw new Error(`Foglio ${name}, riga ${r + 1}: ${message(error)}`);
    }
  };
  const warnings: string[] = [];
  const headers = readRow(top).map((header, i) => {
    if (header?.trim()) return header;
    warnings.push(`Colonna ${i + 1} senza intestazione: assegnato Colonna_${i + 1}.`);
    return `Colonna_${i + 1}`;
  });
  try { validateHeaders(headers); }
  catch (error) { throw new Error(`Foglio ${name}: ${message(error)}`); }
  const rows: Cell[][] = [];
  for (let r = top + 1; r <= bottom; r++) rows.push(readRow(r));
  return { name, headers, rows, warnings };
}

export function readWorkbook(fileName: string, bytes: Uint8Array): Sheet[] {
  if (!/\.xlsx?$/i.test(fileName)) throw new Error('Seleziona un file .xls o .xlsx.');
  // SheetJS accetta anche CSV, HTML e altri formati: qui servono solo ZIP (.xlsx) e OLE (.xls).
  const signature = Array.from(bytes.subarray(0, 4), byte => byte.toString(16).padStart(2, '0')).join('');
  if (signature !== '504b0304' && signature !== 'd0cf11e0') {
    throw new Error('Impossibile leggere il file: il contenuto non è una cartella di lavoro Excel.');
  }
  let workbook;
  try {
    // cellFormula: false lascia vuote le formule senza risultato salvato, invece di leggerle come 0.
    workbook = read(bytes, { type: 'array', dense: true, cellNF: true, cellFormula: false, cellHTML: false });
  } catch (error) {
    throw new Error(`Impossibile leggere il file: ${message(error)}`);
  }
  const date1904 = Boolean(workbook.Workbook?.WBProps?.date1904);
  const sheets = workbook.SheetNames.flatMap(name => {
    const sheet = workbook.Sheets[name];
    const type = sheet?.['!type'];
    return !sheet || (type && type !== 'sheet') ? [] : [readSheet(name, sheet['!data'] ?? [], date1904)];
  });
  if (!sheets.length) throw new Error('Il file non contiene fogli.');
  return sheets;
}
