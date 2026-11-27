import {parseWorkbookForImport} from '../../../backend/src/modules/importaciones/validation-service.js';
export {evaluateRetentionPolicy} from '../../../backend/src/modules/importaciones/retention-policy.js';
export {normalizeIdentityText} from '../../../backend/src/modules/importaciones/identity-normalization.js';
export {matchesAssignmentRules} from '../../../backend/src/modules/garantias/assignment-rules.js';
export {recipientEligibility} from '../../../backend/src/modules/notificaciones/individual-report-service.js';
export {buildGuaranteeReport,formatGuaranteeReportHtml} from '../../../backend/src/modules/notificaciones/report-service.js';
// The workbook reader is replaced in the generated bundle, not in the original
// source. ALL original cell/header validators run again over the raw matrix.
export function parseMatrix(matrix: unknown[][],filename: string,date1904=false) {
  const virtualBuffer={length:Math.max(4,JSON.stringify(matrix).length*4),0:0x50,1:0x4b,matrix,date1904};
  return parseWorkbookForImport(virtualBuffer as never,filename);
}
