# Inicio de transacciones: segunda ronda sobre v11

El adaptador inicia cada transacción con lecturas mediante `newTransaction` en
el primer `batchGet` o `runQuery`. Exige el identificador en el primer elemento
de respuesta y lo reutiliza para todas las lecturas y el commit. Las transacciones
sin lecturas conservan `beginTransaction`. Se mantienen los reintentos completos
y la limpieza tras errores; las de solo lectura exitosas no envían rollback.

`transaction-http-results.json` registra tres muestras por RPC con el mismo
fixture ficticio en emuladores aislados. Cuenta solicitudes HTTP a Authentication
y Firestore, no lecturas facturables ni tiempos de Google. No hay reintentos en
estas muestras. Los casos con conflictos pueden necesitar solicitudes adicionales.

Se conserva el historial completo del detalle: su total y la evidencia vigente de
cumplimiento dependen de todos los eventos. Paginarlo sin cambiar esos resultados
requiere un contrato adicional y no reduce las solicitudes de esta ronda.

## Comprobaciones

- `node --test spark/test/transaction-start.test.mjs spark/test/read-many.test.mjs`
- `spark/test/transaction-flow.mjs`, exclusivamente dentro de Auth/Firestore
  Emulator (ver las comprobaciones de aislamiento en `spark/test/harness.mjs`).
- Compilación mediante `node spark/scripts/build.mjs`; Services permanece idéntico
  a v11. Solo se publica Firestore.gs, sin actualizar Hosting ni los otros archivos.

## Recuperación

Antes de publicar se guardaron, fuera de Git, el contenido público y privado de
Apps Script v11 y los archivos de Hosting con sus hashes en
`spark/.state/transaction-release/`. No se necesitan credenciales en este documento.

Comprobar el despliegue:

```sh
node spark/scripts/publish-transactions.mjs check
```

Si se requiere restaurar v11, usando la cuenta dedicada y el respaldo privado:

```sh
node spark/scripts/publish-transactions.mjs rollback --authorized-transaction-publication
node spark/scripts/publish-transactions.mjs check
```

La reversión actualiza el despliegue existente a la versión numerada 11 y restaura
el editor privado. Hosting no se modifica en esta publicación ni en su reversión.
No se revierten datos ni se cambian reglas, índices, OAuth, propiedades o informes.
