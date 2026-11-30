# Desarrollo local MonGES

Desde la raíz: **`npm run dev`**. Abre **http://localhost:8443**.

Administrador exclusivamente ficticio/local: **admin.local@example.invalid**, contraseña **MonGesLocal!2026**. Es independiente del administrador de MonGes en Google. No se usan las credenciales de `spark/.state/`.

El comando inicia Auth Emulator (9299), Firestore Emulator (8280), backend HTTP (5301) y Vite (8443), todos en loopback. Proyecto fijo: `demo-ges-local`. Hub 4420, logging 4520 y websocket Firestore 9250. Si un puerto está ocupado, falla sin matar procesos ajenos. Requiere las dependencias habituales de raíz/Functions, Node 24, Chrome para verificar y JDK 21; utiliza automáticamente el JDK portátil ya instalado en `.cache/firebase-java` o el Java del sistema.

El backend reutiliza `functions/src/app.ts`, autenticación y todos los servicios de garantías, Excel, gestiones, calidad, SOME y usuarios. Se eligió ejecutar su aplicación Fastify directamente: el contenedor Functions Emulator no agrega lógica de negocio y no es necesario para este adaptador HTTP. Los datos se escriben realmente en Firestore Emulator; contraseñas y tokens se validan realmente con Auth Emulator. No se sustituyen esas operaciones por mocks.

React conserva las pantallas. Solo en este modo se muestra una identificación de desarrollo y el botón ADMIN **Simular informes**, que usa las responsabilidades y el generador original de informes, guarda resultados `SIMULADO` e impide duplicarlos por usuario/fecha. No se invoca SMTP, MailApp ni ningún transporte de envío. Las vistas previas existentes también funcionan. Los otros roles no pueden llamar al endpoint local de simulación.

La configuración del adaptador rechaza cualquier proyecto/host diferente de los emuladores fijos. El arranque descarta credenciales, claves web, configuración Firebase, URLs PostgreSQL y habilitación de correo heredadas del proceso; no carga `backend/.env` ni los archivos de configuración real de Functions/Apps Script. Las reglas y los índices son copias exactas de los originales; el cliente sigue sin poder acceder directamente a Firestore. El servidor autoriza por sesión y rol, igual que los servicios compartidos.

Vite fuerza el adaptador HTTP en este arranque y bloquea servir `.state`, `.env`, exportaciones y cachés privadas mediante HTTP, incluidas las credenciales de Apps Script. La compilación Apps Script sigue seleccionando `google.script.run`; no se alteraron sus servicios ni se publicó nada.

## Reinicio y persistencia

**Ctrl+C** guarda Auth y Firestore y cierra los procesos propios. También puedes usar **`npm run dev:stop`** desde otra terminal. Se cierra el frontend, se espera a que finalicen las solicitudes del backend, se exportan ambos emuladores y se cierra su árbol de procesos (incluido Java en Windows). En el siguiente `npm run dev` se importa automáticamente la última copia completa.

Las copias y el puntero están en `local/.state/snapshots/` y `local/.state/snapshot.json`, fuera de Git. Además se exporta cada diez minutos. Un cierre forzado del sistema puede perder cambios posteriores a la última copia: usa el cierre controlado. No borres `.state` si quieres conservar el ensayo. Las copias antiguas se conservan; no hay borrado automático de datos. Los errores de exportación se muestran y no reemplazan el puntero por una copia incompleta.

HMR funciona para React. Esbuild observa los servicios compartidos y Node reinicia solo el backend cuando cambia su bundle. Una operación en curso puede perder su respuesta durante una edición de backend; conserva el mismo archivo/solicitud para reintentar una importación. No se reinician los emuladores ni se vacía la base por editar código.

## Verificación

Con el entorno iniciado: `npm run dev:verify`. Ejecuta guardas y Chrome real: login, XLSX real, garantías/gestión, retención, modal, MISMA/DISTINTA justificadas e idempotentes, SOME, usuarios, roles, desactivación, reglas y generación de informes simulados. Agrega datos claramente ficticios; no limpia la base del desarrollador. El resultado y una captura están en `.state/verification.json` y `.state/chrome-modal-local.png`.

Para comprobar una restauración: `npm run dev:stop`, `npm run dev` y, desde otra terminal, `node --experimental-strip-types local/verify-restart.mjs`. Chrome verifica contraseña, garantía, gestión/historial, importaciones, decisiones, usuarios, informes y sesión tras recargar. No requiere entrar a Google ni usar `/dev`.

Esta prueba valida la lógica compartida y las operaciones locales. No reproduce las cuotas, OAuth, sandbox o ejecución V8 alojada de Google Apps Script, ni certifica índices productivos (el emulador no los exige). La simulación local no instala el programa semanal productivo. No hay despliegues, Blaze ni acceso a PostgreSQL QA.
