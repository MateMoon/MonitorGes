# Migración Firebase — registro de avance

Autorización: trabajar sobre el proyecto abierto. La carpeta `Monitor de Garantías GES - copia` es el respaldo. No utilizar QA ni sus credenciales.

Punto inicial: commit `888bd93`; rama local `backup/postgresql-before-firebase-20261126`.

## Implementación en el proyecto abierto

| Etapa | Resultado implementado |
|---|---|
| Arquitectura y persistencia | Hosting, API Functions v2 Node 22, Auth, Firestore privado; transacciones, versiones de paciente y proyecciones numéricas |
| Autenticación y permisos | Roles originales, cookie HttpOnly, revocación, unicidad, protección de cuentas ADMIN/último administrador y recuperación de cambios Auth incompletos |
| Garantías y gestiones | Búsqueda privada, filtros, cinco ordenamientos, paginación por cursores, actuaciones, cumplimiento y reapertura con auditoría |
| Importaciones | Parser/normalizadores/política originales; preclasificación completa, progreso por paciente, reintentos y preservación de gestiones |
| Calidad de datos | Pendientes, candidatas, evidencias, MISMA/ACTUALIZAR/DISTINTA, justificación, conflictos e idempotencia; mismo modal y menú independiente |
| Supervisión SOME | Resumen, responsabilidades y Gestiones y cambios; decisiones como revisiones de importación |
| Informes | Scheduler Santiago, SMTP fuera de transacciones, reserva por destinatario/día, reintentos y tratamiento conservador de resultados inciertos |
| Frontend | Componentes visuales conservados; `/api` por Hosting; búsqueda clínica POST para no incluir RUT/nombres en URL |
| Traslado futuro | Exportador PostgreSQL de solo lectura, transformador de las 26 entidades, manifiesto, reanudación, validación de relaciones y preparación de Auth deshabilitado |

El directorio `backend/` conserva sin modificaciones de código la implementación PostgreSQL para referencia y regresión. No es un segundo backend operativo del despliegue Firebase. Solo se reutilizan módulos puros mediante el compilador; el build comprueba que no incorpora Prisma ni el cliente SQL. El exportador futuro usa Prisma únicamente como herramienta administrativa local, nunca como dependencia de Functions.

## Archivos y responsabilidades

- `firebase.json`, `.firebaserc.example`, `firestore.rules`, `firestore.indexes.json`: servicios, rewrites, cabeceras, reglas denegadas al cliente y 46 índices compuestos.
- `functions/src/{environment,platform,app,index}.ts`: aislamiento, inicialización, validación HTTP, API y funciones programadas.
- `functions/src/{auth,clinical,imports,quality,supervision,reports}.ts`: persistencia y comportamiento de los módulos.
- `functions/src/password-provider.ts`: contrato correo/contraseña de Authentication y errores seguros de configuración, credenciales e indisponibilidad.
- `functions/src/{bootstrap,migration-plan,migration-cli}.ts`, `functions/scripts/export-postgres.mjs`: administración inicial y traslado futuro.
- `functions/scripts/`, `functions/test/`: compilación, emuladores, guardas, integración, navegador y persistencia entre reinicios.
- `package.json`, `vite.config.ts`, `src/services/garantias.ts`, `.gitignore`: comandos, proxy local Firebase, búsqueda POST y exclusión de secretos/artefactos.

## Alcance de la verificación

Las comprobaciones locales usan exclusivamente `demo-monitor-ges`, emuladores en loopback, usuarios ficticios y transporte SMTP simulado. Se comprueban importaciones nuevas/exactas/repetidas/contradictorias, fuente separada de gestión, decisiones simultáneas, candidatas obsoletas, reanudación tras interrupción, autorización por rol y responsabilidad, revocación y protección del último administrador. Las herramientas de traslado se prueban con un origen JSON ficticio y reejecuciones que rechazan sobrescribir cambios.

Chrome headless abre el React compilado desde Hosting, inicia sesión y resuelve en el modal aprobado sin decisión preseleccionada. La vista móvil se comprueba a 390 px. Otra comprobación exporta el flujo clínico sintético, apaga Auth/Firestore, los inicia desde la exportación y compara garantías, auditoría, sesiones y cuentas.

