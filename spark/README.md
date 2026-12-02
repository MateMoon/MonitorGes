# Monitor GES: runtime Spark + Apps Script

Implementación local del Monitor completo reutilizando los servicios de `functions/src/` y los componentes React existentes. No sustituye ni elimina Functions v2 o PostgreSQL. El prototipo de `prototypes/spark-apps-script/` queda conservado como referencia; sus límites de catálogo agregado no se trasladan a este runtime.

## Construir y probar

Desde la raíz, con dependencias de raíz, `backend/` y `functions/` instaladas:

```powershell
npm run spark:build
npm run spark:test
node spark/scripts/prepare-settings.mjs
```

Se requiere Node 24 para el arnés, JDK 21 para Firestore y Chrome para la prueba visual. Los puertos de prueba son Auth 9199, Firestore 8180, hub 4410 y logging 4510. El runner no detiene procesos ajenos para liberar puertos. El ID siempre es `demo-ges-spark`, ambos servicios deben estar en loopback y el transporte del arnés rechaza solicitudes externas. No importa `backend/.env` ni conecta a PostgreSQL.

El ensayo es integración contra Auth/Firestore emulados y ejecución de los mismos `.gs` preparados para publicación en un arnés V8. La interfaz usa un sustituto local de `google.script.run`. **No equivale a ejecutar Apps Script, OAuth/IAM, activadores o Gmail en Google.** La verificación alojada requiere la autorización de publicación solicitada por el usuario.

`generated/` contiene código y configuración compilados, fuera de Git. `.state/` contiene únicamente artefactos de prueba ficticios y configuración local de MonGes preparada a partir de la clave web existente; no se imprimen claves. Los datos clínicos de QA no se leen ni se exportan.

## Distribución implementada

La aplicación React completa se sirve mediante **Apps Script HTML Service**. Firebase Hosting publica una entrada con enlace al `/exec` de esa aplicación. Hosting no ejecuta una API ni apunta a Functions; tampoco se afirma que el React sea servido directamente desde Hosting en esta variante.

React mantiene menú, pantallas, formularios, filtros y modal. `src/services/api.ts` selecciona el adaptador únicamente al compilar con `VITE_RUNTIME=apps-script`; la compilación habitual conserva el transporte HTTP anterior. `google.script.run` comunica la interfaz con `gesRequest`, evitando una API CORS improvisada, redirecciones de Content Service o tokens en URL. Se conserva la protección de encuadre predeterminada de HTML Service: no se configura `ALLOWALL`.

La sesión opaca se genera mediante HMAC-SHA256 con un secreto privado de 256 bits preparado con Node crypto, nonces y tiempo. Se guarda en memoria y `sessionStorage` de esa pestaña, con vencimiento de ocho horas y revocación persistente. Se comprueban sesión, perfil vigente, rol y estado de Authentication en servidor. Esta variante no usa cookies HttpOnly: necesita revisar el comportamiento real del almacenamiento en el sandbox de Google y mantener protección frente a XSS. Si `sessionStorage` está bloqueado, funciona en memoria y exige volver a ingresar al recargar.

## Reutilización del servidor

`scripts/build.mjs` transforma con el AST de TypeScript los servicios propios de `functions/` y los validadores de `backend/` a llamadas síncronas, y los empaqueta con esbuild. No modifica sus fuentes ni carga Prisma. Las operaciones asíncronas de Firestore se sustituyen por REST síncrono; los `Promise.all` propios pasan a evaluarse secuencialmente. La fecha civil se obtiene mediante `Utilities.formatDate` con Santiago. Se reducen construcciones de clases a ES2019 para evitar incompatibilidades conocidas del V8 alojado.

`Firestore.gs` implementa la superficie utilizada por esos servicios: referencias, subcolecciones, consultas, cursores, agregación de conteos, incrementos, lotes y transacciones REST. Emplea `beginTransaction`, lecturas con token transaccional y `commit`; reintenta abortos con `retryTransaction`, espera y variación aleatoria. Rechaza lecturas después de comenzar las escrituras. Las decisiones y gestiones conservan versiones, evidencias, controles de paciente e idempotencia del backend existente.

