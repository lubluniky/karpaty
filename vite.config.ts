import { defineConfig, type Plugin } from 'vite';
import { createReadStream, cpSync, existsSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, extname } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const types: Record<string, string> = {
  '.json': 'application/json', '.glb': 'model/gltf-binary', '.ktx2': 'image/ktx2', '.bin': 'application/octet-stream',
  '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.wasm': 'application/wasm', '.js': 'text/javascript',
};

/** /assets and /data live outside client/: served in dev, copied into dist at build. */
function shared(): Plugin {
  return {
    name: 'karpaty-shared',
    configureServer(s) {
      s.middlewares.use((req, res, next) => {
        const p = decodeURIComponent((req.url ?? '').split('?')[0]!);
        if (!/^\/(assets|data)\//.test(p) || p.split('/').includes('..')) return next();
        const f = join(root, p);
        if (!existsSync(f) || !statSync(f).isFile()) return next();
        res.setHeader('Content-Type', types[extname(f)] ?? 'application/octet-stream');
        createReadStream(f).pipe(res);
      });
    },
    closeBundle() {
      for (const d of ['assets', 'data'])
        if (existsSync(join(root, d)))
          cpSync(join(root, d), join(root, 'dist', d), { recursive: true, filter: (s) => !s.includes('/assets/models/src') && !s.includes('/assets/audio/src') && !s.includes('/personal') && !/\.(md|blend|psd)$/.test(s) && !/\.gitkeep$/.test(s) });
    },
  };
}

const pages = Object.fromEntries(
  readdirSync(join(root, 'client/sandbox')).filter((f) => f.endsWith('.html')).map((f) => [`sandbox-${f.slice(0, -5)}`, join(root, 'client/sandbox', f)]),
);

export default defineConfig({
  root: join(root, 'client'),
  base: './',
  publicDir: false,
  resolve: { alias: { '@data': join(root, 'data'), '@': join(root, 'client/src') } },
  server: { port: 5188, proxy: { '/ws': { target: 'ws://127.0.0.1:7777', ws: true } } },
  build: {
    outDir: join(root, 'dist'), emptyOutDir: true, assetsDir: 'js', target: ['safari17', 'chrome120'],
    sourcemap: false, chunkSizeWarningLimit: 2000,
    rollupOptions: { input: { index: join(root, 'client/index.html'), ...pages } },
  },
  plugins: [shared()],
});
