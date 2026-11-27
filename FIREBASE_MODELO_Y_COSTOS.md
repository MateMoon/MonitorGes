# Modelo documental y consumo de la variante Firebase

## Persistencia operativa

Los documentos almacenan fechas civiles como `YYYY-MM-DD` y marcas de tiempo de auditoría como ISO UTC. Los UUID de garantías, actuaciones y decisiones son estables. La identidad del paciente usa la normalización original RUT/DV y una clave SHA-256 interna: esta clave no anonimiza los datos y sus colecciones permanecen privadas.

| Colección | Finalidad y restricciones |
|---|---|
| usuarios | Perfil, rol, reglas canónicas, revisión y época de revocación; sin contraseñas |
| identidadesUsuario | Unicidad de usuario/correo normalizados, comprobada dentro de transacciones |
| sesiones | Token opaco almacenado solamente como hash, expiración y época del usuario |
| pacientes | Identidad única y nombre actual; sin listas crecientes de garantías |
| garantias | Campos de origen, versión, estado y revisión de gestión independientes |
| controlesPaciente | Contador de versión compartido por importación, gestión y revisión; protege también una familia inicialmente vacía |
| importaciones | Procedencia, huella, contadores y estado; sin archivos Excel completos |
| importaciones/{id}/grupos | Resultados por paciente, confirmados atómicamente con sus escrituras; reanudación segura |
| importaciones/{id}/errores | Números de fila y errores; sin copias de celdas inválidas |
| solicitudesImportacion | Vincula el identificador de solicitud al de importación; conserva reintentos de importaciones trasladadas |
| filasImportacion | Datos validados retenidos, motivos, versión de política y evidencia original |
| resolucionesImportacion | Documento creado una vez con solicitud, autor, justificación, evidencia revisada y resultado; nunca se actualiza ni elimina por la API |
| eventos | Actuaciones y cambios de estado; separados de garantías |
| categorias / estadisticas | Metadatos sin pacientes y contadores por categoría, fecha límite y estado; actualización en la transacción clínica |
| busquedaPacientes / busquedaRut | Un documento privado de búsqueda por paciente y campo, con n-gramas cortos; comprobación completa de subcadena en servidor |
| informes / informes/{id}/intentos | Reserva por usuario y fecha, intentos, resultados y prevención de reenvío |
| controles | Versiones de catálogo/usuarios, contador de administradores y reservas recuperables de cambios Auth |
| configuracion | Configuración global heredada; no sustituye reglas de informes individuales |
| limitesAcceso / limitesSolicitud / cursores | Controles técnicos; limpieza de sesiones, límites de solicitud y cursores vencidos |
| migraciones / mapeoIdentidadesPaciente | Manifiesto/checksum del traslado autorizado y correspondencia de identidades históricas |
| legadoPostgres/{modelo}/registros | Archivo histórico permitido de las 26 entidades; excluye contraseñas, tokens y sesiones |

Firestore se deniega completamente al navegador. Las consultas clínicas pasan por los endpoints autorizados; LECTOR recibe solo sus categorías efectivas. Los documentos de búsquedas también contienen datos sensibles y deben incluirse en el alcance de protección y respaldo.

## Transacciones e integridad

El parser Excel, normalizadores, política de retención, transiciones de gestión, reglas de asignación y plantillas de correo se reutilizan del código original. Se empaquetan módulos puros; el build rechaza incorporar Prisma o el cliente SQL al runtime.

El archivo completo se clasifica antes de escrituras clínicas. Cada grupo de paciente vuelve a clasificarse con fuentes actuales en una transacción Firestore. Las lecturas preceden a todas las escrituras. El progreso del grupo, sus contadores, fuentes y retenciones confirman juntos. El identificador de importación se vincula a bytes del archivo, nombre, usuario y versión de política; una solicitud distinta no se acepta como reintento.

Se admite un Excel de hasta 10 MiB. Una nómina excepcional con muchísimas filas/episodios para un solo paciente puede alcanzar límites de tamaño/tiempo transaccionales de Firestore: el grupo falla sin confirmar parcialmente y conserva el progreso anterior. La prueba de 150 filas no certifica todos esos extremos ni garantiza los tiempos de un servicio remoto; revisar dichos casos antes de ampliar la carga prevista.

Cada resolución compara versión de fila y token de la evidencia actual. MISMA conserva fuentes; ACTUALIZAR aplica solo problema, nombre de garantía, inicio, límite y responsable, sin modificar gestión; DISTINTA crea exactamente una garantía. La fila pasa a RESUELTA con su auditoría en el mismo commit. Los callbacks pueden repetirse y no realizan SMTP.

No existe en Firestore un trigger SQL equivalente a la inmutabilidad PostgreSQL: la aplicación solo crea resoluciones, los clientes no acceden y el IAM del servidor debe restringirse. Administradores de infraestructura privilegiados siguen requiriendo control institucional y auditoría de plataforma.

Authentication y Firestore no ofrecen una transacción distribuida. La creación de usuarios mantiene el perfil inactivo hasta que Auth está habilitado. La modificación usa una reserva que protege el último administrador y la unicidad antes de llamar a Auth; una actualización inconclusa queda revocada y se recupera restaurando el estado anterior. Mantenimiento recupera reservas abandonadas; si el proveedor no responde, permanecen protegidas. No confundir este control con transferencia automática de contraseñas antiguas.

