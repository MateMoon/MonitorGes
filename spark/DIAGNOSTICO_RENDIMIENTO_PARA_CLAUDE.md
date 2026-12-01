# MonGES: diagnóstico de rendimiento para segunda opinión

Fecha: 1 de diciembre de 2026. Versión publicada de referencia: **10**.
Código revisado: commit `93d5cb2d4c25d131191241fc43e28342dcf7b002`.
Aplicación: https://monges-4fb7c.web.app/.

Este documento es un diagnóstico, no una implementación. Se inspeccionaron el código actual, artefactos de compilación y mediciones anteriores. No se ejecutaron nuevas pruebas de carga, no se inició sesión para hacer nuevas mediciones, no se consultaron registros clínicos y no se modificaron servicios. Se comprobó únicamente que la página pública de Hosting responde y contiene un enlace a Apps Script. No se reproduce ningún archivo privado, credencial ni registro de pacientes.

**Conclusión principal:** la caché de la versión 10 evita reconstruir pantallas ya visitadas, pero no reduce el coste de una consulta que efectivamente debe ejecutarse. Ese coste combina un viaje a Apps Script con numerosas operaciones REST síncronas, incluidas transacciones y controles de autorización. Hay además un bloqueo visual global durante las comprobaciones de sesión, que es independiente de la caché clínica.

## 1. Contexto y límites de las conclusiones

React 19, TypeScript y Vite; Firebase Hosting; Authentication con correo/contraseña; Firestore Standard, base `(default)`, configurada en Santiago; Apps Script HTML Service, `google.script.run`, REST de Firestore y MailApp. Se conserva Firebase Spark, sin desplegar Cloud Functions. La zona horaria de negocio es `America/Santiago`; esto no demuestra que Apps Script se ejecute físicamente en Santiago.

Los cuatro roles son ADMIN, COORDINADOR_SOME, PROFESIONAL y LECTOR. Según `src/permissions.ts` y `functions/src/clinical.ts`, los tres primeros tienen lectura global de garantías; LECTOR se limita por reglas de asignación. SOME y Calidad requieren ADMIN o COORDINADOR_SOME; la administración de usuarios requiere ADMIN. Es la política existente que debe conservarse, no una propuesta nueva.

Clasificación de evidencias utilizada:

- **Código confirmado:** comportamiento deducible de funciones y dependencias actuales.
- **Medición anterior:** datos registrados en una ejecución previa, con su versión y condiciones.
- **Observación del usuario:** experiencia comunicada para v10, sin cronometraje nuevo en este diagnóstico.
- **Hipótesis:** explicación plausible que aún necesita una traza para atribuirle un tiempo o un caso concreto.

El usuario observa lentitud al abrir inicialmente Dashboard y Garantías, abrir un detalle y regresar, cambiar pestañas SOME y salir/volver a entrar. Confirma que regresar a Garantías desde otra sección es rápido. No se debe convertir esa observación en una afirmación no comprobada de que todos los cambios de pestaña desmontan componentes o de que abrir un detalle invalida siempre el listado.

## 2. Arquitectura real y frontera de seguridad

```text
Apertura:
Navegador
  -> Firebase Hosting: página de entrada
  -> clic en enlace /exec de Apps Script
  -> doGet() -> HTML Service / entorno iframe de Google
  -> descarga React, CSS y módulos desde Hosting
  -> App -> inicialización de sesión -> login o Dashboard

Operaciones de la aplicación:
React
  -> apiRequest() -> sparkRequest() -> rpc()
  -> google.script.run.gesRequest(JSON.stringify(solicitud))
  -> gesInit_() -> GesServices.dispatch()
  -> mantenimiento + limitador + autorización
  -> handler de dominio
  -> gesFirestore_() / gesAuth_()
  -> UrlFetchApp.fetch() -> Firestore REST / Authentication
  <- resultado único -> actualización del estado React

Informes:
Apps Script / Automation.gs -> servicios de informes -> Firestore
                          -> MailApp, sujeto a configuración y controles existentes
```

Hosting **no es un proxy HTTP de cada operación `/api` de producción**. La entrada pública contiene un enlace a Apps Script; no sirve actualmente la SPA como documento principal ni hace necesariamente una redirección HTTP automática. Hosting sí sirve los archivos estáticos que carga la interfaz de HTML Service.

`/api/...` son rutas lógicas enviadas dentro de una llamada RPC. `spark/src/entry.ts` las resuelve mediante su dispatcher, reutilizando servicios de `functions/src/`. Que existan esos servicios y un entorno local HTTP no significa que haya Functions desplegadas en Spark.

Piezas responsables:

| Capa | Archivo / función |
|---|---|
| Construcción del cliente dividido | `spark/scripts/build-client.mjs`, opción `--split` |
| Pantallas y navegación por estado | `src/App.tsx`, `nav`, `preloadPage` |
| Transporte público | `src/services/api.ts`; `src/services/spark-transport.ts`: `sparkRequest`, `rpc` |
| Entrada Apps Script | `spark/src/Runtime.gs`: `doGet`, `gesRequest`, `gesInit_`, `gesAssertAvailable_` |
| Dispatcher y limitador global | `spark/src/entry.ts`: `dispatch` |
| Adaptación del backend a V8 síncrono | `spark/scripts/build.mjs`: transformador `synchronous` |
| Firestore REST | `spark/src/Firestore.gs`: `gesHttp_`, `gesFirestore_`, `reads`, `Query`, `runTransaction` |
| Authentication REST | `spark/src/Auth.gs`: `gesAuth_` |
| Reglas de acceso y sesión | `functions/src/auth.ts`: `requireActor`, `actorIn`, `installAuth` |