`Auth.gs` usa correo/contraseña de Firebase Authentication y operaciones administrativas REST. Verifica la credencial con Authentication antes de crear una sesión; no autoriza por decodificar un JWT. La identidad OAuth del propietario solo se utiliza en servidor y debe tener los permisos IAM mínimos de Firestore y administración Auth. No hay claves privadas, contraseñas SMTP ni cuentas de servicio en React.

El único despachador público es `gesRequest`; sus rutas comprueban autenticación y permisos. Las herramientas administrativas y activadores terminan en `_`, por lo que no se invocan desde `google.script.run`. La creación del primer ADMIN es una herramienta privada, no una ruta pública. `doGet` entrega únicamente la interfaz de ingreso.

Para seleccionar el alta inicial desde el editor se usa únicamente antes de publicar el archivo temporal `editor/InicioAdministracion.gs`, cargado mediante `sync-apps-script.mjs --prepare-initial-admin`. Su función visible `ejecutarAltaInicialMonGes` exige la cuenta dedicada activa/efectiva y un único intento protegido por bloqueo. No se copia a `generated/`; la sincronización de publicación lo elimina y verifica los siete archivos y los dos RPC permitidos. El runtime y los informes comprueban la identidad efectiva Google, sin sustituir la autorización Firebase de los usuarios clínicos.

Las reglas Firestore continúan denegando todo acceso directo. `generated/firestore.rules` y los índices son copias de los existentes, sin cambios de permisos. El adaptador REST usa IAM; las reglas no sustituyen sus comprobaciones de roles. El límite global de RPC es compartido entre los cinco usuarios, además de los límites de intentos de acceso existentes.

## Excel e integridad

El navegador abre el contenedor XLSX con ExcelJS. El servidor recibe celdas, vuelve a validar todos los campos y aplica la política original antes de escribir. La importación usa las mismas colecciones por documento de la versión Firebase: pacientes, garantías, índices, agregados, progreso, errores y filas retenidas. No hay una tabla agregada limitada a 200 garantías como en el prototipo.

Se conservan actualización segura, clasificación global de contradicciones, repeticiones equivalentes, candidatas, MISMA, ACTUALIZAR y DISTINTA, justificación, evidencia, versiones y auditoría. Se guarda progreso por paciente y se continúa automáticamente en lotes de hasta 12 grupos. El corte preventivo se realiza entre transacciones; el resultado final se confirma solo después del último grupo. El checkpoint local permite reanudar con el mismo archivo/cuenta tras recargar. Si el almacenamiento está bloqueado o se cambia de navegador, se puede introducir el ID pendiente del historial. No se debe cambiar de archivo para reintentar una importación interrumpida.

Límites preventivos: XLSX de 10 MB, hasta 2.000 filas por hoja/50 columnas, RPC de 2,5 millones de caracteres, consultas de hasta 5.000 resultados y hasta 450 escrituras por transacción. El presupuesto de ejecución se corta antes de seis minutos; un grupo de paciente que exceda el tamaño transaccional se rechaza, sin fingir que se guardó. Estos límites no certifican que cualquier archivo de ese tamaño termine dentro del tiempo de Google.

No se guarda el Excel completo. La huella identifica las celdas normalizadas recibidas y los metadatos del archivo, **no los bytes originales del XLSX**. Se registra atómicamente `formatoHuellaArchivo=CELDAS_CANONICAS_SPARK_V1` para distinguir esa evidencia de importaciones Node anteriores. La evidencia retenida y las decisiones sí quedan en Firestore. Si se exige una huella criptográfica del archivo original validada en servidor, esa equivalencia con el importador Node queda pendiente: una huella calculada solo en el navegador no la acredita.

## Informes y automatización

`Automation.gs` implementa un corte semanal, reserva persistente por semana/destinatario/modo, fecha efectiva fijada en la primera ejecución, selección por responsabilidades, exclusión de cumplidas y HTML original adaptado a «Informe semanal». Mantiene fechas límite, días restantes y estados.

