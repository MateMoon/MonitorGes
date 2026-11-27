# Ensayo aislado: Firebase Spark + Apps Script

Esta es la alternativa priorizada tras confirmar cinco redes distintas, una VPN no permanente y únicamente Gmail personal. No reemplaza el Monitor ni modifica su versión Firebase, sus reglas o PostgreSQL QA. No está autorizado para información clínica.

**La prueba ejecuta código `.gs` portable en un arnés V8 de Node y usa emuladores reales de Authentication/Firestore. No se ha ejecutado en Google Apps Script.** No acredita todavía su runtime alojado, IAM/OAuth, transporte entre Hosting y Apps Script ni envío por Gmail. Esos puntos siguen siendo condiciones de viabilidad, no configuración ya resuelta.

## Ejecución reproducible

Requisitos: dependencias existentes de `backend/` y `functions/`, Node 24, JDK 21 y Chrome instalado. El runner encuentra el JDK portable existente en `.cache/firebase-java/` si Java no está en PATH. Requiere puertos locales libres 8180, 9199, 4410 y 4510; no detiene procesos ajenos si están ocupados.

Desde la raíz:

```powershell
# Solo TypeScript: no inicia backend, importa .env ni conecta a PostgreSQL.
npm --prefix backend run build

# Generación portable, 18 pruebas, exportación y reinicio de emuladores.
npm --prefix prototypes/spark-apps-script test
```

No se necesita iniciar sesión en Firebase para el proyecto `demo-ges-apps-script`. Siempre se pasa ese ID explícito; no utiliza MonGes como destino. El arnés exige ambos hosts de emulador y el ID demo antes de permitir operaciones, y redirige las APIs a loopback. El servidor de prueba escucha en un puerto efímero de `127.0.0.1` y se cierra al terminar; no es un sitio publicado ni un reemplazo del Vite actual.

`web/index.html` permite ingreso con una cuenta ficticia del emulador, carga `.xlsx`, consulta y simulación semanal. Chrome recorre esa interfaz automáticamente durante la prueba. Las cinco cuentas se crean únicamente en el emulador, con direcciones `@example.invalid`; no son usuarios de MonGes ni se incluyen credenciales reales.

Los artefactos están excluidos de Git: `.state/` contiene el Excel ficticio y la instantánea local, y `generated/Rules.gs` contiene el paquete portable. Son datos sintéticos; no confundir esta exportación de emulador con un respaldo gestionado de Firestore real. No se instala un disparador ni una tarea del sistema.

## Ocho objetivos demostrados

| Objetivo | Implementación y comprobación |
|---|---|
| Cargar Excel ficticio | ExcelJS local en Chrome; se prueba un archivo `.xlsx` real, no solo un JSON construido a mano |
| Procesar garantías | El servidor vuelve a ejecutar validación original de encabezados/celdas y política de retención completa antes de escribir |
| Persistencia | Firestore emulado, precondiciones de versión; exportación de Auth/Firestore, parada, importación y comprobación del estado |
| Vencidas/próximas | Reglas y función original de informe; fechas y días restantes calculados con fecha efectiva y zona Santiago |
| HTML individual | Plantilla original y selección por responsabilidades de cada destinatario ficticio |
| Simulación semanal | Corte lunes 08:00 Santiago; función privada ejecutable sin navegador desde otro proceso, sin MailApp ni SMTP |
| No duplicar | ID determinístico semana/usuario, creación condicional y verificación de versiones; dos procesos concurrentes y nuevo intento después del reinicio |
| Resultado | Documentos privados `prototypeReports`, con semana, destinatario, fecha, HTML y resultado `SIMULADO`/`OMITIDO` |

Resultado del ensayo del 27-11-2026: **18 pruebas aprobadas**, más verificación de persistencia/deduplicación tras reiniciar ambos emuladores. Se generaron cinco resultados por cada una de dos semanas, sin duplicar los diez resultados al repetir o reiniciar. No hay mensaje aceptado o entregado por un proveedor real.

Las pruebas incluyen además token ausente, LECTOR sin importación, rechazo de roles/planes enviados por cliente, campos inválidos, perfil desactivado, acceso directo a Firestore denegado incluso a ADMIN, responsabilidades de LECTOR, perfil/catálogo obsoletos, importación idempotente, contradicciones y repeticiones. Son comprobaciones del prototipo, no una certificación de los 18 módulos ni de autenticación productiva: el emulador no acredita la verificación criptográfica en Google.

## Arquitectura y aislamiento

