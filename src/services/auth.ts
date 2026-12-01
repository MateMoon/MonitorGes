import { apiRequest } from './api';

export type AuthUser = { id: string; username: string; nombre: string; email: string; rol: 'ADMIN' | 'COORDINADOR_SOME' | 'PROFESIONAL' | 'LECTOR'; puedeCargarNominas: boolean; cacheScope?: string; expiresAt?: string };
type AuthResponse = { data: { user: AuthUser; expiresAt: string } };

export async function login(identifier: string, password: string) {
  const result = await apiRequest<AuthResponse>('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: identifier.trim(), password }) });
  return { ...result.data.user, expiresAt: result.data.expiresAt };
}

export async function getCurrentUser() {
  const result = await apiRequest<AuthResponse>('/api/auth/me');
  return { ...result.data.user, expiresAt: result.data.expiresAt };
}

export async function logout() {
  await apiRequest<void>('/api/auth/logout', { method: 'POST' });
}
