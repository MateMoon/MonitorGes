const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)

// HTML Service RPC responses can arrive without null-valued properties. Restore
// only the nullable activity fields, before the existing strict validation.
// Never invent identities, dates, states, or management sequence numbers.
export function restoreSupervisionActivityNulls(value: unknown): unknown {
  if (!isObject(value) || !Array.isArray(value.eventos)) return value
  return { ...value, eventos: value.eventos.map(event => {
    if (!isObject(event)) return event
    const restored = { ...event }
    for (const field of ['tipoActuacion', 'comentario', 'estadoAnterior', 'estadoNuevo', 'respaldo']) {
      if (restored[field] === undefined) restored[field] = null
    }
    if (event.tipo === 'REVISION_IMPORTACION') {
      if (restored.secuencia === undefined) restored.secuencia = null
      if (isObject(event.revisionImportacion) && isObject(event.revisionImportacion.origen)) {
        const origen = { ...event.revisionImportacion.origen }
        for (const field of ['archivo', 'hoja', 'numeroFila']) if (origen[field] === undefined) origen[field] = null
        restored.revisionImportacion = { ...event.revisionImportacion, origen }
      }
    }
    return restored
  }) }
}
