export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const viteEnv = (import.meta as unknown as { env?: Record<string, string | boolean | undefined> }).env;
const rawUrl = typeof viteEnv?.VITE_API_URL === 'string' ? viteEnv.VITE_API_URL.trim() : '';
const normalizedUrl =
  rawUrl && !rawUrl.includes('localhost') && rawUrl.startsWith('http://')
    ? rawUrl.replace(/^http:\/\//, 'https://')
    : rawUrl;
const API_BASE = normalizedUrl
  ? `${normalizedUrl.replace(/\/$/, '')}/api`
  : viteEnv?.PROD
  ? 'https://briefready-1-qfpi.onrender.com/api'
  : '/api';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('briefready_token_fallback');
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeoutMs = path.startsWith('/analyses') ? 210_000 : 95_000;
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  const url = `${API_BASE}${path}`;
  const method = options.method || 'GET';

  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      signal: options.signal ?? controller.signal,
      credentials: 'include',
      headers,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      console.error(`[API Timeout] ${method} ${url}`);
      throw new ApiError('Request timed out. Please try again.', 504, 'REQUEST_TIMEOUT');
    }
    console.error(`[API Network Error] ${method} ${url}`, err);
    throw new ApiError(
      'Unable to connect to the BriefReady API server. Please ensure the backend is running.',
      0,
      'NETWORK_ERROR'
    );
  } finally {
    window.clearTimeout(timeoutId);
  }

  const json = await res.json().catch(() => null);

  if (!res.ok || !json?.success) {
    const message = json?.error?.message || `Request failed with status ${res.status}`;
    const code = json?.error?.code || 'API_ERROR';
    console.error(`[API Error] ${method} ${url} -> ${res.status} (${code}): ${message}`);
    throw new ApiError(message, res.status, code);
  }

  return json.data as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path, { method: 'GET' }),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  postForm: <T>(path: string, formData: FormData) =>
    request<T>(path, {
      method: 'POST',
      body: formData,
    }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};
