# Entrega: integración local Spark + Apps Script

Fecha: 27 de noviembre de 2026. Proyecto actual: Monitor de Garantías GES. Destino preparado: `monges-4fb7c`, base `(default)`, región existente `southamerica-west1`.

## Implementación

Se incorporó un runtime de Apps Script que reutiliza los servicios Firebase completos y los validadores originales, con adaptadores REST de Authentication/Firestore y el React actual. No se reconstruyeron las páginas como demostraciones ni se reemplazó la aplicación por el prototipo.

La interfaz funciona en HTML Service mediante `google.script.run`; Hosting ofrece el acceso al `/exec`. Esto resuelve en el código la distribución del transporte sin depender de CORS, cookies entre dominios o una API Fastify en Spark. La integración con el sandbox **real** de Google todavía debe comprobarse después de autorizar publicación.

Se prepararon informes semanales, MailApp, reservas e intentos persistentes, cuotas, recuperación, HTML con fechas/plazos y modos separados. No hay correo real o activadores instalados. La opción por defecto omite identificadores y detalles clínicos; habilitarlos requiere autorización adicional.

## Comparación funcional

`COMPLETA` exige comprobar la función en su entorno operativo; `PARCIAL` indica código integrado y verificado localmente con una comprobación alojada pendiente; `PENDIENTE` significa trabajo no realizado; `BLOQUEADA` identifica una operación que requiere autorización o un recurso externo. No se declara completa una función en Google basándose en un mock, una prueba unitaria o un emulador.

La columna PostgreSQL describe la implementación de referencia existente; no significa que en esta tarea se haya utilizado o certificado QA.

