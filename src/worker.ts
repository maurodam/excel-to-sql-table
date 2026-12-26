import { readWorkbook, type Sheet } from './workbook.ts';

export type WorkerResult = { sheets: Sheet[] } | { error: string };

// Lettura fuori dal thread principale: i file grandi non bloccano la pagina.
self.addEventListener('message', async (event: MessageEvent<File>) => {
  let result: WorkerResult;
  try {
    const file = event.data;
    result = { sheets: readWorkbook(file.name, new Uint8Array(await file.arrayBuffer())) };
  } catch (error) {
    result = { error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(result);
});
