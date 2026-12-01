// Only process memory. No browser storage, response bodies or clinical logs.
export const DATA_INVALIDATED = 'ges:data-invalidated'
export const SESSION_REJECTED = 'ges:session-rejected'
export const SESSION_RECHECK = 'ges:session-recheck'
export const DATA_TTL = 5 * 60_000
export const AUTH_TTL = 2 * 60_000
let generation = 0
export const sessionGeneration = () => generation
export const advanceSession = () => { generation++; notify('ges:session-cleared') }
export const santiagoDay = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
export const isMutation = (path: string, method = 'GET') => !['GET', 'HEAD'].includes(method.toUpperCase()) && !/^\/api\/auth\//.test(path) && !['/api/garantias/buscar', '/api/importaciones/validar', '/api/importaciones/comparar'].includes(path)
export function notify(name: string) { window.dispatchEvent(new Event(name)) }