Por defecto omite RUT, nombres, tipo específico y establecimiento del correo; no elimina fechas o plazos. Incluir identificadores necesita una autorización adicional explícita. La cuenta personal Gmail y sus condiciones de uso todavía requieren aprobación institucional para información sanitaria, incluso para evaluar qué datos mínimos pueden comunicarse.

El modo predeterminado es `SIMULACION`: escribe `SIMULADO` y nunca llama a MailApp. El modo `REAL` requiere dos propiedades explícitas, está prohibido en proyectos demo y comprueba cuota antes de enviar. MailApp devuelve aceptación de la solicitud, no prueba de entrega: el estado se llama `ACEPTADO_PROVEEDOR`, no `ACEPTADO_SMTP`. La etiqueta nueva se muestra en Gestión de usuarios.

Los fallos anteriores al envío admiten hasta cinco intentos, separados al menos cinco minutos. Una nueva invocación privada reutiliza la reserva semanal; el instalador ya no crea recuperadores horarios. Con un único activador semanal, los pendientes por cuota, tiempo o fallo deben revisarse y recuperarse manualmente esa semana. Un envío iniciado cuyo resultado no se puede confirmar queda `INCIERTO`; no se reenvía automáticamente. Una reserva abandonada se cierra como incierta y libera el usuario, incluso si pertenece a otra semana. No se inventan informes enviados en semanas sin ejecución.

Funciones privadas preparadas:

- `simularInformeSemanal_()`: ejecución manual sin correo, aun con automatización deshabilitada.
- `ejecutarInformeSemanal_()`: respeta el interruptor y modo configurados.
- `instalarActivadores_()`: exige habilitación explícita y continuidad OAuth confirmada; crea un único activador semanal, lunes 08:00–09:00 Santiago, conservando su ID. Rechaza activadores anteriores sin registro o duplicados; no los borra ni adopta una programación que no puede verificar.
- `mantenimientoGes_()`: limpieza técnica y recuperación de cambios Auth, sin borrar garantías o auditoría.
- `enviarPruebaFicticia_()`: prueba manual privada a un único correo autorizado, con datos literales ficticios y autorización de un solo uso; no activa el envío semanal.

No se instalaron estos activadores en Google. Las cuotas y el horario aproximado siguen sujetos al proveedor; no hay promesa de entrega o gratuidad perpetua.

El piloto semanal usa el mismo motor de reservas, intentos y HTML. `GES_WEEKLY_SCOPE=PILOTO` exige el único destinatario `pruebassmpt@gmail.com`, omite identificadores y lee por ID solo las dos garantías ficticias originales y sus pacientes, revalidando su procedencia. No modifica cuentas, permisos ni responsabilidades. Guarda el bloqueo de este destinatario de ensayo en `controlesRuntime/informeSemanalPiloto`; no crea un usuario Firebase. Las reservas y ejecuciones piloto tienen un espacio separado del envío operativo. Cada invocación conserva evidencia en `ejecucionesSemanales/{id}/ejecuciones/{uuid}`.

El cambio a `OPERATIVO` con correo REAL exige además `GES_WEEKLY_OPERATIONAL_AUTHORIZED=true`. Esto no autoriza por sí mismo destinatarios: continúan las reglas originales de perfil activo, Auth, responsabilidades y configuración. El procedimiento, las propiedades y los pasos sujetos a autorización están en `INFORMES_SEMANALES.txt`. La herramienta temporal `editor/AutomatizacionSemanal.gs` se prepara exclusivamente en HEAD privado y bloquea cualquier publicación mientras esté presente.

## Archivos principales

| Archivos | Responsabilidad |
|---|---|
| `src/entry.ts`, `src/platform.ts` | Rutas existentes, límites y adaptación del contrato HTTP a RPC |
| `src/Firestore.gs`, `src/Auth.gs` | Persistencia transaccional y proveedor de identidad |
| `src/Runtime.gs`, `src/Automation.gs` | Fachada pública, herramientas privadas e informes semanales |
| `scripts/build*.mjs` | Servicios portables y React integrado en HTML Service |
| `test/` | Integración, concurrencia, Chrome y persistencia después del reinicio |
| `firebase.json`, `appsscript.json`, `.claspignore` | Publicación separada, sin Functions |
| `scripts/prepare-settings.mjs` | Propiedades privadas locales, sin imprimir claves ni conectarse a Google |
| `scripts/prepare-hosting.mjs`, `scripts/Publish-Hosting.ps1` | Entrada Hosting y procedimiento de publicación futura autorizada |

