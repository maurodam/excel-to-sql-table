import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateSql } from '../src/sql.ts';

test('conserva i dati e protegge gli identificatori', () => {
  const sql = generateSql(
    { headers: ['a]b', 'vuoto', 'nullo'], rows: [["  l'雪  ", '', null]] },
    '#t]; DROP TABLE x;--', { transaction: true });
  assert.ok(sql.includes('[#t]]; DROP TABLE x;--]'));
  assert.ok(sql.includes('[a]]b]'));
  assert.ok(sql.includes("N'  l''雪  ', N'', NULL"));
  assert.ok(sql.endsWith('ROLLBACK TRANSACTION;\n'));
});

test('rifiuta intestazioni, righe e nomi non validi', () => {
  const generate = (headers: string[], rows: string[][] = [], name = '') => () => generateSql({ headers, rows }, name);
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
  assert.equal(generateSql({ headers: ['id'], rows: [] }, ' '), 'CREATE TABLE [#temp] (\n  [id] NVARCHAR(MAX) NULL\n);\n\n');
});

test('script completo con tutte le opzioni', () => {
  const sql = generateSql({ headers: ['id', 'nome'], rows: [['1', null]] }, '#temp',
    { transaction: true, includeSelect: true, dropExisting: true });
  assert.equal(sql, `BEGIN TRANSACTION;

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
`);
});

test('le istruzioni opzionali sono indipendenti', () => {
  for (const transaction of [false, true]) for (const includeSelect of [false, true]) for (const dropExisting of [false, true]) {
    const sql = generateSql({ headers: ['id'], rows: [['1']] }, '#temp', { transaction, includeSelect, dropExisting });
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
