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
                name: 'BPSC Mantra',
                short_name: 'BPSC Mantra',
                description:
                    'Daily MCQ practice and spaced revision for BPSC and other Bihar government exams.',
                theme_color: '#142b49',
                background_color: '#f7f8fa',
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
                    { name: 'Revise due questions', short_name: 'Revise', url: '/review' },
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
