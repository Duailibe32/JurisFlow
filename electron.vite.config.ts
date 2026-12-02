import { resolve } from 'path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'fs';

const appVersion = (JSON.parse(readFileSync(resolve('package.json'), 'utf8')) as { version: string }).version;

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
    // Versão real do JurisFlow também fora do pacote (dev/E2E), onde app.getVersion() devolve a do Electron.
    define: { __JURISFLOW_VERSION__: JSON.stringify(appVersion) },
    resolve: {
      alias: sharedAliases,
    },
    build: {
      outDir: resolve('out/personal/main'),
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
      outDir: resolve('out/personal/preload'),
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
      outDir: resolve('out/personal/renderer'),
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
                id.includes('@tanstack/react-query')
              ) {
                return 'vendor-react';
              }
            }
            return undefined;
          },
        },
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'inject-production-csp',
        apply: 'build',
        transformIndexHtml(html) {
          const csp =
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self';";
          return html.replace(
            '<head>',
            `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`,
          );
        },
      },
    ],
  },
});
