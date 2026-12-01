import { resolve } from 'path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const sharedAliases = {
  '@shared': resolve('src/shared'),
  '@core': resolve('src/core'),
  '@database': resolve('src/database'),
  '@security': resolve('src/security'),
  '@services': resolve('src/services'),
  '@modules': resolve('src/modules'),
  '@integrations': resolve('src/integrations'),
  '@renderer': resolve('src/renderer/src'),
};

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: sharedAliases,
    },
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/main/index.ts'),
          'ocr.worker': resolve('src/workers/ocr.worker.ts'),
        },
        output: {
          format: 'cjs',
          entryFileNames: '[name].js',
        },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          format: 'cjs',
          entryFileNames: 'index.cjs',
        },
      },
    },
  },
  renderer: {
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
        '@core': resolve('src/core'),
        '@renderer': resolve('src/renderer/src'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('lucide-react')) return 'vendor-icons';
              if (id.includes('@dnd-kit')) return 'vendor-dnd';
              if (
                id.includes('\\react\\') ||
                id.includes('/react/') ||
                id.includes('react-dom') ||
                id.includes('@tanstack/react-query') ||
                id.includes('zustand')
              ) {
                return 'vendor-react';
              }
            }
            return undefined;
          },
        },
      },
    },
    plugins: [react(), tailwindcss()],
  },
});
