import { writeFileSync } from 'node:fs';
const indexes = [];
const add = (collectionGroup, fields) => {
  const unique = [...new Map(fields.map(field => [field.fieldPath, field])).values()];
  const item = { collectionGroup, queryScope: 'COLLECTION', fields: unique };
  if (!indexes.some(i => JSON.stringify(i) === JSON.stringify(item))) indexes.push(item);
};
const field = (fieldPath, order = 'ASCENDING') => ({ fieldPath, order });
for (const withPatient of [false, true]) for (const withState of [false, true]) for (const sort of ['fechaLimite','fechaInicio','nombreGarantia','responsable','createdAt']) for (const order of ['ASCENDING','DESCENDING']) {
  const equality = [field('categoriaId'), ...(withPatient ? [field('pacienteId')] : []), ...(withState ? [field('estadoGestion')] : [])];
  add('garantias', [...equality, field(sort, order), ...(sort === 'fechaLimite' ? [] : [field('fechaLimite', order)])]);
}
add('garantias', [field('categoriaId'), field('estadoGestion'), field('fechaLimite'), field('id')]);
add('eventos', [field('garantiaId'), field('createdAt','DESCENDING'), field('secuencia','DESCENDING')]);
add('filasImportacion', [field('estado'), field('createdAt','DESCENDING'), field('id')]);
add('importaciones', [field('fechaImportacion','DESCENDING'), field('id')]);
add('resolucionesImportacion', [field('createdAt','DESCENDING'), field('id')]);
add('informes', [field('usuarioId'), field('fechaInforme','DESCENDING')]);
const fieldOverrides = ['datosValidados','evidenciasOriginales','pacienteOriginal'].map(fieldPath => ({ collectionGroup: 'filasImportacion', fieldPath, indexes: [] }));
for (const fieldPath of ['antecedentesRevisados','justificacion']) fieldOverrides.push({ collectionGroup: 'resolucionesImportacion', fieldPath, indexes: [] });
for (const collectionGroup of ['busquedaPacientes','busquedaRut']) fieldOverrides.push({ collectionGroup, fieldPath: 'texto', indexes: [] });
writeFileSync(new URL('../../firestore.indexes.json', import.meta.url), JSON.stringify({ indexes, fieldOverrides }, null, 2) + '\n');
console.log(`Índices generados: ${indexes.length}`);
