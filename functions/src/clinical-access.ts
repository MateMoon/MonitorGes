import type { User } from './auth.js';
import { matchesAssignmentRules, readAssignmentRules, type AssignedGuarantee } from '../../backend/src/modules/garantias/assignment-rules.js';

export const CLINICAL_SCOPE_POLICY = 'responsabilidades-coordinador-v1';
export const restrictedClinicalAccess = (actor: User) => actor.rol === 'COORDINADOR_SOME' || actor.rol === 'LECTOR';
export function canReadClinical(actor: User, row: AssignedGuarantee): boolean {
  if (!actor.activo) return false;
  if (actor.rol === 'ADMIN' || actor.rol === 'PROFESIONAL') return true;
  if (!restrictedClinicalAccess(actor)) return false;
  const rules = readAssignmentRules(actor.reglasAsignacion);
  return Boolean(rules?.length && matchesAssignmentRules(row, rules));
}
