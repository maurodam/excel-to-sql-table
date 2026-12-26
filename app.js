let sheets = [];
let selected = 0;
let included = [];
let page = 0;
let busy = false;
const pageSize = 100;

const el = (id) => document.getElementById(id);
const setStatus = (text, error = false) => {
  el('status').textContent = text;
  el('status').className = `mb-5 min-h-5 text-sm ${error ? 'text-red-700' : 'text-slate-600'}`;
};
const output = el('output');
function invalidate() {
  output.value = '';
  buttons();
}
function buttons() {
  for (const id of ['import', 'sheet', 'name', 'transaction', 'include-select', 'drop-existing'])
    el(id).disabled = busy || (id === 'sheet' && !sheets.length);
  el('generate').disabled = busy || !included[selected]?.some(Boolean);
  for (const id of ['copy', 'clear']) el(id).disabled = busy || !output.value;
  el('grid')
    .querySelectorAll('input')
    .forEach((input) => {
      input.disabled = busy;
    });
  el('columns')
    .querySelectorAll('input, button')
    .forEach((control) => {
      control.disabled = busy;
    });
  el('grid')
    .querySelectorAll('button')
    .forEach((button) => {
      button.disabled = busy || button.dataset.boundary === 'true';
    });
  const total = sheets[selected]?.rows.length ?? 0;
  el('previous').disabled = busy || page === 0;
  el('next').disabled = busy || (page + 1) * pageSize >= total;
}
function renderColumns() {
  const sheet = sheets[selected];
  el('columns').hidden = !sheet?.headers.length;
  const list = el('column-list');
  list.replaceChildren();
  sheet?.headers.forEach((header, index) => {
    const label = document.createElement('label');
    label.className = 'flex items-center gap-2 text-xs text-slate-600';
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.className = 'accent-teal-700';
    check.checked = included[selected][index];
    check.setAttribute('aria-label', `Includi colonna ${index + 1}: ${header}`);
    check.addEventListener('change', () => {
      included[selected][index] = check.checked;
      invalidate();
    });
    const text = document.createElement('span');
    text.textContent = header;
    label.append(check, text);
    list.append(label);
  });
}
function moveColumn(index, offset) {
  const sheet = sheets[selected];
  const next = index + offset;
  if (busy || next < 0 || next >= sheet.headers.length) return;
  [sheet.headers[index], sheet.headers[next]] = [sheet.headers[next], sheet.headers[index]];
  [included[selected][index], included[selected][next]] = [included[selected][next], included[selected][index]];
  sheet.rows.forEach((row) => {
    [row[index], row[next]] = [row[next], row[index]];
  });
  invalidate();
  renderGrid();
}
function renderGrid() {
  const sheet = sheets[selected];
  const grid = el('grid');
  grid.replaceChildren();
  const table = document.createElement('table');
  table.className = 'w-full border-collapse text-left text-xs';
  const head = table.createTHead().insertRow();
  const number = document.createElement('th');
  number.textContent = '#';
  head.append(number);
  sheet.headers.forEach((header, index) => {
    const th = document.createElement('th');
    const input = document.createElement('input');
    input.value = header;
    input.setAttribute('aria-label', `Intestazione colonna ${index + 1}`);
    input.addEventListener('input', () => {
      sheet.headers[index] = input.value;
      renderColumns();
      invalidate();
    });
    const controls = document.createElement('div');
    controls.className = 'flex justify-end gap-2 pt-1';
    for (const [offset, symbol, direction] of [
      [-1, '‹', 'sinistra'],
      [1, '›', 'destra'],
    ]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary';
      button.textContent = symbol;
      button.setAttribute('aria-label', `Sposta ${header} a ${direction}`);
      button.dataset.boundary = String(index + offset < 0 || index + offset >= sheet.headers.length);
      button.addEventListener('click', () => moveColumn(index, offset));
      controls.append(button);
    }
    th.append(input, controls);
    head.append(th);
  });
  const body = table.createTBody();
  sheet.rows.slice(page * pageSize, (page + 1) * pageSize).forEach((row, offset) => {
    const tr = body.insertRow();
    tr.insertCell().textContent = String(page * pageSize + offset + 2);
    row.forEach((value, index) => {
      const td = tr.insertCell();
      const input = document.createElement('input');
      input.value = value ?? '';
      input.placeholder = value === null ? 'NULL' : '';
      input.setAttribute('aria-label', `Riga ${page * pageSize + offset + 2}, ${sheet.headers[index]}`);
      input.addEventListener('input', () => {
        row[index] = input.value;
        input.placeholder = '';
        invalidate();
      });
      const setNull = () => {
        row[index] = null;
        input.value = '';
        input.placeholder = 'NULL';
        invalidate();
      };
      input.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        if (!busy) setNull();
      });
      input.addEventListener('keydown', (event) => {
        if (event.altKey && event.key === 'Delete') {
          event.preventDefault();
          setNull();
        }
      });
      td.append(input);
    });
  });
  if (sheet.headers.length) grid.append(table);
  else {
    const empty = document.createElement('p');
    empty.className = 'p-8 text-sm text-slate-500';
    empty.textContent = 'Foglio vuoto. Seleziona un altro foglio.';
    grid.append(empty);
  }
  el('count').textContent = `${sheet.rows.length} righe · ${sheet.headers.length} colonne`;
  el('page').textContent = `${page + 1} / ${Math.max(1, Math.ceil(sheet.rows.length / pageSize))}`;
  el('warnings').textContent = sheet.warnings.join(' ');
  el('warnings').classList.toggle('hidden', !sheet.warnings.length);
  renderColumns();
  buttons();
}
el('import').addEventListener('click', () => el('file').click());
el('file').addEventListener('change', async () => {
  const input = el('file');
  const file = input.files?.[0];
  input.value = ''; // Consente di riaprire lo stesso file dopo averlo modificato.
  if (!file) return;
  busy = true;
  buttons();
  setStatus('Lettura del file Excel…');
  try {
    await new Promise((resolve) => setTimeout(resolve, 50)); // Lascia comparire il messaggio prima della lettura.
    sheets = readWorkbook(file.name, new Uint8Array(await file.arrayBuffer()));
    included = sheets.map((sheet) => sheet.headers.map(() => true));
    selected = 0;
    page = 0;
    const select = el('sheet');
    select.replaceChildren();
    sheets.forEach((sheet, i) => select.add(new Option(sheet.name, String(i))));
    el('filename').textContent = file.name;
    invalidate();
    renderGrid();
    setStatus('File caricato. Controlla i dati prima di generare SQL.');
  } catch (error) {
    setStatus(errorText(error), true);
  } finally {
    busy = false;
    buttons();
  }
});
el('sheet').addEventListener('change', () => {
  selected = Number(el('sheet').value);
  page = 0;
  invalidate();
  renderGrid();
});
el('previous').addEventListener('click', () => {
  page--;
  renderGrid();
});
el('next').addEventListener('click', () => {
  page++;
  renderGrid();
});
el('name').addEventListener('input', invalidate);
for (const id of ['transaction', 'include-select', 'drop-existing']) el(id).addEventListener('change', invalidate);
for (const [id, value] of [
  ['all-columns', true],
  ['no-columns', false],
]) {
  el(id).addEventListener('click', () => {
    included[selected].fill(value);
    renderColumns();
    invalidate();
  });
}
el('generate').addEventListener('click', () => {
  try {
    const sheet = sheets[selected];
    const columns = sheet.headers.flatMap((_, index) => (included[selected][index] ? [index] : []));
    output.value = generateSql(
      {
        headers: columns.map((index) => sheet.headers[index]),
        rows: sheet.rows.map((row) => columns.map((index) => row[index])),
      },
      el('name').value,
      {
        transaction: el('transaction').checked,
        includeSelect: el('include-select').checked,
        dropExisting: el('drop-existing').checked,
      },
    );
    setStatus(`Script generato: ${sheet.rows.length} INSERT. Nessuna query eseguita.`);
  } catch (error) {
    setStatus(errorText(error), true);
  }
  buttons();
});
el('clear').addEventListener('click', () => {
  invalidate();
  setStatus('Output svuotato.');
});
el('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(output.value);
    setStatus('Script copiato negli appunti.');
  } catch {
    output.select();
    setStatus('Copia bloccata dal browser: lo script è selezionato, usa Ctrl+C o ⌘C.', true);
  }
});
