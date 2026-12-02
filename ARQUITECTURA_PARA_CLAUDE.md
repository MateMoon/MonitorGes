# Arquitectura de MonGES para revisión externa

Fecha: 2 de diciembre de 2026. Revisión local de referencia: `d2a26e2`.

## Alcance y convenciones de evidencia

- **HECHO:** comprobado leyendo código, configuración versionada o artefactos locales identificados. No equivale a una comprobación remota actual.
- **MEDICIÓN HISTÓRICA:** resultado conservado de una ejecución anterior; se indica versión y entorno. No se ejecutaron pruebas nuevas para este documento.
- **INFERENCIA:** cálculo estático o riesgo deducido del código, con sus condiciones. No es una medición.
- **NO VERIFICADO:** requiere evidencia que no se obtuvo. **NO MEDIDO:** no se encontró una medición identificable para esa versión/recorrido.
- Tarea de lectura local; la única escritura autorizada es este documento. No se iniciaron servicios, pruebas, builds, consultas remotas, envíos ni despliegues.
- Se omiten identidades personales, credenciales y contenido clínico. `[REDACTADO]` sustituye referencias personales. Los campos del modelo se describen por nombre y tipo, sin ejemplos de pacientes.
- En archivos declarativos se cita el bloque o símbolo, aunque no exista una función. En tablas, la cita de cada fila identifica la implementación.

## 1. Resumen y topología

**HECHOS LOCALES.** MonGES tiene un frontend React y servicios TypeScript compartidos entre un adaptador Node y una compilación para Apps Script. La arquitectura publicada prevista usa Spark, HTML Service y REST; no usa Firebase SDK clínico directo. Fuentes: `spark/scripts/build.mjs: synchronous`; `spark/src/entry.ts: dispatch`; `src/services/api.ts: apiRequest`.

La versión **15** consta en `spark/.state/google-deployment.json: versionNumber` y `spark/.state/clinical-scope-release/published.json: version`; este último asocia la publicación al commit `0b2699c`. El commit actual `d2a26e2` simplifica la portada. `spark/.state/entry-release/verified.json: appVersion` conserva evidencia local de esa actualización de Hosting sin cambiar v15. Estado remoto vigente: **NO VERIFICADO** en esta revisión.

| Componente | Ubicación y función | Evidencia |
|---|---|---|
| Portada y privacidad públicas | Hosting; botón «Abrir Monitor GES», enlace `/privacidad`; no SPA clínica en la raíz | `spark/hosting/index.template.html: nav`; `spark/firebase.json: hosting.rewrites` |
| JavaScript/CSS de React | Hosting, `/app/assets/`; archivos con hash y caché inmutable | `spark/scripts/build-client.mjs: rama --split`; `spark/firebase.json: hosting.headers` |
| Documento de la aplicación | Apps Script HTML Service, `/exec`; `Index` carga los recursos anteriores | `spark/src/Runtime.gs: doGet` |
| API lógica | Una fachada RPC Apps Script enruta `/api/...` | `spark/src/Runtime.gs: gesRequest`; `spark/src/entry.ts: dispatch` |
| Persistencia | Firestore REST, base `(default)`; OAuth de la cuenta ejecutora | `spark/src/Firestore.gs: gesFirestore_, gesHttp_` |
| Credenciales | Firebase Authentication, proveedor correo/contraseña, invocado desde servidor | `spark/src/Auth.gs: gesAuth_, signIn, verifyIdToken` |
| Informes | Apps Script, MailApp; controles persistentes y herramientas privadas | `spark/src/Automation.gs: gesWeekly_, enviarPruebaFicticia_` |
| Programación | Activador instalable semanal y prueba temporal; su existencia actual no se deduce del código | `spark/src/Automation.gs: instalarActivadores_, gesInstallWeeklyProbe_` |

La región Firestore indicada en la documentación es `southamerica-west1`; el adaptador REST no elige región, sino proyecto/base. El manifiesto fija la zona civil `America/Santiago`. La región física de ejecución Apps Script y la región real actual de la base son **NO VERIFICADO** aquí. `functions/src/index.ts: api` sí declara esa región, pero es la alternativa Functions, no evidencia de Functions desplegadas.

```mermaid
flowchart TD
  A[Navegador: portada Hosting] --> B[Botón a Apps Script /exec]
  B --> C[doGet: HTML Service e Index]
  C --> D[React y CSS desde Hosting]
  D --> E[App: restaurar sesión]
  E -->|Sin sesión| F[Formulario Login]
  F --> G[apiRequest → sparkRequest → google.script.run.gesRequest]
  G --> H[dispatch: mantenimiento y límites]
  H --> I[installAuth: vínculo, perfil, Authentication y sesión]
  I --> J[React monta Dashboard]
  J --> K[RPC /api/dashboard: requireActor y snapshot]
  K --> L[Firestore: estadísticas, urgentes y pacientes]
  L --> M[Revalidar perfil y devolver vista autorizada]
```

Flujo leído en `src/App.tsx: App`; `src/pages/pages1.tsx: Login, Dashboard`; `src/services/spark-transport.ts: sparkRequest, rpc`; `functions/src/auth.ts: installAuth`; `functions/src/supervision.ts: dashboard, snapshot`.

## 2. Estructura del repositorio

Árbol **selectivo**, hasta tres niveles; no enumera dependencias, secretos ni cada prueba. Fuentes: archivos citados en el árbol y sus imports, `package.json: scripts`, `spark/scripts/build.mjs: synchronous`.

```text
/
├─ src/                         Frontend React común a los entornos.
│  ├─ main.tsx                  Montaje React.StrictMode y CSS.
│  ├─ App.tsx                   Sesión, menú, navegación y pantallas retenidas.
│  ├─ permissions.ts            Capacidades y alcance visual por rol.
│  ├─ pages/                    Login/Dashboard, Garantías, SOME, Calidad y usuarios.
│  ├─ components/               UI; CachedScreen y subcarpeta calidad/ con modal/historial.
│  ├─ services/                 API, RPC Spark, sesión, contratos y caché de detalle.
│  └─ index.css                 Tailwind v4, tema y fuentes externas.
├─ spark/                       Implementación publicada Spark + Apps Script.
│  ├─ src/                      Runtime.gs, Auth.gs, Firestore.gs, Automation.gs, entry.ts.
│  ├─ editor/                   Lanzadores privilegiados exclusivos del editor privado.
│  ├─ scripts/                  Build, publicación, auditoría, respaldo y reversión.
│  ├─ test/                     Adaptador, integración con emuladores, Chrome y correo simulado.
│  ├─ hosting/                  Portada, privacidad, 404 y CSS públicos.
│  ├─ performance/              Mediciones e informes históricos versionados.
│  ├─ pilot/                    Reglas de experimento SDK; fuera del despliegue normal.
│  ├─ generated/                Artefactos locales; no son la fuente TypeScript.
│  ├─ .state/                   Estado privado, evidencias y copias; excluido de Git.
│  ├─ appsscript.json           Manifiesto V8, scopes y web app.
│  └─ firebase.json             Configuración correcta para publicar Spark.
├─ functions/                   Servicios compartidos y alternativa Cloud Functions.
│  ├─ src/                      auth, clinical, imports, quality, supervision, reports, etc.
│  ├─ scripts/                  Build y preparación de la alternativa Functions.
│  └─ test/                     Contratos e integración Auth/Firestore/HTTP.
├─ local/                       npm run dev: adaptador HTTP y emuladores aislados.
│  ├─ src/server.ts             Fastify compartido, bootstrap ficticio y simulación de informes.
│  ├─ dev.mjs                   Orquestación, exportación y restauración de emuladores.
│  └─ environment.mjs           Sanea entorno e impide heredar credenciales reales.
├─ backend/                     Backend PostgreSQL conservado y lógica de dominio reutilizada.
│  ├─ src/modules/              Validación, retención, gestión y formateo importados por Firebase.
│  ├─ prisma/                   Esquema/migraciones PostgreSQL; no los usa el runtime Spark.
│  ├─ test/                     Pruebas de dominio, PostgreSQL y UI React compartida.
│  └─ scripts/                  Herramientas PostgreSQL/correo: no confundir con Spark.
├─ prototypes/                  Experimentos anteriores; algunos workers son usados por tests.
├─ firestore.rules              Denegación total al cliente.
├─ firestore.indexes.json        Índices actuales de referencia para Spark y Functions.
├─ firebase.json                Alternativa Functions: NO usar para publicar Spark.
├─ vite.config.ts               Vite, proxy local y plugins del scaffold Figma.
└─ package.json                 Scripts de desarrollo, build y pruebas.
```

Diez archivos de texto **versionados** más largos, contados por líneas con `splitlines()`; se incluyen lockfiles deliberadamente:

| Archivo / bloque | Líneas |
|---|---:|
| `functions/package-lock.json: packages` | 14.720 |
| `backend/package-lock.json: packages` | 5.141 |
| `package-lock.json: packages` | 5.021 |
| `firestore.indexes.json: indexes, fieldOverrides` | 989 |
| `ANALISIS_FUNCIONAL_PROYECTO_ORIGINAL.md: documento histórico` | 643 |
| `backend/prisma/schema.prisma: modelos` | 554 |
| `src/pages/GestionUsuarios.tsx: GestionUsuarios` | 553 |
| `backend/test/user-management-ui.test.ts: pruebas de UI` | 513 |
| `backend/test/supervision-ui.test.ts: pruebas de UI` | 504 |
| `spark/DIAGNOSTICO_RENDIMIENTO_PARA_CLAUDE.md: diagnóstico v10` | 476 |

Excluyendo documentación, configuración y pruebas, destacan además `src/components/UserEditor.tsx: UserEditor` (444), `src/pages/pages2.tsx: Importar, Historial, Configuracion` (408) y `src/pages/GuaranteesPage.tsx: Garantias, Detalle` (252). No se contaron `node_modules` ni generados.

## 3. Frontend

**HECHOS.** React 19, TypeScript, Vite 8, Tailwind v4, Lucide y ExcelJS declarados en `package.json: dependencies, devDependencies`. Estado por hooks; no se encontró Redux, React Router ni una biblioteca de query-cache en las dependencias. `src/App.tsx: App, nav` enruta por estado `Page`, sin ruta URL por pantalla. Login y Dashboard son imports estáticos; otras pantallas usan `lazy`; `preloadPage` precarga código al enfocar/pasar el puntero, no datos.

`src/services/api.ts: apiRequest` elige `sparkRequest` para Apps Script y `fetch` HTTP con cookies para local. `src/services/spark-transport.ts: rpc` llama `google.script.run.withSuccessHandler(...).withFailureHandler(...).gesRequest(JSON.stringify(request))`. Las rutas `/api` son campos del RPC, no un proxy Hosting de producción. Abort descarta la respuesta cliente; no cancela una transacción ya iniciada en Google.

### Caché y puerta de sesión

