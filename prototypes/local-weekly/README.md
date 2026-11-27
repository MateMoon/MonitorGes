# Prototipo aislado: Monitor GES local e informes semanales

Este ensayo evalúa la alternativa **Node + PostgreSQL en infraestructura existente**, sin contratar alojamiento. Se conserva como comparación técnica: tras aclarar el usuario que la VPN no es estable y solo hay Gmail personal, **no es la recomendación principal para cinco redes distintas**. No cambia la versión Firebase, sus reglas, sus variables ni QA. No es una certificación de producción ni convierte por sí solo un computador personal en servidor institucional.

## Qué demuestra

Reutiliza el código original de `backend/`: autenticación, importador Excel con retención, gestión, Calidad de datos y servicio/repositorio de informes individuales. Compila el React actual en una carpeta propia, fuerza `/api` al mismo origen y adapta únicamente la búsqueda POST al endpoint SQL original. No reemplaza los componentes visuales ni escribe el `dist/` principal.

La programación semanal y el registro adicional de simulación están en esta carpeta. El transporte solo genera HTML local y registros `SIMULADO`/`INCIERTO_SIMULADO`. **No abre conexiones SMTP ni envía correos.** Las direcciones de prueba terminan en `@example.invalid`.

El repositorio original de informes conserva sus enums internos de aceptación para ejercitar las mismas reservas y reintentos que la aplicación; en esta base ficticia `ACEPTADO_SMTP` con `messageId=SIMULADO-…` corresponde exclusivamente al doble de transporte. No prueba aceptación ni entrega de un correo real. El panel `/prototype` y el banner de la interfaz identifican la simulación.

## Ejecución en Windows

Requisitos: dependencias del frontend y `backend/` ya instaladas; Node con soporte `--experimental-strip-types` (ensayado aquí con Node 24.21), PostgreSQL 18 en `C:\Program Files\PostgreSQL\18\bin` y Chrome instalado para la prueba de navegador. Puede indicarse otra ruta compatible con `-PostgresBin`. No utiliza el CLI Firebase ni requiere tarjeta bancaria.

Desde la raíz del repositorio:

```powershell
# Toda la comprobación usa una nueva instancia PostgreSQL, sin leer backend/.env.
npm --prefix prototypes/local-weekly test

# Interfaz original y base ficticia persistente, solo en loopback.
npm --prefix prototypes/local-weekly run demo
```

Abrir `http://127.0.0.1:18443`. El usuario y la contraseña ficticios generados se guardan en `prototypes/local-weekly/.state/demo/access.json`, con estado local restringido al custodio/SYSTEM/administradores. No se imprimen credenciales en los informes ni se incluyen en Git.

Las nóminas generadas en `.state/demo/` permiten probar base, actualización, contradicción y revisión. Después de iniciar sesión como ADMIN, abrir `http://127.0.0.1:18443/prototype` para simular la ejecución semanal y consultar resultados. Los HTML requieren sesión ADMIN si se abren por el servidor.

Puede cerrarse la interfaz y ejecutar un proceso independiente:

```powershell
# Simulación; no requiere navegador ni backend web previamente iniciado.
powershell -NoProfile -ExecutionPolicy Bypass -File prototypes/local-weekly/run.ps1 -Weekly

# Reloj explícito para reproducir la semana de los fixtures, sin alterar Windows.
powershell -NoProfile -ExecutionPolicy Bypass -File prototypes/local-weekly/run.ps1 -Weekly -At '2026-11-27T12:00:00Z'

# Solo exporta XML; NO registra ni activa una tarea de Windows.
powershell -NoProfile -ExecutionPolicy Bypass -File prototypes/local-weekly/export-task.ps1
```

Los fixtures tienen fechas de noviembre/diciembre de 2026; usar el reloj explícito para repetir esos ejemplos. Cada semana civil nueva puede generar un informe nuevo por destinatario; reejecutar una semana existente no vuelve a simular aceptaciones anteriores. Los resultados inciertos no se reenvían automáticamente.

## Aislamiento y persistencia

