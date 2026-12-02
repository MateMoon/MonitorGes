import { recipientEligibility as baseEligibility, configurationFingerprint as baseFingerprint, type IndividualRecipient } from '../../backend/src/modules/notificaciones/individual-report-service.js';
// Firebase's coordinator now has clinical responsibilities. Keep PostgreSQL's
// policy unchanged, including its separate coordinator/report semantics.
const scopedRecipient = (user: IndividualRecipient) => user.rol === 'COORDINADOR_SOME' ? { ...user, rol: 'PROFESIONAL' as const } : user;
export const recipientEligibility = (user: IndividualRecipient | null) => baseEligibility(user ? scopedRecipient(user) : null);
export const configurationFingerprint = (user: IndividualRecipient) => baseFingerprint(scopedRecipient(user));
