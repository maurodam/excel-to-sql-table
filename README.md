# Excel to SQL

Pagina web statica che converte un foglio Excel in uno script SQL Server. TypeScript, Vite e Tailwind CSS 4; lettura dei file con [SheetJS](https://docs.sheetjs.com/). Tutto avviene nel browser: nessun server, nessun upload, nessuna connessione al database.

Indirizzo dopo la pubblicazione: <https://maurodam.github.io/excel-to-sql-table/>

![Anteprima](assets/preview.png)

## Sviluppo

Richiede Node.js 22.18 o successivo.

```sh
npm ci
npm run dev      # server di sviluppo
npm test         # test di lettura Excel e generazione SQL
npm run build    # sito statico in dist/
npm run preview  # prova locale di dist/
```

`dist/` usa percorsi relativi e funziona su qualsiasi hosting statico, anche in una sottocartella. Va servita via HTTP: aprire `index.html` direttamente dal disco non funziona.

## Pubblicazione su GitHub Pages

Una sola volta: nel repository, **Settings → Pages → Build and deployment → Source: GitHub Actions**.

Da quel momento ogni push su `master` esegue test e build e pubblica il sito (`.github/workflows/deploy.yml`). Il workflow si può avviare anche a mano dalla scheda Actions.

## Utilizzo

1. Apri `.xlsx` o `.xls` e seleziona il foglio.
2. Controlla intestazioni e celle. L'anteprima mostra 100 righe per pagina; la conversione include tutte le righe del foglio.
3. Seleziona le colonne da includere. `Tutte` e `Nessuna` modificano la selezione; i pulsanti nelle intestazioni riordinano colonne e valori anche nello script.
4. Inserisci un nome tabella oppure lascia `#temp` e scegli transazione, SELECT finale e DROP condizionale.
5. Genera e copia lo script SQL Server.

### Dati

- La prima riga dell'intervallo usato contiene le intestazioni. Quelle vuote ricevono `Colonna_N`; nomi duplicati o non validi producono un errore.
- Tutte le colonne sono `NVARCHAR(MAX) NULL`. Il testo conserva spazi, apostrofi e Unicode.
- Le celle vuote diventano `NULL`; una cella modificata e svuotata diventa stringa vuota. Tasto destro o Alt+Canc imposta `NULL`.
- Le formule usano il risultato salvato nel file, senza ricalcolo; se manca, la cella è `NULL`.
- Le date diventano testo `AAAA-MM-GG hh:mm:ss`. Le altre formattazioni non vengono riprodotte.
- Una cella con un errore Excel (per esempio `#DIV/0!`) blocca l'importazione e viene segnalata.
- Le modifiche invalidano lo script precedente e non toccano il file Excel.

### Script

- I nomi sono identificatori singoli: `dbo.Clienti` indica una tabella con quel nome letterale, non uno schema.
- Il DROP condizionale precede CREATE TABLE e controlla `tempdb` per le tabelle temporanee, il database corrente per le altre. Quando esegui lo script, elimina la tabella esistente.
- Con DROP attivo, separatori `GO` dividono i batch ([indicazione Microsoft](https://learn.microsoft.com/en-us/sql/t-sql/statements/drop-table-transact-sql?view=sql-server-ver17)): usa SSMS, sqlcmd o un client che supporta `GO`, mantenendo la stessa sessione.
- La transazione opzionale termina con `ROLLBACK TRANSACTION`.

## Note tecniche

- SheetJS è installato dal sito ufficiale perché la versione su npm è ferma alla 0.18.5, con vulnerabilità note. Il lockfile ne fissa versione e hash.
- Il file viene letto in un Web Worker, così i fogli grandi non bloccano la pagina.
- I file di prova in `tests/fixtures` si rigenerano con gli script Python in `scripts/`.
- Le versioni desktop precedenti (WinForms e Tauri) restano nella cronologia Git.
