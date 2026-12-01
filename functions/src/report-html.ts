import { formatGuaranteeReportHtml as desktopHtml, type ReportRow } from '../../backend/src/modules/notificaciones/report-service.js';

// Firebase/Spark presentation adapter. The shared PostgreSQL formatter and all
// report selection, calculations and delivery code remain untouched.
export function formatGuaranteeReportHtml(rows: ReportRow[], date: string): string {
  const labels = ['Estado', 'RUT', 'Nombre del paciente', 'Tipo de garantía', 'Fecha límite', 'Plazo', 'Responsable'];
  const html = desktopHtml(rows, date);
  const head = `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
.ges-mobile-key{display:none}
@media only screen and (max-width:600px){
body{padding:8px!important;-webkit-text-size-adjust:100%!important}
main{width:auto!important;max-width:100%!important}
header{padding:20px 16px!important}section{padding:16px!important}
h1{font-size:21px!important;line-height:1.3!important}
section>div{overflow:visible!important}
table,tbody,tr,td{display:block!important;width:auto!important;max-width:100%!important;box-sizing:border-box!important}
thead{display:none!important}
tbody tr{padding:12px 0!important;border-bottom:1px solid #cbd5e1!important}
tbody td{padding:5px 0!important;border:0!important;white-space:normal!important;overflow-wrap:anywhere!important;word-break:break-word!important;font-size:16px!important;line-height:1.45!important}
.ges-mobile-key{display:block!important;font-size:12px!important;color:#64748b!important;line-height:1.5!important}
tbody td::before{display:block;margin-bottom:2px;font-size:12px;font-weight:bold;color:#64748b}
${labels.map((label, i) => `tbody td:nth-child(${i + 1})::before{content:"${label}"}`).join('')}

}
</style></head>`;
  return html.replace('<html>', '<html lang="es">').replace('<body', head + '<body').replace('<div style="overflow-x:auto">', '<p class="ges-mobile-key" style="display:none">Campos por garantía, en orden: ' + labels.join(' · ') + '.</p><div style="overflow-x:auto">');
}
