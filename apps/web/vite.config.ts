import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { cpSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

// pdf.js fetches these by name while showing older and scanned PDFs.
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
    const from = fileURLToPath(new URL(`./node_modules/pdfjs-dist/${folder}`, import.meta.url));
    cpSync(from, fileURLToPath(new URL(`./public/pdfjs/${folder}`, import.meta.url)), { recursive: true });
}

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
                // Only people who open a magazine need the PDF viewer.
                globIgnores: ['pdfjs/**', '**/ReadPage-*'],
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
                // Firebase is big and rarely changes — keep it cacheable.
                manualChunks: {
                    firebase: ['firebase/app', 'firebase/auth'],
                    vendor: ['react', 'react-dom', 'react-router-dom', '@tanstack/react-query'],
                },
            },
        },
    },
});
