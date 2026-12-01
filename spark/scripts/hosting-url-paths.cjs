// Local Firebase Hosting emulator compatibility only; never deployed.
// On Windows glob-slasher produces backslashes for URL patterns, which
// minimatch interprets as escapes. Hosting in Google uses POSIX URL paths.
// Limit the normalization to this dependency's string URL/pattern results;
// leave Node's filesystem path implementation and dependency files untouched.
if(process.platform==='win32'){
  const {createRequire}=require('node:module');
  const fromSuperstatic=createRequire(require.resolve('../../functions/node_modules/superstatic/package.json'));
  const id=fromSuperstatic.resolve('glob-slasher'),original=fromSuperstatic(id);
  require.cache[id].exports=function(spec,options){const result=original(spec,options);return typeof result==='string'?result.replaceAll('\\','/'):result;};
}
