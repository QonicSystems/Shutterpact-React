import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'native-launch-screen',
      apply: (_, env) => env.mode === 'native',
      transformIndexHtml(html) {
        // React replaces this on first render, including when restoring an encrypted draft.
        return html.replace(
          '<!--app-->',
          '<div style="position:fixed;inset:0;display:grid;place-items:center;background:#faf8f4"><img src="/images/brand-stacked.svg" alt="ShutterPact" style="width:46.5vmin;height:46.5vmin"></div>',
        )
      },
    },
    {
      name: 'zod-documentation-comments',
      apply: 'build',
      transform(source, id) {
        // Zod quotes a PURE directive inside two prose comments. Rollup mistakes the examples
        // for misplaced optimizer directives. Preserve actual annotations and executable code.
        if (/[/]zod[/]v4[/]core[/](regexes|util)[.]js$/.test(id))
          return source.replaceAll('`@__PURE__`', 'pure')
      },
    },
  ],
  base: '/',
  server: {
    fs: {
      deny: [
        '.env',
        '.env.*',
        '**/.env*',
        '**/*.{crt,pem,key,jks,p12}',
        '**/.git/**',
        '**/.local/**',
        '**/release-artifacts/**',
        '**/server/**',
      ],
    },
    // Pass OPTIONS through to the API. It validates both Capacitor origins and credentials.
    cors: false,
    host: 'localhost',
    port: 5173,
    strictPort: true,
    proxy: Object.fromEntries(
      ['/api', '^/images/.+\\.webp(?:\\?|$)', '/oauth2/authorization', '/login/oauth2', '/actuator'].map(
        (k) => [k, { target: 'http://127.0.0.1:4100', changeOrigin: false }],
      ),
    ),
  },
  build: {
    sourcemap: false,
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks: (id) => (id.includes('/node_modules/zod/') ? 'validation' : undefined),
        entryFileNames: (chunk) =>
          chunk.name === 'entry-server' ? 'entry-server.mjs' : 'assets/[name]-[hash].js',
      },
    },
  },
})
