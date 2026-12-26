// Esecuzione: node --test tests/*.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';

// convert.js è uno script classico, come nella pagina: le sue funzioni diventano globali.
globalThis.XLSX = createRequire(import.meta.url)('../vendor/xlsx.js');
vm.runInThisContext(readFileSync(new URL('../convert.js', import.meta.url), 'utf8'));

test('conserva i dati e protegge gli identificatori', () => {
  const sql = generateSql(
    { headers: ['a]b', 'vuoto', 'nullo'], rows: [["  l'雪  ", '', null]] },
    '#t]; DROP TABLE x;--',
    { transaction: true },
  );
  assert.ok(sql.includes('[#t]]; DROP TABLE x;--]'));
  assert.ok(sql.includes('[a]]b]'));
  assert.ok(sql.includes("N'  l''雪  ', N'', NULL"));
  assert.ok(sql.endsWith('ROLLBACK TRANSACTION;\n'));
});

test('rifiuta intestazioni, righe e nomi non validi', () => {
  const generate =
    (headers, rows = [], name = '') =>
    () =>
      generateSql({ headers, rows }, name);
  assert.throws(generate([]), /Nessuna colonna/);
  assert.throws(generate(['A', 'a']), /duplicata/);
  assert.throws(generate(['']), /Nome SQL/);
  assert.throws(generate(['a\u0085b']), /Nome SQL/);
  assert.throws(generate(['x'.repeat(129)]), /Nome SQL/);
  assert.throws(generate(['ok'], [[]]), /Numero celle/);
  assert.throws(generate(['ok'], [], '#' + 'x'.repeat(116)), /116/);
  assert.doesNotThrow(generate(['ok'], [], '#' + 'x'.repeat(115)));
});

test('usa #temp e nessuna istruzione opzionale per impostazione predefinita', () => {
  assert.equal(
    generateSql({ headers: ['id'], rows: [] }, ' '),
    'CREATE TABLE [#temp] (\n  [id] NVARCHAR(MAX) NULL\n);\n\n',
  );
});

test('script completo con tutte le opzioni', () => {
  const sql = generateSql({ headers: ['id', 'nome'], rows: [['1', null]] }, '#temp', {
    transaction: true,
    includeSelect: true,
    dropExisting: true,
  });
  assert.equal(
    sql,
    `BEGIN TRANSACTION;

IF OBJECT_ID(N'tempdb..[#temp]', N'U') IS NOT NULL DROP TABLE [#temp];
GO

CREATE TABLE [#temp] (
  [id] NVARCHAR(MAX) NULL,
  [nome] NVARCHAR(MAX) NULL
);

GO

INSERT INTO [#temp] ([id], [nome]) VALUES (N'1', NULL);

SELECT * FROM [#temp];

ROLLBACK TRANSACTION;
`,
  );
});

test('le istruzioni opzionali sono indipendenti', () => {
  for (const transaction of [false, true])
    for (const includeSelect of [false, true])
      for (const dropExisting of [false, true]) {
        const sql = generateSql({ headers: ['id'], rows: [['1']] }, '#temp', {
          transaction,
          includeSelect,
          dropExisting,
        });
        assert.equal(sql.includes('BEGIN TRANSACTION'), transaction);
        assert.equal(sql.includes('ROLLBACK TRANSACTION'), transaction);
        assert.equal(sql.includes('SELECT * FROM [#temp];'), includeSelect);
        assert.equal(sql.includes('DROP TABLE'), dropExisting);
        assert.equal(sql.includes('\nGO\n'), dropExisting);
      }
});

test('DROP controlla il database corrente per le tabelle permanenti', () => {
  const sql = generateSql({ headers: ['id'], rows: [] }, "L'anno]", { dropExisting: true });
  assert.ok(sql.includes("OBJECT_ID(N'[L''anno]]]', N'U')"));
  assert.ok(sql.includes("DROP TABLE [L'anno]]];"));
  assert.ok(!sql.includes('tempdb'));
});

