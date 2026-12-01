import { DATA_INVALIDATED, SESSION_REJECTED, SESSION_RECHECK, isMutation, notify, sessionGeneration } from './session-data';
export const API_BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message: string, public details: { path?: (string | number)[]; message?: string }[] = [], public code?: string) { super(message); }
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const mutation = isMutation(path, init?.method);
  const generation = sessionGeneration();
  try {
  const response = import.meta.env.VITE_RUNTIME === 'apps-script'
    ? await (await import('./spark-transport')).sparkRequest(path, init)
    : await fetch(`${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`, {
    ...init,
    credentials: 'include',
    headers: { Accept: 'application/json', ...init?.headers },
  });
  if (generation !== sessionGeneration()) throw new DOMException('La sesión cambió.', 'AbortError');
  if (!response.ok) {
    if (response.status === 401) notify(SESSION_REJECTED);
    if (response.status === 403) notify(SESSION_RECHECK);
    const body = await response.json().catch(() => null) as { error?: { message?: string; code?: string; details?: { path?: (string | number)[]; message?: string }[] } } | null;
    throw new ApiError(body?.error?.message ?? `Error HTTP ${response.status}`, Array.isArray(body?.error?.details) ? body.error.details : [], body?.error?.code);
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json() as T;
  if (generation !== sessionGeneration()) throw new DOMException('La sesión cambió.', 'AbortError');
  return data;
  } finally {
    // Also discard after a failed/partially completed import or uncertain write.
    if (mutation) notify(DATA_INVALIDATED);
  }
}