La comparación funcional previa está en [ENTREGA.md](ENTREGA.md). Los pasos manuales, propiedades e IAM están en [DESPLIEGUE.md](DESPLIEGUE.md). La preparación actual, comprobaciones reales de solo lectura, lotes reanudables, respaldo cifrado y pasos sujetos a autorización están en [PRIMER_DESPLIEGUE.md](PRIMER_DESPLIEGUE.md).

## Páginas públicas y propuesta de privacidad

La optimización de consultas posterior a la versión 5 está preparada únicamente en local. Las mediciones comparables, límites del arnés, evaluación del SDK y condiciones para una publicación están en `performance/INFORME.txt` y `performance/results.json`. `node spark/scripts/run-performance.mjs` repite las comparaciones con los snapshots privados anteriores y exclusivamente con emuladores; reinicia solo el proyecto demo de pruebas. El SDK añadido es una dependencia de desarrollo y `pilot/firestore.rules` no forma parte de la configuración de despliegue.

`hosting/index.template.html`, `hosting/privacidad.html` y `hosting/styles.css` son las fuentes versionables de la información pública. No incluyen formularios, SDK, analítica ni acceso a registros. La portada conserva «Abrir Monitor GES» hacia el `/exec` publicado. La política está marcada como borrador; responsable, contacto, fundamento/autorizaciones, condiciones de proveedores, destinatarios, conservación y atención de solicitudes necesitan confirmación antes de aprobar su texto definitivo.

`scripts/prepare-hosting.mjs URL_EXEC_EXISTENTE` genera los archivos en `generated/hosting`. Conserva los recursos con hash de React, copia los artefactos de `generated/split/hosting/app` sin borrar los anteriores y rechaza sobrescribir un recurso con bytes distintos y el mismo nombre. No recompila React ni modifica o publica Apps Script. Antes de una futura publicación hay que comprobar que los artefactos corresponden a la versión web vigente; no reemplazarlos por una compilación nueva de la aplicación.

La configuración que corresponde a Spark es **`spark/firebase.json`**, no el `firebase.json` raíz de la alternativa Functions. Usa rewrites exactos de `/privacidad` y `/privacidad/` a `/privacidad.html`, sin fallback global a login. Conserva CORS y caché inmutable para `/app/assets/**`, como en el Hosting publicado; esas cabeceras solo corresponden a archivos públicos y no conceden acceso a Firestore. Las páginas informativas y su CSS se revalidan en caché.

Desde la raíz del repositorio:

- `npm --prefix spark run hosting:test`: ocho pruebas con el emulador real de Hosting y Chrome de escritorio/móvil, rutas 200/404, navegación, recarga, estilos, CORS y conservación de los bytes de React.
- `npm --prefix spark run hosting:preview`: inicia solo Hosting en `http://127.0.0.1:5095`; la propuesta se revisa en `/privacidad`. No inicia Auth, Firestore ni Functions. Usa el proyecto demo `demo-monges-public` y deja `npm run dev` sin cambios.

En Windows el lanzador local normaliza únicamente los resultados URL de `glob-slasher` del emulador: su conversión a barras inversas impide aplicar cabeceras mediante minimatch. No modifica Node, las dependencias instaladas ni los artefactos que se publicarán. La previsualización aplica las mismas rutas y cabeceras de `spark/firebase.json`.

**Publicado desde v14:** portada y `/privacidad`, esta última como borrador explícito. Sigue pendiente confirmar responsable, contacto y demás definiciones institucionales. Su publicación no autoriza datos clínicos reales ni envíos operativos. No usar `Publish-Hosting.ps1` para actualizar estas páginas: su flujo anterior incluye reglas e índices.

## Alcance clínico y auditoría de permisos

