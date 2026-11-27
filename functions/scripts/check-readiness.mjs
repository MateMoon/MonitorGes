import { readFileSync } from 'node:fs';
const readiness = JSON.parse(readFileSync(new URL('../migration-readiness.json', import.meta.url), 'utf8'));
const pending = Object.entries(readiness.stages).filter(([, state]) => state !== 'verified');
if (pending.length) throw new Error(`Despliegue bloqueado: etapas pendientes de verificación: ${pending.map(([name]) => name).join(', ')}`);
if (!readiness.deploymentAuthorized) throw new Error('Falta autorización explícita del despliegue real.');
