import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
// Let Rollup retain Mermaid's dynamic diagram imports instead of merging all dependencies.
export default defineConfig({
  // The Markdown parser also runs in the Word worker. Use the package's
  // character table so HTML entity decoding works without a DOM there.
  resolve: { alias: { 'decode-named-character-reference': fileURLToPath(import.meta.resolve('decode-named-character-reference')) } },
  build: {
    chunkSizeWarningLimit: 1100,
    // Windows PRI treats dots inside asset basenames as resource qualifiers.
    rollupOptions: { output: { chunkFileNames: chunk => `assets/${chunk.name.replaceAll('.', '-')}-[hash].js` } },
  },
});
