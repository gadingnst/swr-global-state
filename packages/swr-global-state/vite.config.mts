import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        persistors: resolve(__dirname, 'src/persistors.ts')
      },
      name: 'SwrGlobalState',
      fileName: (format, entryName) => {
        const base = entryName === 'index' ? 'swr-global-state' : entryName;
        if (format === 'es') return `${base}.esm.js`;
        return entryName === 'index' ? 'index.js' : `${entryName}.js`;
      },
      formats: ['es', 'cjs']
    },
    rollupOptions: {
      external: ['react', 'swr'],
      output: {
        exports: 'named', // This ensures only named exports
        interop: 'compat', // Add this for better compatibility
        globals: {
          react: 'React',
          swr: 'SWR'
        }
      }
    }
  }
});
