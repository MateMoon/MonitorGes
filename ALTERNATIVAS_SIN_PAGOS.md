# Monitor GES: alternativas sin pagos obligatorios

Evaluación del 27 de noviembre de 2026. Se conserva la versión Firebase y el backend PostgreSQL. No se activa Blaze, no se despliega, no se envían correos ni se utilizan datos de QA.

Actualización de implementación: la continuación ya incorpora el runtime completo de servicios y React en [spark/](spark/README.md), con estado funcional y limitaciones en [su entrega](spark/ENTREGA.md). Este documento conserva la comparación inicial; el nuevo runtime supera el prototipo acotado descrito aquí, sin afirmar una validación en Google todavía no autorizada.

## Recomendación

**Priorizar C: Firebase Spark + Apps Script como línea de desarrollo, conservando Firestore privado.** El usuario confirmó acceso desde cinco redes distintas, una VPN que no puede darse por permanente y únicamente Gmail personal. Por eso A/D no satisfacen el acceso compartido requerido y no son la recomendación principal. B implica reconstruir el sistema sobre Sheets con más trabajo para conservar integridad.

C permite investigar acceso web y ejecución semanal sin Functions ni Blaze. **No basta con desplegar el Firebase actual:** habría que sustituir su backend Node por operaciones Apps Script verificadas, conservando la interfaz y las reglas funcionales. El ensayo aislado está en [prototypes/spark-apps-script](prototypes/spark-apps-script/README.md). No se modificó la versión principal ni se migraron sus 18 funcionalidades al prototipo.

Con Gmail personal no está acreditada la autorización institucional para almacenar o enviar información sanitaria. C es una recomendación técnica para continuar con datos ficticios, **no una autorización ni una solución clínica lista para publicar**. Si se exige uso real inmediato sin adaptar el backend, sin infraestructura accesible y sin ningún servicio facturable, ninguna de las cuatro alternativas satisface todas las condiciones verificadas.

Ningún plan gratuito garantiza continuidad perpetua. El objetivo verificable es programar intentos semanales, recuperar retrasos, conservar evidencia y evitar reenvíos ciegos; la aceptación de un mensaje tampoco garantiza su entrega. El prototipo A ya construido queda como comparación y prueba de recuperación en [prototypes/local-weekly](prototypes/local-weekly/README.md), sin depender de él para la recomendación de acceso remoto.

## Alternativas concretas

### A. Aplicación local Windows + PostgreSQL

La interfaz actual se sirve desde Node y el operador ingresa con sus credenciales habituales. El Excel entra por el importador existente; las garantías y revisiones siguen en PostgreSQL, con sus restricciones e historial. Un proceso independiente puede consultar informes individuales y usar un SMTP autorizado; el navegador no necesita estar abierto. No se dispone de SMTP institucional: usar Gmail personal requeriría configuración y aprobación específicas. Recibir un correo en otras redes no equivale a poder acceder a la aplicación desde ellas.

El programador del backend actual es **diario**. Su arranque tardío no inicia automáticamente nuevas reservas de ese día después del horario: no se debe prometer que basta con cambiar una variable para obtener recuperación semanal. El prototipo agrega una capa semanal separada: lunes 08:00 Santiago, fecha efectiva del primer intento, reserva persistente por semana y reutilización de la deduplicación por destinatario del servicio original.

Para operación real: Node/PostgreSQL como servicios o tareas con identidad dedicada, ejecución sin sesión interactiva, arranque tras reinicio, tareas omitidas, monitoreo, SMTP autorizado y respaldos diarios. No mantener a la vez el programador diario y el semanal sin una política única de ejecución.