| Rol | Garantías, Dashboard y gestiones | Supervisión y Calidad | Importación |
|---|---|---|---|
| ADMIN | Global | Global; administra responsabilidades | Global |
| COORDINADOR_SOME | Solo sus reglas | Mantiene ambas funciones; registros clínicos filtrados; responsabilidades en lectura | Solo filas y antecedentes autorizados |
| PROFESIONAL | Global, conservando la política existente | Sin acceso | Capacidad existente |
| LECTOR | Solo sus reglas; sin escrituras | Sin acceso | Sin acceso |

`clinical-access.ts` aplica el mismo alcance en servidor. Los criterios no vacíos
de una regla se combinan con AND; varias reglas con OR. Se normalizan según el
normalizador existente. Una regla completamente vacía se rechaza; reglas ausentes
o inválidas nunca conceden acceso global a Coordinador o Lector.

Solo ADMIN cambia responsabilidades, roles y configuración global de correo.
El Coordinador conserva la consulta administrativa de los funcionarios y sus
reglas como función de supervisión; esa excepción no incluye garantías ni datos
de pacientes de otros alcances. Queda pendiente decidir si se desea delegarle
alguna edición de responsabilidades ajenas: por ahora no se permite autoasignarse
ni ampliar a otro usuario su acceso. También queda pendiente decidir si el
alcance global actual de PROFESIONAL debe restringirse en otra etapa.

Los informes del Coordinador requieren recepción habilitada y reglas válidas.
Su contenido y huella de configuración usan esas reglas; las vistas previas y los
resultados ajenos quedan reservados a ADMIN. No cambia el formateador ni MailApp.
El destinatario técnico del piloto tiene una regla ficticia explícita para seguir
siendo elegible; continúa leyendo exclusivamente sus dos garantías verificadas.
La programación, las reservas y las condiciones de habilitación no cambian.

Las filas retenidas y sus candidatas deben quedar completamente dentro del
alcance del revisor. Casos transversales se dejan a ADMIN. La importación también
exige ADMIN cuando modificar un paciente compartido pudiera afectar garantías
ajenas. La verificación inicial precede a las escrituras y se repite dentro de
las transacciones. El historial de importación restringido muestra solo cargas
del propio usuario. No se necesitan migraciones ni índices nuevos.

Los historiales sin índice de alcance se filtran en servidor por lotes de 100,
con un máximo explícito de 5.000 antecedentes por consulta. Al superarlo se
responde 413; nunca se devuelve un total parcial como si fuera completo.

Cambiar responsabilidades incrementa revisión y época de sesión. Las sesiones
anteriores de Coordinador exigen volver a ingresar al introducir esta política;
los cursores y la caché incorporan versión de política, usuario y alcance. Antes
de devolver una consulta se comprueba que el perfil no haya cambiado. En React,
la caché clínica sigue siendo solo en memoria. La autorización se revalida al
volver al foco y cada dos minutos: al detectar revocación se retiran los datos;
si vence esa vigencia y la revalidación falla, se bloquea la pantalla. No existe
notificación instantánea entre navegadores: el bloqueo visual depende de esa
revalidación, mientras que el servidor rechaza la sesión revocada inmediatamente.

Prueba aislada: `clinical-scope-suite.mjs` dentro de Auth/Firestore Emulator,
proyecto `demo-ges-spark`. Incluye los cuatro roles, HTTP manipuladas, correo
simulado, decisiones, revocación, Chrome y las regresiones afectadas.

Recuperación: `publish-clinical-scope.mjs prepare` conserva v14, el editor privado
y los 94 archivos de Hosting con sus hashes en `.state/clinical-scope-release/`.
`prepare-scope-rollback.mjs` genera y prueba un artefacto de recuperación local.
La fase `rollback --authorized-clinical-scope-publication` restaura v14 mediante
una versión nueva de emergencia con acceso temporal solo para ADMIN y envío
operativo real pausado: restaurar sin condiciones v14 reabriría sus defectos de
autorización. El piloto permanece limitado a sus datos ficticios. Este modo es
exclusivamente para recuperar el servicio ante una regresión grave, mientras se
corrige; no es la política normal publicada. No borra datos, sesiones ni auditorías;
no cambia OAuth, facturación, reglas o índices.
