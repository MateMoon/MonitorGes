# Monitor GES: ejecución local y despliegue Firebase

El destino de esta variante es Hosting + Functions v2 + Authentication + Firestore. No usa PostgreSQL en producción. El backend anterior permanece como referencia de reglas y pruebas, y la copia externa sigue siendo el respaldo. El usuario creó MonGes (`monges-4fb7c`), vinculado localmente el 27 de noviembre de 2026. No se ha autorizado ni ejecutado un despliegue.

## Windows PowerShell: entorno local

Instalar Node.js 22 LTS y JDK 21. En esta estación hay un JDK portátil verificado bajo `.cache/firebase-java`; no se incluye en Git. El CLI instalado localmente en `functions/node_modules` evita instalaciones globales.

Desde la raíz:

```powershell
npm ci
npm --prefix functions ci
npm run firebase:test:guards
npm run firebase:build
powershell -NoProfile -ExecutionPolicy Bypass -File functions/scripts/emulators.ps1 -Test
```

La última orden inicia Authentication, Firestore, Functions y Hosting con `demo-monitor-ges`, ejecuta las integraciones y apaga los emuladores. Luego inicia nuevamente Auth/Firestore desde una exportación sintética y compara las colecciones y cuentas antes/después. La exportación queda en `.tmp-firebase-persistence-*`, excluida de Git. Las guardas impiden combinar proyecto real y emuladores, y rechazan SMTP habilitado en pruebas.

En Windows, si el CLI completa la instantánea pero falla al renombrar su carpeta temporal, la prueba copia únicamente esa nueva exportación con manifiesto completo y exige la misma restauración/comparación posterior. No considera el fallo de renombrado una prueba de respaldo utilizable por sí solo. PowerShell lee las rutas en UTF-8 para admitir el nombre de este proyecto.

Para uso interactivo:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File functions/scripts/emulators.ps1
```

Abrir `http://127.0.0.1:5000`. Vite en 8443 también envía `/api` a Hosting local. No se consulta el backend QA de 3001. El frontend conserva sus componentes y el modal aprobado.

La primera cuenta local se crea con `functions/lib/bootstrap.js`, siguiendo el procedimiento de entrada estándar más abajo, y usando proyecto demo y ambos hosts de emulador. No hay cuentas ni contraseñas predefinidas en el runtime. Los tests crean sus propias cuentas temporales.

El comando interactivo no conserva datos al detenerse salvo que se utilice exportación. Para persistir exclusivamente datos sintéticos puede utilizarse el CLI con `--export-on-exit ../emulator-data --import ../emulator-data` después de crear una exportación inicial. Esa carpeta está excluida de Git. Nunca reutilizar exportaciones reales en pruebas.

## Preparación del proyecto real: intervención institucional

1. Obtener autorización institucional para proveedor, región, datos sanitarios, administración, correo, conservación y respaldos. Confirmar conectividad desde todos los establecimientos.
2. En Firebase Console crear un proyecto dedicado. No seleccionar automáticamente proyectos de otras aplicaciones. Anotar el ID exacto y elegir la ubicación de Firestore antes de crearlo; no se cambia directamente después.
3. Habilitar Authentication, proveedor correo/contraseña. No se habilita registro público desde la aplicación.
4. Habilitar Firestore Standard. La configuración inicial de Functions usa `southamerica-west1`; cambiarla junto al rewrite de Hosting si se autoriza otra región.
5. Asociar Blaze solo con autorización de facturación. Functions, Scheduler y respaldos pueden producir cargos aunque las operaciones básicas estén bajo cuota. Los presupuestos ordinarios son alertas; no garantizan gasto cero. Los límites de instancias tampoco constituyen un techo monetario.
6. Configurar presupuesto, alertas y destinatarios operativos en Cloud Billing. Revisar también Artifact Registry, compilaciones, secretos, registros, red, almacenamiento de respaldo y SMTP.