| Funcionalidad | PostgreSQL | Spark | Evidencia local | Diferencia o límite pendiente |
|---|---|---|---|---|
| Inicio de sesión y autenticación | COMPLETA | PARCIAL | Credenciales verificadas por Auth emulado; sesión, revocación y logout | Falta probar OAuth/IAM y sandbox de Google; bearer por pestaña en lugar de cookie HttpOnly |
| Cuatro roles y permisos del servidor | COMPLETA | PARCIAL | ADMIN/COORDINADOR permiten revisión; PROFESIONAL/LECTOR denegados | Verificación negativa en la publicación real pendiente |
| Crear y modificar usuarios | COMPLETA | PARCIAL | API administrativa y sagas Auth/Firestore integradas | IAM Auth real y recuperación administrativa publicada pendientes |
| Contraseñas, activación y desactivación | COMPLETA | PARCIAL | Nueva contraseña, revocación de sesión, bloqueo y reactivación | Falta verificar con el proveedor real usando cuentas ficticias autorizadas |
| Protección de administrador | COMPLETA | PARCIAL | Bootstrap privado único y protección de ADMIN activo | Herramienta privada aún no ejecutada en Google |
| Dashboard, estados y última importación | COMPLETA | PARCIAL | Consultas y agregados Firestore reales emulados | Falta comprobar índices, cuota y latencia alojados |
| Listado, búsqueda, filtros y paginación | COMPLETA | PARCIAL | Búsqueda/RUT, límites de fecha, cursores y ordenamientos | Consultas con límites preventivos; escala/índices reales pendientes |
| Detalle e historial individual | COMPLETA | PARCIAL | Garantía hidratada, paciente y eventos persistentes | Prueba publicada pendiente |
| Actuaciones y gestiones | COMPLETA | PARCIAL | Gestión persistida, revisión obsoleta rechazada y conservación al importar | No hay claves foráneas SQL: integridad aplicada por servicios transaccionales |
| Cumplimiento con respaldo y reapertura | COMPLETA | PARCIAL | Respaldo obligatorio, reapertura y eventos conservados | Validación alojada pendiente |
| Excel: validación y comparación previa | COMPLETA | PARCIAL | Archivo real desde Chrome y validadores originales en servidor | El XLSX se interpreta en navegador; límites de tamaño/filas y equivalencia adicional de formatos |
| Altas, actualizaciones e idempotencia | COMPLETA | PARCIAL | Persistencia por documento, coincidencias seguras y reintentos | Tiempo real de Google y latencia deben medirse; reintento con mismo identificador |
| Duplicados, contradicciones y retención | COMPLETA | PARCIAL | Clasificación previa, equivalentes omitidos y dudosas retenidas | No se elimina la revisión para sortear cuotas |
| Historial de importaciones y evidencia | COMPLETA | PARCIAL | Controles, progreso y errores persistentes | Huella de celdas marcada `CELDAS_CANONICAS_SPARK_V1`; no acredita bytes originales del XLSX |
| Bandeja/modal de Calidad de datos | COMPLETA | PARCIAL | React original en Chrome, dos tarjetas, selector y sin decisión preseleccionada | Transporte de Google pendiente; no se rediseñó el modal |
| MISMA, ACTUALIZAR y DISTINTA | COMPLETA | PARCIAL | Resoluciones justificadas, evidencia, idempotencia y conservación de gestión | Verificación en Google pendiente |
| Concurrencia de importaciones/revisiones | COMPLETA | PARCIAL | Dos procesos, transacciones REST y una sola alta/decisión | Escala y errores del servicio alojado pendientes |
| Supervisión SOME | COMPLETA | PARCIAL | Resumen, responsabilidades y gestiones/revisiones disponibles | Se mantienen las tres pestañas; sin cambios de diseño |
| Responsabilidades y configuración individual | COMPLETA | PARCIAL | Asignaciones con revisión y selección individual de informes | Validación alojada pendiente |
| HTML de informes y fechas/plazos | COMPLETA | PARCIAL | Plantilla original, responsabilidades y exclusión de cumplidas | Identificación desactivada salvo autorización; no se promete entrega |
| Historial de resultados y deduplicación | COMPLETA | PARCIAL | Reservas, intentos, resultados, concurrencia y reinicio | Simulado se identifica como tal; MailApp tendrá estado de aceptación distinto de SMTP |
| Automatización sin navegador/PC | COMPLETA — temporizador local | PARCIAL | Funciones privadas y definición idempotente de tres activadores | Instalación y observación de un ciclo real pendientes de autorización |
| Envío real mediante Gmail/MailApp | COMPLETA — servicio SMTP implementado; depende de configuración | BLOQUEADA | Implementación preparada; arnés prohíbe enviar y modo demo rechaza REAL | Falta autorización explícita, permisos, prueba del proveedor y recepción |
| Auditoría y persistencia | COMPLETA | PARCIAL | Eventos/decisiones y subcolecciones conservados al reiniciar | Firestore privado depende de IAM/servidor, sin triggers SQL; falta validación real |
| Respaldos y restauración de la base real | COMPLETA — herramientas PostgreSQL disponibles | PENDIENTE | Exportación/restauración y comparación íntegra de emuladores | No hay herramienta autorizada de backup real Spark; PITR/backup gestionado requieren facturación |

No se eliminó ninguna función del repositorio. La diferencia definitiva de esta distribución es el transporte/ubicación de la interfaz y la huella del archivo recibido. **No se declara equivalencia de respaldo SQL ni de evidencia binaria XLSX**; si son requisitos innegociables, esas partes necesitan desarrollo adicional antes de utilizar pacientes reales.

## Comprobaciones

El conjunto Spark recorre inicio de sesión → Excel real en Chrome → validación → persistencia → consulta → modal → decisiones. Comprueba además usuarios/roles, contraseña, activación, responsabilidades, gestiones, cumplimiento, reapertura, informes individuales, reservas, procesos concurrentes, reintentos e incertidumbre.

Las pruebas se ejecutan contra el proyecto `demo-ges-spark`, en Auth/Firestore locales. El código `.gs` se carga en un arnés V8 con las APIs de Apps Script sustituidas por adaptadores de ensayo. El caso de navegador sustituye exclusivamente el transporte `google.script.run` por un puente HTTP loopback; el servidor y Firestore usados por las operaciones son los del runtime probado. No es una comprobación de HTML Service/Gmail reales.

