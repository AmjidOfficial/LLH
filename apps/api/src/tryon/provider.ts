export interface TryonRequest {
  jobId: string;
  source: Buffer;
  sourceMime: string;
  garment: Buffer;
  garmentMime: string;
  productTitle: string;
  size: string | null;
  colour: string | null;
}

export interface TryonProvider {
  name: string;
  available(): boolean;
  unavailableReason(): string | null;
  healthCheck(): Promise<{ ok: boolean; detail: string }>;
  run(request: TryonRequest): Promise<{ buffer: Buffer; mime: string }>;
}

class UnavailableProvider implements TryonProvider {
  name = 'none';
  private reason: string;

  constructor(reason: string) {
    this.reason = reason;
  }

  available(): boolean {
    return false;
  }

  unavailableReason(): string | null {
    return this.reason;
  }

  async healthCheck() {
    return { ok: false, detail: this.reason };
  }

  async run(): Promise<{ buffer: Buffer; mime: string }> {
    throw new Error(this.reason);
  }
}

const WORKER_TIMEOUT_MS = 180_000;

class HttpWorkerProvider implements TryonProvider {
  name = 'http-worker';
  private url: string;
  private token: string | null;

  constructor(url: string, token: string | null) {
    this.url = url.replace(/\/$/, '');
    this.token = token;
  }

  available(): boolean {
    // Never expose the inference route without a private shared secret.
    return !!this.url && !!this.token;
  }

  unavailableReason(): string | null {
    return this.available() ? null : 'The worker URL and shared token must both be configured.';
  }

  private headers(): Record<string, string> {
    return { authorization: `Bearer ${this.token ?? ''}` };
  }

  async healthCheck() {
    try {
      const response = await fetch(`${this.url}/health`, {
        headers: this.headers(),
        signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) return { ok: false, detail: `Worker responded ${response.status}.` };
      const data = (await response.json()) as { status?: string; model?: string };
      return { ok: data.status === 'ok', detail: data.model ?? data.status ?? 'worker online' };
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : 'worker unreachable' };
    }
  }

  async run(request: TryonRequest): Promise<{ buffer: Buffer; mime: string }> {
    const form = new FormData();
    form.append('person', new Blob([new Uint8Array(request.source)], { type: request.sourceMime }), 'person.jpg');
    form.append('garment', new Blob([new Uint8Array(request.garment)], { type: request.garmentMime }), 'garment.jpg');
    form.append('job_id', request.jobId);
    form.append('product', request.productTitle);
    if (request.size) form.append('size', request.size);
    if (request.colour) form.append('colour', request.colour);

    const response = await fetch(`${this.url}/v1/tryon`, {
      method: 'POST',
      headers: this.headers(),
      body: form,
      signal: AbortSignal.timeout(WORKER_TIMEOUT_MS)
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Worker failed (${response.status}): ${text.slice(0, 300)}`);
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.startsWith('image/')) {
      return { buffer: Buffer.from(await response.arrayBuffer()), mime: contentType.split(';')[0]! };
    }
    const payload = (await response.json()) as { image_base64?: string; mime?: string; error?: string };
    if (payload.error) throw new Error(payload.error);
    if (!payload.image_base64) throw new Error('Worker returned no image.');
    return {
      buffer: Buffer.from(payload.image_base64, 'base64'),
      mime: payload.mime ?? 'image/jpeg'
    };
  }
}

let cached: TryonProvider | null = null;

export function tryonProvider(): TryonProvider {
  if (cached) return cached;
  const { TRYON_PROVIDER, TRYON_WORKER_URL, TRYON_WORKER_TOKEN } = process.env;
  if (TRYON_PROVIDER === 'http' && TRYON_WORKER_URL && TRYON_WORKER_TOKEN) {
    cached = new HttpWorkerProvider(TRYON_WORKER_URL, TRYON_WORKER_TOKEN);
  } else {
    cached = new UnavailableProvider(
      TRYON_PROVIDER === 'http'
        ? 'The private worker URL and shared token are both required before inference can be enabled.'
        : 'The atelier GPU worker is not connected to this environment yet. Try-on results cannot be produced until it is.'
    );
  }
  return cached;
}

export function resetProviderForTests(): void {
  cached = null;
}
