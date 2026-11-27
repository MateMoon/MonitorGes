# Publicación Spark: procedimiento preparado, todavía no ejecutado

El usuario exige autorización antes de desplegar recursos o activar Apps Script. Estos comandos documentan el paso posterior; la implementación local no los ejecutó. No utilizar `firebase deploy` sin `--config spark/firebase.json` y selección explícita: el archivo raíz conserva la variante Functions v2.

## 1. Preparación local ya permitida

```powershell
Set-Location 'C:\proyectos\Monitor de Garantías GES'
npm run spark:build
npm run spark:test
node spark/scripts/prepare-settings.mjs
```

La última orden lee únicamente el enlace y la clave pública web de la configuración Firebase ya existente; prepara `spark/.state/ScriptProperties.monges.json`, ignorado por Git. No lee la configuración PostgreSQL. No imprime la clave ni publica propiedades.

## 2. Apps Script, solamente después de autorización

1. Con la cuenta Google dedicada, crear un proyecto Apps Script y mantener privado su código y sus editores. La autorización de Firebase CLI no autoriza automáticamente Apps Script ni concede permisos de correo.
2. Activar V8, zona `America/Santiago`, y asociar el proyecto estándar de Google Cloud correspondiente a MonGes cuando sea necesario para OAuth/APIs. Configurar consentimiento del propietario y revisar los alcances del manifiesto. No habilitar facturación o Identity Platform de pago para sortear errores. Si el acceso exige un cambio fuera de Spark, detener esa operación y registrar el error.
3. El propietario necesita acceso a la base MonGes y administración de Firebase Auth. Revisar IAM con privilegio mínimo para estas operaciones, por ejemplo `roles/datastore.user` y `roles/firebaseauth.admin`; no entregar esas credenciales al navegador ni dar acceso de edición del script a funcionarios por su rol clínico. Estas asignaciones no se crearon ni comprobaron contra Google durante las pruebas locales.
4. Subir únicamente `Index.html`, los cinco `.gs` generados y `appsscript.json`. No subir `.state`, fixtures, dependencias, claves o exportaciones. Puede copiarse desde el editor o utilizar clasp después de autorizar su acceso/API. `generated/.claspignore` restringe los archivos publicados.
5. Configurar las propiedades privadas de la tabla siguiente. No introducir las credenciales bootstrap en archivos versionados o en la consola de React.
6. Publicar como aplicación web ejecutada con el propietario. Elegir el acceso externo permitido institucionalmente; si se permite «Cualquiera», las operaciones siguen necesitando sesión Firebase propia, salvo login/logout. No publicar herramientas administrativas como rutas. No usar `Session.getActiveUser()` para deducir roles ni solicitar a visitantes acceso IAM a Firestore.
7. Abrir el `/exec` y comprobar primero el ingreso ficticio y los permisos; después realizar el flujo funcional y pruebas negativas. No considerar este paso aprobado por las pruebas locales.

Publicación mediante clasp, si se elige ese mecanismo, después de autorizarlo:

```powershell
# Activar Apps Script API en los ajustes de esa cuenta solo con autorización.
npx --package @google/clasp clasp login
Set-Location 'C:\proyectos\Monitor de Garantías GES\spark\generated'
# Sustituir SCRIPT_ID por el ID del script propio, no por el proyecto Firebase.
@{ scriptId = 'SCRIPT_ID'; rootDir = '.' } | ConvertTo-Json |
  Set-Content -LiteralPath '.clasp.json' -Encoding UTF8
npx --package @google/clasp clasp push
# Crear la versión/despliegue y revisar permisos en el editor de Apps Script.
```

`SCRIPT_ID` y la URL `/exec` todavía no existen en esta implementación local. No utilizar el ID Firebase como ID del script. No copiar credenciales de otro proyecto ni el archivo de acceso de clasp al repositorio.

## 3. Propiedades privadas del script

| Propiedad | Valor inicial | Finalidad |
|---|---|---|
| `GES_PROJECT_ID` | `monges-4fb7c` | Destino explícito |
| `GES_WEB_API_KEY` | Clave web existente, preparada localmente | Proveedor correo/contraseña; no concede acceso administrativo |
| `GES_SESSION_KEY` | Secreto aleatorio local de 256 bits, preparado sin imprimir | HMAC de los tokens opacos; solo en propiedades privadas del script, nunca en React |
| `GES_AUTOMATION_ENABLED` | `false` | No instalar/ejecutar automatización real todavía |
| `GES_MAIL_MODE` | `SIMULACION` | Ningún correo real |
| `GES_EMAIL_AUTHORIZED` | `false` | Bloqueo explícito de MailApp real |
| `GES_INCLUDE_IDENTIFIERS` | `false` | Omite identificadores y detalles clínicos del correo |
| `GES_BOOTSTRAP_JSON` | Ausente | Entrada temporal del primer administrador, eliminada al invocar la herramienta privada |

La base es `(default)`, en la región Santiago ya creada. El endpoint REST no crea ni mueve la base. La zona horaria del script no garantiza residencia de cómputo o correo en Chile. `AUTO_EMAIL_ENABLED` de la variante Functions permanece `false`; esta variante utiliza las propiedades `GES_*` independientes.

El archivo local de propiedades tiene ACL restringida al usuario actual/SYSTEM/administradores en Windows, o modo 0600 en otros sistemas. El preparador conserva la clave de sesión existente; no la regenera cada vez ni la incluye en los archivos compilados. Custodiarla con la configuración privada. Para revocar sesiones existentes, usar los controles de cuenta/Auth; cambiar solamente esa clave no borra sesiones ya reservadas en Firestore.

## 4. Primer administrador y funcionarios ficticios

