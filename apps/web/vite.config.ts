import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
    plugins: [
        react(),
        tailwindcss(),
        VitePWA({
            strategies: 'injectManifest',
            srcDir: 'src',
            filename: 'sw.ts',
            registerType: 'prompt',
            injectRegister: null,
            // Lets the push handlers run against the dev server too.
            devOptions: { enabled: true, type: 'module', navigateFallback: 'index.html' },
            injectManifest: {
                globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
            },
            manifest: {
                name: 'Mantra — exam practice that remembers',
                short_name: 'Mantra',
                description:
                    'Turn any CSV of MCQs into mock tests and let spaced repetition decide what you drill each day.',
                theme_color: '#08080f',
                background_color: '#08080f',
                display: 'standalone',
                orientation: 'portrait',
                scope: '/',
                start_url: '/',
                categories: ['education', 'productivity'],
                icons: [
                    { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
                    { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
                    {
                        src: '/maskable-512x512.png',
                        sizes: '512x512',
                        type: 'image/png',
                        purpose: 'maskable',
                    },
                ],
                shortcuts: [
                    { name: 'Review due questions', short_name: 'Review', url: '/review' },
                    { name: 'Import a CSV', short_name: 'Import', url: '/import' },
                ],
            },
        }),
    ],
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