| Dato / mecanismo | Ubicación, vigencia y límites | Fuente |
|---|---|---|
| Dashboard, Garantías, SOME y Calidad | Componentes montados y ocultos conservan resultados/filtros/página; vigencia de 5 min comprobada al reactivarlos | `src/components/CachedScreen.tsx: CachedScreen` |
| Revisión de paneles ocultos | `useScreenRevision(enabled)` difiere el refresco hasta que el panel se activa | `src/components/CachedScreen.tsx: useScreenRevision`; `src/pages/SupervisionSome.tsx: AdminSupervision` |
| Scroll | `scrollY` en una referencia por pantalla, restaurado con animation frame | `src/components/CachedScreen.tsx: CachedScreen` |
| Detalle | Map en memoria, máximo 20 entradas, generación/día/5 min; solo vista inicial mientras llega detalle fresco | `src/services/detail-memory.ts: rememberDetail, recalledDetail`; `src/pages/GuaranteesPage.tsx: Detalle` |
| Token propio de sesión | Memoria y `sessionStorage`; no es un Firebase ID token; secreto portador accesible al JavaScript de esa pestaña | `src/services/spark-transport.ts: readSession, storeSession` |
| Reanudación Excel | `localStorage`: huella calculada de usuario+celdas y UUID de solicitud; no guarda celdas | `src/services/spark-transport.ts: checkpoint` |
| Archivo Excel seleccionado | WeakMap de promesas por objeto File, solo memoria | `src/services/spark-transport.ts: cells, readCells` |

No se encontró persistencia de resultados clínicos en storage/IndexedDB en esos mecanismos. La caché no conserva todas las combinaciones de filtros ni deduplica genéricamente RPC en curso. El reloj de `CachedScreen` empieza al montar/refrescar, no al completar una consulta. Fuentes: `CachedScreen`; `src/services/session-data.ts: DATA_TTL, isMutation`.

Las escrituras reales o inciertas invalidan en `apiRequest: finally`; se excluyen login/logout, búsqueda y validación/comparación Excel. Pantallas inactivas quedan dirty; se refrescan al volver. Cambio de usuario/`cacheScope` reconstruye el árbol; `advanceSession` descarta respuestas de otra generación. El cambio de día Santiago dispara invalidación. Fuentes: `src/App.tsx: updateUser`; `src/services/api.ts: apiRequest`; `src/services/use-session-gate.ts: tick`.

Antes de restaurar autorización, `App` no renderiza pantallas protegidas. Revalidación por foco/visibilidad y cada 2 min; foco redundante no oculta una sesión aún vigente. Expiración, recheck forzado o fallo tras vencer esa vigencia bloquean los datos; 401 elimina usuario y 403 fuerza revalidación. Revocación visual no es instantánea entre navegadores. Fuentes: `src/App.tsx: App`; `src/services/use-session-gate.ts: verify, rejected, tick`.

### Tamaños de artefactos locales existentes

No se recompiló. Bytes sin comprimir y gzip calculado en memoria; no son bytes medidos por red. `spark/scripts/build-client.mjs: rama --split` produce estos chunks en `spark/generated/split/hosting/app/assets/`; igualdad actual con remoto: **NO VERIFICADO**.

| Recurso | Bytes | Gzip |
|---|---:|---:|
| Principal `index-CuVcNcyy.js` | 259.168 | 80.705 |
| CSS `index-DjyjG0Hm.css` | 43.003 | 8.162 |
| Transporte `spark-transport-GbgLIR8w.js` | 5.737 | 2.659 |
| ExcelJS, carga diferida | 929.569 | 255.333 |
| Garantías | 25.694 | 7.233 |
| SOME | 35.714 | 9.634 |
| Calidad | 22.318 | 6.530 |
| Importación/configuración/historial (`pages2`) | 55.872 | 15.523 |

`src/index.css: @import` añade Google Fonts con `display=swap`. No se midió cuánto aporta a la apertura. El build alternativo sin `--split` integra todo en HTML; no debe confundirse su tamaño con el cliente dividido.

### Pantalla → backend → HTTP

RPC significa un viaje navegador→Apps Script; HTTP de la columna siguiente significa solicitudes servidor→Firestore/Auth. La base y fórmulas están en §4. **No son lecturas facturadas.**

| Pantalla / acción | Funciones backend / rutas | RPC al cargar | HTTP actuales por cálculo estático, sin reintentos |
|---|---|---:|---|
| Login | `functions/src/auth.ts: installAuth`, `/auth/login` | 1 | 13 |
| Restauración | `functions/src/auth.ts: requireActor`, `/auth/me` | 0 sin bearer; 1 con bearer | 0 o 6 |
| Dashboard | `functions/src/supervision.ts: snapshot, dashboard` | 1 | 18 si 1–20 categorías, urgentes no vacíos y ADMIN; variable con alcance |
| Garantías | `functions/src/clinical.ts: categoriesFor, listGuarantees` | 2: opciones y búsqueda | 8 + 26 para 7 planes, primera página, sin búsqueda personal |
| Detalle | `functions/src/clinical.ts: installClinical`, `/garantias/:id` | 1 incluso con vista inicial cacheada | 10; número de eventos cambia documentos, no consultas |
| SOME Resumen | `functions/src/supervision.ts: snapshot, summary` | 1 primera visita | `7 + 8 + Q`; Q consultas de prioridades; 21 cuando Q=6 |
| SOME Responsabilidades | `functions/src/supervision.ts: installSupervision, assignmentOptions` | 1 primera visita | 9 |
| SOME Gestiones y cambios | `functions/src/supervision.ts: activity` | 1 primera visita | Hasta 12 para ADMIN con ambos orígenes; alcance restringido variable |
| Calidad | `functions/src/quality.ts: installQuality, paged` | 2: pendientes e historial montado | ADMIN: 9 pendientes; hasta 12 historial en página 1 |
| Modal Calidad | `functions/src/quality.ts: review` | 1 | 14 pendiente; +1 si consulta resolución existente |
| Importar | `functions/src/imports.ts: installImports, importFile` | Validar, comparar y uno o más RPC de ejecución | Fórmula §7; no constante por fila |
| Usuarios | `functions/src/auth.ts: installAuth`; `functions/src/reports.ts: installNotifications` | Varias según edición/vistas | Variable; `/usuarios` aislado: 8 |

Los contadores de carga de cada pantalla se leen en `src/pages/pages1.tsx: Dashboard`, `src/pages/GuaranteesPage.tsx: Garantias, Detalle`, `src/pages/SupervisionSome.tsx: AdminSupervision`, `src/pages/CalidadDatos.tsx: CalidadDatos` y `src/pages/GestionUsuarios.tsx: GestionUsuarios`. Retorno caliente válido a las cuatro pantallas retenidas: cero RPC clínicos nuevos; puede coincidir un `/me` independiente.

Calidad es una sección independiente del menú. Su modal no preselecciona decisión y exige justificación: MISMA conserva la garantía; ACTUALIZAR se transmite como MISMA con actualizarDatos y conserva estado/gestiones/paciente; DISTINTA crea garantía sin eliminar las existentes. Revisión/versiones/huella e idempotencia se validan en servidor. Fuentes: `src/components/calidad/ReviewGuaranteeModal.tsx: ReviewGuaranteeModal, submit`; `functions/src/quality.ts: resolve`.

Actividad SOME combina gestiones y decisiones de importación. El transporte repone únicamente campos nullable que HTML Service puede omitir antes de la validación estricta; no inventa IDs, autores o fechas. `src/services/supervision-wire.ts: restoreSupervisionActivityNulls`; `src/services/spark-transport.ts: sparkRequest`; `functions/src/supervision.ts: activity`.

## 4. Backend Apps Script

### Puntos públicos reales y convención de costes

En el runtime publicable solo hay dos funciones globales sin `_` final. `spark/scripts/apps-script-project.mjs: assertPublishable` exige exactamente siete archivos y la allowlist `doGet`, `gesRequest`; `GesServices.bootstrap` es un export interno, no un RPC autorizado. Herramientas del editor no deben formar parte de una versión pública.

| Función pública | Parámetros / propósito | Autorización | Firestore / UrlFetchApp |
|---|---|---|---|
| `spark/src/Runtime.gs: doGet` | Sin parámetros usados; devuelve `Index` | Documento público | 0 lecturas, 0 escrituras, 0 fetch |
| `spark/src/Runtime.gs: gesRequest` | JSON: method, path, body, session, requestId, file | Dispatcher valida ruta y sesión/rol según operación | Variable: controles comunes más handler; tablas siguientes |

**INFERENCIA estática actual:** cada RPC protegido exitoso de lectura normal paga base **B=7 HTTP**: mantenimiento 1 batchGet; limitador 1 batchGet+1 commit; sesión/perfil 2 batchGet; Auth 1 lookup; relectura final del perfil 1 batchGet. Son 6 HTTP Firestore y 1 Auth. Escribe al menos el documento del limitador. Fuente: `spark/src/entry.ts: dispatch`; `functions/src/auth.ts: requireActor, assertClinicalActorCurrent`.

Para escritura, sin relectura final, **W=6 HTTP**. Login/logout/me tienen excepciones propias. El compilador inyecta una lectura de mantenimiento dentro de **cada** `actorIn`, además del perfil; no contar solo el TypeScript original. Fuente: `spark/scripts/build.mjs: synchronous`; `functions/src/auth.ts: actorIn`.

En los costes siguientes, `C`=planes de búsqueda, `T`=páginas recorridas, `Q`=consultas de prioridades, `H`=1 si hay pacientes que hidratar, `F`=1 si hay importaciones referenciadas. Lecturas documentales reales dependen de cardinalidades: un batchGet es 1 HTTP pero N documentos. **Lecturas facturadas: NO MEDIDO.** Escrituras son operaciones/documentos incluidos en commits; un mismo documento puede recibir varias operaciones.

### Rutas lógicas expuestas por gesRequest

Abreviaturas: A=ADMIN; Coo=COORDINADOR_SOME; P=PROFESIONAL; L=LECTOR. Alcance clínico se aplica además del rol. Cada fila cita su instalador/handler; los callbacks de rutas son anónimos.

