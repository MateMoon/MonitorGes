// Sync boundary for the Apps Script V8 harness; credentials arrive only on stdin.
let input='';for await(const chunk of process.stdin)input+=chunk;
try{
  const {url,options}=JSON.parse(input),u=new URL(url);
  if(u.hostname!=='127.0.0.1'||!['8180','9199'].includes(u.port))throw new Error('Destino externo prohibido');
  const result=await fetch(url,{...options,signal:AbortSignal.timeout(15000)});
  process.stdout.write(JSON.stringify({status:result.status,text:await result.text()}));
}catch{process.stderr.write('No se pudo consultar el emulador local.');process.exitCode=1;}
