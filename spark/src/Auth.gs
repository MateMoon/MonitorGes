function gesAuth_(project,key) {
  const publicBase='https://identitytoolkit.googleapis.com/v1/accounts',adminBase='https://identitytoolkit.googleapis.com/v1/projects/'+project+'/accounts';
  function request(action,body,admin){const r=gesHttp_((admin?adminBase:publicBase)+action+(admin?'':'?key='+encodeURIComponent(key)),'post',body,admin);
    if(r.status!==200)throw Object.assign(new Error(admin?'No se pudo completar la operación de cuenta.':'Credenciales incorrectas.'),{code:admin?'AUTH_OPERATION_FAILED':'INVALID_CREDENTIALS',statusCode:r.status>=500?503:admin?409:401});return r.data;}
  function user(raw){if(!raw)throw Object.assign(new Error('Cuenta inexistente.'),{code:'AUTH_NOT_FOUND',statusCode:404});return {uid:raw.localId,email:raw.email,disabled:!!raw.disabled,tokensValidAfterTime:new Date(Number(raw.validSince||0)*1000).toUTCString()};}
  return {
    signIn:(email,password)=>request(':signInWithPassword',{email,password,returnSecureToken:true},false).idToken,
    getUser:uid=>user(request(':lookup',{localId:[uid]},true).users?.[0]),
    createUser(input){return user(request('',{localId:input.uid,email:input.email,password:input.password,disabled:!!input.disabled},true));},
    updateUser(uid,input){const body={localId:uid,...input};if('disabled'in body){body.disableUser=body.disabled;delete body.disabled;}request(':update',body,true);return this.getUser(uid);},
    deleteUser:uid=>request(':delete',{localId:uid},true),
    revokeRefreshTokens:uid=>request(':update',{localId:uid,validSince:String(Math.floor(Date.now()/1000))},true),
    verifyIdToken(token){
      let claims;try{claims=JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(token.split('.')[1])).getDataAsString());}catch{throw Object.assign(new Error('Credencial no válida.'),{code:'INVALID_CREDENTIALS',statusCode:401});}
      if(claims.aud!==project||claims.iss!=='https://securetoken.google.com/'+project||!Number.isFinite(claims.exp)||claims.exp*1000<=Date.now()||!Number.isFinite(claims.auth_time))throw Object.assign(new Error('Credencial no válida.'),{code:'INVALID_CREDENTIALS',statusCode:401});
      const account=request(':lookup',{idToken:token},false).users?.[0];
      // Authentication validates the credential cryptographically. Decoding
      // claims above is only an additional audience/identity check.
      if(!account||account.localId!==claims.sub||account.disabled||Number(account.validSince||0)>claims.auth_time)throw Object.assign(new Error('Credencial revocada.'),{code:'INVALID_CREDENTIALS',statusCode:401});return {...claims,uid:account.localId};
    }
  };
}
