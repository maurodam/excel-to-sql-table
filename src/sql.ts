export type Cell = string | null;
export type Table = { headers: string[]; rows: Cell[][] };
export type SqlOptions = { transaction?: boolean; includeSelect?: boolean; dropExisting?: boolean };

const quote = (value: string) => value.replaceAll("'", "''");

function identifier(value: string): string {
  // SQL Server conta i caratteri in unità UTF-16, come String.length.
  if (!value || value.length > 128 || /\p{Cc}/u.test(value)) {
    throw new Error('Nome SQL vuoto, troppo lungo o con caratteri di controllo.');
  }
  return `[${value.replaceAll(']', ']]')}]`;
}

function columnIdentifiers(headers: string[]): string[] {
  if (!headers.length) throw new Error('Nessuna colonna da convertire.');
  const seen = new Set<string>();
  return headers.map(header => {
    const key = header.toLowerCase();
    if (seen.has(key)) throw new Error(`Colonna duplicata: ${header}`);
    seen.add(key);
    return identifier(header);
  });
}

/** Lancia un errore se le intestazioni non sono utilizzabili come colonne SQL. */
export function validateHeaders(headers: string[]): void {
  columnIdentifiers(headers);
}

export function generateSql(table: Table, tableName: string, options: SqlOptions = {}): string {
  const { transaction = false, includeSelect = false, dropExisting = false } = options;
  const columns = columnIdentifiers(table.headers);
  const rawName = tableName.trim() || '#temp';
  const temporary = rawName.startsWith('#');
  if (temporary && rawName.length > 116) throw new Error('Nome tabella temporanea: massimo 116 caratteri.');
  const name = identifier(rawName);

  const output: string[] = [];
  if (transaction) output.push('BEGIN TRANSACTION;\n\n');
  if (dropExisting) {
    const lookup = quote(temporary ? `tempdb..${name}` : name);
    output.push(`IF OBJECT_ID(N'${lookup}', N'U') IS NOT NULL DROP TABLE ${name};\nGO\n\n`);
  }
  output.push(`CREATE TABLE ${name} (\n  ${columns.map(column => `${column} NVARCHAR(MAX) NULL`).join(',\n  ')}\n);\n\n`);
  if (dropExisting) output.push('GO\n\n');
  const insert = `INSERT INTO ${name} (${columns.join(', ')}) VALUES (`;
  for (const row of table.rows) {
    if (row.length !== columns.length) throw new Error('Numero celle diverso dal numero colonne.');
    output.push(insert, row.map(cell => cell === null ? 'NULL' : `N'${quote(cell)}'`).join(', '), ');\n');
  }
  if (includeSelect) output.push(`\nSELECT * FROM ${name};\n`);
  if (transaction) output.push('\nROLLBACK TRANSACTION;\n');
  return output.join('');
}
