import fs from 'node:fs';
const action=process.argv[2];if(!['stop','snapshot'].includes(action))throw new Error('Usar stop o snapshot');
const config=JSON.parse(fs.readFileSync(new URL('.state/control.json',import.meta.url),'utf8'));
if(config.port!==5302)throw new Error('LOCAL_CONTROL_PORT_MISMATCH');
const response=await fetch('http://127.0.0.1:5302/'+action,{method:'POST',headers:{Authorization:'Bearer '+config.token}});if(!response.ok)throw new Error('LOCAL_CONTROL_FAILED');console.log(await response.text());