const fixture = (name) => readWorkbook(name, readFileSync(new URL(`fixtures/${name}`, import.meta.url)));
function roundTrip(cells, ref, bookType = 'xlsx', date1904 = false) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, { ...cells, '!ref': ref }, 'Dati');
  book.Workbook = { ...book.Workbook, WBProps: { date1904 } };
  return readWorkbook(`prova.${bookType}`, new Uint8Array(XLSX.write(book, { type: 'array', bookType })));
}
const text = (v) => ({ t: 's', v });
const number = (v, z) => ({ t: 'n', v, z });

test('XLSX: fogli multipli, formula con risultato salvato, intestazione mancante', () => {
  const [data, empty, ...others] = fixture('sample.xlsx');
  assert.equal(others.length, 0);
  assert.deepEqual(data.headers, ['Nome', 'Totale', 'Colonna_3']);
  assert.deepEqual(data.rows, [
    ["  L'雪  ", '3', null],
    ['Anna', '12.5', 'true'],
  ]);
  assert.equal(data.warnings.length, 1);
  assert.deepEqual(empty, { name: 'Vuoto', headers: [], rows: [], warnings: [] });
});

test('XLS: letto senza Excel', () => {
  const sheets = fixture('sample.xls');
  assert.equal(sheets.length, 2);
  assert.deepEqual(sheets[0].headers, ['Nome', 'Totale', 'Vuoto']);
  assert.deepEqual(sheets[0].rows, [["  L'雪  ", '12.5', null]]);
});

for (const bookType of ['xlsx', 'xls']) {
  test(`${bookType}: date, ore e numeri`, () => {
    const cells = {
      A1: text('data'),
      B1: text('ora'),
      C1: text('1900'),
      D1: text('importo'),
      E1: text('grande'),
      F1: text('piccolo'),
      G1: text('ms'),
      A2: number(45292.5, 'dd/mm/yyyy'),
      B2: number(0.75, 'hh:mm'),
      C2: number(1, 'd/m/yy'),
      D2: number(1234.5, '#,##0.00 "giorni"'),
      E2: number(1.5e21),
      F2: number(-1.25e-7),
      G2: number(45292 + 1.5 / 86400, 'hh:mm:ss.000'),
    };
    assert.deepEqual(roundTrip(cells, 'A1:G2', bookType)[0].rows, [
      [
        '2024-01-01 12:00:00',
        '1899-12-31 18:00:00',
        '1900-01-01 00:00:00',
        '1234.5',
        '1500000000000000000000',
        '-0.000000125',
        '2024-01-01 00:00:01.500',
      ],
    ]);
  });
}

test('sistema data 1904', () => {
  const cells = { A1: text('data'), A2: number(45292 - 1462, 'yyyy-mm-dd') };
  assert.deepEqual(roundTrip(cells, 'A1:A2', 'xlsx', true)[0].rows, [['2024-01-01 00:00:00']]);
});

test("l'intervallo parte dalla prima cella con un valore e conserva le righe vuote interne", () => {
  const [sheet] = roundTrip({ B3: text('id'), C3: text('nome'), B4: number(1), C6: text(''), B6: number(2) }, 'A1:F9');
  assert.deepEqual(sheet.headers, ['id', 'nome']);
  assert.deepEqual(sheet.rows, [
    ['1', null],
    [null, null],
    ['2', ''],
  ]);
});

test('segnala errori nelle celle e intestazioni duplicate', () => {
  assert.throws(
    () => roundTrip({ A1: text('a'), A2: number(1), A3: { t: 'e', v: 7 } }, 'A1:A3'),
    /Foglio Dati, riga 3: Errore Excel: #DIV\/0!/,
  );
  assert.throws(() => roundTrip({ A1: text('a'), B1: text('A') }, 'A1:B1'), /Foglio Dati: Colonna duplicata: A/);
});

test('rifiuta estensioni e contenuti non Excel', () => {
  const bytes = new TextEncoder().encode('a;b\n1;2');
  assert.throws(() => readWorkbook('file.csv', bytes), /\.xls o \.xlsx/);
  assert.throws(() => readWorkbook('file.xlsx', bytes), /Impossibile leggere/);
  assert.throws(() => readWorkbook('file.xls', new Uint8Array()), /Impossibile leggere/);
  assert.throws(() => readWorkbook('file.xlsx', new Uint8Array([0x50, 0x4b, 3, 4, 0, 0])), /Impossibile leggere/);
});