| Ruta lógica | Entrada y propósito | Roles | HTTP y escrituras en camino exitoso |
|---|---|---|---|
| POST `/api/auth/login` | username/alias o correo, password; crear sesión | Cuenta activa válida | 11 FS +2 Auth; 7 operaciones escritas. `functions/src/auth.ts: installAuth, loginRate` |
| GET `/api/auth/me` | bearer; perfil seguro y expiración | A/Coo/P/L | 5 FS +1 Auth; 1 escritura del limitador. `functions/src/auth.ts: requireActor` |
| POST `/api/auth/logout` | bearer; borrar sesión | No exige actor válido | 4 FS si token presente; limitador+borrado. `functions/src/auth.ts: installAuth` |
| GET `/api/usuarios` | Sin entrada; lista/perfiles/resumen | A | B+1 consulta; escritura común. `functions/src/auth.ts: installAuth` |
| POST `/api/usuarios` | createSchema; alta Auth/perfil | A | Variable, dos proveedores/saga; Auth inicialmente deshabilitado. `functions/src/auth.ts: saveUser, installAuth` |
| PUT `/api/usuarios/:id` | updateSchema; rol, reglas, datos y estado | A | Variable; reserva, Auth, commit o recuperación. `functions/src/auth.ts: changeUser, recoverAuthChange` |
| PUT `/api/usuarios/:id/contrasena` | UUID/passwordSchema; cambiar credencial | A | W+4 FS de transacción+3 Auth normalmente; 1 cambio de época. `functions/src/auth.ts: installAuth` |
| GET `/api/garantias` o POST `/api/garantias/buscar` | filtros/fechas/orden/página; listado | A/Coo/P/L | B+3+C+T·(C+1)+H en caso sin búsqueda personal/cursor previo; escribe limitador y T cursores. `functions/src/clinical.ts: listGuarantees` |
| GET `/api/garantias/opciones-filtros` | Catálogos autorizados | A/Coo/P/L | B+1 consulta. `functions/src/clinical.ts: categoriesFor` |
| GET `/api/garantias/:id` | ID; datos e historial completo | A/Coo/P/L | B+3: garantía, eventos, pacientes. `functions/src/clinical.ts: installClinical, hydrate` |
| POST `/api/garantias/:id/gestion` | acción/comentario/revisionGestion | A/Coo/P | W+8 FS; 6 u 8 operaciones de dominio típicas. `functions/src/clinical.ts: manage` |
| POST `/api/garantias/:id/estado-gestion` | estado/respaldo/revisión | A/Coo/P | Mismo recorrido transaccional; alcance y transición obligatorios. `functions/src/clinical.ts: manage` |
| POST `/api/garantias/:id/reabrir` | motivo/revisión; reabrir cumplida | A/Coo/P | Mismo recorrido; el backend no restringe esta ruta únicamente a A. `functions/src/clinical.ts: manage` |
| POST `/api/importaciones/validar` | Archivo/matriz; validar sin importar | A/Coo/P | B; sin lecturas de candidatas; sí escribe limitador. `functions/src/imports.ts: installImports` |
| POST `/api/importaciones/comparar` | Archivo/matriz; comparación previa | A/Coo/P | B+U+Pexist; ver §7. `functions/src/imports.ts: candidates` |
| POST `/api/importaciones` | Archivo/matriz + requestId; procesar/reanudar | A/Coo/P | Fórmulas y operaciones §7. `functions/src/imports.ts: importFile` |
| GET `/api/importaciones` | page/limit; historial | A/Coo/P/L | Global B+T+1; restringido scan, total exacto. `functions/src/imports.ts: installImports` |
| GET `/api/dashboard` | Sin entrada; indicadores+urgentes | A/Coo/P/L | B+8+3·ceil(categorías/20) con H=1 y última importación directa. `functions/src/supervision.ts: dashboard, snapshot` |
| GET `/api/supervision/resumen` | Sin entrada; indicadores/cobertura/prioridades | A/Coo | B+8+Q con hidratación no vacía. `functions/src/supervision.ts: summary, snapshot` |
| GET `/api/supervision/responsabilidades` | Funcionarios/reglas/opciones | A/Coo | B+2; Coo solo lectura. `functions/src/supervision.ts: installSupervision` |
| PUT `/api/supervision/responsabilidades/:id` | reglas/revisión; asignar | A | W+4 FS; 2 escrituras de dominio; incrementa revisión/época. `functions/src/supervision.ts: installSupervision` |
| GET `/api/supervision/eventos` | Top30 combinado | A/Coo | Global B+2+getAll garantías+H+F; restringido scan adicional. `functions/src/supervision.ts: activity` |
| GET `/api/usuarios/opciones-asignacion` y `/tipos-garantia` | Catálogos de reglas | A | B+1 cada ruta. `functions/src/supervision.ts: assignmentOptions` |
| GET `/api/calidad-datos/pendientes` | page/limit; filas y total | A/Coo | A: B+T+1; Coo: scan. `functions/src/quality.ts: installQuality, paged` |
| GET `/api/calidad-datos/pendientes/:id` | UUID; comparación vigente | A/Coo | B+7 FS; +1 si existe resolución; commit de transacción sin escrituras de dominio. `functions/src/quality.ts: review` |
| POST `/api/calidad-datos/pendientes/:id/resolver` | versión/huella/solicitud/justificación/decisión | A/Coo | W+9 FS nuevo intento típico; 3 operaciones MISMA, más proyecciones si actualiza/crea. `functions/src/quality.ts: resolve` |
| GET `/api/calidad-datos/decisiones` | page/limit; historial enriquecido | A/Coo | A: B+T+1+getAll garantías+H+F; Coo scan/evidencias. `functions/src/quality.ts: installQuality` |
| GET/PUT `/api/notificaciones/configuracion-correo` | Consulta o emails validados | A | GET B+1; PUT W+3 FS y 1 set. `functions/src/reports.ts: installNotifications` |
| GET `/api/notificaciones/ultimos-resultados-individuales` | Último informe por usuario permitido | A/Coo/P | A: B+1+N consultas; otros B+1. `functions/src/reports.ts: installNotifications` |
| GET `/api/notificaciones/vista-previa-individual` | fecha opcional; elegibilidad/conteos | A/Coo/P | Variable por perfiles/categorías/páginas; no envía. `functions/src/reports.ts: reportRows, installNotifications` |

Las estimaciones excluyen reintentos, errores, restauración `/me` del cliente y consultas adicionales de búsqueda. La autorización denegada puede terminar antes. No confundir «sin escritura clínica» con «cero escrituras»: el limitador persiste incluso en lecturas. `spark/src/entry.ts: dispatch` no registra `/api/health`; esa ruta existe solo en `functions/src/app.ts: buildFirebaseApp`.

### Adaptador REST y servicios Google

- `spark/src/Firestore.gs: gesHttp_` hace `UrlFetchApp.fetch` síncrono, JSON, OAuth privilegiado cuando corresponde y `muteHttpExceptions`; recoge metadatos mínimos de duración/status, no cuerpos.
- `gesFirestore_: readMany` usa `fetchAll` explícito: hasta 4 solicitudes independientes por lote, conserva orden, deduplica planes idénticos dentro de esa llamada, valida cada respuesta y reintenta solo fallos transitorios hasta 3 intentos. N solicitudes del lote siguen siendo N HTTP, aunque exista una sola invocación fetchAll.
- Uso actual de `readMany`: conteos de `functions/src/clinical.ts: listGuarantees`, urgentes de `urgentGuarantees` y las dos consultas globales de `functions/src/supervision.ts: activity`. Resumen SOME y queries de filas del listado conservan bucles secuenciales en Spark.
- `gesFirestore_: reads, getAll` agrupa referencias en `batchGet` y reconstruye el orden de entrada. `Query.get` usa `runQuery`; `Query.count` usa `runAggregationQuery`. Máximo del adaptador: 5.000 documentos por respuesta de consulta.
- `gesFirestore_: selector, captureTransaction, runTransaction`: primera lectura con `newTransaction`; exige token en el primer elemento; siguientes lecturas y commit reutilizan token. Transacción solo de escrituras conserva `beginTransaction`.
- Solo lectura exitosa: sin commit/rollback. Fallos: intenta rollback si conoce ID. ABORTED/FAILED_PRECONDITION reejecutan callback completo hasta 5 veces, con espera/jitter y retryTransaction. Prohíbe lecturas después de escribir y callbacks Promise. `review` no solicita readOnly; no recibe esa optimización.
- `gesFirestore_: batch` acumula operaciones y usa **commit**, no batchWrite; rechaza más de 450 operaciones. No implementa toda la API Admin SDK.
- `spark/scripts/build.mjs: synchronous` elimina async/await y convierte Promise.all en evaluación secuencial. También modifica el bucle de importación, fecha civil, hashing y mantenimiento; revisar el generador es indispensable para entender producción.
- **CacheService:** no se encontró uso en `spark/src` ni `spark/editor`. `GES_PLATFORM` y `GesServices` son globales de inicialización, no una caché clínica compartida garantizada entre ejecuciones. `spark/src/Runtime.gs: gesInit_`.
- **LockService:** bootstrap y altas de activadores usan ScriptLock; las garantías se protegen con transacciones Firestore, no con ese lock. `Runtime.gs: crearPrimerAdministrador_`; `Automation.gs: instalarActivadores_, gesInstallWeeklyProbe_`.
- **PropertiesService:** configuración, llaves, autorizaciones de un uso y metadatos de activadores/prueba. No se leyeron sus valores remotos. `Runtime.gs: gesSettings_`; `Automation.gs: gesWeekly_`; `spark/editor/AutomatizacionSemanal.gs: verificarInformesSemanalesMonGes`.

Nombres de Script Properties encontrados en fuentes, sin valores:

```text
GES_PROJECT_ID, GES_WEB_API_KEY, GES_SESSION_KEY, GES_CONFIG_JSON,
GES_BOOTSTRAP_JSON, GES_EDITOR_BOOTSTRAP_STATE, GES_MAIL_MODE,
GES_AUTOMATION_ENABLED, GES_EMAIL_AUTHORIZED, GES_INCLUDE_IDENTIFIERS,
GES_TEST_MAIL_AUTHORIZED, GES_TEST_MAIL_JSON, GES_OAUTH_PRODUCTION_CONFIRMED,
GES_OAUTH_CONFIRMATION_SOURCE, GES_WEEKLY_SCOPE, GES_WEEKLY_PILOT_RECIPIENT,
GES_WEEKLY_OPERATIONAL_AUTHORIZED, GES_WEEKLY_MANUAL_AUTHORIZED,
GES_WEEKLY_INSTALL_AUTHORIZED, GES_WEEKLY_PROBE_AUTHORIZED,
GES_WEEKLY_AUTONOMOUS_TEST_AUTHORIZED, GES_WEEKLY_PROBE_JSON,
GES_WEEKLY_TRIGGER_JSON, GES_WEEKLY_TEST_RECEIPT_CONFIRMED
```

Variables/parametrización relevantes, solo nombres: `VITE_RUNTIME`, `VITE_API_URL`, `GES_API_TARGET`, `PORT`, `FIGMA_DEV_SERVER_HOST`, `FIGMA_PUBLIC_URL`, `GCLOUD_PROJECT`, `GOOGLE_CLOUD_PROJECT`, `APP_WEB_API_KEY`, `APP_ORIGINS`, `APP_SERVICE_ACCOUNT`, `REPORT_SERVICE_ACCOUNT`, `AUTO_EMAIL_ENABLED`, `AUTO_EMAIL_TIME`, `SMTP_CREDENTIALS`, `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`, `FIREBASE_EMULATOR_HUB`, `FUNCTIONS_EMULATOR`, `K_SERVICE`, `LOCAL_GES_DEV`, `LOCAL_CONTROL_TOKEN`, `JAVA_HOME`, `SPARK_SPLIT_TEST`. Fuentes: `vite.config.ts: defineConfig`; `functions/src/index.ts: parámetros`; `functions/src/environment.ts: assertEnvironment`; `local/environment.mjs: localEnvironment`; `spark/scripts/build-client.mjs: define`. No es un inventario del entorno privado del computador.

## 5. Modelo de datos Firestore

