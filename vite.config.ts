import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { SECURITY_HEADERS } from './src/lib/security/policy';

export default defineConfig({
  plugins: [tailwindcss(), react()],
  // Send the same security headers as Vercel in `npm run preview`, so the CSP can be checked locally.
  preview: {
    headers: SECURITY_HEADERS,
  },
});
