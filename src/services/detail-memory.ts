import type { GarantiaSeguimiento } from '../types'
import { sessionGeneration, santiagoDay, DATA_TTL, DATA_INVALIDATED } from './session-data'
const entries = new Map<string, { generation: number; day: string; at: number; data: GarantiaSeguimiento }>()
export function rememberDetail(data: GarantiaSeguimiento) {
  if (entries.size >= 20) entries.delete(entries.keys().next().value!)
  entries.set(String(data.id), { generation: sessionGeneration(), day: santiagoDay(), at: Date.now(), data })
}
export function recalledDetail(id: string | number) {
  const item = entries.get(String(id))
  return item && item.generation === sessionGeneration() && item.day === santiagoDay() && Date.now() - item.at < DATA_TTL ? item.data : undefined
}
window.addEventListener(DATA_INVALIDATED, () => entries.clear())
window.addEventListener('ges:session-cleared', () => entries.clear())