El SMTP opera después de reservar destinatario/configuración. Los editores respetan una reserva persistente mientras hay un envío en curso. Un resultado abandonado se marca INCIERTO después de 15 minutos y no se reenvía. Las garantías se leen con comprobación de versión global; un cambio durante la preparación provoca un reintento seguro antes de SMTP. También se verifica el estado de la cuenta Authentication, incluso si fue deshabilitada fuera de la aplicación. API/mantenimiento e informes utilizan cuentas de servicio separadas; solo informes accede al secreto SMTP.

Los hashes operativos usan JSON canónico para que el orden de campos de PostgreSQL JSONB o Firestore no cambie la identidad lógica. La huella del archivo usa sus bytes originales. El traslado conserva por separado los hashes/evidencias históricos, incluidas candidatas parciales; no los presenta como evidencia nueva ni completa campos que el origen nunca guardó. Las nuevas comparaciones generan tokens con la versión actual.

## Consultas e índices

`firestore.indexes.json` contiene 46 índices compuestos. Cubren los cinco órdenes existentes, filtros de paciente/gestión y bandejas/historiales. `functions/scripts/generate-indexes.mjs` permite regenerarlos. Los índices de fechas y ordenamientos usan desempate estable. Los historiales y la lista clínica recorren cursores `startAfter`, conservando el contrato de páginas del frontend; un salto directo sin cursor debe recorrer páginas previas acotadas.

Las estadísticas leen proyecciones numéricas, no cada documento clínico. Los candidatos se consultan por paciente. Las búsquedas preseleccionan pacientes por n-gramas y verifican el texto completo; una consulta muy amplia puede seguir leyendo muchos documentos de índice. Los informes leen todos los registros que realmente deben incluir, paginados, y pueden repetir lecturas entre destinatarios con cobertura superpuesta.

Se excluyen de índices las evidencias y justificaciones extensas y el texto completo de búsquedas. Los índices compuestos y automáticos consumen espacio. El emulador no mide facturación ni sustituye verificar índices reales antes del uso institucional.

## Estimación operativa

Valores de planificación para lotes de 150 filas, no facturación medida. Hay que sumar consultas de pantalla, autenticación, reglas, mantenimiento, reintentos e informes. Cada grupo confirmado de una reimportación sin cambios escribe principalmente progreso, contador de importación y versión de paciente; una fila nueva escribe además paciente, índices privados y proyecciones.

| Frecuencia | Archivos/mes aproximados | Filas procesadas/mes | Escrituras de importación estimadas/mes |
|---|---:|---:|---:|
| Dos mensuales | 2 | 300 | 900–3.000 |
| Tres semanales | 13 | 1.950 | 5.850–19.500 |
| Cada día hábil | 22 | 3.300 | 9.900–33.000 |

El rango por archivo es aproximadamente 450 escrituras cuando casi todo permanece sin cambios, hasta 1.500 si las 150 filas requieren crear pacientes y garantías; no es un límite garantizado. Las lecturas están en el orden de miles por archivo y dependen de episodios por paciente y candidatas. La cuota gratuita de operaciones es diaria, no mensual.

Importar de lunes a viernes no implica crear 3.300 garantías nuevas mensuales: las coincidencias actualizan documentos existentes. Sí crecen los registros de importación/progreso y, según el contenido, las filas retenidas y auditorías. El crecimiento clínico depende de altas reales y decisiones DISTINTA; no puede deducirse de la frecuencia del Excel. Un traslado histórico añade además el archivo de origen y sus índices/proyecciones, por lo que debe medirse aparte de una instalación vacía.

Con cinco funcionarios y un informe diario por destinatario hay hasta unos 150 informes al mes más sus intentos. Scheduler usa dos trabajos: informes cada cinco minutos y limpieza diaria. Las llamadas se ejecutan sin navegador. El cómputo y las operaciones pueden quedar bajo franquicias gratuitas, pero Functions requiere Blaze. Imágenes de contenedor, compilación, secretos, registros, red, respaldos y proveedor SMTP pueden generar cargos separados. Presupuestos y máximo de instancias no garantizan una factura cero.

Las cifras de almacenamiento del estudio previo eran hipótesis de un modelo aún no implementado. Esta variante añade índices compuestos, búsquedas privadas, versiones de control y cursores: no corresponde prometer exactamente aquellas cifras. Medir almacenamiento e índices en un proyecto de ensayo autorizado y ajustar con las proporciones observadas de altas, retenciones y texto histórico; no medir con pacientes reales durante desarrollo.

## Verificación

Las pruebas usan exclusivamente emuladores locales y datos ficticios. Incluyen login/roles/revocación, importación, fuente/gestión separadas, repeticiones, contradicciones, decisiones, concurrencia, obsolescencia, responsabilidades, SMTP simulado, recuperación e interfaz React real mediante Chrome headless. Los tiempos de una nómina sintética de 150 filas se registran en el resultado de integración; describen esta estación y no son un SLA de Functions.

Las comprobaciones PostgreSQL del proyecto anterior se mantienen como referencia. No se han migrado datos históricos ni se ha aplicado ninguna migración de QA. El procedimiento futuro y las acciones manuales de consola están en `FIREBASE_DESPLIEGUE.md`.

Fuentes oficiales consultadas el 27 de noviembre de 2026: [runtime Node.js](https://docs.cloud.google.com/run/docs/runtimes/nodejs), [cuotas Firestore](https://firebase.google.com/docs/firestore/quotas), [índices](https://firebase.google.com/docs/firestore/query-data/index-overview), [Scheduler](https://cloud.google.com/scheduler/pricing), [presupuestos y límites](https://firebase.google.com/docs/projects/billing/spend-caps).