Iniciar sesión y vincular el proyecto con comandos explícitos:

```powershell
& .\functions\node_modules\.bin\firebase.cmd login
& .\functions\node_modules\.bin\firebase.cmd projects:list
& .\functions\node_modules\.bin\firebase.cmd use --add
```

Usar `.firebaserc.example` como referencia; `.firebaserc` no se versiona. Cada despliegue debe indicar `--project ID_AUTORIZADO` para evitar depender de un alias accidental.

## Configuración y secretos

Configurar `APP_ORIGINS` con los orígenes HTTPS exactos de Hosting/dominio institucional, sin barra final. Configurar `APP_WEB_API_KEY` con la clave pública Web de ese proyecto. El prefijo `FIREBASE_` está reservado por Functions y no se utiliza para este parámetro.

### Inicio de sesión y administración de usuarios

Habilitar **Correo electrónico/contraseña** en Authentication es necesario. Además, obtener la clave pública de la aplicación Web en Configuración del proyecto → General y establecer `APP_WEB_API_KEY` para el mismo proyecto que ejecutará Functions. No utilizar una clave de cuenta de servicio en este parámetro. MonGes ya está vinculado y la clave pública fue obtenida por el CLI y guardada en el archivo local de parámetros reales. No se han probado credenciales de usuarios de la aplicación contra servicios reales.

El formulario **Usuario o correo electrónico** admite las dos opciones. El servidor resuelve cualquiera de esos identificadores al correo del perfil y llama al proveedor `accounts:signInWithPassword` de Firebase; el nombre de usuario no es un proveedor alternativo ni una contraseña local. Functions verifica el ID token con Admin SDK, comprueba que su UID coincide con el del perfil autorizado y crea una cookie de sesión HttpOnly. Los tokens de Firebase y las contraseñas no se devuelven al frontend ni se guardan en Firestore.

Cada petición protegida comprueba la sesión, perfil activo, rol, revocación y estado vigente en Authentication. Una cuenta creada únicamente en la consola Auth, sin perfil de aplicación autorizado, no puede ingresar. El administrador inicial se crea con el bootstrap de esta guía; después, únicamente ADMIN administra las cuentas desde Gestión de usuarios.

| Rol | Garantías / Dashboard | Importar / gestionar garantías | Calidad de datos / SOME | Gestión de usuarios |
|---|---|---|---|---|
| ADMIN | Acceso global | Sí | Sí | Sí |
| COORDINADOR_SOME | Acceso global | Sí | Sí | No |
| PROFESIONAL | Acceso global | Sí | No | No |
| LECTOR | Solo sus responsabilidades efectivas | No | No | No |

Crear un usuario o cambiar su contraseña utiliza Firebase Authentication. Cambiar correo o estado sincroniza Auth y el perfil conservando el UID. La desactivación impide ingresar y revoca las sesiones; al reactivar se exige un nuevo login. Cambiar contraseña invalida las sesiones anteriores y la contraseña previa. Cerrar sesión elimina la sesión del servidor y borra la cookie. Se conserva la protección anterior: Gestión de usuarios no permite quitar el rol ADMIN ni desactivar una cuenta administradora activa, aunque exista otro administrador.

Si falta la clave o el proveedor está deshabilitado/mal configurado, la API devuelve `AUTH_NOT_CONFIGURED` (503) sin publicar detalles del proveedor; no acusa una contraseña incorrecta. Una contraseña errónea, cuenta desconocida o deshabilitada recibe el mismo error genérico 401. Fallos de red/proveedor se informan como indisponibilidad y se conservan los límites de intentos.