**HECHOS del esquema escrito/leído.** Fechas civiles son string ISO de día; instantes suelen ser string ISO con hora; expiraciones suelen ser number en milisegundos, no necesariamente Timestamp Firestore. `functions/src/clinical.ts: Patient, Guarantee, now, today`; `functions/src/auth.ts: User`.

| Colección / ID | Campos principales: tipos | Relación y sensibilidad | Fuente |
|---|---|---|---|
| `usuarios/{UUID}` | id/username/email/nombre:string; nombres/apellido:string\|null; rol:string; activo/puedeCargarNominas/recibirInformeAutomatico:boolean; reglasAsignacion:map[]; tiposGarantia:map[]; revision/authEpoch:number; createdAt:string; ultimoAccesoAt:string\|null; envioEnCurso:string\|null; authChangePending:boolean opcional | Identidad personal, permisos y configuración de recepción | `functions/src/auth.ts: User, saveUser` |
| `identidadesUsuario/{digest}` | usuarioId:string | Hash de alias o correo normalizado; enlace a usuarios; hash no anonimiza identidad | `functions/src/auth.ts: identityRef, saveUser` |
| `sesiones/{digest(token)}` | usuarioId:string; authEpoch/authTime/expiraAt:number; clinicalScopePolicy:string | Autorización; no se guarda bearer en claro | `functions/src/auth.ts: sessionRef, installAuth` |
| `pacientes/{digest(identidad normalizada)}` | id/rutNumero/dv/nombre:string; version:number; legacyId:string opcional | Identificadores directos; ID determinista no es anonimización | `functions/src/clinical.ts: patientKey, Patient, indexPatient` |
| `garantias/{UUID}` | id/pacienteId/problemaSalud/nombreGarantia/responsable/fechaInicio/fechaLimite/categoriaId/estadoGestion/createdAt/updatedAt:string; revisionGestion/version:number; gestionadaAt:string\|null; gestionadaPor:map\|null | FK lógica a paciente/categoría; datos de salud y gestor | `functions/src/clinical.ts: Guarantee, createGuarantee` |
| `categorias/{digest(triple literal)}` | id/problemaSalud/responsable/nombreGarantia:string | Catálogo con información sanitaria; utilizado para alcance | `functions/src/clinical.ts: categoryId, projectGuarantee` |
| `estadisticas/{digest(categoría,fecha,estado)}` | categoriaId/fechaLimite/estadoGestion:string; cantidad:number | Proyección agregada; no asumir que es pública | `functions/src/clinical.ts: projectGuarantee, statistics` |
| `busquedaPacientes/{pacienteId}`, `busquedaRut/{pacienteId}` | pacienteId/texto:string; tokens:string[] | Índices privados de nombre/identificador; sensibles aunque sean n-gramas | `functions/src/clinical.ts: searchTokens, indexPatient` |
| `eventos/{UUID}` | id/garantiaId/usuarioId/autorNombre/tipo/createdAt:string; secuencia:number; tipoActuacion/comentario/respaldo/estadoAnterior/estadoNuevo:string\|null | Historial de gestión; texto libre sensible; eventos legados pueden tener diferencias | `functions/src/clinical.ts: manage`; `functions/src/migration-plan.ts: planMigration` |
| `controlesPaciente/{pacienteId}` | version:number | Conflicto entre importaciones, gestiones y revisión de ese paciente | `functions/src/clinical.ts: patientSources, touchPatient` |
| `importaciones/{requestId o alias}` | id/nombreArchivo/fechaImportacion/usuarioId/huellaSolicitud/huellaArchivo/hoja/versionPolitica/estado:string; usuario:map; completada:boolean; contadores:number; estadoEjecucion/formatoHuellaArchivo:string; gruposTotales:number | Archivo/autor pueden identificar personas; metadatos de reanudación | `functions/src/imports.ts: importFile`; `spark/scripts/build.mjs: synchronous` |
| `solicitudesImportacion/{requestId}` | importacionId:string | Alias idempotente a importación | `functions/src/imports.ts: importFile` |
| `importaciones/{id}/grupos/{pacienteId}` | outcomes:map fila→string; versionPolitica:string | Marca transacción confirmada por paciente | `functions/src/imports.ts: importFile` |
| `importaciones/{id}/errores/{posición}` | numeroFila:number; codigo/mensaje:string; campo:string opcional | Sin copia de celdas; mensajes/nombre de archivo deben manejarse con cautela | `functions/src/imports.ts: importFile` |
| `filasImportacion/{stableId(importación,hoja,fila)}` | id/importacionId/hoja/estado/versionPolitica/huellaDatos/createdAt:string; numeroFila/version:number; datosValidados:map; motivos:string[]; evidenciasOriginales:map[]; pacienteOriginal:map\|null; garantiaResultadoId/resolucionId:string\|null | Copias clínicas de entrada y evidencia; máximamente sensible | `functions/src/imports.ts: RetainedRow, stableId` |
| `resolucionesImportacion/{solicitudId}` | id/filaId/decision/justificacion/garantiaResultadoId/createdAt/huellaSolicitud:string; actualizarDatos:boolean opcional; usuario/origen/antecedentesRevisados:map | Decisión, autor, evidencias y antes/después; referencias a fila/garantía/importación | `functions/src/quality.ts: resolve` |
| `controles/{catalogo,usuarios,eventos}` | version/administradores/ultimaSecuencia:number; authOperation:map\|null | Versiones para coherencia, reserva de cambio Auth y secuencia global | `functions/src/clinical.ts: projectGuarantee, manage`; `functions/src/auth.ts: changeUser` |
| `controlesRuntime/{recuperacion,informeSemanalPiloto}` | blocked:boolean; backupHash:string; verified:boolean; envioEnCurso:string\|null según documento | Bloqueo recuperación y reserva del destinatario técnico piloto | `Runtime.gs: gesAssertAvailable_`; `Automation.gs: gesWeekly_` |
| `limitesAcceso/{digest}` | intentos/hasta:number | Contadores por IP o par IP+identificador hasheados | `functions/src/auth.ts: loginRate` |
| `limitesSolicitud/{digest}` | count/expiraAt:number | Cuota RPC global Spark por minuto | `spark/src/entry.ts: dispatch` |
| `cursores/{digest(scope,criterios,version,día,página)}` | cursor:map value/fechaLimite/id; expiraAt:number | Identificadores/criterios de navegación; privados | `functions/src/clinical.ts: listGuarantees` |
| `configuracion/correo-global` | emails:string[]; updatedAt:string | Destinatarios; esta configuración no sustituye elegibilidad individual | `functions/src/reports.ts: installNotifications` |
| `informes/{digest(ámbito,semana,modo,usuario)}` | id/usuarioId/semana/fechaInforme/modo/alcance/estado/destinatario/huellaConfiguracion/tokenReserva/iniciadoAt/finalizadoAt/codigoResultado:string; intentos/cantidadGarantias:number; reintentable:boolean; htmlSimulado:string opcional | Datos de envío, destinatario y posible HTML sensible; diario alternativo usa otro digest | `Automation.gs: gesWeekly_`; `functions/src/reports.ts: runReports` |
| `informes/{id}/intentos/{número}` | numero:number; estado/iniciadoAt/finalizadoAt/codigoResultado:string; demás resultado:campos opcionales | Auditoría de intentos; no copiar tokens/cuerpos al diagnóstico | `Automation.gs: gesWeekly_` |
| `ejecucionesSemanales/{semana-modo-ámbito}` y `/ejecuciones/{UUID}` | id/semana/fechaInforme/modo/alcance/createdAt:string; ultimoResultado:map; estado/origen/iniciadoAt/finalizadoAt/codigoResultado:string; resultado:map | Auditoría del motor y cada invocación | `Automation.gs: gesWeekly_` |
| `pruebasCorreo/{requestId}` y `/intentos/{número}` | id/estado/destinatario/datos/createdAt/finalizadoAt/codigoResultado:string; cantidadGarantias/intentos:number; garantiaIds:string[] opcional | Evidencia de pruebas privadas | `Automation.gs: enviarPruebaFicticia_`; `spark/editor/EnvioPiloto.gs: enviarCorreoPilotoMonGes` |

Herramientas de migración pueden crear además `legadoPostgres/{modelo}/registros/{id}`, `mapeoIdentidadesPaciente/{idAnterior}`, `migraciones/{checksum o destino}`. Conservan historial excluyendo passwordHash/tokenHash y sesiones del origen. **Existencia y volumen reales NO VERIFICADO**. Fuentes: `functions/src/migration-plan.ts: models, planMigration`; `functions/src/migration-cli.ts: main`.

**Índices:** `firestore.indexes.json: indexes` contiene 46 compuestos: 41 para garantías, uno para eventos, filas, importaciones, resoluciones e informes respectivamente. Los de garantías combinan categoriaId, estadoGestion opcional, pacienteId opcional y orden fechaLimite/fechaInicio/nombreGarantia/responsable/createdAt en ambos sentidos; uno adicional termina en id. `fieldOverrides` desindexa datosValidados/evidenciasOriginales/pacienteOriginal, antecedentesRevisados/justificacion y texto de ambos índices de búsqueda. No elimina esos datos. Estado de construcción real: **NO VERIFICADO**. Consumidores: `clinical.ts: listGuarantees`; `quality.ts: paged`; `supervision.ts: activity`; `reports.ts: installNotifications`.

## 6. Autenticación y autorización

### Login y sesiones, paso a paso

1. `src/pages/pages1.tsx: Login.submit` envía alias o correo y contraseña a `src/services/auth.ts: login`; ambos identificadores son admitidos realmente por el backend.
2. `spark/src/entry.ts: dispatch` comprueba mantenimiento, estructura, ruta y limitador global; no acepta actor suministrado por el cliente.
3. `functions/src/auth.ts: loginRate` cuenta intentos antes de validar: hasta 30 por IP y 5 por IP+identificador en ventana de 15 min. En Spark todos comparten la IP lógica del dispatcher; no hay IP fiable del visitante.
4. `identityRef` hashea el identificador normalizado; se consulta vínculo y perfil. Si no existe perfil, se usa una identidad inválida técnica al llamar al proveedor, sin enumerar cuentas mediante el mensaje.
5. `spark/src/Auth.gs: gesAuth_.signIn` llama a Authentication `signInWithPassword`; la contraseña no se compara con hashes en Firestore.
6. `gesAuth_.verifyIdToken` decodifica claims para comprobar aud/iss/exp/auth_time y llama a Authentication `accounts:lookup` con idToken. La validación criptográfica se delega al proveedor; no basta con decodificar JWT. Comprueba sub, disabled y validSince. En Node se usa Admin SDK `auth.verifyIdToken(idToken,true)`: misma intención, implementación distinta.
7. `functions/src/auth.ts: installAuth` revalida actor dentro de transacción, crea sesión propia de 8 horas con hash del token, authEpoch/authTime/política; actualiza último acceso y reinicia límites. El token se genera mediante HMAC/aleatoriedad en `Runtime.gs: gesInit_`, no es el ID token de Firebase.
8. El dispatcher adapta Set-Cookie a un campo de respuesta RPC; `spark-transport.ts: storeSession` lo conserva en la pestaña. La cookie HttpOnly/Secure corresponde al adaptador HTTP, no protege el bearer guardado en sessionStorage en Apps Script.
9. Cada operación protegida ejecuta `requireActor`: sesión no expirada, usuario activo/rol/época, no cambio Auth pendiente, política vigente para coordinador y lookup Auth para revocación. No vuelve a verificar el ID token original en cada RPC: usa la sesión propia y el estado actual de Auth/perfil.
10. Escrituras ejecutan `actorIn` dentro de transacción. Lecturas clínicas exitosas ejecutan `assertClinicalActorCurrent` antes de devolver. Cambio de reglas/rol/estado incrementa authEpoch/revisión; contraseña también revoca refresh tokens. Logout borra documento de sesión.