El manifiesto de Apps Script configura ejecución como propietario y acceso público al documento web. Esto permite abrir el login, no acceder sin sesión a las rutas clínicas. Las peticiones privilegiadas de Firestore usan OAuth del propietario mediante `ScriptApp.getOAuthToken()`; las reglas publicadas en `firestore.rules` deniegan toda lectura/escritura directa del navegador. La autorización de la aplicación, por tanto, depende de sus comprobaciones servidor. OAuth/IAM y Firebase ID tokens no son intercambiables: la documentación distingue sus mecanismos de autorización. [REST de Firestore](https://firebase.google.com/docs/firestore/use-rest-api).

El puente RPC es necesario con la implementación actual. No es una exigencia de React o Firestore. Google documenta `google.script.run` como API para páginas de HTML Service, asíncrona en el cliente y con un límite de llamadas simultáneas. Eso **no** convierte en paralelas las consultas internas del handler. [Comunicación de HTML Service](https://developers.google.com/apps-script/guides/html/communication).

## 3. Mediciones disponibles: separar v10 de la referencia anterior

### 3.1 Referencia de la publicación que terminó en v8

Fuente versionada: `spark/performance/PUBLICACION_RESULTADO.txt`. Se midieron en Google el backend v5 instrumentado temporalmente como v6 y el candidato optimizado v7; v8 conservó el candidato y retiró la instrumentación. No son mediciones nuevas de la primera carga de v10.

Mismo conjunto en ambos pasos: 156 garantías y 7 categorías, con controles de versión y volúmenes equivalentes. Una muestra por pantalla/fase, no mediana ni percentil. Los ensayos de escritura se hicieron después de ambas mediciones.

| Operación, candidato que pasó a v8 | Espera visible | Servidor acumulado | HTTP Firestore | Tiempo acumulado de llamadas Firestore |
|---|---:|---:|---:|---:|
| Primera apertura del formulario | 6,120 s | No aislado | No aislado | No aislado |
| Recarga del formulario | 3,345 s | No aislado | No aislado | No aislado |
| Login hasta menú | 9,646 s | Véase debajo | 14 en RPC de login | Véase debajo |
| Login + Dashboard | 22,468 s | 14,715 s | 33 | 13,490 s |
| Dashboard, navegación | 14,850 s | 8,789 s | 19 | 8,078 s |
| Garantías, opciones + listado | 17,528 s | 17,027 s | 32 = 7 + 25 | 16,018 s |
| Garantías con fechas | 12,559 s | 8,019 s | 25 | 7,515 s |
| Resumen SOME | 14,333 s | 11,498 s | 19 | 11,241 s |
| Actividad SOME | 14,574 s | 5,184 s | 11 | 4,509 s |

El RPC de login de esa muestra tuvo 9,415 s de viaje completo, 5,082 s de servidor y 4,571 s acumulados en Firestore. La diferencia aproximada de 4,333 s fuera del tiempo servidor incluye transporte, colas y procesamiento del entorno; **no es una medida aislada del coste del puente**. Los aproximadamente 0,511 s restantes dentro de servidor incluyen Authentication y otro trabajo no Firestore; no se cronometró aquí `signInWithPassword` por separado.

Los tiempos Firestore son latencia acumulada vista por `UrlFetchApp`, no tiempo interno exclusivo del motor. La suma de duraciones servidor puede superar el tiempo visible cuando la pantalla hace dos RPC que se solapan. HTTP no equivale a lecturas facturadas: una petición `batchGet` devuelve varios documentos y una consulta devuelve muchos o ninguno. Tampoco se infiere facturación del número de peticiones.

La mejora 104 -> 19 HTTP de Dashboard, eliminación de 42 conteos descartados, consulta urgente específica, agrupación de intervalos de fechas y lecturas relacionadas por lotes **ya está implementada**. No debe proponerse otra vez como si faltara.

### 3.2 Evidencia específica de v10

En la comprobación anterior de publicación, con sesión válida y pantallas ya cargadas, los regresos fueron: Garantías 35 ms, Dashboard 32 ms, SOME 32 ms y Calidad 33 ms. El observador de red comprobó ausencia de nuevas peticiones POST de Google durante esos regresos, después de verificar que podía observar un RPC de control. Es una muestra de navegación caliente, no de primera carga.

También se verificaron gestión por interfaz con invalidación del listado y retirada de pantallas al salir. Los ensayos aislados cubrieron gestión en páginas 1 y 2, conservación de paginación, cuatro roles y revocación. No se han medido en esta tarea nuevas duraciones de apertura inicial, detalle, pestañas SOME o login de v10.

Las medidas locales con emuladores de la optimización anterior incorporaban trabajadores Node por HTTP síncrono. Sus segundos no son comparables directamente con Google. Sirven para comparar resultados y cantidad de operaciones, no para prometer latencia de producción.

## 4. Hallazgo transversal: paralelismo aparente y operaciones comunes

`spark/src/Firestore.gs` hace llamadas síncronas con `UrlFetchApp.fetch`. `Ref.get()` utiliza `batchGet` incluso para un solo documento; `db.getAll` sí agrupa varias referencias. Cada transacción añade `beginTransaction`, sus lecturas y `commit`; una transacción de solo lectura termina con `rollback`. Hay reintentos con espera para determinados conflictos.

El compilador contiene este tratamiento, abreviado literalmente:

```ts
if (ts.isAwaitExpression(node)) return ts.visitNode(node.expression, visit);
// ... también elimina el modificador async ...
if (ts.isCallExpression(node)
    && ts.isPropertyAccessExpression(node.expression)
    && node.expression.expression.getText() === 'Promise'
    && node.expression.name.text === 'all')
  return ts.visitNode(node.arguments[0], visit);
```

Por eso `Promise.all(plans.map(q => q.count().get()))` o las dos consultas de actividad SOME no proporcionan paralelismo REST en Apps Script: los elementos se evalúan secuencialmente. Modificar solamente los `Promise.all` del TypeScript no resolvería este punto.

Operaciones comunes de un RPC protegido normal, sin reintentos:

1. Lectura de `controlesRuntime/recuperacion` para bloquear operaciones durante recuperación.
2. Transacción del limitador compartido: comenzar, leer contador, confirmar incremento.
3. `requireActor`: leer sesión, leer perfil y consultar Authentication para comprobar desactivación/revocación.
4. Operaciones del handler, con comprobaciones transaccionales adicionales cuando corresponda.

Son seis HTTP Firestore comunes —uno de mantenimiento, tres del limitador y dos de sesión/perfil— más un HTTP de Authentication, antes del trabajo específico del handler. El limitador del dispatcher se comparte entre usuarios y admite 120 solicitudes por minuto. Cada pantalla que se divide en más RPC paga de nuevo esta base; dividir no es gratis.

Hay una oportunidad real de agrupar o ejecutar por lotes lecturas independientes, pero las dependencias importan. No se conoce el perfil hasta leer el vínculo de identidad, ni el paciente del detalle hasta leer su garantía, ni el cursor siguiente antes de obtener la página anterior. No se pueden paralelizar esas fases arbitrariamente.

`UrlFetchApp.fetchAll` permite enviar un lote de solicitudes. Un uso propuesto debe ser explícito en el adaptador, medir su efecto y mantener transacciones, validación de respuestas, límites, orden y controles de consistencia. No garantiza por sí solo menos lecturas ni menor consumo de cuota. [Referencia de UrlFetchApp](https://developers.google.com/apps-script/reference/url-fetch/url-fetch-app).

## 5. Diagnóstico de cada recorrido

### A. Primera apertura

La apertura requiere cargar la página de entrada, navegar a Apps Script, obtener HTML Service y sus marcos, cargar activos de Hosting, ejecutar React y resolver la inicialización de sesión. `doGet()` solo construye el HTML de `Index`: **no consulta el Dashboard ni Firestore**. El login no tiene que esperar datos clínicos.

`App` espera `getCurrentUser()` antes de decidir entre login y aplicación. En `sparkRequest`, si no hay bearer en la pestaña, `/api/auth/me` devuelve un 401 sintético sin llamar a Apps Script. Si hay bearer guardado, la restauración exige validación servidor; ese RPC sí retrasa la decisión de pantalla.

El cliente publicado utiliza compilación dividida, no el monolito alternativo que también genera el proyecto. Tamaños de los artefactos locales actuales, no transferencias medidas:

| Activo | Bytes sin comprimir | Gzip calculado localmente |
|---|---:|---:|
| Módulo principal | 258.485 | 80.347 |
| CSS principal | 43.003 | 8.184 |
| Transporte Spark separado | 4.958 | 2.353 |
| ExcelJS | 929.569 | 255.572 |

ExcelJS se importa al leer un Excel; no debe imputarse su tamaño completo al formulario inicial. `Dashboard` y `Login` están importados estáticamente desde `pages1.tsx`; las demás páginas son `lazy`. `preloadPage` precarga código al pasar el puntero/enfocar el menú, no datos. Un único `Suspense` envuelve las pantallas principales.

`src/index.css` importa CSS de Google Fonts para dos familias. El CSS externo añade una dependencia de red; la configuración usa `display=swap` para las fuentes, por lo que no sería correcto afirmar que todos los archivos de fuente bloquean obligatoriamente el login.

**Confirmado:** hay navegación y envoltura HTML Service adicionales a los activos estáticos. **No medido separadamente:** tiempo del clic/enlace, infraestructura/arranque de Google, descarga, evaluación React, fuente y restauración. No hay evidencia de que Hosting o ExcelJS sean el cuello dominante de apertura. Mejoras posibles: separar login del código de Dashboard si el análisis de bundle lo justifica, revisar fuentes y dependencia CSS, y medir esos segmentos antes de atribuirles segundos.

### B. Inicio de sesión

Rutas y funciones: `Login` -> `services/auth.login` -> `POST /api/auth/login` -> `installAuth` y `gesAuth_`.

Recorrido exitoso, secuencial en Apps Script:

1. Mantenimiento y limitador general.
2. `loginRate`: transacción de límites de intentos.
3. Leer vínculo en `identidadesUsuario`; después leer su perfil `usuarios`.
4. Authentication `signInWithPassword`.
5. Validar perfil activo, rol permitido y ausencia de cambio de cuenta pendiente.
6. `verifyIdToken`: comprobar campos esperados y hacer `accounts:lookup` con el ID token. **No se confía únicamente en decodificar el JWT.**
7. Nueva transacción: volver a validar actor y mantenimiento, leer límites, crear sesión de ocho horas, actualizar último acceso y reiniciar contadores.
8. Devolver perfil seguro y sesión de la aplicación; después montar Dashboard y solicitar sus datos.

La ruta equivale normalmente a **14 HTTP Firestore: 8 `batchGet`, 3 comienzos de transacción y 3 commits**, más dos HTTP de Authentication. Es un conteo de la ruta exitosa y compatible con la muestra previa, no una nueva medición v10 ni una constante para fallos/reintentos.

La lectura inicial de perfil y su relectura transaccional no son redundancias que puedan quitarse sin más: la segunda evita crear una sesión basándose en un estado que cambió mientras se validaban credenciales. Sí puede estudiarse agrupar referencias dentro de la misma transacción manteniendo la comprobación sobre ese snapshot.

La lentitud cercana a diez segundos es compatible con una llamada rápida al proveedor de contraseña: se le suman muchas operaciones de datos y el viaje del RPC. El código no hace otro `/me` incondicional inmediatamente después de cada login; utiliza el perfil devuelto. Las comprobaciones posteriores por foco/tiempo son otro flujo.

### C. Primera carga de Dashboard

`Dashboard` en `src/pages/pages1.tsx` espera `getDashboard`; `GET /api/dashboard` ejecuta `snapshot(() => dashboard(actor))`.

```text
base común de autorización
 -> controles catálogo/usuarios antes
 -> statistics(actor), transacción solo lectura:
      actor/mantenimiento -> categorías autorizadas -> estadísticas
 -> urgentGuarantees(categorías, día)
      consultas por grupos <=20 categorías y tres estados de gestión
      ordenar/fusionar top 8 -> hidratar pacientes en lote
 -> última importación
 -> controles catálogo/usuarios después + comprobación de día
 -> respuesta única -> React deja de cargar
```

Para el caso anterior de siete categorías y urgentes no vacíos, las 19 peticiones se descomponen en 9 `batchGet`, 6 `runQuery`, 2 `beginTransaction`, 1 `commit` y 1 `rollback`. Hay además autorización contra Authentication. El número cambia con grupos de categorías, resultados vacíos o reintentos.

`statistics()` lee documentos de `categorias` y `estadisticas`, filtra el alcance y usa contadores preagregados por categoría/fecha/estado de gestión. No consulta un conteo individual por cada tarjeta. Sin embargo, todavía lee el conjunto de esos documentos: su coste escala con la cantidad de combinaciones, no únicamente con las cinco tarjetas visibles.

La dependencia de categorías autorizadas para la consulta urgente es real. La última importación, y algunas lecturas posteriores a la autorización, podrían solaparse mediante un adaptador explícito. Los indicadores podrían mostrarse antes de los urgentes con contratos separados o una primera respuesta parcial, pero dos RPC repiten controles y pueden referirse a snapshots distintos. Hace falta conservar versión de catálogo/usuarios y día, no simplemente disparar dos consultas sin coordinación.

**Confirmado:** el resultado completo bloquea la salida del estado de carga y las llamadas REST se suman secuencialmente. **Posible mejora adicional:** menos fases seriales, agregados adecuados al alcance y carga progresiva con coherencia. No hay fundamento para prometer un tiempo nuevo sin medirlo.

### D. Primera carga de Garantías

`Garantias` en `src/pages/GuaranteesPage.tsx` lanza dos efectos independientes:

- `GET /api/garantias/opciones-filtros` -> `categoriesFor` -> opciones de categorías autorizadas.
- `POST /api/garantias/buscar` -> `listGuarantees` -> filas y paginación.

En el navegador pueden solaparse; no hay una espera explícita del catálogo para iniciar el listado. Dentro de cada ejecución Apps Script sus operaciones son síncronas. La muestra anterior fue 7 HTTP del catálogo y 25 del listado, 32 en total; **25 no era el total de ambas solicitudes**.

`listGuarantees` hace, en orden:

1. Leer categorías y filtrar alcance/criterios.
2. Si hay búsqueda de paciente, consultar índices privados de búsqueda y verificar las coincidencias. No se envía la información identificadora en la URL del listado.
3. Construir planes por categoría, partición de pacientes, intervalos de fechas y estado de gestión. Los intervalos contiguos ya se fusionan.
4. Leer versión de catálogo y ejecutar `count()` por plan.
5. Leer cursor de la página anterior si corresponde; consultar páginas con orden y límite, fusionar resultados.
6. Escribir cursor servidor; si no existe uno previo, recorrer páginas acotadas hasta la solicitada.
7. Volver a comprobar catálogo e hidratar pacientes con `getAll`, deduplicando IDs.

La UI pide 12 filas por página. **Esas 12 filas no equivalen a 12 documentos leídos:** hay múltiples planes, conteos, controles e hidratación. Un salto de página sin cursor puede requerir trabajo adicional. El cursor está ligado a actor, `authEpoch`, versión de catálogo, criterios, día y página.

Bloquean el listado tanto sus conteos como la consulta y la hidratación, porque la respuesta es única. Se repiten categorías entre las dos rutas y conteos entre páginas con los mismos criterios. Son candidatos a reutilización segura por alcance/versión/día, a un contrato de filas con conteo posterior o a agrupación adicional de planes compatibles; cambiar a «hay siguiente página» altera el contrato de paginación exacta y debe decidirse explícitamente.

No procede proponer otra vez deduplicar pacientes o fusionar todos los intervalos: esas mejoras ya existen. Tampoco juntar indiscriminadamente filtros `in`, porque puede multiplicar disyunciones y superar límites de Firestore.

### E. Abrir detalle y regresar

Fragmentos actuales de `App.tsx`, abreviados:

```tsx
{visited.has('garantias') &&
  <CachedScreen name="garantias" active={page === 'garantias'}>
    <Garantias /* filtros y props */ />
  </CachedScreen>}
{page === 'detalle' &&
  <Detalle key={navKey} id={sel} /* props */ />}
```

**Abrir detalle:** está fuera de la caché. `nav` incrementa `navKey` y `Detalle` se monta con estado vacío; su efecto `[id, reload]` llama siempre a `getGarantiaById`. `GET /api/garantias/:id`, tras autorizar, lee garantía, comprueba alcance, consulta **todo** su historial de eventos sin `limit` y luego hidrata paciente. La pantalla espera todo ello antes de mostrar incluso el encabezado. La cantidad de historial puede convertirse en un coste creciente.

**Volver sin editar:** los dos botones de vuelta llaman `nav('garantias')`, sin opciones de filtro. El listado **no se desmonta**, `navKey` ya no es la clave de `main`, los filtros no se reinician y no existe una nueva clave de consulta para esa vuelta. El GET de detalle no está clasificado como mutación. Por tanto, el código **no prueba una recarga obligatoria del listado al volver de un detalle meramente consultado**.

Cuándo sí puede haber espera al regresar:

| Condición | Consecuencia confirmada en código |
|---|---|
| Se registró gestión, cumplimiento, reapertura o resolución | Invalidación global: el listado se vuelve a consultar al regresar; es necesaria actualización, aunque puede hacerse más selectiva |
| Pasaron cinco minutos desde el reloj de refresco o cambió el día | Incrementa `screenRevision`; vuelve a consultar opciones y listado |
| Se disparó `window.focus`, volvió la pestaña a visible o venció la comprobación de sesión | `useSessionGate` oculta todo `main` mientras espera `/me`, aunque el listado esté en memoria |
| Cambió usuario o `cacheScope` | Cambia la clave del árbol autenticado y se descartan los componentes anteriores |
| Se navegó con opciones explícitas de Dashboard/SOME | `navigationPreset` aplica otros filtros; esto no es el botón Volver normal |

No hay una traza nueva que establezca cuál explica cada episodio observado por el usuario. En particular, **no está demostrado que abrir el detalle dispare un evento de foco**: depende de lo que haga el navegador/iframe.

Cambios concretos que corresponden a cada causa, aún no implementados:

- Para aperturas repetidas del detalle: caché acotada de detalles por usuario/alcance, ID, versión y día, con invalidación por escritura. El listado sirve solo como vista parcial inicial, no como historial completo ni autorización para gestionar. Exigir revisión vigente antes de escribir.
- Para el coste de abrir cualquier detalle: devolver datos principales sin esperar todo el historial y paginar eventos manteniendo acceso a todos ellos; tras `canRead`, paciente e historial son candidatos a lectura solapada.
- Para una vuelta limpia que tarda por `/me`: corregir la política de revalidación/foco descrita debajo, no agregar otro keep-alive al listado que ya lo tiene.
- Para volver después de gestionar: invalidar por dominio/ID y actualizar datos afectados con el resultado autorizado del servidor; si cambia orden, total o pertenencia a filtros, reconsultar la página. No reemplazar el listado a ciegas con una fila que puede haber dejado de pertenecer a él.

### F. Pestañas de Supervisión SOME

`AdminSupervision` conserva `selectedTab`, `activityVisited` y `responsibilitiesVisited`. Resumen se consulta al montar SOME. Responsabilidades y Actividad se montan la primera vez que se seleccionan; después quedan montadas dentro de paneles `hidden`.

| Pestaña | Ruta y trabajo |
|---|---|
| Resumen | `/api/supervision/resumen`: snapshot, estadísticas, usuarios activos, cálculo de cobertura y prioridades, pacientes de top 10 |
| Responsabilidades | `/api/supervision/responsabilidades`: usuarios no ADMIN y `assignmentOptions`, que vuelve a leer categorías |
| Gestiones y cambios | `/api/supervision/eventos`: últimos 30 eventos y 30 resoluciones, fusionar top 30, garantías/pacientes/importaciones por lotes |

La actividad ya deduplica referencias y usa lecturas por lotes. Sus dos consultas iniciales están escritas con `Promise.all`, pero se ejecutan secuencialmente en la adaptación Apps Script.

La caché general sí preserva las pestañas internas porque conserva el componente SOME completo. **Cambiar otra vez entre pestañas ya montadas no es, por sí solo, dependencia de sus efectos de consulta.** La primera visita a una pestaña distinta sí necesita datos que el Resumen no contiene. No hay caché compartida de resultados de usuarios/categorías entre los endpoints.

Todos esos paneles consumen el mismo `screenRevision` del contenedor SOME. Una invalidación con SOME activo puede refrescar también paneles internos visitados pero ocultos. Después de guardar responsabilidades se marca además `summaryStale`; volver al Resumen incrementa `attempt`, lo que puede repetir una consulta que la invalidación general ya lanzó. Esto es una oportunidad confirmada de eliminar trabajo innecesario, sin suponer que todos los cambios de pestaña actuales hacen siempre un RPC.

Solución específica propuesta: vigencia e invalidación por pestaña y dominio, refrescando al activarse, coalesciendo el refresco tras guardar reglas y reutilizando catálogos/usuarios solo con controles de alcance y versión. Medir por separado primera visita, segunda visita y visita posterior a guardar; no comparar esos tres casos como si fueran equivalentes.

### G. Cerrar sesión e ingresar nuevamente

`closeSession` elimina inmediatamente el usuario de React, retira sus pantallas y activa `signingOut`; solo muestra el login al terminar `logout()`. El RPC de logout borra la sesión servidor y limpia la sesión cliente al recibir respuesta. Aunque no verifica de nuevo el actor, sigue pasando por mantenimiento y el limitador general: normalmente aproximadamente cinco HTTP Firestore, incluido el commit de borrado. Es un conteo estático, no un tiempo medido nuevo.

Volver a entrar paga otra vez validación de credenciales, creación de sesión y primera carga de Dashboard. La caché anterior se descartó intencionalmente. No corresponde «acelerarlo» conservando datos clínicos entre sesiones.

Hay margen en el coste de los controles y en la presentación pública del estado de salida, pero no se debe fingir que el servidor revocó una sesión si no lo confirmó. Si se desacoplara visualmente el logout, también habría que evitar que una respuesta antigua de transporte borre una sesión nueva y comunicar fallos de revocación. El código actual privilegia esperar confirmación.

## 6. Qué es realmente la caché v10 y qué no es

No hay un motor de caché por consultas ni una librería de consultas. Es **retención de componentes React y sus estados** mediante `CachedScreen`.

| Aspecto | Implementación actual |
|---|---|
| Ubicación | Memoria de React: resultados, estados de filtros y referencias del componente |
| Pantallas | Dashboard, Garantías, SOME, Calidad |
| Identidad | Árbol autenticado con clave `user.id + ':' + cacheScope`; `cacheScope` es un digest de ID, rol, `authEpoch`, revisión y reglas |
| Vigencia clínica | `DATA_TTL = 5 * 60_000`; se revisa al activarse el contenedor, no continuamente para cada consulta |
| Refresco | Evento `ges:data-invalidated` incrementa revisión si la pantalla está activa; si está inactiva, queda marcada `dirty` hasta regresar |
| Filtros/orden/página | Estados del componente retenido; Garantías aplica presets nuevos solo al navegar con opciones explícitas |
| Desplazamiento | Referencia de `scrollY` por pantalla y restauración mediante `requestAnimationFrame` |
| Sesión | `AUTH_TTL = 2 * 60_000`, foco, visibilidad, 401 y 403; no es el TTL de datos |
| Datos excluidos | Detalle de garantía, otras páginas no envueltas, histórico de todas las combinaciones de filtros y caché compartida entre endpoints |

Fragmento central de activación:

```tsx
if (dirty.current || Date.now() - refreshed.current >= DATA_TTL
    || day.current !== santiagoDay()) {
  dirty.current = false;
  refreshed.current = Date.now();
  day.current = santiagoDay();
  setRevision(v => v + 1);
}
```

Matices importantes:

1. El reloj se inicia al montar/refrescar, **no cuando termina exitosamente cada consulta**. No es un `staleTime` individual por clave de búsqueda.
2. Cinco minutos no significa consulta automática cada cinco minutos: el contenedor lo revisa al pasar de inactivo a activo. Un clic en la sección que ya está activa no cambia ese booleano.
3. Una revisión nueva vuelve a ejecutar los efectos conectados a `useScreenRevision`, no reutiliza un resultado antiguo por combinación de filtros. No hay deduplicación general de peticiones en curso.
4. `apiRequest` invalida en `finally` las operaciones que clasifica como mutaciones, incluso si fallan. Conserva así seguridad ante una importación parcialmente confirmada, pero la clasificación es amplia: excluye GET/HEAD, `/api/auth/*` y el POST de búsqueda; también invalida por POST de **validación o comparación** de Excel, que no son necesariamente escrituras.
5. En v10 se corrigió la dependencia de Garantías: `screenRevision` refresca la consulta, no reinicia su página. No se debe confundir ese error de la versión intermedia con el código vigente.
6. Los 401 retiran al usuario y sus pantallas. Los 403 disparan comprobación de sesión. Una generación de sesión descarta respuestas de API correspondientes a otro contexto. La navegación también sigue limitada por rol y cada ruta servidor conserva su autorización.
7. La detección de cambios remotos no es instantánea: no hay canal push de revocación ni de importaciones. `cacheScope` cambiado se conoce al validar sesión; el alcance de otras personas puede reflejarse al refrescar datos. No es correcto prometer revocación visual en tiempo cero mientras el cliente está desconectado.
8. El día de Santiago se comprueba al activar y mediante un temporizador mientras la página está visible; el servidor vuelve a calcular estados por fecha civil y rechaza determinados snapshots que cambian de día.
9. No se añadieron persistencias clínicas. El transporte ya usa almacenamiento de pestaña para el bearer y un identificador/hash de reanudación de importación; eso es distinto de persistir resultados clínicos y no se reproduce aquí.

### Bloqueo visual global de autorización

Este fragmento explica una espera que una caché de datos no elimina:

```ts
const verify = async () => {
  // omitiendo guardas y manejo de error
  setBlocked(true);
  const fresh = await getCurrentUser();
  update(fresh);
  validUntil = Date.now() + AUTH_TTL;
  setBlocked(false);
};
// focus() llama verify() sin comprobar si validUntil todavía está vigente.
```

```tsx
<main hidden={gate.blocked}
      style={{ visibility: gate.blocked ? 'hidden' : undefined }}>
  {/* incluye también las pantallas conservadas */}
</main>
```

Hay un temporizador de un segundo que detecta el vencimiento de los dos minutos; no hace un RPC cada segundo. El foco y el regreso a visible pueden iniciar `/me` aunque todavía no hayan vencido esos dos minutos; se coalescen mientras una comprobación ya está en curso. Un fallo de red mantiene los datos ocultos y ofrece reintentar.

**Confirmado:** una comprobación lenta de sesión puede ocultar toda la pantalla sin reconsultar los datos clínicos. **No medido:** frecuencia real de eventos de foco durante el uso afectado. Cualquier ajuste debe definir la ventana aceptable de revocación, conservar la comprobación obligatoria cuando expire la autorización y mantener controles frescos en las escrituras. No se propone quitar `requireActor`, `actorIn` ni aceptar un perfil cliente como autorización.

## 7. Alternativas concretas a evaluar

Los impactos siguientes son cualitativos; no hay mediciones que permitan prometer segundos ahorrados por soluciones aún no implementadas.

| Alternativa | Resuelve principalmente | No resuelve por sí sola | Complejidad orientativa | Reglas Firestore | Spark y correo |
|---|---|---|---|---|---|
| A. Optimizar implementación actual | Demoras de detalle, refrescos innecesarios, fases REST seriales, bloqueo visual | Conserva el salto HTML Service/RPC y límites de Apps Script | Baja en navegación; media/alta en adaptador/transacciones | No precisa abrir acceso cliente | Compatible dentro de cuotas; conserva MailApp |
| B. SDK para Auth y lecturas autorizadas | Evita intermediación en lecturas seleccionadas y permite estado Auth cliente | No abarata automáticamente escritura/Excel/SOME agregado ni la sesión servidor | Alta para autorización, consultas y revocación | Sí, para lecturas directas; no habilitar escrituras sensibles | Auth correo, Firestore y Hosting pueden operar en Spark dentro de límites; MailApp continúa servidor |
| C. React como documento de Hosting | Elimina la navegación/interfaz HTML Service del camino visual inicial | No acelera REST si el backend sigue igual ni proporciona transporte protegido | Media para servir React; alta para conservar comunicación completa | No, si todas las lecturas siguen en servidor; sí si se combina con B | Hosting estático compatible; backend de correo puede permanecer |
| D. Contratos de lectura pequeños y coalescencia selectiva | Menos trabajo obligatorio para mostrar algo útil | No sustituye autorización, coherencia ni un transporte válido | Baja/media, según endpoint | No para variantes servidor | Compatible; no requiere cambiar entrega de correo |

### A. Mejorar la arquitectura actual

Módulos: `CachedScreen`, `use-session-gate`, `api.ts`, `GuaranteesPage`, paneles SOME; para consultas, `clinical.ts`, `supervision.ts`, `Firestore.gs` y el compilador `build.mjs`.

Orden de menor riesgo propuesto:

1. Identificar el disparador de las vueltas lentas: foco/autorización, `dirty`, TTL, día, preset o cambio de scope. Registrar solo motivo, ruta genérica, revisión y duración, sin datos clínicos. El efecto concreto cambia según el disparador; no aplicar una segunda caché a ciegas.
2. Separar invalidaciones por dominio y operaciones realmente mutantes, manteniendo invalidación ante escrituras inciertas. Eliminar el refresco duplicado del Resumen después de cambiar responsabilidades y diferir consultas de pestañas ocultas.
3. Caché acotada de detalle y contrato paginado de eventos, con revisión vigente para gestionar. Dar encabezado rápido a partir del resumen autorizado ya obtenido no equivale a habilitar edición sin detalle fresco.
4. Reutilizar opciones y conteos de listado solo con actor/alcance, criterios, versión de catálogo y día compatibles. No compartir pacientes ni resultados entre usuarios por una clave parcial.
5. Agrupar referencias independientes dentro de transacciones y lotes REST de lectura. Mantener lecturas de actor/mantenimiento del snapshot correspondiente; no memorizarlas entre transacciones independientes como sustituto de autorización.
6. Evaluar `fetchAll` y carga progresiva de Dashboard. Controlar concurrencia, coste de cada nuevo RPC y coherencia de indicadores/urgentes. El `.map` con `Promise.all` del fuente no es la implementación de esa solución.

### B. Arquitectura híbrida con SDK

Módulos: `services/auth.ts`, transporte y gate; servicios de lectura de Dashboard/Garantías/SOME; reglas e índices nuevos si los exige la consulta; proyecciones/ACL y sus actualizaciones en importación, gestión, revisión y administración.

El ID token obtenido por el SDK **no sirve como la sesión propia actual**: `requireActor` busca una sesión de la aplicación en Firestore. Haría falta un intercambio servidor validado o una adaptación explícita, manteniendo perfil/estado/rol y revocación. Cambiar solo el formulario a `signInWithEmailAndPassword` puede dejar casi todo el coste de sesión y sus lecturas; no se presume que elimine los diez segundos.

Para lectura directa, las reglas actuales deniegan todo. No es seguro abrir colecciones y filtrar después en React. Las reglas evalúan el conjunto potencial de una consulta, no filtran documentos de una consulta amplia. Además, el documento completo autorizado puede contener campos que no debían salir; pueden requerirse proyecciones de lectura. [Consultas y reglas](https://firebase.google.com/docs/firestore/security/rules-query).

Conservar los cuatro roles exige políticas por alcance, revocación mediante versión/estado comprobable por reglas y actualización coherente de las ACL al cambiar responsabilidades. Las proyecciones no pueden ser editables por el cliente; las escrituras deben actualizar fuente/proyección atómicamente o denegar hasta recuperar coherencia. Los agregados no pueden revelar conteos fuera del alcance.

No asumir que un ID token revocado desaparece del dispositivo instantáneamente ni que un listener elimina datos ya entregados. Evitar caché clínica persistente por defecto. Mantener importación, decisiones, gestión, auditoría y MailApp en servidor, con límites contra abuso de cuota. El código de piloto local que existe en `spark/pilot/` es experimental y no una autorización de producción ni una solución completa de sincronización.

### C. React servido directamente desde Hosting

Módulos: construcción del cliente, `firebase.json`, CSP, `api.ts`, `spark-transport.ts` y endpoint/puente de Apps Script. La página de entrada se sustituiría por la SPA; el backend de informes no necesita moverse por ese hecho.

`google.script.run` no aparece automáticamente al servir React desde Hosting. Dos posibilidades para evaluar, **ninguna resuelta actualmente**:

- Endpoint Apps Script `doPost` con token validado y protocolo de errores/idempotencia. Hay que probar CORS, preflight, transporte de la credencial y redirecciones. Content Service redirige sus respuestas a una URL de Google de un solo uso; un cliente HTTP que siga redirecciones no demuestra que un `fetch` del navegador supere CORS. No recomendar `mode: no-cors` ni JSONP como autenticación. [Content Service](https://developers.google.com/apps-script/guides/content).
- Un iframe de HTML Service que actúe solo como puente RPC, comunicado con la SPA por `postMessage`. Validar origen exacto, ventana emisora, handshake, nonce, correlación, sesión y límites. Revisar anidamiento real de iframes, permisos de incrustación, clickjacking, CSP y restricciones de navegador. No usar `'*'` para credenciales ni asumir que funciona con la configuración actual de marcos. Aunque desacople la UI, el RPC sigue existiendo para operaciones servidor.

Hosting estático no convierte Apps Script en un proxy autenticado bajo `/api`. Usar rewrites hacia Cloud Functions/Cloud Run no cumple la restricción de no activar facturación: el despliegue de Functions requiere Blaze. [Hosting y Functions](https://firebase.google.com/docs/hosting/functions). La compatibilidad de la opción C con Spark depende de conservar un transporte servidor viable sin introducir esos servicios.

### D. Mejora más acotada antes de cambiar de plataforma

Un primer conjunto útil para comparar esfuerzo sería: corregir invalidaciones excesivas y refresco por pestaña; reutilizar detalle solo dentro de la misma sesión; paginar historial; y reducir los viajes secuenciales de lecturas independientes. Si se requiere mostrar indicadores antes, diseñar una respuesta pequeña específica y medir el coste extra del segundo RPC.

Puede mejorar tareas frecuentes sin migrar autenticación ni reglas. No corrige toda la espera de apertura de HTML Service ni debe presentarse como una solución ya medida. Es complementario de A, no otro backend ni un cambio de permisos.

Spark no significa recursos ilimitados: Auth correo, Hosting y Firestore tienen las condiciones/cuotas aplicables; Apps Script y MailApp tienen cuotas propias y límites de ejecución. No asumir que un nivel gratuito de Functions permite desplegarlo sin Blaze. [Planes Firebase](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans), [cuotas de Apps Script](https://developers.google.com/apps-script/guides/services/quotas).

## 8. Comparación de código con Cosoarm, solo lectura

Se revisaron `src/App.tsx`, los hooks `useArmwrestlers`, `useClubs`, `useClubMembers`, inicializadores de Firebase, configuración de Hosting y reglas locales. No se consultó su base ni se midió su aplicación.

| Aspecto | Cosoarm | MonGES |
|---|---|---|
| Documento React | Hosting sirve `dist` y reescribe rutas a `index.html` | React reside en HTML Service; Hosting sirve entrada y activos |
| Autenticación | SDK `signInWithEmailAndPassword`, `onAuthStateChanged`, `signOut` | Credentials proxy + perfil + sesión propia + RPC + REST |
| Datos | `onSnapshot` de deportistas, clubes y miembros | Consultas servidor, autorización, agregados, conteos y relaciones |
| Continuidad de datos | Hooks en App y listeners vivos | Cuatro pantallas retenidas en memoria, sin listeners de datos |
| Roles/alcance | UI considera administrador al usuario autenticado; reglas locales distinguen administrador | Cuatro roles, alcance por asignaciones y controles transaccionales |
| Permisos de lectura locales | Lectura pública en las colecciones deportivas descritas por sus reglas | Denegación de acceso directo del navegador |

La fluidez percibida es compatible con menos intermediación y datos mantenidos en hooks, pero no demuestra cuánto mejoraría MonGES. Suscripciones completas y una por club pueden aumentar lecturas con volumen. No copiar las reglas públicas ni equiparar «autenticado» con «administrador» en MonGES. Las reglas locales de Cosoarm no prueban cuáles están desplegadas; no se verificaron ni modificaron las reales.

## 9. Cuellos confirmados, hipótesis y comprobación mínima pendiente

**Los tres hallazgos principales son:**

1. Acumulación de HTTP REST síncronos, controles y transacciones por operación: aun optimizado, el Dashboard de referencia necesitó 19 y el listado más opciones 32. El paralelismo aparente del fuente no se conserva en Apps Script.
2. Espera adicional del recorrido HTML Service/RPC y bloqueo de toda la UI al verificar sesión por foco/tiempo. La latencia combinada anterior está medida; la parte exacta de infraestructura/cola no está aislada y la frecuencia del bloqueo en el uso descrito sigue pendiente.
3. Unidad de carga demasiado grande o sin reutilización en ciertos recorridos: detalle siempre nuevo con historial completo, primera visita a cada pestaña SOME y refrescos generales que también afectan a paneles ocultos.

Hipótesis que no se deben convertir en hechos: «Firestore Santiago es lento», «el arranque frío explica todo», «cada clic genera foco», «volver siempre desmonta el listado», «SOME no conserva pestañas», «ExcelJS bloquea el primer login», «el SDK eliminará todos los segundos de autenticación». El código o los datos disponibles no sostienen esas afirmaciones generales.

Para distinguir causas sin repetir toda la batería bastaría una traza anonimizada de cuatro recorridos: listado-detalle-vuelta sin cambios; el mismo después de gestionar; primera/segunda visita a cada pestaña SOME; y regreso tras cambiar de pestaña del navegador. Registrar solo disparador de gate, revisión/dirty/TTL/día, ruta genérica y tiempos de etapas. Si no hubo nueva consulta clínica pero sí `/me`, la corrección es distinta de si se invalidó o desmontó una vista. Para contrastar arquitecturas, usar el mismo fixture sintético, rol, filtros y protocolo y comparar apertura fría separada de navegación caliente.

Este plan de comprobación **no se ejecutó en esta tarea**. Tampoco se ejecutó la suite completa: se preservan las evidencias de publicación y se identifican expresamente sus límites.

## 10. Restricciones para cualquier propuesta de Claude

- No Blaze, Cloud Functions desplegadas ni dependencia implícita de un proxy de pago.
- No reglas públicas ni filtrado de datos no autorizados en el cliente.
- Conservar cuatro roles, alcance, revocación y validación servidor en operaciones sensibles.
- No reutilizar datos clínicos ni credenciales entre sesiones distintas; no persistir caché clínica en el navegador.
- Mantener normalización, clasificación y seguridad del importador Excel; transacciones, idempotencia y revisión optimista de gestiones/Calidad; historial y auditoría.
- Mantener informes, MailApp y la posibilidad de programación semanal. La programación sigue pendiente; no se activó para este diagnóstico.
- Todo piloto debe resolver transporte, coherencia y sincronización de permisos, no solo renderizar una lectura rápida.
- No usar datos de pacientes para benchmarks, ni inferir cuotas/facturación a partir de HTTP. No compartir cuentas privadas ni copiar su configuración.
- Las fuentes oficiales enlazadas sustentan límites de plataforma; los hallazgos específicos de MonGES proceden del código y las mediciones identificadas arriba.

## 11. Preguntas técnicas para la segunda opinión

1. ¿Qué lotes concretos de lecturas de login y autorización reducirían viajes sin perder las relecturas transaccionales necesarias? ¿Cómo conservar el bloqueo de recuperación y los límites de abuso?
2. ¿Conviene un adaptador explícito `fetchAll` por fase, en lugar de intentar simular Promises en este compilador? ¿Cómo limitar concurrencia y verificar coherencia?
3. ¿Qué contrato permitiría mostrar indicadores antes que urgentes sin duplicar demasiados controles ni mezclar días/versiones?
4. ¿Qué reutilización de catálogo, conteo y cursor reduce el listado conservando filtros y total exacto? ¿Qué key mínima segura necesita cada resultado?
5. ¿Cómo modelar caché acotada de detalle e historial paginado, separando lectura rápida de autorización/revisión fresca para escribir?
6. ¿Cómo evitar que foco o un refresco de responsabilidades provoquen esperas globales o consultas de pestañas ocultas, conservando una ventana explícita y comprobable de revocación?
7. ¿Qué lecturas de un piloto SDK realmente evitan el servidor, con reglas que representen los cuatro roles y sus asignaciones? ¿Cómo mantener ACL/proyecciones sin funciones de pago y sin ampliar acceso por fallos parciales?
8. ¿Aporta suficiente un login SDK si se conserva la sesión propia y sus 14 HTTP de referencia? ¿Qué cambios adicionales serían necesarios para que el beneficio sea real?
9. Si React sale de HTML Service, ¿cuál es el transporte protegido viable hacia Apps Script en navegadores reales, con CORS/iframes, revocación, idempotencia y Spark? ¿Qué prueba mínima descartaría una vía inviable?
10. ¿Qué alternativa debe probarse primero y qué evidencia medible justificaría pasar de un ajuste local a un cambio arquitectónico?

## 12. Pregunta principal para Claude

Considerando que MonGES utiliza React, Firebase Spark, Apps Script HTML Service y Firestore REST, y que la reducción de consultas mejoró el rendimiento pero no solucionó las esperas iniciales, ¿qué cambios de arquitectura o implementación recomendarías para lograr una experiencia significativamente más rápida sin perder seguridad, funcionalidades, auditoría ni automatización semanal de correos, y sin necesitar Blaze?

Prioriza soluciones concretas que puedan implementarse y comprobarse, comenzando por las que requieren menos esfuerzo y presentan menor riesgo.
