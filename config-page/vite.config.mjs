import { defineConfig } from 'vite';

/**
 * Inlines the built JS and CSS assets into index.html so the config page can be
 * bundled as a single self-contained HTML file inside the Pebble .pbw.
 */
function singleFilePlugin() {
  return {
    name: 'single-file-html',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const htmlAsset = bundle['index.html'];
      if (!htmlAsset || htmlAsset.type !== 'asset' || typeof htmlAsset.source !== 'string') {
        return;
      }

      let html = htmlAsset.source;

      for (const [fileName, item] of Object.entries(bundle)) {
        if (fileName === 'index.html') continue;

        if (item.type === 'asset' && fileName.endsWith('.css')) {
          const escapedName = fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const linkRe = new RegExp(`<link[^>]*href="[^"]*${escapedName}"[^>]*>`);
          const css = String(item.source).replace(/<\/style>/gi, '<\\/style>');
          html = html.replace(linkRe, () => `<style>${css}</style>`);
          delete bundle[fileName];
        } else if (item.type === 'chunk' && item.isEntry) {
          const escapedName = fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const scriptRe = new RegExp(`<script[^>]*src="[^"]*${escapedName}"[^>]*></script>`);
          const code = item.code.replace(/<\/script>/gi, '<\\/script>');
          html = html.replace(scriptRe, '');
          html = html.replace('</body>', () => `<script type="module">${code}</script>\n  </body>`);
          delete bundle[fileName];
        }
      }

      htmlAsset.source = html;
    }
  };
}

export default defineConfig({
  root: '.',
  plugins: [singleFilePlugin()],
  build: {
    outDir: 'dist',
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        codeSplitting: false
      }
    }
  },
  server: {
    port: 3000,
    open: '/index.html'
  },
  esbuild: {
    jsx: 'automatic',
    loader: 'tsx'
  },
  optimizeDeps: {
    include: ['react', 'react-dom']
  }
});