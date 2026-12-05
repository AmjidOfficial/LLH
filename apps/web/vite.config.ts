import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function preloadCriticalFonts(): Plugin {
  const critical = [
    /cormorant-garamond-latin-400-normal-[^/]+\.woff2$/,
    /cormorant-garamond-latin-400-italic-[^/]+\.woff2$/,
    /dm-sans-latin-400-normal-[^/]+\.woff2$/
  ];
  return {
    name: 'llh-preload-critical-fonts',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html, ctx) {
      const files = Object.keys(ctx.bundle ?? {});
      const tags = critical.flatMap((pattern) => {
        const file = files.find((name) => pattern.test(name));
        return file
          ? [
              {
                tag: 'link',
                attrs: {
                  rel: 'preload',
                  as: 'font',
                  type: 'font/woff2',
                  crossorigin: '',
                  href: `/${file}`
                },
                injectTo: 'head' as const
              }
            ]
          : [];
      });
      return { html, tags };
    }
  };
}

export default defineConfig({
  plugins: [react(), preloadCriticalFonts()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:4000',
      '/media': 'http://127.0.0.1:4000'
    }
  },
  build: {
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (/[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) {
            return 'react';
          }
        }
      }
    }
  }
});
