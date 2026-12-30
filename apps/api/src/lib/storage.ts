import { AwsClient } from 'aws4fetch';
import { HTTPException } from 'hono/http-exception';
import { env } from '../env.ts';

const UPLOAD_SECONDS = 15 * 60;
const READ_SECONDS = 60 * 60;

function bucket() {
    const { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = env;
    if (!R2_ENDPOINT || !R2_BUCKET || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
        throw new HTTPException(503, { message: 'File storage is not set up' });
    }
    return {
        client: new AwsClient({
            accessKeyId: R2_ACCESS_KEY_ID,
            secretAccessKey: R2_SECRET_ACCESS_KEY,
            service: 's3',
            region: 'auto',
            retries: 2,
        }),
        url: (key: string) => `${R2_ENDPOINT.replace(/\/$/, '')}/${R2_BUCKET}/${key}`,
    };
}

/** Lets a browser upload one file straight to R2, with this content type only. */
export async function uploadLink(key: string, type: string): Promise<string> {
    const { client, url } = bucket();
    const signed = await client.sign(`${url(key)}?X-Amz-Expires=${UPLOAD_SECONDS}`, {
        method: 'PUT',
        headers: { 'Content-Type': type },
        // Without `allHeaders` the content type is not part of the signature.
        aws: { signQuery: true, allHeaders: true },
    });
    return signed.url;
}

export async function readLink(key: string): Promise<string> {
    const { client, url } = bucket();
    const signed = await client.sign(`${url(key)}?X-Amz-Expires=${READ_SECONDS}`, { aws: { signQuery: true } });
    return signed.url;
}

/** What actually arrived, or null when nothing did. */
export async function storedFile(key: string): Promise<{ sizeBytes: number; type: string } | null> {
    const { client, url } = bucket();
    const response = await client.fetch(url(key), { method: 'HEAD' });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`R2 answered ${response.status} to HEAD`);
    const size = response.headers.get('content-length');
    if (!size) throw new Error('R2 did not say how big the file is');
    return {
        sizeBytes: Number(size),
        type: response.headers.get('content-type') ?? '',
    };
}

/** Call after the database rows are gone. A file left behind has no link to it, so a failure is only logged. */
export async function removeStored(keys: string[]): Promise<void> {
    await Promise.all(
        keys.map(async (key) => {
            try {
                const { client, url } = bucket();
                const response = await client.fetch(url(key), { method: 'DELETE' });
                if (!response.ok) throw new Error(`R2 answered ${response.status}`);
            } catch (error) {
                console.error(`[storage] could not delete ${key}`, error);
            }
        }),
    );
}