Windows permite `StartWhenAvailable` para ejecuciones tardías y `WakeToRun` para suspensión/hibernación; no son una solución a un equipo sin energía. Si el equipo vuelve durante la semana, preparar un informe con fecha efectiva y datos vigentes disponibles; no fabricar envíos retroactivos. Una semana completa sin funcionamiento se registra como brecha operativa y requiere atención. [Inicio tardío](https://learn.microsoft.com/en-us/windows/win32/taskschd/tasksettings-startwhenavailable), [reactivación](https://learn.microsoft.com/en-us/windows/win32/taskschd/tasksettings-waketorun).

Respaldo: `pg_dump` personalizado, rotación y copia en almacenamiento institucional distinto del disco principal; probar restauración en un destino aislado y custodiar también la configuración. Git no respalda PostgreSQL. El prototipo ya ensaya respaldo y restauración de datos sintéticos. [PostgreSQL](https://www.postgresql.org/docs/18/backup-dump.html).

### B. Apps Script + Sheets + correo

Es posible recibir un `.xlsx`, convertirlo temporalmente a una hoja mediante Drive o procesarlo en el navegador, validar sus celdas y consolidar en una hoja maestra. **Convertir Excel no implementa la validación GES, la retención ni las coincidencias:** hay que portar esas reglas y probar la fidelidad de fechas, ceros iniciales, DV y encabezados. No publicar carpetas de nóminas ni compartir la hoja maestra como sustituto de permisos por rol. [Conversión de archivos](https://developers.google.com/workspace/drive/api/guides/manage-uploads#import_to_google_docs_types).

Un disparador temporal puede construir HTML y enviarlo individualmente con MailApp/Gmail, sin navegador. Ejecuta con la identidad de su creador y el horario puede variar dentro de una ventana; controlar bajas de esa cuenta, consentimiento y fallos del disparador. Registrar semana, destinatario, configuración, intento y resultado, con un estado incierto conservador ante interrupciones. El historial de ejecución de Apps Script no sustituye el registro funcional por funcionario. [Disparadores](https://developers.google.com/apps-script/guides/triggers/installable).

No es correcto afirmar que Sheets no tiene ninguna operación atómica: `spreadsheets.batchUpdate` aplica un conjunto de solicitudes de forma atómica. Pero eso **no proporciona automáticamente claves foráneas, unicidad, lectura-comprobación-escritura transaccional ni auditoría inmutable**. Se necesitarían escritor único, `LockService` para todos los procesos cooperantes, lotes atómicos dentro de una misma hoja de cálculo, IDs/versiones, diario de importación, puntos de recuperación y copias. La edición manual o un segundo script que no respete el bloqueo elude esa disciplina. [Lotes](https://developers.google.com/workspace/sheets/api/guides/batchupdate), [límites](https://developers.google.com/workspace/sheets/api/limits), [bloqueos](https://developers.google.com/apps-script/reference/lock/lock-service).

La autenticación también se rehace: ejecutar como propietario no identifica de manera fiable a todos los visitantes de distintos dominios mediante `Session.getActiveUser().getEmail()`; puede devolver vacío. No asignar roles desde un correo enviado por el navegador ni compartir datos crudos para resolver ese problema. Hace falta identidad verificada, permisos en servidor y autorización institucional para el almacenamiento. Con Gmail personal/hojas compartidas sin estos controles, **se descarta su uso con pacientes reales**. [Identidad de sesión](https://developers.google.com/apps-script/reference/base/session), [web apps](https://developers.google.com/apps-script/guides/web).

### C. Firebase Spark + Apps Script

MonGes puede permanecer en Spark. Hosting, Authentication y Firestore no convierten en gratuita la API de Functions: el React actual llama `/api`, y esa API contiene la validación, administración de usuarios y transacciones. Desplegar solo los archivos estáticos o cambiar un destino no entrega una aplicación funcional.

Dos diseños posibles, ambos distintos de lo ya construido:

1. **Escrituras desde navegador:** portar parser/preview y autenticación al SDK cliente, rediseñar índices determinísticos, transacciones y reglas. Los roles, campos protegidos, justificación, evidencia y auditoría deben validarse en servidor/reglas. Un cliente modificado puede saltarse el parser y la política de retención; ejecutar JavaScript correcto en la interfaz no protege la base.
2. **Apps Script como servidor de operaciones críticas:** mantener Firestore privado y portar administración, importaciones, resolución y reportes a Apps Script usando REST y una identidad autorizada. Conservar transacciones/versiones mediante Firestore; verificar los tokens antes de consultar perfiles y ejecutar operaciones. Adaptar el transporte del frontend: Apps Script Content Service no es un servidor Fastify compatible por defecto, tiene redirecciones y otro modelo de publicación/autorización. No introducir tokens en URLs, JSONP ni claves privilegiadas en React. [Content Service](https://developers.google.com/apps-script/guides/content).

La matriz evalúa la segunda variante como la vía con más posibilidades de conservar integridad, **no como implementación completa ni validada para uso clínico**. El prototipo ya parsea Excel en Chrome y vuelve a ejecutar los validadores originales en código portable del servidor antes de escribir en Firestore emulado. Los cambios de roles y contraseñas de otras cuentas requieren autoridad administrativa; esa administración aún no está portada al prototipo.

Para la primera variante, Firestore permite validar escrituras conjuntas con `getAfter()`, pero hay límites de lecturas de reglas: 10 por solicitud simple y 20 por transacción/lote, manteniendo el límite por operación. No se puede trasladar sin más toda una nómina y sus comprobaciones globales al navegador. Antes de considerarla viable deben existir reglas y pruebas negativas contra clientes manipulados, cambios de rol, evidencia falsa, concurrencia y escrituras parciales. **No se abrieron ni modificaron las reglas actuales; siguen denegando acceso directo.** [Condiciones y límites](https://firebase.google.com/docs/firestore/security/rules-conditions).

Un disparador Apps Script puede leer Firestore por REST, generar los informes y registrar idempotencia mediante operaciones condicionales, sin Functions ni Blaze, si se autorizan identidad/IAM y cuotas. No requiere copiar una clave de servicio al navegador. Se debe comprobar la custodia de credenciales, el transporte frontend y la interrupción a los seis minutos. El código `.gs` se ensayó en un arnés V8 local con emuladores; **no se ha ejecutado en Google Apps Script ni validado su transporte remoto, permisos IAM u OAuth reales**. Firestore en Santiago no demuestra por sí solo la ubicación de ejecución o tratamiento de Apps Script/Gmail.

### D. Servidor institucional existente + PostgreSQL + red privada

Conserva el mismo Node/React/PostgreSQL, en un equipo mantenido por informática, y da acceso a cinco funcionarios mediante la red/VPN institucional ya disponible. Así se conserva el sistema completo sin un plan cloud nuevo. No se abre PostgreSQL a Internet; el acceso es al HTTPS del backend, detrás de controles de red y con los roles actuales.

El usuario confirmó que no debe contarse con una VPN permanente. Por tanto D queda descartada como recomendación para el escenario actual, salvo que aparezca otro acceso institucional estable ya disponible. Tener software VPN gratuito no proporciona servidor, conectividad, aprobación ni operación segura. No se configuraron túneles ni puertos públicos.

## Matriz funcional completa

**SE CONSERVA:** se reutilizan los módulos y contratos actuales. **REQUIERE ADAPTACIÓN:** se puede recuperar, pero el trabajo indicado es necesario antes de utilizarlo. **LIMITADA:** persiste una restricción relevante. **SE PIERDE:** no hay forma razonable de mantener la función en el diseño evaluado. Las referencias entre paréntesis se explican inmediatamente después.

| Funcionalidad | A: Windows local + PostgreSQL | B: Apps Script + Sheets | C: Spark + Apps Script servidor | D: Infraestructura institucional + PostgreSQL |
|---|---|---|---|---|
| Inicio de sesión | SE CONSERVA | REQUIERE ADAPTACIÓN (B1) | REQUIERE ADAPTACIÓN (C1) | SE CONSERVA |
| Usuarios y cuatro roles | SE CONSERVA | REQUIERE ADAPTACIÓN (B1) | REQUIERE ADAPTACIÓN (C1) | SE CONSERVA |
| Gestión de usuarios/contraseñas/ADMIN | SE CONSERVA | REQUIERE ADAPTACIÓN (B1) | REQUIERE ADAPTACIÓN (C1) | SE CONSERVA |
| Dashboard e indicadores | SE CONSERVA | REQUIERE ADAPTACIÓN (B2) | REQUIERE ADAPTACIÓN (C2) | SE CONSERVA |
| Listado, búsqueda, filtros y paginación | SE CONSERVA | REQUIERE ADAPTACIÓN (B2) | REQUIERE ADAPTACIÓN (C2) | SE CONSERVA |
| Detalle de garantías | SE CONSERVA | REQUIERE ADAPTACIÓN (B2) | REQUIERE ADAPTACIÓN (C2) | SE CONSERVA |
| Actuaciones y gestiones | SE CONSERVA | REQUIERE ADAPTACIÓN (B3) | REQUIERE ADAPTACIÓN (C3) | SE CONSERVA |
| Estados/cumplimiento con respaldo | SE CONSERVA | REQUIERE ADAPTACIÓN (B3) | REQUIERE ADAPTACIÓN (C3) | SE CONSERVA |
| Reapertura justificada | SE CONSERVA | REQUIERE ADAPTACIÓN (B3) | REQUIERE ADAPTACIÓN (C3) | SE CONSERVA |
| Importación/validación/comparación Excel | SE CONSERVA | REQUIERE ADAPTACIÓN (B3) | REQUIERE ADAPTACIÓN (C3) | SE CONSERVA |
| Coincidencias, contradicciones y retención | SE CONSERVA | REQUIERE ADAPTACIÓN (B3) | REQUIERE ADAPTACIÓN (C3) | SE CONSERVA |
| Bandeja y comparador de Calidad de datos | SE CONSERVA | REQUIERE ADAPTACIÓN (B2/B3) | REQUIERE ADAPTACIÓN (C2/C3) | SE CONSERVA |
| MISMA, ACTUALIZAR y DISTINTA | SE CONSERVA | REQUIERE ADAPTACIÓN (B3) | REQUIERE ADAPTACIÓN (C3) | SE CONSERVA |
| Historial de importaciones | SE CONSERVA | REQUIERE ADAPTACIÓN (B3) | REQUIERE ADAPTACIÓN (C3) | SE CONSERVA |
| Supervisión SOME: tres pestañas | SE CONSERVA | REQUIERE ADAPTACIÓN (B2/B3) | REQUIERE ADAPTACIÓN (C2/C3) | SE CONSERVA |
| Responsabilidades y cobertura | SE CONSERVA | REQUIERE ADAPTACIÓN (B1/B3) | REQUIERE ADAPTACIÓN (C1/C3) | SE CONSERVA |
| Gestiones y cambios | SE CONSERVA | REQUIERE ADAPTACIÓN (B2/B3) | REQUIERE ADAPTACIÓN (C2/C3) | SE CONSERVA |
| Auditoría protegida e integridad referencial | SE CONSERVA | LIMITADA (B4) | REQUIERE ADAPTACIÓN (C3) | SE CONSERVA |
| Idempotencia, reintentos y concurrencia | SE CONSERVA | REQUIERE ADAPTACIÓN (B3/B4) | REQUIERE ADAPTACIÓN (C3) | SE CONSERVA |
| HTML individual por funcionario/reglas | SE CONSERVA | REQUIERE ADAPTACIÓN (E1) | REQUIERE ADAPTACIÓN (E1) | SE CONSERVA |
| Programación semanal sin navegador | REQUIERE ADAPTACIÓN (A1) | LIMITADA (E1) | LIMITADA (E1) | REQUIERE ADAPTACIÓN (A1) |
| Correo a establecimientos en otras redes | REQUIERE ADAPTACIÓN (E2) | REQUIERE ADAPTACIÓN (E1) | REQUIERE ADAPTACIÓN (E1) | REQUIERE ADAPTACIÓN (E2) |
| Cinco funcionarios accediendo desde redes diferentes | LIMITADA (A2) | REQUIERE ADAPTACIÓN (B1/B2) | REQUIERE ADAPTACIÓN (C1/C2) | REQUIERE ADAPTACIÓN (D1) |
| Respaldos automáticos y recuperación | REQUIERE ADAPTACIÓN (A3) | REQUIERE ADAPTACIÓN (B4) | LIMITADA (C4) | REQUIERE ADAPTACIÓN (A3) |

Las celdas «SE CONSERVA» de A/D describen reutilización del software, no disponibilidad de infraestructura. Ninguna función se elimina del código actual; A/D no resuelven las cinco redes con los recursos confirmados. B/C podrían reconstruir la lógica, pero **no se consideran equivalentes ni aptas para pacientes reales antes de implementar y verificar los controles indicados**. Un Excel y un disparador sin esas adaptaciones serían una versión reducida.

## Qué cambia, cómo se recupera y cuánto esfuerzo implica

Estimaciones orientativas de desarrollo/operación para una persona familiarizada con el código; no son plazos garantizados, no incluyen aprobaciones ni deben sumarse mecánicamente cuando hay trabajo compartido.

| Referencia | Comportamiento que cambia o queda limitado / causa | Recuperación y alternativa que ya lo conserva | Esfuerzo y efecto operativo/seguridad |
|---|---|---|---|
| A1 | El backend tiene temporizador diario y depende de un proceso/equipo activo; no hay garantía semanal con el PC apagado | Corte semanal, arranque como servicio, tarea sin sesión, recuperación y monitoreo. Prototipo ya demuestra el corte; D reduce la dependencia del PC de escritorio | 1–3 días para integrar/operar, más observación. Riesgo de informes omitidos si falla energía/SMTP; no se pierde historia |
| A2 | Un operador local puede usar todo; cinco redes no alcanzan el equipo sin conexión privada autorizada | C para acceso web, una vez adaptada y aprobada. D solo con infraestructura estable nueva que no se presupone disponible | Sin la infraestructura no hay plazo defendible para A/D; C requiere el desarrollo indicado. No resolver exponiendo la base |
| A3 | Tener PostgreSQL no configura por sí solo respaldo, restauración ni arranque automático | Servicios Windows, dumps diarios, copia en otro almacenamiento y ensayo de recuperación; A/D reutilizan la base completa | 1–3 días más prueba operativa; riesgo de pérdida si solo hay un disco |
| B1 | Se sustituye la identidad/sesión del backend y no pueden trasladarse sin más usuarios, contraseñas o roles a Google | Identidad Google institucional verificada o mecanismo equivalente auditado, roles en servidor y hoja privada. A/D preservan el modelo existente | 1–3 semanas dentro del rediseño. Riesgo alto de suplantación o acceso cruzado si se confía en parámetros o en email vacío |
| B2 | React y consultas `/api` no se ejecutan sin backend Node; Sheets no ofrece las consultas actuales | Adaptador de interfaz/Apps Script, consultas filtradas en servidor, paginación y proyecciones. A/D conservan pantallas y rutas | 2–4 semanas compartidas con B3; riesgo de lentitud o de exponer la hoja completa |
| B3 | Importador, decisiones y gestión pierden el motor transaccional SQL si solo se convierten hojas | Portar parser/política, IDs únicos, bloqueo del escritor, batchUpdate atómico, versiones, diario de progreso y pruebas de fallos. A/D ya conservan estas operaciones | 4–8 semanas con pruebas, parte del total B. Riesgo alto para duplicados, gestiones y revisiones si se omite este trabajo |
| B4 | No existen automáticamente restricciones FK/únicas ni triggers de auditoría como los actuales; propietarios y procesos ajenos pueden alterar celdas | Prohibir edición directa, registrar eventos mediante servidor único, lotes atómicos, conciliación y respaldos. Sigue sin ser la misma garantía del motor PostgreSQL; A/D la conservan | 2–4 semanas de endurecimiento dentro de B; impacto directo en trazabilidad. No autorizar uso clínico sin pruebas y revisión |
| C1 | El login actual usa cookie de servidor y la administración usa privilegios de backend | Integrar SDK Auth o fachada Apps Script verificada, comprobar UID/proyecto y roles vigentes; mantener operaciones administrativas fuera del navegador. A/D evitan esta reescritura | 1–3 semanas, compartidas con C3. Un formulario o rol editable por el cliente no es una solución |
| C2 | Hosting estático no reemplaza los endpoints ni sus filtros/autorización | Nueva fachada Apps Script y transporte verificado; o consultas cliente con reglas estrictas demostradas. A/D conservan los contratos con adaptación mínima de despliegue | 2–4 semanas dentro de C; impacto en exposición de datos y rendimiento |
| C3 | El Node actual no ejecuta en Apps Script; la importación completa y revisiones no se validan solo con un navegador confiable | Portar operaciones críticas al servidor Apps Script y REST transaccional; progreso, límites de tiempo, evidencia, identidad, idempotencia y pruebas negativas. Mantener denegación al cliente hasta validarlo | 4–8 semanas con pruebas y revisión, parte de C. Riesgo alto si se abren reglas o se omite revalidación |
| C4 | Respaldos gestionados/PITR/restauración de Firestore no están incluidos en la cuota gratis | Copias lógicas diseñadas con versiones, comprobación de relaciones y restauración propia en destino aislado; no equivalen automáticamente a backup gestionado. A/D admiten pg_dump y restauración local | 1–2 semanas adicionales si se exige una herramienta robusta; riesgo de datos incompletos en una exportación no consistente |
| D1 | El programa puede atender cinco usuarios, pero la red no está configurada por el código | VPN/red privada, HTTPS, firewall y cuentas por funcionario con los permisos actuales | 1–5 días con informática si ya existe el recurso. Sin ese recurso D queda condicionada, no contratada |
| E1 | Cambia transporte/programación a Apps Script; quotas, identidad creadora y tiempo máximo limitan envíos y lotes | Portar HTML/selección de destinatarios, reservar por semana/usuario, comprobar cuota, diario y resultado incierto. A/D con SMTP institucional conservan plantillas/servicio | 3–7 días para un envío sencillo; más integración para equivalencia completa. No garantiza entrega ni horario exacto, y Gmail personal puede ser inaceptable para datos sanitarios |
| E2 | Solo hay Gmail personal; no existe el SMTP institucional supuesto en un despliegue local | Mantener el servicio de informes y adaptar un transporte autorizado, o utilizar MailApp en C tras revisión. No configurar credenciales personales durante el ensayo | 1–3 días técnicos según el transporte y más autorización/operación. Si no se autoriza el correo sanitario, los envíos reales quedan bloqueados en todas las opciones |

Orden de magnitud total: A, **2–5 días** para preparar operación semanal/servicios/respaldos una vez disponibles SMTP y equipo, aprovechando este ensayo; D, **3–8 días** más coordinación de redes, sin reescribir el sistema; B, **6–12 semanas** para aproximarse al Monitor con controles y limitaciones del motor; C, **6–12 semanas** para conservar la variante Firestore a través de otro servidor, más la revisión de seguridad. Son estimaciones de arquitectura, no un presupuesto ni una promesa de certificación.

## Cuotas y ausencia de pagos obligatorios

| Opción | Qué no requiere un pago nuevo por servicio | Límites y condición de continuidad |
|---|---|---|
| A/D | Código, PostgreSQL y ejecución local; SMTP/red si ya están disponibles institucionalmente | Hardware, electricidad, administración, copias y correo no desaparecen. Sin equipo encendido no hay ejecución. No requiere tarjeta para contratar un cloud porque no se contrata |
| B: cuenta Google de consumidor | Apps Script/Sheets y correo dentro de cuotas, sin contratar Workspace para el ensayo ficticio | MailApp: 100 destinatarios/día; 6 minutos/ejecución; 90 minutos/día en disparadores; 20 disparadores por usuario/script; cuerpo 200 KB por mensaje. Al exceder cuotas el script se detiene con excepción; no garantiza SLA |
| B: Workspace existente | Uso incluido dentro de su suscripción/contrato actual, si la institución lo autoriza | 1.500 destinatarios/día, 6 horas/día de disparadores y cuerpo 400 KB; no es una licencia gratuita si hay que contratarla ahora |
| C: Spark | No requiere método de pago; Auth/Hosting/Firestore dentro de sus cuotas | Firestore: una base gratuita, 1 GiB, 50.000 lecturas y 20.000 escrituras/20.000 borrados diarios, 10 GiB/mes de salida. Sin facturación no hay ampliación pagada automática; la app puede quedar bloqueada por cuotas |
| Hosting Spark | Hosting estático bajo cuota | 10 GB de almacenamiento. La guía de Hosting indica 10 GB/mes de transferencia; la tabla general de precios todavía muestra 360 MB/día. Hay discrepancia documental: verificar el panel del proyecto y planificar conservadoramente. Al agotar almacenamiento se bloquean publicaciones y al agotar transferencia puede deshabilitarse el sitio |
| Functions/Scheduler del diseño actual | No se utilizan en la opción sin cloud | Desplegar Functions requiere Blaze; presupuestos no impiden cargos. No se habilitan como parte de esta recomendación |

Fuentes: [Apps Script](https://developers.google.com/apps-script/guides/services/quotas), [Spark/precios](https://firebase.google.com/pricing), [Firestore](https://firebase.google.com/docs/firestore/quotas), [Hosting: guía](https://firebase.google.com/docs/hosting/usage-quotas-pricing), [Functions](https://firebase.google.com/docs/functions/get-started). Las cuotas de Apps Script se pueden reducir o cambiar sin aviso. Las de Gmail usado directamente o SMTP institucional son diferentes: no aplicar el límite MailApp de 100 a cualquier transporte SMTP.

Con cinco funcionarios y un mensaje semanal individual hay aproximadamente **20–25 destinatarios/mes**, sin contar reintentos, pruebas, avisos o división de informes. Es un volumen pequeño frente a las cuotas citadas, pero no resuelve autorización sanitaria ni garantiza entrega. No enviar en CC una lista de pacientes a todos: cada informe debe mantener su selección por responsabilidad.

Para 150 filas por Excel, 2 archivos mensuales procesan 300 filas; tres semanales, unas 1.950; cada día hábil, unas 3.300. Es carga procesada, **no necesariamente altas nuevas**. Crecen progresos e historial, y las garantías solo según altas reales y decisiones. La carga no justifica eliminar revisiones, responsabilidades o auditoría. Una importación debe poder reanudarse si supera el tiempo del servidor elegido.

No se recomiendan créditos temporales, SQL Connect de prueba ni servidores que obliguen a contratar tras una promoción. Tampoco se propone una VM cloud gratuita como disponibilidad perpetua garantizada: tarjeta, capacidad, condiciones y recuperación de recursos deben evaluarse antes de usarla, y no solucionan por sí solas la operación sanitaria. La alternativa D se basa expresamente en infraestructura institucional existente, no en una oferta comercial futura.

## Seguridad y decisión de uso

La base local de A/D evita almacenar pacientes en Google, pero enviar por Gmail sí transmite esos datos a Google. Se exige custodia del equipo, usuarios individuales, permisos de base mínimos, protección de secretos, actualizaciones, copias y control de acceso. Si solo un operador usa A, no debe atribuir acciones a funcionarios que no ingresaron. La plantilla actual contiene RUT y nombre: antes del correo real hay que minimizar información y autorizar destinatarios/transporte.

B/C necesitan además aprobación institucional para Google, titularidad/recuperación de cuentas, restricciones de compartir archivos, acceso verificado entre dominios, protección del propietario del script y almacenamiento, cuotas y una estrategia de respaldo. Una cuenta personal dedicada no equivale a un contrato institucional ni a un control de roles. Sin esas condiciones, se descartan **para datos reales**, aunque puedan probarse con datos ficticios.

No se decidió eliminar ninguna función. **Recomendación actualizada: continuar C de forma aislada y con datos ficticios**, primero comprobando el transporte Apps Script/Auth y después portando los contratos del backend por etapas. No depender de una VPN futura ni inventar un SMTP institucional. B no aporta una ventaja que justifique reemplazar Firestore por Sheets; A/D quedan como comparación y recuperación. Si no se aprueba institucionalmente el uso de Google/Gmail, C no debe usarse con pacientes reales.

## Prototipo C: resultado y límites

El ensayo reproduce los ocho objetivos: carga de Excel ficticio en Chrome; validación original de celdas y política de retención en servidor portable; persistencia Firestore; selección de garantías vencidas/próximas; HTML original individual; simulación semanal para cinco destinatarios; prevención de duplicados; y resultados privados `SIMULADO`/`OMITIDO`. **18 pruebas aprobadas**, más verificación de reinicio completo de Auth/Firestore mediante exportación/importación local y nueva ejecución sin duplicados. La prueba comparativa A aprobó otros **22 casos**, respaldo/restauración y reinicio PostgreSQL aislados.

La importación no acepta un plan calculado por el navegador. Rechaza campos adicionales y roles enviados por el cliente, comprueba token/perfil en servidor y protege el catálogo con precondiciones de versión. Las reglas siguen denegando lectura y escritura directas incluso a un usuario ADMIN autenticado. Los perfiles y direcciones son ficticios `@example.invalid`; el arnés impide solicitudes fuera de loopback y del proyecto `demo-ges-apps-script`.

El corte semanal es lunes 08:00 Santiago. Sin navegador se ejecuta la función privada semanal; la primera ejecución posterior al corte genera HTML para las responsabilidades vigentes, con fecha efectiva del intento. Cada par semana/usuario admite un único resultado mediante creación condicional y verificación de versiones. Una segunda ejecución, otro proceso concurrente o un reinicio no duplica los resultados. **No hay un disparador real instalado ni un transporte de correo:** el ensayo no acredita entrega, aceptación por Gmail ni recuperación de fallos SMTP.

Es una prueba acotada: catálogo agregado de hasta 200 garantías/200 pendientes, máximo 20 importaciones y consultas de hasta 250 documentos. No es el modelo de producción ni una prueba de escala; el límite de 1 MiB por documento y la contención hacen necesario un diseño por documentos/lotes con progreso. La huella corresponde a las celdas recibidas, no al archivo XLSX original: conservar el archivo/evidencia completa requiere desarrollo posterior.

No están portadas al prototipo las pantallas completas, administración/cambio de contraseña, resolución MISMA/ACTUALIZAR/DISTINTA, gestiones, supervisión ni auditoría general de la aplicación. Siguen intactas en las dos versiones existentes. El arnés sustituye OAuth y APIs del entorno Apps Script por emuladores: no acredita IAM de Google, transporte entre Hosting y Apps Script, ni compatibilidad completa del runtime alojado. No se debilitó Firestore para ocultar estas diferencias.

Reproducción y detalle de comprobaciones: [README C](prototypes/spark-apps-script/README.md). Antes de probar en Google se necesita una revisión separada de identidad del propietario, permisos mínimos Firestore/Auth, transporte sin tokens en URL, cuotas, recuperación, acceso por cuatro roles y autorización institucional. Publicar esta prueba como si fuera el Monitor completo no sería correcto.

## Prototipo A: comparación y recuperación

Código separado, sin cambiar el runtime Firebase. El ensayo utiliza un PostgreSQL privado con base/clúster `ges_free_prototype`, autenticación SCRAM, loopback, puerto distinto de QA y datos sintéticos. Se verifica destino antes de cargar Prisma. No importa `server.js`/dotenv ni lee `backend/.env`.

Las pruebas recorren el Excel HTTP original, conservación de gestión en actualizaciones, equivalentes, contradicciones retenidas, las tres decisiones, auditoría, responsabilidades de LECTOR, resumen SOME, React en Chrome, calendario, semana pendiente, HTML individual, procesos separados, resolución concurrente del envío, reintentos y supresión de resultados inciertos. Se ensayan copia personalizada, restauración aislada y apagado/reinicio real de PostgreSQL con deduplicación posterior. La definición semanal de Windows se exporta y valida; **no se registra la tarea ni se envían correos**.

El resultado de ejecución y comandos están en el [README del prototipo A](prototypes/local-weekly/README.md). No se propone su publicación para cinco redes ni se supone que exista SMTP institucional. El ensayo no demuestra entrega de correo, instalación de tareas reales, acceso remoto ni aprobación institucional.

No se pierde definitivamente ninguna función del repositorio. En C conservarlas exige portar el backend completo y su seguridad, no solamente la carga y el correo. Si una prueba real de permisos/transporte o la revisión institucional falla, habrá que detener esa vía para datos reales; no abrir reglas ni eliminar auditoría como atajo.

## Configuración futura y etapas para C

1. Mantener Spark, Functions sin desplegar, `AUTO_EMAIL_ENABLED=false`, reglas cerradas y prototipo separado. No hay cambios pendientes que deban aplicarse a QA.
2. Con autorización para un ensayo cloud ficticio, comprobar primero Apps Script V8, identidad del propietario, APIs/alcances permitidos sin facturación y transporte Hosting–Apps Script autenticado. La prueba local no resuelve esa factibilidad. No cambiar IAM, vincular proyectos ni publicar scripts automáticamente.
3. Configurar únicamente en propiedades privadas del script el ID de un proyecto de pruebas, su clave web pública y `GES_MODE=SIMULACION`. La clave web no sustituye credenciales: el servidor valida tokens contra Authentication y permisos contra perfiles. El propietario requiere acceso mínimo a las APIs; no usar claves de servicio en React ni contraseñas de Gmail en Git.
4. Diseñar el almacenamiento por documentos, versiones, progreso reanudable, evidencia original, auditoría, idempotencia, respaldos y recuperación. Portar importación, resoluciones, gestiones y contratos restantes conservando los componentes actuales. Verificar los cuatro roles y concurrencia por cada módulo.
5. Tras aprobar correo institucionalmente, incorporar MailApp con reserva persistente, cuota, estados de intento/fallo/resultado incierto y reintentos seguros; instalar un disparador del propietario y supervisar al menos un corte semanal. Sin envío real autorizado, seguir simulando; no confundir `SIMULADO` con enviado.
6. Ejecutar pruebas integrales y piloto solo ficticio antes de evaluar información clínica. Conservar puntos Git y respaldos separados. Si se agotaran cuotas Spark/Apps Script, detener y alertar: no habilitar Blaze automáticamente.
