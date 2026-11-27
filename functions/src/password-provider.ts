export type PasswordProviderConfig = { demo: boolean; emulatorHost?: string; webApiKey?: string };
export class PasswordProviderError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message); this.code = code; this.status = status;
  }
}
const unavailable = () => new PasswordProviderError('AUTHENTICATION_UNAVAILABLE', 'No fue posible verificar el acceso. Reintenta en unos momentos.', 503);
const configuration = () => new PasswordProviderError('AUTH_NOT_CONFIGURED', 'El servicio de acceso requiere configuración. Contacta al administrador.', 503);

/** Both aliases use Firebase's email/password provider. The caller verifies
 * the returned ID token and its UID before creating any application session.
 * request is injectable so real-project contracts can be tested offline. */
export async function signInPassword(email: string, password: string, config: PasswordProviderConfig, request: typeof fetch = fetch): Promise<string> {
  if (config.demo && !/^(127\.0\.0\.1|localhost):\d+$/.test(config.emulatorHost || '')) throw configuration();
  if (!config.demo && (!config.webApiKey?.trim() || config.webApiKey.startsWith('CONFIGURAR_'))) throw configuration();
  const url = config.demo
    ? `http://${config.emulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`
    : `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(config.webApiKey!.trim())}`;
  let response: Response;
  try { response = await request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }), signal: AbortSignal.timeout(15000) }); }
  catch { throw unavailable(); }
  const data = await response.json().catch(() => null) as { idToken?: unknown; error?: { message?: unknown } } | null;
  if (response.status === 429) throw new PasswordProviderError('RATE_LIMITED', 'Espera antes de volver a intentar.', 429);
  if (response.status >= 500) throw unavailable();
  const providerCode = typeof data?.error?.message === 'string' ? data.error.message.split(' : ')[0] : '';
  if (response.status === 403 || ['OPERATION_NOT_ALLOWED', 'CONFIGURATION_NOT_FOUND', 'PROJECT_NOT_FOUND', 'API_KEY_INVALID', 'INVALID_API_KEY'].includes(providerCode)) throw configuration();
  if (!response.ok) throw new PasswordProviderError('INVALID_CREDENTIALS', 'Credenciales incorrectas.', 401);
  if (typeof data?.idToken !== 'string' || !data.idToken) throw unavailable();
  return data.idToken;
}
