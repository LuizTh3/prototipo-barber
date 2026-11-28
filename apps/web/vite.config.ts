import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  // strictPort: se a 5173 estiver ocupada, falha com aviso em vez de trocar de porta em silêncio.
  server: { port: 5173, strictPort: true },
});
