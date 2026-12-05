import { ApiError, errorMessage, fieldErrors } from './errors';

export { ApiError, errorMessage, fieldErrors };

interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

const announced = new Set<string>();

// Static Hosting has no Node API: every /api/* path is rewritten to index.html.
// Rather than fail, hand the call to the Firestore data layer that implements
// the same endpoints. It is loaded lazily so storefront-only visitors never
// pay for the admin/POS code.
async function firestoreFallback<T>(path: string, options: RequestOptions): Promise<T> {
  if (!announced.has(path)) {
    announced.add(path);
    console.info('[api] atelier service unavailable; answering from Firestore:', path);
  }
  const { handleDataApi } = await import('./atelierData');
  return handleDataApi<T>(path, options);
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, headers = {}, signal } = options;
  const isForm = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'include',
      headers: isForm ? headers : { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      signal
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    if (path.startsWith('/api/')) return firestoreFallback<T>(path, options);
    throw error;
  }

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }

  if (!response.ok) {
    // A deployment without the Node service answers 404/405/501 as well.
    if (path.startsWith('/api/') && [404, 405, 501].includes(response.status)) {
      return firestoreFallback<T>(path, options);
    }
    const error = (payload as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    throw new ApiError(
      response.status,
      error?.code ?? 'error',
      error?.message ?? `Request failed (${response.status}).`,
      error?.details ?? (payload as { retryAfterSeconds?: number } | null)?.retryAfterSeconds ?? null
    );
  }
  // A static-host rewrite can answer an API path with index.html and a 200 status.
  if (typeof payload === 'string') {
    if (path.startsWith('/api/')) return firestoreFallback<T>(path, options);
    throw new ApiError(
      response.status,
      'invalid_response',
      'The shop service returned an unexpected response. Reload the page and try again.',
      null
    );
  }
  return payload as T;
}