Fragmento crítico actual, abreviado sin datos personales (`functions/src/auth.ts: requireActor`):

```ts
const record = (await sessionRef(token).get()).data();
if (!record || record.expiraAt <= Date.now()) fail('UNAUTHENTICATED', '...', 401);
const actor = (await userRef(record.usuarioId).get()).data() as User | undefined;
if (!actor?.activo || actor.id !== record.usuarioId || !roles.includes(actor.rol)
    || actor.authChangePending || actor.authEpoch !== record.authEpoch)
  fail('UNAUTHENTICATED', '...', 401);
if (actor.rol === 'COORDINADOR_SOME'
    && record.clinicalScopePolicy !== CLINICAL_SCOPE_POLICY)
  fail('UNAUTHENTICATED', '...', 401);
const account = await auth.getUser(actor.id);
if (account.disabled || account.tokensValidAfterTime
    && record.authTime < Date.parse(account.tokensValidAfterTime))
  fail('UNAUTHENTICATED', '...', 401);
```

### Roles y alcance

| Rol | Lectura clínica | Importar/gestionar | SOME/Calidad | Administración |
|---|---|---|---|---|
| ADMIN | Global | Sí | Global | Usuarios, reglas y configuración global de correo |
| COORDINADOR_SOME | Solo sus reglas válidas | Dentro del alcance; pacientes/candidatas transversales requieren ADMIN | Alcance clínico propio; funcionarios/reglas visibles administrativamente; sin edición de reglas | No usuarios ni autoasignación |
| PROFESIONAL | Global según política actual | Sí | No | No |
| LECTOR | Solo sus reglas válidas | No | No | No |

Fuentes: `functions/src/clinical-access.ts: canReadClinical, restrictedClinicalAccess`; `functions/src/auth.ts: allowed, actorIn`; `functions/src/quality.ts: supervisor, requireRowScope`; `functions/src/supervision.ts: supervisor, installSupervision`; `src/permissions.ts: hasGlobalAccess, canReviewDataQuality, canUploadNominations`.

Regla: problemaSalud/establecimiento/tipoGarantia; criterios no vacíos de una regla se combinan con AND; reglas entre sí con OR. Normalización compartida; no reglas, reglas inválidas o totalmente vacías nunca conceden global a Coo/L. Catálogos, estadísticas, búsquedas y detalles se filtran en servidor; no solo menú/UI. `backend/src/modules/garantias/assignment-rules.ts: readAssignmentRules, matchesAssignmentRules`.

Los historiales restringidos sin clave de alcance hacen scan servidor en páginas de 100; máximo 5.000 antecedentes, luego error 413 sin fingir total parcial. Calidad exige que entrada, evidencia y candidatas vigentes estén autorizadas; resolución idempotente revalida también el resultado. `functions/src/scoped-query.ts: scopedRows`; `functions/src/quality.ts: review, resolve`.

`functions/src/auth.ts: saveUser, changeUser` protege administradores activos contra desactivación/rebaja y mantiene al menos uno. Provisiona Auth inicialmente deshabilitado; una saga con `authChangePending` y reserva de control evita cuentas habilitadas con perfil inconsistente. No hay credenciales administrativas en el cliente.

Reglas actuales del **archivo local**, íntegras salvo comentario omitido (`firestore.rules: match /{document=**}`):

```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} { allow read, write: if false; }
  }
}
```

Se aplican al cliente; las peticiones privilegiadas REST usan OAuth/IAM del propietario y dependen de autorización del backend. Correspondencia con reglas desplegadas hoy: **NO VERIFICADO**. `spark/src/Firestore.gs: gesHttp_`; `spark/scripts/build.mjs: copia firestore.rules`.

Manifiesto local completo, sin credenciales (`spark/appsscript.json: webapp, oauthScopes`):

```json
{
  "timeZone": "America/Santiago",
  "runtimeVersion": "V8",
  "exceptionLogging": "NONE",
  "webapp": { "executeAs": "USER_DEPLOYING", "access": "ANYONE_ANONYMOUS" },
  "oauthScopes": [
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/script.external_request",
    "https://www.googleapis.com/auth/cloud-platform",
    "https://www.googleapis.com/auth/script.scriptapp",
    "https://www.googleapis.com/auth/script.send_mail"
  ]
}
```

El documento web es público y ejecuta como quien despliega; los datos requieren sesión MonGES. `Runtime.gs: gesAssertExecutor_` fija una identidad Google dedicada `[REDACTADO]`; herramientas privadas además comparan active/effective user en `gesAssertEditorOwner_`. Scopes concedidos, IAM y proyecto OAuth vinculado actuales: **NO VERIFICADO**. No hay comprobación automática de Audience en `AutomatizacionSemanal.gs: confirmarOAuthProduccionMonGes`, solo constancia del propietario.

## 7. Importación Excel

### Recorrido real

1. `src/pages/pages2.tsx: Importar` selecciona archivo, valida y permite comparación/confirmación. `src/services/importaciones.ts: validateImportFile, compareImportFile, importFile` envuelve las rutas; producción usa matriz y local usa multipart.
2. `src/services/spark-transport.ts: readCells` carga ExcelJS en navegador, primera hoja, convierte fechas/fórmulas con resultado/texto; rechaza extensión, >10 MB, >2.001 filas totales o >50 columnas. No evalúa fórmulas arbitrarias.
3. `spark/src/entry.ts: dispatch, request.file` valida otra vez estructura, tipos y límites de matriz. El build sustituye ExcelJS servidor por un lector de esa matriz; no recibe/verifica los bytes ZIP originales. `spark/scripts/build.mjs: shims.exceljs`.
4. `backend/src/modules/importaciones/validation-service.ts: detectHeaderRow, validateWorkbookInternal, parseWorkbookForImport` busca los nueve encabezados en primeras 30 filas, valida obligatorios, DV, fechas civiles/orden y columna numérica de días. Los días visibles se recalculan con fecha de negocio. Rango 1900/1904 soportado.
5. `functions/src/imports.ts: importFile` valida alcance de todas las filas y antecedentes antes de escrituras clínicas; agrupa todas las filas de cada paciente. La clasificación pura completa detecta contradicciones antes de permitir actualizaciones; en Spark la primera evaluación usa candidatas vacías por transformación, pero cada paciente se reclasifica con las fuentes vigentes dentro de su transacción.
6. `functions/src/imports.ts: candidates` hace lectura de paciente y, si existe, consulta sus garantías por cada paciente distinto. En Coo se rechaza un paciente cuyo conjunto existente exceda su alcance.
7. Hash de solicitud vincula archivo, nombre, actor y versión de política; `solicitudesImportacion` y `importaciones` impiden reutilizar UUID para otro contenido/usuario. Spark hashea la representación canónica adaptada de celdas, no el XLSX binario, y añade formato de huella. `spark/scripts/build.mjs: shims.node:crypto, synchronous`.
8. Persiste errores por lotes de 300 y procesa grupos **secuencialmente**, una transacción por paciente. Relee actor, progreso, paciente, todas sus garantías y guardia antes de escribir. Plan completo en memoria; confirmación indivisible del paciente.
9. `evaluateRetentionPolicy` devuelve normal/pendiente/repetida/error. Identidad exacta normalizada = persona+problema+tipo+fechaInicio. Fecha límite/responsable NO integran identidad; con coincidencia exacta única sus cambios actualizan automáticamente sin perder estado/gestiones. Varios episodios existentes son válidos si cada identidad entrante tiene una única coincidencia.
10. FechaInicio distinta dentro de familia, exactas múltiples, contradicciones de payload/nombre o fechas nuevas incompatibles quedan pendientes. Repeticiones equivalentes eligen representante determinista y se omiten; no gana la última fila. `backend/src/modules/importaciones/retention-policy.ts: evaluateRetentionPolicy`; `row-matching.ts: getMatchIdentityKeys`.
11. Normales crean garantía o actualizan fecha límite/responsable y nombre de paciente; proyecciones se escriben en la misma transacción. Pendientes guardan datos y evidencia; no modifican la garantía dudosa. `functions/src/imports.ts: importFile`; `clinical.ts: projectGuarantee, indexPatient`.
12. Marca grupo y contadores; finaliza solo si están todos los grupos. Una importación interrumpida puede tener grupos confirmados y `completada` falso; no es rollback de archivo entero. Filas ausentes en la nueva nómina **no eliminan ni cierran** garantías: no existe un recorrido de borrado/reconciliación por ausencia en `importFile`.

Esqueleto crítico, abreviado; el build cambia el iterable por el generador reanudable (`functions/src/imports.ts: importFile`; `spark/scripts/build.mjs: synchronous`):

```ts
for (const [key, rows] of groups) {
  await db.runTransaction(async tx => {
    const currentActor = await actorIn(tx, actor);
    const [control, done] = await tx.getAll(ref, progress);
    if (done.exists || control.data()!.completada) return;
    const current = await patientSources(tx, key);
    requireImportScope(currentActor, rows);
    requireImportScope(currentActor, current.sources);
    const plan = evaluateRetentionPolicy(/* todas las filas del paciente */);
    // Preparar normales, repeticiones y pendientes antes de escribir.
    // Escribir fuentes/proyecciones/evidencia, marca de grupo y contadores.
  });
}
```

### Tiempo, reanudación y coste explícito

`spark/src/Runtime.gs: gesImportGroups_` carga marcas confirmadas; rinde hasta 12 pacientes por RPC o se detiene entre pacientes al superar 120 s. Devuelve error especial transformado en 202 con progreso. `gesBudget_` limita llamadas de proveedor tras 270 s; no garantiza interrumpir una petición de red ya bloqueada.

`src/services/spark-transport.ts: sparkRequest` conserva requestId, repite ante 202, limita 200 continuaciones y hasta dos reintentos por error de transporte/servidor; espera breve entre solicitudes. Cada continuación retransmite y revalida el archivo. Cancelar cliente no deshace grupos confirmados. La selección del mismo archivo permite retomar, sin crear duplicados por grupo.

**INFERENCIA estática; no medida de carga.** Definir U=pacientes válidos distintos del archivo; Pexist=pacientes ya existentes; G=grupos nuevos confirmados en ese RPC; E=errores de validación; Berr=ceil(E/300). Supuestos: importación nueva, sin conflictos/reintentos, grupo produce plan válido, sin fallos ni cambios concurrentes.

