import fs from 'node:fs';
const raw=process.argv[2];
if(!raw)throw new Error('Indica la URL /exec de Apps Script después de autorizar y publicar la aplicación web.');
const url=new URL(raw);
if(url.origin!=='https://script.google.com'||!/^\/macros\/s\/[A-Za-z0-9_-]{30,200}\/exec$/.test(url.pathname)||/ID_DEL_|SCRIPT_ID|CONFIGURAR/.test(url.pathname)||url.search||url.hash)throw new Error('Se requiere una URL HTTPS real de despliegue Apps Script, sin parámetros, marcadores ni tokens.');
const target=new URL('../generated/hosting/',import.meta.url);fs.mkdirSync(target,{recursive:true});
const escape=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
fs.writeFileSync(new URL('index.html',target),`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Monitor de Garantías GES</title><style>body{font-family:system-ui;max-width:44rem;margin:15vh auto;padding:2rem;color:#182e45}a{display:inline-block;background:#245987;color:white;padding:1rem 1.5rem;border-radius:.75rem}</style></head><body><h1>Monitor de Garantías GES</h1><p>Accede a la aplicación segura para iniciar sesión y gestionar las garantías.</p><a href="${escape(url.href)}" rel="noopener noreferrer">Abrir Monitor GES</a></body></html>`);
console.log('Acceso Hosting preparado. No se publicó ningún recurso.');