En propiedades del script, crear temporalmente `GES_BOOTSTRAP_JSON` con `username`, `nombre`, `apellido`, `email`, `password` y `confirmation = CREAR_ADMIN_EN_monges-4fb7c`. Elegir credenciales de prueba propias y direcciones bajo control autorizado, sin pacientes. No usar contraseñas de ejemplo del repositorio para publicar.

Ejecutar **desde el editor y como propietario** `crearPrimerAdministrador_`. La propiedad temporal se elimina antes de aprovisionar; un segundo bootstrap se rechaza. Si se confirma el perfil y falla habilitar Auth, la cuenta queda deshabilitada: recuperar de forma administrativa en Authentication, sin volver a crear otro ADMIN. No imprimir el JSON en registros.

Crear después los usuarios ficticios desde Gestión de usuarios. Probar los cuatro roles, asignaciones, contraseña, desactivación, protección de administrador y cierre de sesión. No crear cuentas reales de funcionarios en esta fase.

## 5. Firebase Hosting e índices

Una vez autorizado y verificado el `/exec`:

```powershell
Set-Location 'C:\proyectos\Monitor de Garantías GES'
# Publica solo Hosting, reglas e índices; no activa Apps Script ni correo.
.\spark\scripts\Publish-Hosting.ps1 `
  -AuthorizedProject 'monges-4fb7c' `
  -AppsScriptUrl 'https://script.google.com/macros/s/ID_DEL_DESPLIEGUE/exec'
```

El script rechaza URLs con parámetros/tokens o destinos ajenos a Apps Script. Hosting ofrece la entrada al Monitor; la aplicación React completa está en HTML Service. Se conservan los índices existentes y la denegación de acceso directo a Firestore. Esperar a que los índices estén disponibles antes de atribuir un error de consultas al importador. El emulador no valida que todos los índices productivos estén desplegados.

No se requiere desplegar Functions, Cloud Run, Scheduler, Secret Manager ni servicios SMTP. No se invocan migraciones SQL o herramientas Prisma.

## 6. Automatización: primero simulación

1. Con `GES_MAIL_MODE=SIMULACION`, ejecutar `simularInformeSemanal_` desde el editor. Comprobar informes persistentes, responsabilidades, fechas y resultados `SIMULADO`.
2. Repetir manualmente, cerrar navegadores y verificar que no hay duplicados. La deduplicación separa simulación y modo real.
3. Tras autorizar activadores, configurar `GES_AUTOMATION_ENABLED=true`, mantener modo simulado y ejecutar `instalarActivadores_`. Verificar en Google los tres activadores creados y al menos un ciclo sin navegador/PC encendido. La instalación es idempotente.
4. **Solo con autorización específica de correo**, cambiar a `GES_MAIL_MODE=REAL` y `GES_EMAIL_AUTHORIZED=true`. Mantener identificadores desactivados salvo autorización adicional de contenido. Comprobar cuota, destinatarios y condiciones institucionales antes del primer envío.
5. La aceptación de MailApp se registra como `ACEPTADO_PROVEEDOR`; comprobar recepción por separado. Ante incertidumbre no reenviar automáticamente. Los reintentos horarios operan sobre la reserva vigente; los fallos de semanas anteriores requieren revisión, sin inventar entregas retroactivas.

Apps Script personal tiene cuotas de destinatarios, duración y disparadores; excederlas puede detener ejecuciones. No se activa Blaze automáticamente para recuperar disponibilidad. [Cuotas](https://developers.google.com/apps-script/guides/services/quotas), [disparadores](https://developers.google.com/apps-script/guides/triggers/installable), [MailApp](https://developers.google.com/apps-script/reference/mail/mail-app).

## 7. Verificación y recuperación

Realizar en Google con datos ficticios: login → validar Excel erróneo → comparar → importar base → actualizar sin perder gestión → retener → resolver MISMA/ACTUALIZAR/DISTINTA → revisar SOME e historial → simular informes → reiniciar sesión → comprobar persistencia. Repetir con usuarios sin permisos y solicitudes manipuladas, dos importaciones y dos revisiones simultáneas.

Verificar por separado el sandbox HTML Service, sesiones al recargar, permisos OAuth/IAM, errores sin datos personales, cuotas/tiempo real, índices y activación semanal. Las diferencias entre V8/Node y Apps Script son una verificación pendiente explícita. [Comunicación](https://developers.google.com/apps-script/guides/html/communication), [restricciones HTML](https://developers.google.com/apps-script/guides/html/restrictions), [V8](https://developers.google.com/apps-script/guides/v8-runtime).

Recuperación: conservar la versión previa del despliegue Apps Script y la revisión Git; desactivar `GES_AUTOMATION_ENABLED` y `GES_EMAIL_AUTHORIZED` antes de intervenir. Restaurar código no revierte Firestore. Los cambios de importación confirmados se conservan y se reanudan por progreso; nunca borrar garantías para rehacer una carga. Revisar reservas `INCIERTO` y cambios Auth pendientes mediante herramientas administrativas privadas.

La prueba incluye exportación/restauración de **emuladores** y comparación íntegra de documentos/subcolecciones y cuentas ficticias. Aún falta una estrategia de respaldo lógico autorizado de la base real y un ensayo de recuperación real separado; el exportador de prueba se niega a acceder a proyectos reales. Backups gestionados/PITR de Firestore requieren facturación y no se incluyen en este despliegue Spark. [Límites Firestore](https://firebase.google.com/docs/firestore/quotas).

No iniciar uso clínico hasta resolver respaldo, autorización institucional de almacenamiento/correo, titularidad de cuenta, recuperación, minimización y supervisión operativa. Es una condición del manejo de información sanitaria solicitado por el usuario, no una razón para activar servicios de pago sin autorización.
