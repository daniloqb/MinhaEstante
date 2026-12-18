import { HomeFeedCache } from './HomeFeedCache';
const MAX_BYTES = 1024 * 1024;
export class DiscoveryRequestError extends Error {
    constructor(public status = 0, public retryAt = 0) { super('DISCOVERY_SOURCE_UNAVAILABLE'); }
}
function abortError() { return new DOMException('Aborted', 'AbortError'); }
function pause(ms: number, signal?: AbortSignal | null) {
    return new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
            reject(abortError());
            return;
        }
        const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, ms);
        const abort = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); reject(abortError()); };
        signal?.addEventListener('abort', abort, { once: true });
    });
}
/** Conservative anonymous rate (Open Library: <=1 request/second), shared by these three blocks. */
export class HomeDiscoveryHttp {
    private static queues = new Map<string, Promise<unknown>>();
    private static nextStart = new Map<string, number>();
    static resetForTests() { this.queues.clear(); this.nextStart.clear(); }
    static async request(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
        const url = String(input), origin = new URL(url).origin, signal = init.signal;
        const previous = this.queues.get(origin) ?? Promise.resolve();
        const task = previous.catch(() => { }).then(async () => {
            if (signal?.aborted)
                throw abortError();
            const control = HomeFeedCache.get<{
                retryAt: number;
            }>('dynamic-v3-control-' + origin);
            if (control && control.section.retryAt > Date.now())
                throw new DiscoveryRequestError(429, control.section.retryAt);
            await pause(Math.max(0, (this.nextStart.get(origin) ?? 0) - Date.now()), signal);
            if (signal?.aborted)
                throw abortError();
            this.nextStart.set(origin, Date.now() + 1100);
            const controller = new AbortController();
            let timedOut = false;
            const abort = () => controller.abort();
            signal?.addEventListener('abort', abort, { once: true });
            const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 9000);
            try {
                const response = await fetch(url, { ...init, headers: { Accept: 'application/json', ...init.headers }, signal: controller.signal });
                if (response.status === 429 || response.status === 503) {
                    const retry = response.headers?.get('Retry-After');
                    const delay = retry ? (/^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now()) : 15 * 60 * 1000;
                    const retryAt = Date.now() + Math.max(60000, Math.min(86400000, Number.isFinite(delay) ? delay : 900000));
                    HomeFeedCache.set('dynamic-v3-control-' + origin, { retryAt }, 86400000);
                }
                // Complete the bounded body under the same timeout, rather than timing only the headers.
                let text = '';
                if (response.body) {
                    const reader = response.body.getReader(), chunks: Uint8Array[] = [];
                    let size = 0;
                    try {
                        while (true) {
                            const { done, value } = await reader.read();
                            if (done)
                                break;
                            size += value.byteLength;
                            if (size > MAX_BYTES) {
                                controller.abort();
                                throw new Error('LIMIT');
                            }
                            chunks.push(value);
                        }
                    }
                    finally {
                        reader.releaseLock();
                    }
                    const all = new Uint8Array(size);
                    let offset = 0;
                    for (const chunk of chunks) {
                        all.set(chunk, offset);
                        offset += chunk.length;
                    }
                    text = new TextDecoder().decode(all);
                }
                else
                    text = response.text ? await response.text() : JSON.stringify(await response.json());
                if (text.length > MAX_BYTES)
                    throw new Error('LIMIT');
                return new Response(text, { status: response.status, headers: response.headers });
            }
            catch (error) {
                if (signal?.aborted)
                    throw abortError();
                if (error instanceof DiscoveryRequestError)
                    throw error;
                const retryAt = Date.now() + (timedOut ? 5 : 1) * 60000;
                HomeFeedCache.set('dynamic-v3-control-' + origin, { retryAt }, 86400000);
                throw new DiscoveryRequestError(0, retryAt);
            }
            finally {
                clearTimeout(timer);
                signal?.removeEventListener('abort', abort);
            }
        });
        this.queues.set(origin, task);
        try {
            return await task;
        }
        finally {
            if (this.queues.get(origin) === task)
                this.queues.delete(origin);
        }
    }
    static async json(url: string, signal?: AbortSignal) {
        const response = await this.request(url, { signal });
        if (!response.ok) {
            const control = HomeFeedCache.get<{
                retryAt: number;
            }>('dynamic-v3-control-' + new URL(url).origin)?.section;
            throw new DiscoveryRequestError(response.status, control?.retryAt ?? Date.now() + 1800000);
        }
        return response.json();
    }
}
