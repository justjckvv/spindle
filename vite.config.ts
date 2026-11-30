import {defineConfig} from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        // Tesseract requests the language model by its standard filename.
        assetFileNames: asset => asset.names.includes('eng.traineddata.gz')
          ? 'ocr/[name][extname]'
          : 'assets/[name]-[hash][extname]',
      },
    },
  },
});
