import { createServer, defineConfig, type Plugin } from 'vite';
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

const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) };

/** Stands in for vite-plugin-pwa while the start page is written. */
const noServiceWorker: Plugin = {
    name: 'no-service-worker',
    resolveId: (id) => (id === 'virtual:pwa-register' ? '\0no-service-worker' : null),
    load: (id) => (id === '\0no-service-worker' ? 'export const registerSW = () => {};' : null),
};

/** Writes the start page into index.html, so it can be read before any script arrives. */
const startPage: Plugin = {
    name: 'start-page',
    apply: 'build',
    async transformIndexHtml(html) {
        const server = await createServer({
            configFile: false,
            root: fileURLToPath(new URL('.', import.meta.url)),
            mode: 'production',
            appType: 'custom',
            logLevel: 'error',
            plugins: [react(), noServiceWorker],
            resolve: { alias },
            server: { middlewareMode: true, hmr: false, watch: null, ws: false },
            optimizeDeps: { noDiscovery: true },
            // Its Node build is CommonJS, which cannot be read here by name.
            ssr: { noExternal: [/react-router/], resolve: { conditions: ['import', 'module', 'default'] } },
        });
        try {
            const { startPage } = await server.ssrLoadModule('/src/prerender.tsx');
            return html.replace('<div id="root"></div>', () => `<div id="root">${startPage()}</div>`);
        } finally {
            await server.close();
        }
    },
};

export default defineConfig({
    plugins: [
        startPage,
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
                name: 'Mantra',
                short_name: 'Mantra',
                description:
                    'A plan for each day of your exam preparation: practice, timed mocks, and revision that brings back what you got wrong.',
                theme_color: '#ffffff',
                background_color: '#ffffff',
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
        alias,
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
