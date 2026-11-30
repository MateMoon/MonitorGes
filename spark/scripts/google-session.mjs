import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const require=createRequire(new URL('../../functions/package.json',import.meta.url));
export const targetProject='monges-4fb7c';
export const dedicatedAccount='pruebassmpt@gmail.com';
export async function googleSession(){
  const auth=require('firebase-tools/lib/auth.js'),root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
  const account=auth.getProjectDefaultAccount(root);
  if(account?.user?.email!==dedicatedAccount)throw new Error('Selecciona la cuenta dedicada en Firebase CLI antes de continuar.');
  const token=await auth.getAccessToken(account.tokens.refresh_token,['https://www.googleapis.com/auth/cloud-platform','https://www.googleapis.com/auth/firebase','https://www.googleapis.com/auth/userinfo.email']);
  if(!token.access_token)throw new Error('La sesión dedicada requiere autenticación manual.');
  const response=await fetch('https://www.googleapis.com/oauth2/v2/userinfo',{headers:{Authorization:'Bearer '+token.access_token},signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error('No se pudo verificar la identidad OAuth dedicada.');
  const identity=await response.json();if(identity.email!==dedicatedAccount||identity.verified_email!==true)throw new Error('La identidad OAuth no coincide con la cuenta dedicada.');
  return {email:identity.email,accessToken:token.access_token};
}
