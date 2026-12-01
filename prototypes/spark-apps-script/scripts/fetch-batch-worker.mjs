// Emulator-only parallel transport. No credentials or response bodies in logs.
let input='';for await(const chunk of process.stdin)input+=chunk;
try{
  const jobs=JSON.parse(input);if(jobs.length>4)throw Error();
  const results=await Promise.all(jobs.map(async ({url,options})=>{
    const u=new URL(url);if(u.hostname!=='127.0.0.1'||u.port!=='8180')throw Error();
    const r=await fetch(url,{...options,signal:AbortSignal.timeout(15000)});return {status:r.status,text:await r.text()};
  }));process.stdout.write(JSON.stringify(results));
}catch{process.stderr.write('EMULATOR_BATCH_FAILED');process.exitCode=1;}
