# Excel to SQL

Pagina web statica che converte un foglio Excel in uno script SQL Server. HTML, Tailwind CSS e JavaScript semplice, senza compilazione né dipendenze da installare. Tutto avviene nel browser: nessun server, nessun upload, nessuna connessione al database.

Indirizzo dopo la pubblicazione: <https://maurodam.github.io/excel-to-sql-table/>

![Anteprima](assets/preview.png)

## Pubblicazione su GitHub Pages

Una sola volta: nel repository, **Settings → Pages → Build and deployment → Source: Deploy from a branch**, poi branch `master` e cartella `/ (root)`.

Da quel momento ogni push su `master` aggiorna il sito.

## File

- `index.html`: pagina e stili Tailwind. Le classi si modificano direttamente, senza ricompilare.
- `app.js`: interfaccia.
- `convert.js`: lettura dei file Excel e generazione dello script SQL.
- `vendor/`: librerie già pronte, [Tailwind CSS](https://tailwindcss.com/) 4.3.5 (build per browser) e [SheetJS](https://docs.sheetjs.com/) 0.20.3. Per aggiornarle basta sostituire i file.

Per provarla in locale, avvia `python3 -m http.server` nella cartella e apri <http://localhost:8000>.

Test facoltativi, con Node.js 22 o successivo: `node --test tests/*.mjs`.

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

## Versioni precedenti

Le versioni desktop (WinForms e Tauri) restano nella cronologia Git.
