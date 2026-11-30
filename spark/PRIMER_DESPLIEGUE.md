# Primer ensayo alojado de MonGes

Estado del 30 de noviembre de 2026. **El alta inicial ficticia se completó desde el editor y fue verificada mediante consultas reales de solo lectura:** una cuenta Auth habilitada, un perfil ADMIN activo y contador de administradores igual a uno. Se retiró `InicioAdministracion.gs` del proyecto Google y se verificaron los siete archivos normales; los únicos RPC públicos son `gesRequest` y `doGet`. Las reglas restrictivas están desplegadas y los 46 índices están disponibles. La publicación continúa detenida hasta nueva indicación del usuario: no se crearon versiones públicas ni se publicó Hosting, no se habilitó facturación, no se instalaron activadores ni se enviaron correos. No volver a ejecutar el alta ni reponer el lanzador para repetirla.

## Destino comprobado en Google, solo lectura

- Proyecto `monges-4fb7c`; número `636643658781`.
- Cuenta Firebase CLI dedicada: `pruebassmpt@gmail.com`.
- Facturación desactivada (`billingEnabled=false`), Spark.
- Firestore Native Standard, base `(default)`, `southamerica-west1`.
- Authentication correo/contraseña habilitado.
- Reglas publicadas Firestore comprobadas: deniegan el acceso directo. Inicialmente no había índices; los **46 previstos ya se desplegaron después de la autorización**, sin eliminar índices remotos. Esperar a que finalice su construcción antes de las pruebas funcionales reales.
- APIs Firestore, Authentication y Hosting habilitadas. Apps Script API deshabilitada en MonGes. No se habilitó ninguna API.
- Proyecto privado Apps Script: `1FuZ9EcTgfA4ztE35yLdgIHf3Cd39pnot1jg2BhNel52DzuQMHqW_RTEl`, creado y comprobado con `pruebassmpt@gmail.com`; siete archivos cargados. [Editor actual con selección de cuenta](https://script.google.com/home/projects/1FuZ9EcTgfA4ztE35yLdgIHf3Cd39pnot1jg2BhNel52DzuQMHqW_RTEl/edit?authuser=pruebassmpt%40gmail.com). No hay todavía URL `/exec` publicada. La sesión dedicada de clasp tiene ACL restringida. El ajuste personal de Apps Script API ya fue habilitado por el propietario; es independiente de la API configurada en el proyecto consumidor.

Repetir inmediatamente antes de publicar:

```powershell
node spark/scripts/preflight-google.mjs
```

El comando no lista pacientes ni usuarios y no muestra claves. Verifica la identidad OAuth de la cuenta dedicada y revisa metadatos, configuración de reglas e índices. Guarda un resumen en `.state/google-preflight.json`, fuera de Git. El proceso de publicación falla si no puede comprobar destino, Spark, región y reglas restrictivas, o aparecen índices remotos inesperados que podrían eliminarse. El despliegue Firebase fija `--account pruebassmpt@gmail.com`: con la configuración dentro de `spark/`, no debe confiarse en la cuenta global del CLI.

## Cambios reales que requieren autorización

1. Crear un proyecto privado Apps Script, cargar los cinco `.gs`, `Index.html` y manifiesto, asociar el proyecto Cloud MonGes y conceder los permisos OAuth necesarios al propietario. Habilitar únicamente las APIs gratuitas necesarias para este mecanismo, sin asociar facturación.
2. Publicar una aplicación web ejecutada por la cuenta dedicada. El HTML de ingreso será accesible mediante su URL; todas las operaciones de negocio exigen sesión Firebase y rol en servidor. No entregar acceso de edición del script a los usuarios clínicos.
3. Publicar en Hosting una entrada con enlace al `/exec`; desplegar las reglas restrictivas y los 46 índices compuestos/7 exclusiones ya preparados, sin Functions ni rewrites hacia ellas. Revisar diferencias remotas antes de confirmar cualquier eliminación de índices.
4. Crear solamente cuentas ficticias para los cuatro roles y cargar las nóminas ficticias del ensayo. Conservar sus credenciales fuera de Git y registros.

La primera autorización de publicación **no** implica enviar correo, instalar activadores, exportar la base real, restaurarla, borrar datos o incorporar pacientes/funcionarios reales. Esas operaciones necesitan autorización específica. No se usan Blaze, Cloud Functions, Cloud Run, Scheduler, almacenamiento de exportaciones administradas ni SMTP.

## Secuencia después de autorizar

Desde la raíz del proyecto y con la cuenta dedicada:

```powershell
# Autorización interactiva de Google. No compartir el archivo de credenciales.
npx --yes --package @google/clasp@3.4.1 clasp -A spark/.state/clasp-auth.json login
npx --yes --package @google/clasp@3.4.1 clasp -A spark/.state/clasp-auth.json show-authorized-user

# Crea/carga código privado; no crea todavía un despliegue web.
.\spark\scripts\Publish-AppsScript.ps1 -AuthorizedProject monges-4fb7c -Action Prepare
```

Si Google lo solicita, habilitar Apps Script API en [los ajustes de la cuenta](https://script.google.com/home/usersettings). Esa autorización de acceso de clasp a scripts es distinta de la habilitación de la API en un proyecto consumidor. Verificar el error concreto antes de habilitar APIs adicionales. [Documentación de autorización](https://developers.google.com/apps-script/api/how-tos/enable).

En el editor Apps Script, antes de `Deploy`:

1. Asociar MonGes usando el número `636643658781` en Configuración del proyecto → Proyecto de Google Cloud. Comprobar consentimiento OAuth del propietario y los alcances de `appsscript.json`. Si Google exige configuración adicional, detener esa parte; no activar facturación para resolverla.
2. Mantener `America/Santiago`, V8 y proyecto/código privados. La zona del script no fija la ubicación física del cómputo ni del correo.
3. Revisar IAM de la identidad dedicada: acceso Firestore y administración Auth son operaciones de servidor. Los roles de la aplicación no conceden IAM. No ampliar a Owner/Editor para sortear errores; revisar permisos efectivos y, cuando corresponda, `roles/datastore.user` y `roles/firebaseauth.admin` limitados a este proyecto.
4. Ejecutar localmente `node spark/scripts/prepare-first-admin.mjs` si aún no se preparó el bootstrap ficticio. Ya se hizo para este ensayo. En Configuración → Propiedades de la secuencia de comandos, crear **una** propiedad `GES_CONFIG_JSON` con todo el contenido de `spark/.state/ScriptProperties.monges.json`, guardar y ejecutar la función privada `configurarMonGes_` desde `Runtime.gs` en el editor. La herramienta valida MonGes, las claves y los bloqueos de correo, guarda las propiedades y consume la entrada. No copiar el archivo a Hosting ni pegar claves en el chat. La clave web queda en `GES_WEB_API_KEY`; no se introduce en React. `GES_SESSION_KEY` permanece en el servidor. La configuración inicial no se puede ejecutar sobre otra ya inicializada.
5. Confirmar `GES_MAIL_MODE=SIMULACION`, `GES_EMAIL_AUTHORIZED=false`, `GES_AUTOMATION_ENABLED=false`, `GES_INCLUDE_IDENTIFIERS=false`, `GES_TEST_MAIL_AUTHORIZED=false`. `AUTO_EMAIL_ENABLED=false` de Functions continúa desactivado e independiente.
6. El JSON preparado ya contiene `GES_BOOTSTRAP_JSON`. Para el selector del editor se cargó el lanzador temporal: abrir **`InicioAdministracion.gs` → `ejecutarAltaInicialMonGes` → Ejecutar una vez**. Invoca la función privada `crearPrimerAdministrador_` después de verificar cuenta activa/efectiva, ausencia de ADMIN, ausencia de la cuenta Auth ficticia y un bloqueo contra concurrencia. Un fallo incierto bloquea nuevos intentos para revisión; no recrear administradores. Las credenciales ficticias permanecen en `.state/FirstAdmin.fictitious.json`, protegidas, fuera de Git y sin imprimir. El lanzador se elimina automáticamente del código publicable; la publicación falla si queda un RPC inesperado.
7. Conceder el consentimiento OAuth del propietario desde el editor y verificar que Firestore/Auth responden. Los visitantes no reciben el token OAuth del propietario. Las funciones administrativas terminan en `_` y no son invocables con `google.script.run` ([documentación](https://developers.google.com/apps-script/guides/html/communication)).

Después de esas comprobaciones:

Revisar también el estado del consentimiento OAuth antes de programar tareas duraderas: un cliente externo en estado «Testing» puede tener refresh tokens que vencen en siete días con estos alcances. La prueba inicial puede requerir reautorización; no acreditar automatización semanal sostenida hasta verificar esta configuración y al menos un ciclo real simulado. No cambiar el estado de publicación OAuth ni solicitar verificación institucional sin revisar ese alcance. [Vencimiento OAuth](https://developers.google.com/identity/protocols/oauth2#expiration), [verificación de clientes Apps Script](https://developers.google.com/apps-script/guides/client-verification).

```powershell
.\spark\scripts\Publish-AppsScript.ps1 -AuthorizedProject monges-4fb7c -Action Deploy -PrivateConfigurationVerified
# Sustituir la URL por la devuelta por Google; no utilizar /dev.
.\spark\scripts\Publish-Hosting.ps1 -AuthorizedProject monges-4fb7c -AppsScriptUrl 'https://script.google.com/macros/s/ID_REAL/exec'
```

La configuración web es `USER_DEPLOYING` / `ANYONE_ANONYMOUS`; «Cualquiera» solo abre el ingreso. La autorización Firebase real ocurre en el despachador y nuevamente dentro de las transacciones. Ningún usuario inicia sesión como propietario. Se conserva la protección de encuadre predeterminada y se abre Apps Script mediante un enlace de Hosting, sin iframe externo ni cookies entre dominios. La aplicación interna sí usa el sandbox normal de HTML Service. [Ejecución de aplicaciones web](https://developers.google.com/apps-script/guides/web).

Esperar a que los índices estén disponibles. Validar el `/exec`, `https://monges-4fb7c.web.app` y un segundo navegador/red externa. Desde este equipo no se puede acreditar una red diferente sin disponer de ella.

## Importaciones cortas y recuperación

Se procesa un máximo de **12 grupos de pacientes por RPC**, con corte preventivo de 120 segundos entre grupos y presupuesto general de 270 segundos. Cada grupo conserva una transacción indivisible y las mismas reglas de clasificación. Una operación excepcionalmente grande puede fallar dentro del grupo: no se confirma parcialmente ese grupo.

El servidor calcula contradicciones del archivo antes de escribir y vuelve a aplicar la política con las candidatas actuales de cada paciente dentro de su transacción. No realiza el costoso barrido preliminar de todas las candidatas en cada continuación. Las candidatas y permisos no se confían al navegador.

`202` significa que quedan grupos pendientes; solo `201` devuelve el resultado final. El navegador muestra progreso confirmado y continúa automáticamente con el mismo identificador. Un corte de conexión se reintenta dos veces con ese identificador; el progreso transaccional evita duplicados. Cerrar la pantalla detiene las siguientes solicitudes; una ejecución ya iniciada puede terminar.

Después de cerrar/recargar, ingresar con la misma cuenta y volver a seleccionar **el mismo archivo**. El checkpoint local conserva solo hash/ID, nunca filas ni pacientes. Si Google bloquea almacenamiento o se cambia de navegador, copiar el ID de una entrada «Pendiente de finalizar» del historial a «Reanudar una importación pendiente», validar y confirmar el mismo archivo. El servidor rechaza un archivo o actor distinto para ese ID. No cambiar nombres/hojas/contenido al reanudar.

El rendimiento local no predice el de Google. Medir allí tiempos por lote y total antes de aumentar volumen. Se mantienen límites preventivos de 2.000 filas/50 columnas, 10 MB XLSX y 450 escrituras por transacción. Google impone seis minutos por ejecución; las cuotas gratuitas no equivalen a capacidad garantizada. [Cuotas Apps Script](https://developers.google.com/apps-script/guides/services/quotas).

## Respaldo sin exportación administrada

El nuevo respaldo lógico recorre todas las colecciones/subcolecciones, incluidas garantías, gestiones/eventos, importaciones/progreso, decisiones y auditoría. También descubre subcolecciones de documentos padre ausentes. Usa un único `readTime` del servidor para la copia real; se niega a exportar si no lo obtiene. Preserva tipos Firestore nativos. Omite sesiones, cursores, límites y bloqueo de recuperación, que no deben reactivarse al restaurar.

Comprime y cifra con AES-256-GCM y clave derivada mediante scrypt; verifica autenticidad y SHA-256 del contenido al leer. El archivo se guarda **fuera del repositorio**, con permisos restringidos. La contraseña se pide con entrada oculta, nunca en argumentos, archivos de configuración ni registros. Custodiarla separada del archivo y conservar una segunda copia cifrada en un medio independiente, con un responsable y periodicidad definidos.

No se ha respaldado ni restaurado la base real. Después de autorizar específicamente su lectura:

```powershell
.\spark\scripts\Backup-Firestore.ps1 -Action export -Authorization RESPALDAR_monges-4fb7c
.\spark\scripts\Backup-Firestore.ps1 -Action verify -File 'C:\ruta-fuera-del-repo\respaldo.gesbackup'
# Con Firestore emulado en 127.0.0.1:8180 y un proyecto demo nuevo/vacío:
.\spark\scripts\Backup-Firestore.ps1 -Action restore-demo -File 'C:\ruta-fuera-del-repo\respaldo.gesbackup' -ProjectId demo-ges-recuperacion-nueva
```

La prueba local comprueba cifrado, contraseña incorrecta, manipulación, tipos, documentos huérfanos, recuperación íntegra y rechazo de destinos ocupados. **Limitación:** el emulador no soporta correctamente `readTime` de `listDocuments`; solo para demo/loopback se omite ese parámetro. La consistencia temporal del API real debe verificarse en Google mediante un respaldo autorizado y restauración local antes de uso clínico. Nunca se omite en Google.

La copia **no incluye contraseñas/hashes de Firebase Authentication** ni propiedades privadas Apps Script. Conservar la configuración privada por separado. Tras una pérdida de Auth deben reaprovisionarse identidades con sus UID y permisos auditados, y establecer nuevas contraseñas; restaurar perfiles Firestore por sí solo no restablece el acceso. No se promete recuperación completa hasta ensayar también ese procedimiento.

La restauración real está preparada únicamente sobre MonGes **vacío**, con la aplicación/activadores detenidos y una autorización independiente (`RESTAURAR_BASE_VACIA_EN_monges-4fb7c`). No vacía tablas/colecciones ni sobrescribe documentos. Crea primero un bloqueo de recuperación y lo conserva tras verificar. Si falla, mantiene el bloqueo; revisar administrativamente el destino parcial antes de otra intervención. No existe borrado automático para reintentar.

Antes de reabrir: comprobar hash/cantidad de documentos, reglas/índices, Auth/UID, perfiles y último ADMIN, desactivación de sesiones anteriores y propiedades de correo. Solo el propietario puede cambiar en Firestore Console `controlesRuntime/recuperacion.blocked` a `false`, después de autorización de reapertura; nunca desde una ruta pública. El API y las transacciones clínicas verifican ese bloqueo.

Se consumen lecturas/escrituras de la cuota Spark; no se contrata almacenamiento ni respaldo gestionado. Definir volumen y frecuencia tras medir la copia real. Un backup local en un único PC sin custodia y ensayo periódico no cierra la recuperación para uso real.

## Informes y correo de prueba

Primera publicación: automatización deshabilitada, informes manuales en `SIMULACION`, ningún envío real. Los activadores privados están preparados e instalarlos requiere autorización adicional: lunes 08:00–09:00 Santiago, recuperación horaria y mantenimiento diario. No se crea un programa dirigido a funcionarios reales.

Para una prueba **separadamente autorizada** a un único correo controlado, el propietario puede configurar temporalmente `GES_TEST_MAIL_AUTHORIZED=true` y `GES_TEST_MAIL_JSON` con `email`, UUID nuevo en `requestId` y `confirmation=ENVIAR_PRUEBA_FICTICIA_EN_monges-4fb7c`, y ejecutar `enviarPruebaFicticia_` desde el editor. Esta herramienta consume ambas propiedades, usa una garantía literal ficticia sin consultar pacientes/destinatarios, registra un único intento e impide repetir el mismo ID. No activa el programa semanal ni cambia sus interruptores. Un resultado incierto no se reenvía automáticamente. Comprobar recepción por separado.

No se envió esa prueba. En emuladores está prohibida. MailApp personal tiene, entre otras cuotas, 100 destinatarios/día y 90 minutos/día para activadores; no certifica entrega ni disponibilidad. No utiliza credenciales SMTP. [Cuotas oficiales](https://developers.google.com/apps-script/guides/services/quotas).

## Matriz de verificación

Resultados de la revisión final local del 30 de noviembre:

- **42/42** pruebas de integración del runtime Spark aprobadas, incluido Chrome con reanudación mediante ID del historial y pérdida simulada de respuesta después del commit.
- **2/2** pruebas de respaldo aprobadas con el conjunto clínico ficticio completo, decisiones, importaciones, eventos y subcolecciones de padre ausente. Reinicio de emuladores, contenido, cuatro cuentas Auth y deduplicación aprobados.
- **23/23** comprobaciones de seguridad/proveedor Firebase aprobadas. TypeScript de React, Spark y Functions correcto; compilaciones React habitual y Spark correctas. Los avisos de tamaño del bundle y de opciones Vite no impidieron compilar.
- **3/3** verificaciones adicionales de configuración privada e interacción de Chrome con un iframe de otro origen aprobadas, sin acceder a Google durante esas pruebas. El ensayo alojado sigue pendiente de la configuración del propietario.
- Nómina de 150 filas: **127,3 s**, reimportación **127,8 s**, **13 RPC por operación**, lote más lento **10,26 s** en este equipo/emuladores. No representan tiempos de Google ni garantizan esos límites en la aplicación alojada.
- Script PowerShell de respaldo verificado con contraseña y ruta ficticias que contienen «ñ», además de sintaxis y validación de archivos publicables. Solo se cargan siete artefactos permitidos; ninguna clave preparada aparece en ellos.
- Fuentes `backend/`, `functions/`, configuración Firebase raíz, reglas e índices originales sin modificaciones. No se conectó a PostgreSQL QA.

| Funcionalidad | Evidencia local | Pendiente real / bloqueo |
|---|---|---|
| Login y cuatro roles | Auth emulado, sesión, contraseña, desactivación y pruebas negativas servidor | OAuth propietario, Auth real ficticio y recarga en sandbox |
| Excel | Validación, contradicciones, lotes, caída de respuesta, reanudación e idempotencia | Duración por lote, cuotas e importación ficticia real |
| Garantías y SOME | Consulta, gestión, versiones, responsabilidades e historial | Índices disponibles y persistencia tras logout real |
| Calidad de datos | Retención, MISMA/ACTUALIZAR/DISTINTA, concurrencia y modal React en Chrome | Flujo completo en `/exec`; ninguna decisión preseleccionada |
| Hosting / HTML Service | Compilación original y puente sustituido localmente | URL, OAuth, sandbox, almacenamiento y red externa |
| Informes | Simulación, destinatarios, fechas/plazos, deduplicación, reintentos e inciertos | Generación Google; activadores y prueba de recepción requieren autorización aparte |
| Respaldo | Archivo cifrado y restauración íntegra en demo aislado | Copia real con `readTime`, custodia independiente y recuperación Auth |

## Recuperación del despliegue

Conservar IDs de versión/despliegue y commit local. Ante un fallo, deshabilitar automatización/correo y volver a la versión Apps Script/Hosting anterior si existe; eso no revierte datos. Una importación interrumpida se reanuda con su ID. Ante pérdida de datos, detener aplicación y activadores, verificar el respaldo, ensayar recuperación local y autorizar el procedimiento real. No borrar garantías para repetir una carga. No publicar ni habilitar servicios pagos para resolver bloqueos sin autorización.