- `src/rules-entry.ts` y `scripts/build.mjs` empaquetan los normalizadores, validador, política, reglas de asignación y HTML originales. No incluyen Prisma ni cambian archivos originales. La generación adapta exclusivamente la copia del lector a una matriz síncrona compatible con el código `.gs`.
- El navegador interpreta el contenedor XLSX y envía las celdas. El servidor no confía en un plan de clasificación del cliente: vuelve a validar y clasificar. Se compara su resultado con el importador Node sobre el mismo XLSX ficticio. No demuestra equivalencia para todos los archivos posibles: fechas Excel/1904, fórmulas y formatos requieren más cobertura antes de producción.
- `src/Prototype.gs` contiene operaciones acotadas `IMPORT`, `LIST`, `REPORTS` y `WEEKLY`. El archivo completo se clasifica antes de un commit protegido por versiones. Una petición no puede indicar su propio rol ni forzar un plan de importación.
- `src/Adapter.gs` contiene la fachada REST portable: valida proyecto/UID/expiración del token y consulta Authentication para comprobar la credencial; después verifica el perfil privado y sus permisos. Decodificar el JWT por sí solo nunca autoriza. Las escrituras comprueban también versiones del perfil y catálogo.
- `firestore.rules` deniega todo acceso directo. Las lecturas y escrituras del prototipo pertenecen al servidor con identidad privilegiada. Esa identidad es simulada por el emulador; sus permisos reales aún no están configurados.
- `src/harness.mjs` y `scripts/fetch-worker.mjs` sustituyen APIs del entorno Apps Script y rechazan destinos fuera de los emuladores locales. No importan `backend/.env`, inicializan PostgreSQL ni utilizan la configuración privada real de MonGes.
- `appsscript.json` fija Santiago/V8 y declara alcances de solicitudes externas y Cloud Platform como propuesta. No tiene permiso de envío de correo, credenciales ni un disparador instalado. No se ha publicado ese manifiesto.

## Límites explícitos

El catálogo agregado soporta como máximo 200 garantías, 200 pendientes y 20 importaciones; las colecciones consultadas admiten hasta 250 documentos y los HTML tienen un límite preventivo. No es el esquema Firestore productivo, no escala al historial completo y no evita por sí solo el límite de 1 MiB por documento. Debe sustituirse por documentos, lotes, progreso y control de consistencia antes de integrar el sistema real.

La huella de importación representa las celdas recibidas, no el XLSX original. La conservación del archivo y evidencia íntegra es trabajo pendiente. Tampoco se ha portado a este prototipo la administración de usuarios/contraseñas, gestiones, estados, reapertura, modal de revisión, MISMA/ACTUALIZAR/DISTINTA, Supervisión SOME ni auditoría general. Todo ello sigue intacto en las versiones existentes.

El informe semanal simula la selección y un resultado único, pero no implementa un transporte MailApp, su reserva/envío/confirmación, reintentos, fallos parciales ni resultados inciertos. No puede afirmarse «exactamente una entrega» ante fallos de red. La prueba comparativa A sí ejercita reintentos/estado incierto del transporte simulado original, pero eso no convierte C en un servicio de correo terminado.

El servidor HTTP local es un adaptador de prueba. No demuestra CORS, cookies, redirecciones ni una fachada pública segura desde Firebase Hosting hacia Apps Script. No incluir tokens en URL o JSONP para suplir esa diferencia. Falta verificar un transporte autenticado viable antes de dar por resuelta la alternativa C.

Antes de usar datos reales se requieren autorización institucional de Google/Gmail, revisión de titularidad/recuperación de cuentas, permisos mínimos, residencia/tratamiento de información, minimización de correos, copias, cuotas y continuidad. Firestore en Santiago no establece la ubicación de Apps Script o Gmail. Un Gmail personal no equivale a un servicio institucional aprobado.

## Continuación propuesta

Primero comprobar, mediante un ensayo cloud ficticio autorizado aparte, runtime Apps Script y transporte/identidad/IAM sin Blaze. Solo después portar los contratos completos del backend, sustituir el catálogo de prueba, incorporar operaciones administrativas y decisiones transaccionales, historial, respaldos y pruebas por rol. Finalmente integrar el envío autorizado y disparador con registro de intentos/fallos y supervisión semanal.

La comparación completa, cuotas, riesgos y esfuerzo están en [ALTERNATIVAS_SIN_PAGOS.md](../../ALTERNATIVAS_SIN_PAGOS.md). No hay despliegue pendiente que deba ejecutarse automáticamente al correr estas pruebas.