La exportación/restauración reinicia ambos emuladores, compara el contenido canónico de todas las colecciones/subcolecciones y los usuarios ficticios, y repite informes sin duplicarlos. Una exportación de emuladores no se presenta como backup de MonGes real.

También se ejecutó la regresión de la versión Firebase anterior: **73 pruebas de integración y 23 comprobaciones de contrato/seguridad aprobadas**, con persistencia posterior al reinicio. TypeScript del frontend y del adaptador Spark, compilación normal de React y paquete Apps Script preparados. La auditoría de dependencias de la raíz terminó sin vulnerabilidades tras fijar la dependencia transitiva UUID compatible utilizada por ExcelJS.

El conjunto completo Spark aprobó **39 pruebas de integración** y la comprobación de contenido/persistencia/deduplicación tras reiniciar ambos emuladores. La nómina de **150 filas ficticias** produjo 150 altas, y su reimportación produjo cero altas y 150 coincidencias sin cambios. En la última ejecución completa en este equipo, por REST y arnés local, tardaron **105,6 s** y **118,2 s** respectivamente. No son tiempos medidos en Google ni una garantía de rendimiento allí. El conjunto completo tardó unos 410 s y terminó con código de salida 0.

Después de marcar expresamente la huella como matriz de celdas, adaptar la fecha civil a `Utilities` y reforzar las sesiones con HMAC, se aprobaron otras **8 comprobaciones dirigidas** de autenticación, roles, validación, persistencia y consultas. La generación de `.gs` se inspeccionó para confirmar las adaptaciones. La sesión incorpora HMAC-SHA256 con un secreto aleatorio de 256 bits que solo se prepara en configuración privada protegida por ACL. No se suman las comprobaciones dirigidas como casos distintos de la cobertura completa, porque repiten parte de ella. Compilación y prueba dirigida final terminaron con código de salida 0.

## Cambios en el repositorio

- Nueva carpeta `spark/`: adaptadores, entrada RPC, runtime, automatización, compilación, pruebas, configuración de publicación y documentación.
- `src/services/spark-transport.ts`: transporte autenticado y lectura Excel para HTML Service.
- `src/services/api.ts`: selección condicional del transporte, conservando HTTP como comportamiento habitual.
- `src/services/notificaciones.ts` y `src/pages/GestionUsuarios.tsx`: estados explícitos `SIMULADO` y `ACEPTADO_PROVEEDOR`.
- `src/pages/pages2.tsx`: textos neutrales de persistencia; se elimina la afirmación incorrecta de que toda importación usa PostgreSQL.
- `package.json`/`package-lock.json`: ExcelJS de navegador, corrección transitiva UUID y comandos Spark. No se actualizaron las versiones de dependencias existentes al instalarlo.

No se modificaron `backend/`, `functions/`, Prisma, migraciones, reglas/índices raíz ni el archivo Firebase de la variante v2. Se preservan la copia de respaldo PostgreSQL y el commit previo `b600e4a`.

## Qué falta para publicar

La guía [DESPLIEGUE.md](DESPLIEGUE.md) contiene las propiedades preparadas, creación privada del primer administrador, permisos, carga del script, publicación Hosting, activadores y verificaciones. La clave web existente se preparó en un archivo local ignorado, sin imprimirla; faltan el ID del script y la URL `/exec`, porque todavía no se autorizó su creación/publicación.

No se detectó una dependencia de pago obligatoria en los servicios elegidos dentro de cuotas. La variante Functions v2 permanece separada y requiere Blaze si se despliega. No se utilizan Scheduler, Secret Manager ni Functions en la configuración Spark. Las cuotas gratuitas y sus posibles suspensiones siguen aplicando; no se amplían automáticamente con facturación.

**No se activó Blaze, no se desplegaron recursos, no se instalaron activadores, no se enviaron correos, no se crearon funcionarios reales y no se utilizaron pacientes reales. PostgreSQL QA y su respaldo permanecieron intactos.**
