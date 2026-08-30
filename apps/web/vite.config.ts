import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
    plugins: [react(), tailwindcss()],
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./src', import.meta.url)),
        },
    },
    server: {
        port: 5173,
    },
    build: {
        rollupOptions: {
            output: {
                // Firebase and Recharts are big and rarely change — keep them cacheable.
                manualChunks: {
                    firebase: ['firebase/app', 'firebase/auth'],
                    charts: ['recharts'],
                    vendor: ['react', 'react-dom', 'react-router-dom', '@tanstack/react-query'],
                },
            },
        },
    },
});