Resultados del 27 de noviembre de 2026:

- Backend anterior (validación previa): 633 pruebas aprobadas en 51 archivos, TypeScript y compilación correctos; ejecución con conexión ficticia a puerto local cerrado y correos/retención desactivados. La revisión de acceso posterior no modifica ni ejecuta PostgreSQL.
- Firebase: 73 pruebas de integración aprobadas en cinco archivos (30 de flujo, 13 de autenticación, 17 de acceso/usuarios/permisos por Hosting y Functions, siete de traslado futuro y seis de Hosting/navegador).
- Veintitrés comprobaciones de aislamiento/contrato/proveedor; despliegue real rechazado por falta de autorización. El contrato de producción se prueba con transporte inyectado, sin conectar a usuarios ni servicios Auth reales.
- Reinicio completo Auth/Firestore desde exportación sintética: datos clínicos, auditoría, sesiones y cuentas conservados. En Windows se utilizó copia de la instantánea completa ante el fallo de renombrado del CLI; la restauración posterior verificó su contenido.
- Frontend y Functions: TypeScript y compilación correctos. API HTTP, multipart, cookie y búsqueda POST probados a través de Hosting/Functions reales emulados.
- Nómina sintética de 150 filas: importación inicial 15.652 ms; reimportación 17.378 ms en la última ejecución. Son tiempos locales, no un SLA.

La estación ejecuta Node 24.21.0 y JDK 21; el bundle y `engines` están configurados para Node 22. Aún debe verificarse el runtime administrado Node 22 junto con IAM, índices y conectividad institucional en el proyecto real autorizado. `migration-readiness.json` marca las etapas verificadas exclusivamente con ese alcance local.

## Revisión de acceso antes del despliegue

El proveedor real es correo/contraseña: `accounts:signInWithPassword` devuelve el ID token y Functions valida su UID con Admin SDK antes de crear una sesión. La integración emulada comprueba `firebase.sign_in_provider = password` y la correspondencia entre cuenta Auth, perfil y sesión. El formulario permanece como **Usuario o correo electrónico**, porque ambos alias funcionan, incluso con mayúsculas/espacios; el navegador real también prueba el ingreso por correo.

Las 17 pruebas HTTP adicionales comprueban los cuatro roles, responsabilidades de LECTOR, restricciones de Calidad/SOME y administración, creación de administradores, protección de cuentas ADMIN, cambio de correo/contraseña, desactivación y reactivación sin recuperar cookies antiguas, deshabilitación directa en Auth, logout, cuentas sin perfil y permisos/cookies inventados. Los perfiles y cuentas de prueba se crean exclusivamente en emuladores demo.

Se distingue una clave web ausente/proveedor mal configurado (503) de credenciales inválidas (401), sin publicar errores crudos ni guardar contraseñas. En la copia local revisada no hay proyecto real vinculado ni `APP_WEB_API_KEY` real configurada. Habilitar el proveedor en la consola no sustituye configurar esos valores y crear el perfil de administrador con su UID. No se ha comprobado el login contra el proyecto real ni utilizado cuentas reales.

## Pendiente de intervención externa

No se ha creado un proyecto Firebase real, activado Blaze, configurado SMTP institucional, desplegado servicios ni trasladado información de QA. `deploymentAuthorized` permanece en `false`; la verificación local no autoriza el despliegue. Tampoco se ha ejecutado el exportador contra PostgreSQL ni alterado `backend/.env`, migraciones, usuarios o datos de QA. La copia externa de respaldo permanece intacta.

La guía reproducible, los comandos de despliegue y el procedimiento de credenciales/traslado están en [FIREBASE_DESPLIEGUE.md](FIREBASE_DESPLIEGUE.md). El modelo, transacciones, colecciones, índices y estimaciones están en [FIREBASE_MODELO_Y_COSTOS.md](FIREBASE_MODELO_Y_COSTOS.md).

## Recuperación

El commit inicial y la rama `backup/postgresql-before-firebase-20261126` conservan la versión anterior. Revertir código no restaura bases de datos: los respaldos de PostgreSQL/Firestore requieren su propio procedimiento autorizado. No borrar auditorías ni intentar restaurar datos reales con los fixtures de emuladores.
