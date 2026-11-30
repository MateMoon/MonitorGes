export function localEnvironment(parent=process.env){
 const env={...parent,GCLOUD_PROJECT:'demo-ges-local',GOOGLE_CLOUD_PROJECT:'demo-ges-local',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8280',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9299',AUTO_EMAIL_ENABLED:'false',LOCAL_GES_DEV:'1',APP_ORIGINS:'http://localhost:8443,http://127.0.0.1:8443',DEBUG:'',NO_UPDATE_NOTIFIER:'1',FIREBASE_CLI_DISABLE_TELEMETRY:'true'};
 for(const key of Object.keys(env))if(/CREDENTIAL|SMTP|DATABASE_URL|^PG(?:HOST|PORT|USER|PASSWORD|DATABASE)$|^FIREBASE_TOKEN$|^FIREBASE_CONFIG$|^FIREBASE_EMULATOR_HUB$|^K_SERVICE$|^APP_WEB_API_KEY$/.test(key))delete env[key];
 return env;
}
