const API_PREFIX = '/api';
const TOKEN_KEY = 'hazereno_teacher_token';

function telegramInitData(): string {
  return window.Telegram?.WebApp?.initData || '';
}

function authToken(): string { return localStorage.getItem(TOKEN_KEY) || ''; }
function saveAuthToken(token: string): void { localStorage.setItem(TOKEN_KEY, token); }
function clearAuthToken(): void { localStorage.removeItem(TOKEN_KEY); }

function humanError(payload: any, fallback: string): string {
  if (!payload) return fallback;
  if (typeof payload.detail === 'string') return payload.detail;
  if (payload.detail && typeof payload.detail.message === 'string') return payload.detail.message;
  if (Array.isArray(payload.detail)) return payload.detail.map((x: any) => x.msg || '').filter(Boolean).join(' — ') || fallback;
  if (typeof payload.message === 'string') return payload.message;
  return fallback;
}

async function api<T = any>(path: string, options: { method?: string; body?: any; headers?: Record<string, string>; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = { ...(options.headers || {}) };
  const token = authToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  else if (telegramInitData()) headers.Authorization = `tma ${telegramInitData()}`;
  else if (path === '/teacher/login') { /* public endpoint */ }
  let body: any = options.body;
  if (body !== undefined && !(body instanceof FormData) && typeof body !== 'string') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const response = await fetch(`${API_PREFIX}${path}`, { method: options.method || 'GET', headers, body, signal: options.signal, credentials: 'same-origin' });
  if (response.status === 204) return undefined as T;
  const type = response.headers.get('content-type') || '';
  const payload = type.includes('application/json') ? await response.json().catch(() => null) : await response.text().catch(() => '');
  if (!response.ok) {
    if (response.status === 401 && token && path !== '/teacher/login') clearAuthToken();
    const fallback = typeof payload === 'string' ? payload : `درخواست ناموفق بود (${response.status})`;
    throw new Error(humanError(payload, fallback));
  }
  return payload as T;
}

async function downloadFile(path: string, filename: string): Promise<void> {
  const headers: Record<string, string> = {};
  const token = authToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  else if (telegramInitData()) headers.Authorization = `tma ${telegramInitData()}`;
  const response = await fetch(`${API_PREFIX}${path}`, { headers });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(humanError(payload, 'دریافت فایل ناموفق بود.'));
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

function fileUpload(path: string, file: File, field = 'file'): Promise<any> {
  const form = new FormData(); form.append(field, file);
  return api(path, { method: 'POST', body: form });
}