| Fase por RPC | Solicitudes UrlFetchApp HTTP | Fuente |
|---|---:|---|
| Controles/actor de escritura | 5 Firestore +1 Auth =6 | `entry.ts: dispatch`; `auth.ts: requireActor` |
| Prelectura de candidatas | U+Pexist Firestore | `imports.ts: candidates` |
| Alias, transacción de cabecera y lectura completada | 1+5+1=7 Firestore | `imports.ts: importFile`; `build.mjs: actorIn inyectado` |
| Errores | Berr commits | `imports.ts: importFile` |
| Marcas iniciales de grupos | 1 runQuery | `Runtime.gs: gesImportGroups_` |
| Cada paciente nuevo procesado | 6 lecturas HTTP +1 commit =7 | `imports.ts: importFile`; `clinical.ts: patientSources` |
| Finalización de archivo + lectura resultado | 5+1=6 Firestore | `imports.ts: importFile` |
| Si se corta para continuar | Sustituye finalización por 2 lecturas de progreso | `Runtime.gs: gesImportGroups_` |

Total RPC finalizador: **20+U+Pexist+Berr+7G HTTP**, de los cuales uno es Auth. RPC que devuelve continuación: **16+U+Pexist+Berr+7G**. Repetir solicitud ya completada: **13+U+Pexist** en el camino temprano. En varias continuaciones se repiten prelecturas/cabecera/errores; sumar costes por RPC, no aplicar una sola vez la fórmula al archivo entero. Conflictos elevan los números; grupos confirmados por otra ejecución tienen un camino diferente. Fuentes: funciones citadas en la tabla.

**Por fila no hay un número fijo de fetch:** r filas del mismo paciente comparten sus 7 HTTP transaccionales; una fila repetida no añade escritura clínica, pero sí usa el grupo. La prelectura también se comparte por paciente. Todas las escrituras se envían con commit; **no se usa batchWrite**. Error batch≤300 operaciones; transacción paciente≤450 operaciones en adaptador. Un paciente demasiado grande falla, no se fracciona inseguramente. `Firestore.gs: batch.commit`; `imports.ts: importFile`.

Operaciones del commit por paciente: 3 de control/progreso/contadores, más índice del paciente si cambia (3 si cambia nombre existente; 4 si es nuevo), más una por retenida, más proyecciones por garantía escrita (3 base, +1 bucket nuevo o +2 al mover bucket). No son HTTP separados. `clinical.ts: indexPatient, projectGuarantee, touchPatient`; `imports.ts: importFile`.

El comparador previo usa `classifyImportRows`, con criterio histórico más conservador sobre familias repetidas; el escritor usa `evaluateRetentionPolicy`. No afirmar que la clasificación previa y la retención tienen exactamente la misma semántica. `backend/src/modules/importaciones/comparison-preview-service.ts: previewWorkbookComparison`; `row-matching.ts: classifyImportRows`.

## 8. Correos e informes

**HECHOS.** Motor productivo Spark: `spark/src/Automation.gs: gesWeekly_`. El SMTP de `functions/src/reports.ts: runReports, smtpMailer` pertenece a alternativa Functions; `spark/scripts/build.mjs: shims.nodemailer` lo bloquea. El motor semanal usa MailApp fuera del callback de transacción.

- `functions/src/reports.ts: reportRows` selecciona categorías autorizadas y estados pendientes hasta 30 días, página de 100 por categoría/estado, hidrata pacientes y verifica versión de catálogo. `backend/src/modules/notificaciones/report-service.ts: buildGuaranteeReport` recalcula plazos y ordena por prioridad/fecha/ID.
- `functions/src/report-access.ts: recipientEligibility, configurationFingerprint` adapta el coordinador a recepción opt-in y reglas válidas, sin cambiar la política PostgreSQL. Usuario activo, Auth habilitado y ausencia de cambio pendiente se verifican antes del envío. ADMIN no equivale automáticamente a destinatario elegible.
- `Automation.gs: gesWeeklyScope_, gesPilotReportRows_` separa piloto y operativo. Piloto restringe destinatario `[REDACTADO]`, omite identificadores y lee solo dos garantías ficticias y sus pacientes por ID, revalidando su procedencia; no consulta toda la colección clínica. Operativo real exige habilitación independiente.
- `gesWeekly_` reserva informe semanal por digest de semana/modo/ámbito/usuario, crea intento y bloquea cambios de perfil mediante envioEnCurso. Revalida huella/Auth/kill switches justo antes de MailApp.
- Estados terminales SIMULADO/ACEPTADO_PROVEEDOR/OMITIDO/INCIERTO no se reenvían. Fallo previo al envío admite hasta 5 intentos, separados ≥5 min. Envío iniciado con resultado incierto o reserva abandonada >15 min queda INCIERTO, sin reenvío automático. Esto prioriza evitar duplicados; no demuestra entrega exactamente una vez.
- La invocación aplaza usuarios al superar 230 s; límite HTML 180.000 caracteres. No hay recuperador horario instalado por `instalarActivadores_`. Pendientes por tiempo/cuota/fallo requieren recuperación explícita; no hay garantía de procesar todos en el único disparo semanal.
- HTML: Estado, identificador del paciente, nombrePaciente, nombreGarantia, fechaLimite, plazo y responsable. El motor puede sustituir identificadores/tipo/responsable por texto neutro; no incluye el campo problemaSalud en las filas del informe. El tipo de garantía puede seguir siendo sensible si está permitido. Fuentes: `report-service.ts: formatGuaranteeReport, formatGuaranteeReportHtml`; `Automation.gs: gesWeekly_`.
- `functions/src/report-html.ts: formatGuaranteeReportHtml` conserva escritorio y añade media-query móvil≤600 px, etiquetas y celdas verticales. Compatibilidad real con todos los clientes Gmail/Outlook: **NO VERIFICADO**; no equivale a prueba de recepción.
- Cuota: `MailApp.getRemainingDailyQuota()` se consulta antes de reservar/enviar. Cuota real disponible, límites vigentes de cuenta y agotamiento por otros scripts: **NO VERIFICADO**; no se fija aquí una cifra a partir del doble de pruebas.

### Activadores y herramientas del editor

| Función / entrada | Efecto previsto | Seguridad / coste |
|---|---|---|
| `Automation.gs: ejecutarInformeSemanal_(event)` | Ejecutar motor con origen manual/activador | Propiedades y mantenimiento; coste variable por destinatario/documentos; posible MailApp |
| `Automation.gs: instalarActivadores_()` | Un lunes entre 08:00–09:00 America/Santiago | Propietario, autorización, OAuth confirmado, lock, registro/ID; no instala recuperador/mantenimiento |
| `Automation.gs: probarAutonomiaSemanal_(event)` | Prueba temporal, envío único autorizado y repetición deduplicada | Verifica triggerUid/semana; se elimina a sí mismo; registra resultado |
| `Automation.gs: mantenimientoGes_()` | Recupera saga Auth y limpia sesiones/límites/cursors vencidos | `functions/src/reports.ts: cleanupTransient`; no elimina garantías/historial |
| `editor/DiagnosticoCorreo.gs: verificarCorreoMonGes()` | Diagnóstico de propiedades, identidad, autorización, cuota y activadores | Sin Firestore ni envío; solo editor privado |
| `editor/AutomatizacionSemanal.gs: verificarInformesSemanalesMonGes()` | Diagnóstico y evidencia del piloto | 3 HTTP Firestore: dos batchGet ficticios y reserva; no escribe ni envía |
| `editor/AutomatizacionSemanal.gs: confirmarOAuthProduccionMonGes()` | Registra confirmación del dueño sobre Audience | No valida Audience automáticamente; sin Firestore/envío |
| `editor/AutomatizacionSemanal.gs: programarUnicaPruebaFicticiaMonGes()` | Configura piloto y prueba autónoma temporal | Cambia propiedades/crea activador; no ejecutada en esta revisión |
| `editor/AutomatizacionSemanal.gs: confirmarRecepcionEInstalarLunesMonGes()` | Verifica prueba/dedup y solicita instalación permanente | Recepción es confirmación humana; valida idempotencia de instalación |
| `editor/AutomatizacionSemanal.gs: DEMO_ENVIAR_CORREO_MONGES()` | Un envío manual ficticio deduplicado | Prohíbe interferir con activadores existentes; restaura modo seguro tras intento |
| `Automation.gs: enviarPruebaFicticia_()` | Mensaje literal ficticio con requestId | Consume autorización de un uso; 3 FS en reserva, 1 commit final y 1 mantenimiento previo; posible MailApp |
| `editor/EnvioPiloto.gs: enviarCorreoPilotoMonGes()` | Prueba histórica fechada y fija | Tiene fecha de caducidad; no es herramienta genérica vigente |
| `editor/InicioAdministracion.gs: aplicarConfiguracionInicialMonGes, ejecutarAltaInicialMonGes, verificarAltaInicialMonGes` | Preparación/alta inicial/diagnóstico | Solo propietario; bootstrap no repetible, sin duplicar ADMIN; NO publicar estos lanzadores |

Los wrappers del editor `prepararPilotoSemanalMonGes`, `simularInformeSemanalPilotoMonGes`, `enviarInformeSemanalPilotoMonGes`, `instalarPruebaAutonomaMonGes`, `instalarLunesMonGes`, `desactivarInformesSemanalesMonGes` delegan en helpers de `Automation.gs`. Son nombres seleccionables en editor, **no puntos públicos de la versión numerada**. Coste de Firestore variable según el motor; diagnósticos de solo propiedades no hacen UrlFetchApp. `apps-script-project.mjs: assertPublishable` impide publicarlos.

**NO VERIFICADO:** activadores realmente instalados, propietario actual, flags remotos, Audience, aceptación/recepción del último intento y fecha del próximo envío. El repositorio implementa la instalación; eso no prueba que esté activa. `editor/AutomatizacionSemanal.gs: verificarInformesSemanalesMonGes` sería la fuente de diagnóstico, pero no se ejecutó.

## 9. Rendimiento: evidencia y límites

`spark/DIAGNOSTICO_RENDIMIENTO_PARA_CLAUDE.md` describe v10, commit `93d5cb2`: muchas operaciones REST síncronas, base de autorización repetida, conteos/listado y envoltura HTML Service. **Está desactualizado** sobre alcance global de coordinador, bloqueo por foco, ausencia de caché de detalle, transacciones begin/rollback y falta de readMany. Contrastar con `clinical-access.ts: canReadClinical`, `use-session-gate.ts: verify`, `detail-memory.ts: recalledDetail`, `Firestore.gs: runTransaction, readMany`.

### Mediciones históricas en Google

Fuente: `spark/performance/PUBLICACION_RESULTADO.txt: COMPARACIÓN REAL EN GOOGLE / CHROME`; recogidas por `spark/scripts/measure-performance-release.mjs: measure, safeMetrics, volumes`. Una muestra por fase, mismos 156 registros y 7 categorías; NO mediana y NO medición v15. No se reproducen registros ni contenido clínico.

