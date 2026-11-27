export function assertEnvironment(env: NodeJS.ProcessEnv = process.env) {
  const projectId = env.GCLOUD_PROJECT || env.GOOGLE_CLOUD_PROJECT;
  if (!projectId) throw new Error('Falta identificador explícito de proyecto Firebase');
  const demo = projectId.startsWith('demo-');
  const hosts = [env.FIRESTORE_EMULATOR_HOST, env.FIREBASE_AUTH_EMULATOR_HOST];
  const anyEmulator = hosts.some(Boolean);
  if (demo || anyEmulator) {
    if (!demo || hosts.some(host => !host || !/^(127\.0\.0\.1|localhost):\d+$/.test(host))) {
      throw new Error('Las pruebas requieren proyecto demo y ambos emuladores locales');
    }
    if (env.AUTO_EMAIL_ENABLED === 'true') throw new Error('SMTP real prohibido en emuladores');
  } else if (!env.K_SERVICE || env.FUNCTIONS_EMULATOR === 'true') {
    throw new Error('El acceso real solo se permite dentro del runtime desplegado');
  }
  return { projectId, demo };
}