- Cada ensayo `-Test` usa una carpeta `.state/test-<UUID>` nueva y un puerto libre entre 55000 y 59999. El modo demo reutiliza `.state/demo`.
- El servidor escucha exclusivamente en `127.0.0.1`. Clúster/base: `ges_free_prototype`; usuario: `ges_free_proto`; contraseña aleatoria y autenticación SCRAM. No reutiliza el servicio PostgreSQL existente.
- Antes de cualquier operación se comprueban ruta, host, puerto, base y `cluster_name`. Hay una prueba que rechaza una URL QA antes de inicializar Prisma. No se carga `backend/.env` ni `server.js`.
- Se aplican las migraciones existentes únicamente al clúster ficticio nuevo, sin modificar sus archivos ni Prisma. Dos tablas `PrototipoSemana`/`PrototipoSimulacion` adicionales pertenecen solo al ensayo.
- Se detiene únicamente el clúster iniciado por esta ejecución. No se borra el estado al terminar. Las pruebas verifican un apagado/reinicio real y que la deduplicación siga funcionando.
- `.state/` está excluido de Git e incluye solo artefactos sintéticos: base, credenciales de ensayo, Excel, HTML, XML y respaldo. Un respaldo real institucional debe custodiarse fuera del repositorio y del disco único del servidor.

## Programación y recuperación

La fecha y el corte semanal se calculan en `America/Santiago`: lunes a las 08:00. El primer intento posterior al horario fija la fecha efectiva del informe de esa semana; los reintentos usan la misma reserva y fecha. No se inventan informes enviados los días que el computador estuvo apagado. Si vuelve el viernes, puede procesar el informe pendiente de la semana actual, con datos disponibles ese viernes.

El contenido y sus días restantes corresponden a la fecha de informe fijada. Si el reintento ocurre otro día, no se etiqueta el contenido como recién calculado para ese nuevo día. Una revisión operativa debe tratar aparte los intentos excesivamente antiguos.

El XML preparado incluye `StartWhenAvailable`, `WakeToRun`, ejecución S4U sin sesión interactiva, exclusión de instancias simultáneas y hasta cuatro reinicios separados cinco minutos para fallos recuperables. **No se registró la tarea ni se verificó una ejecución real del servicio Programador de tareas**; se verificaron el XML y procesos Node independientes. El horario de Windows debe ser Santiago y la cuenta debe tener permisos locales adecuados. El hardware/control de energía debe permitir despertar desde suspensión; un equipo apagado sin alimentación no puede ejecutar ni enviar.

El programador existente del backend es diario, no semanal: no se afirmó que ya resolviera este requisito. El prototipo añade el corte semanal y recuperación tardía fuera del backend original. Para producción hay que elegir un único automatismo de correo: no dejar activos simultáneamente el programador diario anterior y el nuevo semanal.

Para correo real haría falta una intervención posterior: SMTP institucional ya contratado/autorizado, secreto protegido, reintentos y registro de resultados, monitoreo, política de datos y acceso de destinatarios. Cambiar una variable de este prototipo no habilita SMTP; el transporte simulado no tiene implementación de envío real. Aceptación SMTP no demuestra entrega y la entrega exacta una sola vez no puede garantizarse ante una desconexión ambigua; se conserva el estado incierto para revisión.

## Validación realizada

El conjunto automatizado cubre 22 casos: destino QA rechazado, frontend/panel protegido, Excel HTTP, búsqueda autorizada, gestión, actualización segura, reimportación idempotente, equivalentes, contradicciones, MISMA, ACTUALIZAR, DISTINTA, cumplimiento/auditoría/SOME, LECTOR por responsabilidades, React/Chrome y modal aprobado, calendario Santiago, horario anticipado, arranque tardío, HTML filtrado, proceso independiente, concurrencia, reintento transitorio y resultado incierto. Algunos casos comprueban varios efectos en la misma operación.

El mismo comando crea un `pg_dump -Fc` sintético, lo restaura en `ges_free_prototype_restore` del clúster privado, compara garantías/gestiones/decisiones/intentos/resultados y reinicia PostgreSQL para comprobar persistencia y deduplicación. También exporta y valida el XML de programación, sin registrar tareas.

Para evaluar el sistema completo, la matriz y el esfuerzo de las alternativas están en [ALTERNATIVAS_SIN_PAGOS.md](../../ALTERNATIVAS_SIN_PAGOS.md). La conservación funcional se apoya en reutilizar los módulos originales, no en afirmar que todos los escenarios clínicos ya quedaron certificados por este ensayo.