| Recorrido | Espera visible antes→después (s) | HTTP Firestore antes→después |
|---|---:|---:|
| Apertura formulario | 5,760→6,120 | NO MEDIDO |
| Recarga formulario | 2,631→3,345 | NO MEDIDO |
| Login hasta menú | 9,945→9,646 | 14 FS en RPC login posterior; Auth separado |
| Login+Dashboard | 62,308→22,468 | 118→33 |
| Dashboard navegación | 43,135→14,850 | 104→19 |
| Garantías opciones+listado | 40,188→17,528 | 88→32 |
| Garantías con fechas | 32,639→12,559 | 67→25 |
| Resumen SOME | 18,906→14,333 | 37→19 |
| Gestiones SOME | 13,766→14,574 | 16→11 |
| Pendientes Calidad | 9,163→8,236 | 8→8 |
| Historial Calidad | 11,573→9,682 | 14→11 |

Es la publicación que terminó en v8 sin instrumentación; la muestra no demuestra mejora de apertura/login ni de latencia de todas las consultas. Dashboard quitó 42 conteos descartados y cursores no usados; usa urgentes específicos agrupando≤20 categorías por tres estados. `functions/src/clinical.ts: urgentGuarantees`; `functions/src/supervision.ts: dashboard`.

### Conteos reproducidos en emuladores y métricas faltantes

`spark/performance/transaction-http-results.json: routes` y `transaction-release.md` registran tres muestras idénticas por RPC, antes v11 y después de newTransaction (v12), contando **Firestore+Authentication**. Fixture de `spark/test/transaction-benchmark.mjs`: 252 garantías ficticias, 7 categorías, reloj fijo, ADMIN, sin reintentos.

| RPC | HTTP antes | HTTP después |
|---|---:|---:|
| Login | 16 | 13 |
| Dashboard | 20 | 17 |
| Opciones | 8 | 7 |
| Listado | 26 | 25 |
| Detalle | 10 | 9 |
| SOME Resumen | 23 | 20 |
| SOME Responsabilidades | 9 | 8 |
| SOME Actividad | 12 | 11 |

No trasladar esos conteos sin condiciones a v15: `assertClinicalActorCurrent` añade una lectura final a rutas clínicas exitosas; coordinadores usan scans filtrados. Los números de §3/§4 son cálculo estático actual, no nueva ejecución de ese benchmark.

`spark/performance/low-risk-results.json: routes` conserva medianas locales v10→v11 (3 corridas), por ejemplo Dashboard 1.814→1.626 ms, listado 2.328→1.897 ms y actividad 1.049→960 ms, **sin reducción de HTTP en esa ronda**. Incluyen workers Node para imitar fetch síncrono; no equivalen a espera en Google. `spark/test/low-risk-benchmark.mjs: measure` y `spark/test/harness.mjs: runtime` explican el entorno.

`spark/performance/results.json: api.output` registra un fixture anterior: Dashboard devolvió 366→297 documentos, estimación mínima de lecturas 410→299 y escrituras 2→1. No mide facturación real ni escaneo de índices. No convertir HTTP en lecturas ni extrapolar cuotas.

Detalle/importación v15: latencia Google **NO MEDIDO**. Apertura/login/primera carga v15, pestañas SOME v15 y lectura/escritura facturada real: **NO MEDIDO**. Los regresos calientes de v10 de 32–35 ms sin nuevos POST constan en el diagnóstico, pero la traza original completa no se verificó aquí; no son primeras cargas.

### Cinco cuellos de botella: INFERENCIAS con evidencia

1. **Fases REST secuenciales más puente HTML Service.** Base B/W repetida por RPC y fetch síncrono; muestra Google de login incluyó varios segundos fuera del handler. `Runtime.gs: gesRequest`; `Firestore.gs: gesHttp_`; medición histórica anterior. El coste exacto actual del puente está NO MEDIDO.
2. **Explosión de planes de listado.** Por categoría×partición de pacientes×intervalo×estado: conteo y query; cursor ausente recorre páginas previas. Solo los conteos usan fetchAll explícito. `functions/src/clinical.ts: listGuarantees`.
3. **Proyecciones/alcance que aún requieren leer muchos documentos.** Estadísticas lee categorías y buckets; `scopedRows` puede escanear hasta 5.000 antecedentes y actividad hidrata referencias para filtrar. `clinical.ts: statistics`; `scoped-query.ts: scopedRows`; `supervision.ts: activity`.
4. **Importación con trabajo repetido entre RPC.** Retransmite matriz, parsea y vuelve a buscar candidatas de todo el archivo; cada paciente ejecuta lecturas de consistencia+commit. `spark-transport.ts: sparkRequest`; `imports.ts: importFile`; `Runtime.gs: gesImportGroups_`.
5. **Detalle y generación de informes con volumen no paginado al cliente.** Detalle descarga todo el historial; informes recorren categorías/estados y acumulan filas antes del HTML. `clinical.ts: installClinical`; `reports.ts: reportRows`; `Automation.gs: gesWeekly_`. Riesgo de tiempo/tamaño, no regresión observada en esta revisión.

## 10. Pruebas y calidad

**Inventario estático de archivos versionados**, sin ejecutar imports ni suites: 81 archivos `.test/.spec` TS/TSX/JS/MJS, con 660 apariciones directas de `test(...)`/`it(...)` y variantes skip/only/todo. Es un conteo textual, **no** número exacto de casos expandidos, ejecutados o aprobados; loops/parametrización, suites de prototipos y pruebas compartidas impiden deducir un total aprobado actual.

| Área | Archivos | Declaraciones textuales |
|---|---:|---:|
| backend | 53 | 400 |
| functions | 8 | 82 |
| spark | 15 | 133 |
| local | 3 | 5 |
| prototypes | 2 | 40 |

Ejemplos leídos y cobertura:

- `spark/test/clinical-scope.test.mjs`: 15 tests de cuatro roles, dos coordinadores, sin reglas, AND/OR, ID directo, alcance de búsquedas/filtros, importación, revisión, reintentos, autoasignación, desactivación y revocación durante consulta. `clinical-scope-browser.mjs` agrega Chrome local.
- `spark/test/flow.test.mjs`: flujo Auth, Excel, duplicados, gestión, Calidad, SOME, roles y volumen; `clinical-scope-suite.mjs` ejecuta este archivo omitiendo dos casos de volumen/Chrome y añade scope, browser y weekly. No confundir el número de ese subconjunto con la suite completa.
- `spark/test/weekly.test.mjs`: 26 tests de piloto, procedencia, cuota simulada, reserva concurrente, incertidumbre, dedup, switches, propietario, prueba autónoma e instalación. Usa Firestore/Auth reales emulados y **dobles** de MailApp/ScriptApp; no envía correos reales ni valida la agenda real de Google.
- `spark/test/transaction-start.test.mjs`: 6 tests; `read-many.test.mjs`: 6. Cobertura de token del primer elemento, readOnly, fallback escritura, conflictos/reintentos/rollback, validación por respuesta, orden y concurrencia. Son adaptadores con respuestas controladas; integración emulada aporta otra capa.
- `local/session-cache.test.mjs`, `local/session-gate.test.mjs`: 4 tests de retorno caliente, TTL, medianoche, invalidación, foco/401/expiración/fallo; `backend/test/firebase-clinical-scope-ui.test.ts`: 4 de capacidades/UI/recepción.
- `backend/test/retention-policy.test.ts`, `import-validation.test.ts`, `quality-source-update.test.ts`, `supervision-spark-wire.test.ts`: política pura, Excel, conservación de gestión y nulls del transporte; revisar fixtures/expectativas concretas antes de extraer un total.
- `spark/test/hosting-pages.test.mjs`: 8 tests Hosting emulado y Chrome desktop/móvil. `spark/test/backup.test.mjs`: cifrado/integridad/restauración aislada. Fuentes de ejecución: `spark/scripts/run-tests.mjs`, `test-hosting-pages.mjs`.

Comandos documentados **no ejecutados en esta tarea**: `npm run typecheck`; `npm --prefix functions run typecheck`; `npm --prefix spark run typecheck`; `npm run spark:test` (build+emuladores); `npm --prefix spark run hosting:test`; `npm --prefix backend test` (dominio/UI y legado). Para el subconjunto vigente, ejecutar `node spark/test/clinical-scope-suite.mjs` **dentro** de Auth/Firestore Emulator aislados. `spark/test/harness.mjs: runtime` rechaza proyectos/hosts distintos del demo fijo y bloquea destinos externos. No iniciar pruebas contra el entorno dev persistente ni usar scripts PostgreSQL/correo por accidente.

**Brechas / NO VERIFICADO:** aprobación total del HEAD sin ejecutar; cobertura porcentual; índices reales (el emulador no certifica construcción/exigencias reales); cuotas y caducidad OAuth; correos en clientes reales; agenda/proprietario de activadores; restricciones sanitarias institucionales; carreras distribuidas exhaustivas y cargas mayores al límite de 2.000 filas. Hay pruebas de autorización/importación/correo: no se afirma que esas áreas estén sin pruebas, sino que sus dobles y escenarios finitos no certifican Google en producción.

## 11. Despliegue, respaldo, reversión y entornos

**HECHOS locales.** `git remote -v` identifica remoto `firebase`→`https://github.com/MateMoon/MonGes_Firebase.git` y `origin`→`https://github.com/MateMoon/MonitorGes.git` (legado PostgreSQL). HEAD local `d2a26e2`; etiqueta `firebase-spark-pre-optimizacion` existe. Igualdad actual de ramas remotas y disponibilidad de copias en otro computador: **NO VERIFICADO**; no se ejecutó push/fetch.

- Servicios: `spark/scripts/build.mjs: synchronous` empaqueta funciones compartidas como `GesServices` y copia los cuatro GS, manifiesto/reglas/índices. Cliente: `build-client.mjs: rama --split` produce `Index` separado y recursos Hosting. No publicar por error el HTML monolítico ni el firebase.json raíz.
- `spark/scripts/apps-script-project.mjs: appsScriptProject, deployVersion` usa autenticación de clasp fijada por versión, comprueba identidad/proyecto, consume Apps Script API para content/versions/deployments. Crea versión numerada inmutable y actualiza el deployment existente; no es el número de package.json ni el commit Git.
- `assertPublishable` exige solo los siete archivos runtime y doGet/gesRequest públicos. Controladores retiran helpers temporales antes de versionar y restauran HEAD privado después. HEAD de editor y versión `/exec` son conceptos distintos.
- Hosting debe conservar recursos previos con hash y subir assets **antes** del nuevo Index. `spark/scripts/prepare-hosting.mjs: prepareHosting` rechaza colisiones de nombre con bytes distintos; conserva portada/privacidad, CORS para assets y rewrites específicos.
- `spark/scripts/publish-clinical-scope.mjs: fases prepare/deploy/check/rollback` conserva código público/privado, configuración Hosting, archivos y hashes, verifica protección de reglas/índices/plan y respaldo remoto antes de publicar. Es un controlador específico v14→v15, no una herramienta genérica reutilizable sin revisar precondiciones.
- Copia local de recuperación: `spark/.state/clinical-scope-release/`, con snapshot v14, 94 recursos y artefacto `safe-v14`; `spark/.state/entry-release/` contiene snapshot de portada anterior y 106 recursos, comprobado por existencia/metadata local, no auditoría integral de hashes en esta tarea.
- **Reversión segura de alcance:** `spark/scripts/prepare-scope-rollback.mjs: guard` genera v14 con acceso temporal ADMIN-only y pausa de correo operativo real; `publish-clinical-scope.mjs: rollback` lo publica como versión nueva y restaura Hosting. Volver literalmente a v14 reabriría el defecto de alcance. No ejecutar un rollback antiguo solo por su número.
- Reversión de código/Hosting no restaura Firestore, sesiones ni decisiones ya escritas. Respaldo de datos separado: `spark/scripts/firestore-backup.mjs: collectSnapshot, encryptSnapshot, restoreToRealEmptyDatabase`; cifrado AES-256-GCM/scrypt, integridad, destino vacío y bloqueo de recuperación. `backup-cli.mjs` exige carpeta fuera del repositorio y autorización; no incluye credenciales Auth. No se ejecutó ni verificó una copia de datos en esta tarea.
- `.gitignore: reglas de estado privado` excluye .env salvo example, .state, credenciales de cuenta, dumps/DB/logs y cachés. No se examinó otra vez todo el historial de Git para buscar secretos; esa garantía histórica es **NO VERIFICADO** aquí.

