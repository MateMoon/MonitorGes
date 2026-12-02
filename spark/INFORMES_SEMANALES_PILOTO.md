# Activación semanal limitada al piloto ficticio

La habilitación institucional para tratamiento, proveedores y destinatarios no
está acreditada. `GES_WEEKLY_OPERATIONAL_AUTHORIZED` debe permanecer `false`.
No habilitar el envío operativo con esta guía. La página de privacidad publicada
es un borrador transparente, pendiente de responsable, contacto, conservación y
aprobación; no acredita cumplimiento ni aprobación de Google.

La cuenta propietaria es `pruebassmpt@gmail.com`. El piloto usa solo dos garantías
ficticias verificadas por identificador y contenido antes de cada envío; nunca
consulta el conjunto clínico para escoger destinatarios o garantías del piloto.
Se envía únicamente a esa cuenta, sin identificadores de pacientes.

## Acciones exclusivas del propietario

Para una demostración inmediata, tras confirmar OAuth en producción, ejecutar
`DEMO_ENVIAR_CORREO_MONGES` en el editor privado. Configura el piloto y realiza un
envío manual real a la cuenta dedicada con las dos garantías ficticias verificadas.
No instala activadores ni confirma recepción en Gmail. Repetirlo no reenvía: usa
la misma reserva semanal y bloquea también los resultados inciertos. Después se
puede continuar con `programarUnicaPruebaFicticiaMonGes`: si la demostración fue
aceptada, el activador temporal verifica deduplicación sin enviar otro correo.

1. Confirmar en Configuración de Apps Script que el proyecto vinculado es
   `636643658781`, MonGes (`monges-4fb7c`).
2. Revisar las páginas públicas y en Google Auth Platform → Público cambiar
   «En pruebas» mediante «Publicar aplicación». Verificar «En producción».
   Si Google requiere verificación o documentación pendiente, resolverla; no
   marcar la confirmación en Apps Script mientras siga «En pruebas».
3. En el editor privado, archivo `AutomatizacionSemanal.gs`, ejecutar
   `confirmarOAuthProduccionMonGes`. Registra la confirmación del propietario;
   no consulta ni modifica el estado Audience de Google.
4. Ejecutar `programarUnicaPruebaFicticiaMonGes`. Solo crea el activador temporal
   de prueba, que enviará una vez, comprobará la deduplicación persistente y se
   eliminará. No instala todavía el lunes. Repetir la preparación no crea otro.
5. Tras unos minutos, ejecutar `verificarInformesSemanalesMonGes`. Exigir prueba
   `FINALIZADA`, un envío aceptado y cero envíos en la comprobación repetida.
   Comprobar personalmente la recepción, el contenido y la vista móvil del correo.
   `ACEPTADO_PROVEEDOR` no prueba entrega en la bandeja.
6. Solo después de recibirlo, ejecutar `confirmarRecepcionEInstalarLunesMonGes`.
   Instala un único activador de lunes 08:00–09:00, `America/Santiago`, con el
   propietario como ejecutor. Repetirlo devuelve el mismo activador. Comprobarlo
   mediante el diagnóstico y la pantalla Activadores del editor.

El activador ejecuta `ejecutarInformeSemanal_` en Google sin navegador ni equipo
encendido. Mantiene las reservas, los intentos, el historial y el bloqueo de
resultados inciertos. El piloto prueba transporte y programación; no autoriza
información clínica real ni destinatarios nuevos. No se debe cambiar la cuenta de
un usuario ni sus responsabilidades para hacer estas pruebas.

## Recuperación

Primero ejecutar `desactivarInformesSemanalesMonGes` en el editor privado: corta
los envíos, revoca las autorizaciones de instalación/prueba y elimina solo los
activadores registrados de MonGES. Conserva auditoría y reservas; no borrar ni
reutilizar reservas inciertas para provocar otro envío.

Después, si se necesita revertir el código y Hosting a v13:

```sh
node spark/scripts/publish-weekly-pilot.mjs rollback --authorized-weekly-pilot-publication
```

El respaldo privado verificado de v13 y de Hosting se guarda en
`spark/.state/weekly-final-release/`, excluido de Git. La restauración no borra
datos ni modifica roles, reglas, índices, OAuth o facturación.

Los lanzadores del editor nunca se incluyen en versiones públicas; el despliegue
numérico mantiene solo `doGet` y `gesRequest` como puntos RPC públicos.
