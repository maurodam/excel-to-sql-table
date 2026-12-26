import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
// Percorsi relativi: il sito funziona anche in una sottocartella, come su GitHub Pages.
export default defineConfig({base:'./',plugins:[tailwindcss()]});
