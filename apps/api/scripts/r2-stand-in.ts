import { createServer } from 'node:http';

/** A local stand-in for an R2 bucket. It does not check signatures, so only a real bucket proves those. */
export async function startR2StandIn(port: number) {
    const files = new Map<string, { body: Buffer; type: string }>();
    const server = createServer(async (request, response) => {
        const key = new URL(request.url ?? '/', 'http://localhost').pathname.split('/').slice(2).join('/');
        response.setHeader('access-control-allow-origin', '*');
        response.setHeader('access-control-allow-methods', 'GET, PUT');
        response.setHeader('access-control-allow-headers', 'content-type, range');
        response.setHeader('access-control-expose-headers', 'content-range, content-length, accept-ranges, etag');

        if (request.method === 'OPTIONS') return response.writeHead(204).end();
        if (request.method === 'PUT') {
            const chunks: Buffer[] = [];
            for await (const chunk of request) chunks.push(chunk as Buffer);
            files.set(key, { body: Buffer.concat(chunks), type: request.headers['content-type'] ?? '' });
            return response.writeHead(200).end();
        }
        if (request.method === 'DELETE') {
            files.delete(key);
            return response.writeHead(204).end();
        }
        const file = files.get(key);
        if (!file) return response.writeHead(404).end();
        const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
        const start = range ? Number(range[1]) : 0;
        const end = range?.[2] ? Math.min(Number(range[2]), file.body.length - 1) : file.body.length - 1;
        response.writeHead(range ? 206 : 200, {
            'content-type': file.type,
            'content-length': end - start + 1,
            'accept-ranges': 'bytes',
            ...(range && { 'content-range': `bytes ${start}-${end}/${file.body.length}` }),
        });
        response.end(request.method === 'HEAD' ? undefined : file.body.subarray(start, end + 1));
    });
    await new Promise<void>((ready) => server.listen(port, ready));
    return { files, close: () => server.close() };
}
