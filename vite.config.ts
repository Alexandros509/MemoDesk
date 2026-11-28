import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('firebase') || id.includes('@firebase')) return 'firebase';
          if (id.includes('@tiptap') || id.includes('prosemirror') || id.includes('marked')) {
            return 'editor';
          }
          if (
            id.includes('react') ||
            id.includes('scheduler') ||
            id.includes('@radix-ui') ||
            id.includes('cmdk') ||
            id.includes('zustand') ||
            id.includes('dexie')
          ) {
            return 'vendor';
          }
          return undefined;
        },
      },
    },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
});