Referencias del contrato utilizado: [correo/contraseña por REST](https://firebase.google.com/docs/reference/rest/auth#section-sign-in-email-password), [verificación de ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens) y [administración de usuarios](https://firebase.google.com/docs/auth/admin/manage-users).

Mantener inicialmente:

```text
AUTO_EMAIL_ENABLED=false
AUTO_EMAIL_TIME=08:00
```

El horario corresponde a America/Santiago. No copiar `backend/.env`, `DATABASE_URL`, contraseñas ni credenciales SMTP de QA. No exportar secretos al bundle React. El build Firebase fija `VITE_API_URL` vacío para que las llamadas usen `/api` del mismo origen.

El secreto `SMTP_CREDENTIALS` contiene un JSON con `host`, `port`, `user`, `pass`, `from`. Se aceptan 465 con TLS o 587 con STARTTLS obligatorio y validación del certificado. Consultar con informática las restricciones de salida y autorización del remitente. Se configura mediante entrada interactiva, sin introducir el JSON en argumentos ni en archivos del repositorio:

```powershell
& .\functions\node_modules\.bin\firebase.cmd functions:secrets:set SMTP_CREDENTIALS --project ID_AUTORIZADO
```

La función HTTP no monta ese secreto. Solo lo monta el programador. No usar credenciales Owner en el navegador ni incorporar claves JSON de cuentas de servicio al repositorio.

Crear manualmente dos cuentas de servicio dedicadas en IAM, sin rol Editor/Owner, y configurar sus correos completos como parámetros de Functions:

| Parámetro | Uso | Permisos de ejecución |
|---|---|---|
| `APP_SERVICE_ACCOUNT` | API y mantenimiento | `roles/datastore.user`, `roles/firebaseauth.admin` |
| `REPORT_SERVICE_ACCOUNT` | Informes programados | `roles/datastore.user`, `roles/firebaseauth.viewer`; `roles/secretmanager.secretAccessor` exclusivamente sobre `SMTP_CREDENTIALS` |

Los valores de ejemplo pertenecen al proyecto demo y deben sustituirse. El operador de despliegue necesita autorización para utilizar esas identidades; no se le concede automáticamente desde la aplicación. Revisar además los permisos de agentes administrados, compilación y Scheduler siguiendo el diagnóstico del CLI. La cuenta del informe verifica en Auth que cada destinatario siga habilitado antes de enviar. Firestore Admin omite las reglas del cliente: IAM y el control del código desplegado son parte de la protección.

Las búsquedas del frontend envían RUT/nombre por POST para evitar incluirlos en URLs. La aplicación no registra cuerpos, cabeceras ni excepciones crudas. Revisar además las políticas de Cloud Logging y del proxy: los registros administrados pueden capturar URLs de clientes externos y no obedecen al logger de Fastify. Configurar acceso, retención y exclusiones de registros de solicitudes según la política institucional, preservando la auditoría clínica en Firestore.

## Administrador inicial

La herramienta administrativa usa Application Default Credentials del operador autorizado. No es un endpoint público. Instalar/configurar Google Cloud CLI y autenticarse con la identidad institucional autorizada cuando se trate del proyecto real. No ejecutar esta parte durante pruebas ficticias.

```powershell
gcloud auth application-default login
$env:GCLOUD_PROJECT = 'ID_AUTORIZADO'
$securePassword = Read-Host 'Contraseña inicial del administrador' -AsSecureString
$initialPassword = [Net.NetworkCredential]::new('', $securePassword).Password
$adminInput = @{
  username = 'USUARIO_ADMIN_AUTORIZADO'
  nombre = 'NOMBRE_AUTORIZADO'
  apellido = 'APELLIDO_AUTORIZADO'
  email = 'CORREO_AUTORIZADO'
  password = $initialPassword
  confirmation = 'CREAR_ADMIN_EN_ID_AUTORIZADO'
}
$gesOriginalOutputEncoding = $OutputEncoding
try {
  $OutputEncoding = [Text.UTF8Encoding]::new($false)
  $adminInput | ConvertTo-Json -Compress | node functions/lib/bootstrap.js
} finally { $OutputEncoding = $gesOriginalOutputEncoding }
Remove-Variable initialPassword, adminInput, securePassword
```

La herramienta rechaza crear otro administrador inicial si ya existe uno activo. Crea la cuenta Auth deshabilitada y la habilita después de guardar el perfil y las identidades únicas. Si se confirma el perfil pero falla Auth, queda deshabilitada: el operador debe revisar esa cuenta en Authentication, sin repetir ni sobrescribir la auditoría. No se trasladan hashes scrypt de PostgreSQL.

## MonGes vinculado: estado y primera publicación de prueba

Vinculación local realizada el 27 de noviembre de 2026, sin desplegar ni habilitar facturación:

| Elemento | Estado verificado |
|---|---|
| Proyecto | MonGes, ID `monges-4fb7c` |
| CLI | 15.37.0, cuenta dedicada seleccionada para esta carpeta |
| Aplicación Web | Registrada en el mismo proyecto; configuración recuperada por el CLI |
| Firestore | `(default)`, Standard/Native, `southamerica-west1`, cuota gratuita |
| Authentication | Autenticación por correo habilitada; no se probaron usuarios de aplicación reales |
| Facturación | `billingEnabled=false`; no se asoció cuenta de facturación |
| Reglas/índices | Archivos locales revisados; 46 índices y siete exclusiones pendientes de publicar |
| Identidades de ejecución | Nombres reales configurados; cuentas/IAM todavía pendientes de crear |
| Correo | `AUTO_EMAIL_ENABLED=false`; sin credenciales SMTP reales ni secreto creado |

La configuración específica está en `.firebaserc`, `functions/.env.monges-4fb7c`, `.env.production.local` y `.firebase/real-project-link.json`, excluidos de Git. El frontend solo necesita `VITE_API_URL=`: usa `/api` del mismo origen. No requiere instalar el SDK Firebase en React ni copiar `apiKey` allí. Functions sí recibe la clave Web del proyecto mediante `APP_WEB_API_KEY`.

Los parámetros reales apuntan a los dos dominios HTTPS de Hosting y a las identidades previstas `monitor-ges-api@monges-4fb7c.iam.gserviceaccount.com` y `monitor-ges-reports@monges-4fb7c.iam.gserviceaccount.com`. Esos nombres no crean las cuentas ni les otorgan permisos. No reutilizar los valores demo al desplegar. Los emuladores conservan su proyecto `demo-monitor-ges` explícito y sus parámetros locales.

En Spark se pueden preparar Authentication, Firestore/reglas/índices y Hosting estático dentro de sus límites. La aplicación completa necesita la API de Functions v2 y, por tanto, Blaze. Publicar solo los archivos React no entrega un login funcional con esta arquitectura.

Para la primera prueba remota, estos pasos quedan sujetos a una autorización posterior; **no se han ejecutado**:

1. Autorizar Blaze y su cuenta de facturación, configurar presupuesto/alertas y revisar la residencia de datos. El presupuesto no es un techo de gasto.
2. Crear la cuenta de ejecución API y sus roles de la tabla IAM anterior. Revisar permisos de despliegue/`actAs`, agentes administrados, Node 22 y acceso a Auth/Firestore. La cuenta de informes puede esperar mientras no se publique su función.
3. Resolver el parámetro secreto antes de publicar. En el CLI 15.37, la preparación resuelve los secretos declarados antes de aplicar el filtro de funciones: seleccionar solo `api` no garantiza omitir `SMTP_CREDENTIALS`. Para un ensayo sin correo se puede autorizar un secreto **inactivo y completamente ficticio**, nunca credenciales SMTP reales. Secret Manager es otro recurso que puede generar cargos.
4. Revisar la autorización de despliegue en `functions/migration-readiness.json`; mantenerla en `false` hasta que el usuario autorice expresamente publicar.
5. Compilar y publicar en el siguiente orden, siempre con ID explícito:

```powershell
# SOLO tras la autorización futura de facturación, IAM, recursos y despliegue.
npm run firebase:build
& .\functions\node_modules\.bin\firebase.cmd functions:secrets:set SMTP_CREDENTIALS --project monges-4fb7c --interactive
# En el prompt, SOLO para el ensayo inactivo:
# {"host":"disabled.invalid","port":587,"user":"disabled","pass":"disabled","from":"no-enviar@example.invalid"}
& .\functions\node_modules\.bin\firebase.cmd deploy --only firestore:rules,firestore:indexes --project monges-4fb7c
# Esperar a que los 46 índices estén listos en Firestore Console.
& .\functions\node_modules\.bin\firebase.cmd deploy --only functions:monitor-ges:api --project monges-4fb7c
& .\functions\node_modules\.bin\firebase.cmd deploy --only hosting --project monges-4fb7c
```

6. Preparar ADC del operador dedicado para ejecutar el bootstrap (Firebase CLI login no configura ADC). En esta estación `gcloud` no estaba disponible en PATH: instalar Google Cloud CLI o disponer de un entorno administrativo autorizado antes de seguir el procedimiento del administrador inicial. Usar exclusivamente identidad, nombre y correo ficticios de prueba y el proyecto `monges-4fb7c`; no trasladar usuarios de QA. No guardar la contraseña en argumentos ni archivos versionados.
7. Abrir `https://monges-4fb7c.web.app` y probar login por correo/usuario, los cuatro roles, importación de nóminas ficticias, retenciones, MISMA/ACTUALIZAR/DISTINTA, gestiones y cierre de sesión. Verificar índices, IAM y funcionamiento remoto: los emuladores no prueban esas condiciones de producción.
8. Los comandos anteriores publican únicamente `api`: no crean los trabajos Scheduler ni publican informes/mantenimiento. Si se prolonga el ensayo, planificar mantenimiento de datos técnicos y revisar consumo. El despliegue completo de las funciones programadas necesita sus cuentas, IAM y autorización posterior; el correo real sigue requiriendo autorización adicional.

Costos a revisar: Functions v2/Cloud Run (ejecución y red), Cloud Build y Artifact Registry (compilación/artefactos), Cloud Logging, Firestore (operaciones, datos e índices), Hosting (almacenamiento/transferencia), Secret Manager y, al publicarlo, Scheduler. Auth/Firestore/Hosting tienen cuotas; no se garantiza costo cero después de habilitar Blaze. PITR, respaldos/restauraciones y SMTP institucional se evalúan aparte. Fuentes: [Functions y Blaze](https://firebase.google.com/docs/functions/get-started), [Firestore](https://firebase.google.com/docs/firestore/quotas), [Hosting](https://firebase.google.com/docs/hosting/usage-quotas-pricing), [Scheduler](https://cloud.google.com/scheduler/pricing).

## Despliegue completo autorizado

Antes de desplegar, revisar `functions/migration-readiness.json`, sus pruebas y este documento. El script de predeploy rechaza una migración incompleta. `deploymentAuthorized` solo puede cambiar después de la autorización expresa; no se cambia automáticamente al compilar.

Una vez autorizado y verificado:

```powershell
npm run firebase:build
& .\functions\node_modules\.bin\firebase.cmd deploy --only firestore:rules,firestore:indexes --project ID_AUTORIZADO
# Esperar a que TODOS los índices estén listos en la consola.
& .\functions\node_modules\.bin\firebase.cmd deploy --only functions --project ID_AUTORIZADO
& .\functions\node_modules\.bin\firebase.cmd deploy --only hosting --project ID_AUTORIZADO
```

Probar primero sin datos reales: login/logout, cada rol, Excel base, repetición, contradicciones, pendiente, modal, MISMA, ACTUALIZAR, DISTINTA, historial, cumplimiento, reapertura, responsabilidades y las tres pestañas SOME. Repetir decisiones simultáneas y con candidatas obsoletas. Los emuladores no sustituyen una prueba de índices/IAM del proyecto real ni miden facturación real.

El worker consulta cada cinco minutos y aplica el horario dentro de la función. No depende de un navegador abierto. Para activar correo real, autorizar destinatarios/contenido, probar el SMTP institucional por un procedimiento controlado, configurar `AUTO_EMAIL_ENABLED=true` y desplegar la configuración de Functions. La aceptación SMTP no demuestra entrega. Nunca reintentar automáticamente un resultado INCIERTO.

## Actualización, respaldos y recuperación

Cada actualización requiere pruebas, punto Git, build e índices antes del runtime. Mantener una versión anterior de Hosting y los artefactos de Functions necesarios para revertir código. Revertir código no revierte decisiones ni datos.

Configurar respaldos Firestore administrados o exportaciones con acceso restringido, ubicación aprobada y retención institucional; estos servicios requieren facturación. Ensayar restauración en un proyecto aislado autorizado, comprobar relaciones y conteos, y documentar RPO/RTO. El plan gratuito no equivale a respaldo. La copia del código y GitHub tampoco respaldan la base de datos.

Ante un incidente, detener nuevas importaciones/decisiones y desactivar informes; conservar evidencias, restaurar en un destino separado, validar y autorizar el cambio de destino. No borrar resoluciones para corregir una revisión: utilizar una intervención auditada. No intentar combinar automáticamente una restauración antigua con decisiones posteriores.

## Información PostgreSQL existente: procedimiento futuro, sin ejecutar

La migración real de información es una operación separada y necesita autorización y respaldo restaurable del origen. No se ha consultado ni exportado QA durante esta implementación.

Preparar una exportación consistente de las 26 entidades mediante una transacción PostgreSQL de solo lectura. Excluir contraseñas, tokens y sesiones; registrar su exclusión y restablecer credenciales en Auth. Conservar UUID de garantías, eventos, importaciones, usuarios y resoluciones. Mantener un manifiesto de correspondencia para pacientes, cuyas claves documentales se calculan a partir del RUT/DV normalizados; preservar el UUID anterior como identidad de origen y transformar todas las referencias de forma consistente.

| Modelos de origen | Destino / tratamiento |
|---|---|
| Paciente, Garantia | pacientes, garantias, índices privados de búsqueda y proyecciones numéricas |
| EventoGarantia | eventos; conservar autor histórico, fecha, estados, respaldo, comentario y secuencia |
| Usuario, UsuarioTipoGarantia, NombreGarantiaAsignable | usuarios e identidadesUsuario; adaptar reglas legadas; provisionar Auth por separado |
| SesionUsuario | excluir y revocar; no importar credenciales/sesiones |
| Importacion, ErrorImportacion | importaciones y subcolección errores, procedencia y contadores |
| ControlRetencionImportacion | reconstruir controles compatibles e idempotencia; no migrar una importación en curso sin resolver su progreso |
| FilaImportacion, CandidatoFilaImportacion | filasImportacion, evidencias originales; preservar también el formato original para auditoría |
| ResolucionFilaImportacion | resolucionesImportacion; conservar identificador, autor, justificación, resultado, hashes y antecedentes originales |
| EnvioInformeIndividual, IntentoInformeIndividual | informes y subcolección intentos; preservar deduplicación y estados INCIERTO/ACEPTADO_SMTP |
| ConfiguracionNotificaciones | configuracion/correo-global; los destinatarios individuales siguen determinados por usuarios/reglas |
| Establecimiento, ProblemaSalud, TipoGarantia, CombinacionProblemaGarantia, AreaResponsabilidad | archivo histórico de catálogos/áreas; contrastar reglas efectivas antes del corte |
| CasoCalidad, EvidenciaCalidad, EventoCalidad | archivo histórico inmutable; no reactivar la interfaz antigua |
| EnvioInformeCorreo, IntentoEnvioCorreo | archivo histórico; no reactivar envíos globales retirados |

No reescribir hashes/JSON históricos para hacerlos parecer emitidos por Firestore. Distinguir evidencias de origen y nuevas versiones del modelo. Iniciar nuevas comparaciones con tokens del runtime nuevo. Verificar conteos por entidad, todas las claves foráneas transformadas, sumas de proyecciones, estados, autores, resultados, gestiones y reservas diarias. La aplicación de documentos debe usar IDs estables y un manifiesto con checksum para detectar cambios en reejecuciones.

Las herramientas ya están implementadas y ensayadas con una instantánea completamente ficticia. No se han ejecutado contra PostgreSQL QA. El operador debe autorizar y respaldar el origen antes de los siguientes comandos:

```powershell
# Solo en una ventana de traslado autorizada. DATABASE_URL debe proporcionarse
# al proceso por un canal seguro; esta herramienta NO carga backend/.env.
node functions/scripts/export-postgres.mjs --allow-sensitive-export --confirm-database BASE_AUTORIZADA --output 'C:\RespaldosProtegidos\traslado-autorizado.json'

# Valida/transforma sin conectarse a ningún destino; informa conteos y checksum.
node functions/lib/migration-cli.js --input 'C:\RespaldosProtegidos\traslado-autorizado.json'

# Destino nuevo, sin usuarios ni datos clínicos. ADC y proyecto explícito.
$env:GCLOUD_PROJECT = 'ID_AUTORIZADO'
node functions/lib/migration-cli.js --input 'C:\RespaldosProtegidos\traslado-autorizado.json' --apply --confirm-project ID_AUTORIZADO
```

El exportador usa una transacción de solo lectura/RepeatableRead, verifica base y esquema `public`, rechaza rutas dentro del repositorio y archivos existentes, y restringe el archivo al custodio/SYSTEM/administradores en Windows. El archivo contiene información sensible: custodiarlo fuera de Git y aplicar cifrado y retención institucionales. Si ocurre un error, revisar el archivo parcial y generar una nueva exportación; no tratarlo como respaldo restaurable de PostgreSQL.

El importador valida las relaciones antes de escribir. Reserva el destino para un checksum, crea documentos por lotes de 150 y permite reanudar el mismo traslado. Una reejecución idéntica no duplica; si encuentra modificaciones posteriores, se detiene en lugar de sobrescribirlas. Los originales permitidos quedan en `legadoPostgres/{modelo}/registros/{id}`, con un manifiesto y correspondencia de pacientes. No importar mientras la aplicación reciba escrituras de usuarios.

Los perfiles trasladados quedan inactivos. Al terminar y verificar conteos/relaciones, ejecutar el bootstrap de administrador de esta guía agregando `id = 'UUID_ADMIN_ORIGINAL'` al objeto `$adminInput`, con el correo del perfil original. Así se conserva la autoría histórica. Luego preparar el resto de cuentas:

```powershell
node functions/lib/migration-cli.js --input 'C:\RespaldosProtegidos\traslado-autorizado.json' --prepare-auth --confirm-project ID_AUTORIZADO
```

Este paso crea cuentas Auth deshabilitadas con sus UUID originales, sin contraseñas; respeta cuentas existentes compatibles. Restablecer las contraseñas mediante la administración y un canal institucional seguro, y activar únicamente las cuentas verificadas. No habilitar todos los usuarios en bloque ni reenviar informes históricos. Se preservan las reservas de correo y los resultados inciertos para impedir reenvíos.

Solo puede preservarse la historia que existe en el origen. Los hashes y resúmenes no reconstruyen nóminas completas ni versiones anteriores de filas normales que nunca se almacenaron. Registrar esa limitación en el manifiesto de traslado; no fabricar evidencias faltantes.