| Entorno | Qué ejecuta / aislamiento | Fuente |
|---|---|---|
| Publicado previsto | Hosting+Apps Script+Firestore/Auth reales, Spark; MailApp condicionado | `spark/firebase.json`; `Runtime.gs: gesInit_`; `Automation.gs: gesWeekly_` |
| Desarrollo persistente | `npm run dev`: Vite 8443, API 5301, Auth 9299, Firestore 8280, loopback; proyecto demo separado | `local/dev.mjs`; `local/environment.mjs: localEnvironment`; `local/src/server.ts: arranque` |
| Ensayo Spark | Auth 9199 / Firestore 8180, VM de GS y workers hacia emuladores; puede reiniciar fixture | `spark/test/harness.mjs: runtime`; `spark/scripts/run-tests.mjs` |
| Alternativa Functions | Fastify/Admin SDK, configuración raíz y Functions v2; no corresponde al despliegue Spark | `functions/src/index.ts: api, informesProgramados, mantenimiento`; `firebase.json: functions` |
| Legado PostgreSQL / prototipos | Código preservado; no accedido ni ejecutado en esta revisión | `backend/package.json: scripts`; `functions/src/migration-plan.ts: planMigration` |

`local/dev.mjs` orquesta preparación, exportación periódica/cierre y restauración desde `local/.state`; `local/environment.mjs: localEnvironment` elimina credenciales/URLs heredadas. El frontend local mantiene contratos pero usa HTTP/Fastify/Admin SDK; no reproduce exactamente compilador síncrono, red, sandbox, OAuth o cuotas Google. La simulación ADMIN local guarda informes sin llamar MailApp/SMTP. `local/src/server.ts: /api/local/informes/simular`.

## 12. Riesgos y deuda técnica

**INFERENCIAS / observaciones de revisión; no incidentes nuevos demostrados.**

1. **Compilador con semántica propia.** Cambia await, Promise.all, actorIn, Excel, hashing y bucle; un refactor inocente puede no coincidir con sus patrones AST. Es una segunda semántica de ejecución que exige pruebas GS, no solo Node. `spark/scripts/build.mjs: synchronous, shims`.
2. **Privilegio del propietario como frontera central.** Reglas cliente deny-all no contienen un defecto del servidor con OAuth cloud-platform; authorization de todos los endpoints y controles postconsulta son críticos. `spark/src/Firestore.gs: gesHttp_`; `functions/src/auth.ts: actorIn, assertClinicalActorCurrent`.
3. **Política PROFESIONAL global y excepciones administrativas.** Coo restringido pero P global puede sorprender; responsabilidades permite a Coo consultar funcionarios/reglas fuera de su ámbito clínico, solo lectura. Es conducta comprobada que requiere validación de negocio, no corregida aquí. `clinical-access.ts: canReadClinical`; `supervision.ts: installSupervision`.
4. **Bearer persistido accesible a JS.** sessionStorage facilita restauración y evita cookies cruzadas, pero no ofrece HttpOnly; cualquier XSS en el mismo contexto sería relevante. No se demostró XSS. `spark-transport.ts: storeSession`; `auth.ts: installAuth`.
5. **Revocación visual diferida.** Backend relee perfil/Auth; frontend puede conservar datos autorizados hasta la siguiente revalidación, o mientras la pestaña está oculta. No hay push instantáneo entre navegadores. `use-session-gate.ts: tick, focus`; `App.tsx: updateUser`.
6. **Rate limit compartido.** Todos los usuarios Spark comparten IP lógica y límite global; un usuario con muchos RPC o intentos puede afectar a otros. `spark/src/entry.ts: dispatch`; `functions/src/auth.ts: loginRate`.
7. **Escala de datos/evidencias.** Scans de historial, n-gramas, arrays de candidatas y transacción indivisible de paciente pueden alcanzar topes de consultas, documento/commit, respuesta o tiempo. Adaptador limita operaciones, no garantiza detectar previamente todos los límites de bytes de Firestore. `scoped-query.ts: scopedRows`; `imports.ts: RetainedRow, importFile`; `Firestore.gs: batch`.
8. **Historia sin paginación y dos clasificadores.** Detalle trae todos los eventos; comparación previa y retención no son equivalentes en episodios/repeticiones. Riesgo de confusión/latencia creciente. `clinical.ts: installClinical`; `row-matching.ts: classifyImportRows`; `retention-policy.ts: evaluateRetentionPolicy`.
9. **Auditoría no uniforme.** Gestiones/revisiones tienen evidencia detallada; no se identificó una colección equivalente de auditoría de todos los cambios administrativos de usuarios/reglas. Reservas/revisión/época no sustituyen historial íntegro. `auth.ts: saveUser, changeUser`; `supervision.ts: installSupervision`; `quality.ts: resolve`.
10. **Entrega externa no atómica.** Reserva Firestore y MailApp no pueden confirmar atómicamente bandeja del destinatario; INCIERTO evita duplicado a costa de posible falta de entrega. Agenda única sin recuperador deja pendientes manuales. `Automation.gs: gesWeekly_, instalarActivadores_`.
11. **Múltiples configuraciones y documentación histórica.** firebase.json raíz despliega otra arquitectura; hay launchers y controladores de releases con precondiciones distintas. README/diagnóstico contienen frases de etapas anteriores. Una etiqueta sola no recupera assets/estado remoto. `spark/scripts/apps-script-project.mjs: assertPublishable`; `publish-clinical-scope.mjs`; `spark/DIAGNOSTICO_RENDIMIENTO_PARA_CLAUDE.md`.
12. **Limpieza técnica parcial y conservación indefinida por decidir.** `functions/src/reports.ts: cleanupTransient` limpia sesiones/limitesSolicitud/cursores en hasta cinco lotes de 100; no limpia limitesAcceso ni pacientes/historial. Su ejecución periódica real es NO VERIFICADO. No se encontró política completa de conservación/eliminación; `spark/hosting/privacidad.html: secciones conservación y pendientes` la deja por confirmar.

## 13. Preguntas abiertas y verificaciones pendientes

1. ¿Sigue `/exec` apuntando a v15 y al manifiesto revisado? Solo constancia local; no se consultó deployment remoto. `apps-script-project.mjs: deployments, content`; `spark/.state/google-deployment.json: versionNumber`.
2. ¿IAM, OAuth Audience, proyecto vinculado y permisos MailApp actuales coinciden con lo aprobado? El código no certifica Audience ni continuidad; `Automation.gs: gesWeeklyOAuthReady_`; `editor/AutomatizacionSemanal.gs: confirmarOAuthProduccionMonGes`.
3. ¿Existe realmente un único activador semanal y una prueba autónoma completada? ¿Qué propietario/destinatarios y flags tiene hoy? **NO VERIFICADO**, y no se deben deducir valores de Script Properties del código. `verificarInformesSemanalesMonGes`.
4. ¿Qué autorización institucional permite usar cuentas personales/proveedores para datos de salud y enviar informes? ¿Quién es responsable, contacto, destinatarios y cuánto se conserva? **NO VERIFICADO**; borrador público no acredita autorización. `spark/hosting/privacidad.html: pendientes`.
5. ¿Debe PROFESIONAL seguir leyendo globalmente? ¿Debe Coo editar reglas de terceros o únicamente consultarlas? Política actual conservadora descrita en §6. `clinical-access.ts: canReadClinical`; `supervision.ts: installSupervision`.
6. ¿Cuántos documentos/categorías/eventos/filas retenidas hay hoy, con qué tamaños? ¿Se alcanzan scans de 5.000 o grupos de 450 operaciones? **NO VERIFICADO**; no se consultaron datos reales. `scopedRows`; `Firestore.gs: batch.commit`.
7. ¿Los 46 índices están construidos y las reglas remotas siguen deny-all? ¿Sigue sin facturación habilitada? **NO VERIFICADO** remotamente; configuración local y controladores no sustituyen estado del proveedor. `spark/firebase.json`; `publish-clinical-scope.mjs: protectedState`.
8. ¿Cuál es la latencia v15 por rol/volumen, el coste de cuotas de lecturas/índices/UrlFetch y el máximo de Excel aceptable? **NO MEDIDO** para Google actual; §9 conserva solo evidencia histórica o cálculos explícitos.
9. ¿Se verificó y custodió una copia cifrada de datos y una restauración reciente? ¿Se conserva fuera de este computador el material privado de reversión? **NO VERIFICADO**. `firestore-backup.mjs: collectSnapshot, restoreToRealEmptyDatabase`; `publish-clinical-scope.mjs: prepare`.
10. ¿Pasa toda la suite del commit actual y qué cobertura tiene? Solo inventario/lectura; no se ejecutaron suites. ¿Cómo se valida una nueva versión del compilador frente a REST real? `spark/test/harness.mjs: runtime`; `transaction-start.test.mjs`; `clinical-scope-suite.mjs`.
11. ¿Debe el historial del detalle tener contrato paginado y las decisiones un historial de fuente independiente? La evidencia actual se guarda en distintas colecciones y no existe reconciliación por ausencia de filas. `clinical.ts: installClinical`; `imports.ts: importFile`; `quality.ts: resolve`.
12. ¿Qué procedimiento operativo atiende INCIERTO, aplazados y fallos por cuota sin reenviar duplicados? ¿Quién confirma recepción y monitoriza los lunes? Herramientas existen; operación efectiva **NO VERIFICADO**. `Automation.gs: gesWeekly_, probarAutonomiaSemanal_`.

**Límite de la revisión:** arquitectura y riesgos basados en las fuentes citadas; no se inspeccionaron contraseñas, cuentas de servicio, valores de Script Properties, datos clínicos ni una sesión autenticada en producción. No se modificó la aplicación ni su infraestructura.
