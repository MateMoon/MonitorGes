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

Los fallos anteriores al envío admiten hasta cinco intentos, separados al menos cinco minutos. El recuperador horario reutiliza la reserva semanal. Un envío iniciado cuyo resultado no se puede confirmar queda `INCIERTO`; no se reenvía automáticamente. Una reserva abandonada se cierra como incierta y libera el usuario, incluso si pertenece a otra semana. No se inventan informes enviados en semanas sin ejecución.

Funciones privadas preparadas:

- `simularInformeSemanal_()`: ejecución manual sin correo, aun con automatización deshabilitada.
- `ejecutarInformeSemanal_()`: respeta el interruptor y modo configurados.
- `instalarActivadores_()`: exige habilitación explícita; crea de forma idempotente lunes 08:00–09:00 Santiago, recuperación horaria y mantenimiento diario. No borra otros activadores del propietario.
- `mantenimientoGes_()`: limpieza técnica y recuperación de cambios Auth, sin borrar garantías o auditoría.
- `enviarPruebaFicticia_()`: prueba manual privada a un único correo autorizado, con datos literales ficticios y autorización de un solo uso; no activa el envío semanal.

No se instalaron estos activadores en Google. Las cuotas y el horario aproximado siguen sujetos al proveedor; no hay promesa de entrega o gratuidad perpetua.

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
