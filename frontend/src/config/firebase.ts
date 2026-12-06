import { initializeApp } from 'firebase/app'
import { ReCaptchaEnterpriseProvider, initializeAppCheck } from 'firebase/app-check'
import { GoogleAuthProvider, connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'

const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true'

const app = initializeApp(
  useEmulators
    ? { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-avaliaif', appId: 'demo-app' }
    : {
        apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
        authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? 'avaliaif-516321.firebaseapp.com',
        projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? 'avaliaif-516321',
        appId: import.meta.env.VITE_FIREBASE_APP_ID,
      },
)

/**
 * App Check com reCAPTCHA Enterprise (Fraud Defense): cada pedido ao Firestore leva um token que
 * atesta que veio deste site, o que dificulta usar a configuração pública fora dele (scripts que
 * leem ou gravam em laço). A chave do site é pública. Fica desligado nos emuladores e sem a chave.
 * Para desenvolver contra o projeto real em localhost, registre um token de depuração no console e
 * defina `VITE_APP_CHECK_DEBUG_TOKEN` no `.env.local` (nunca no repositório).
 */
const appCheckSiteKey = useEmulators ? undefined : import.meta.env.VITE_APP_CHECK_SITE_KEY || undefined
if (appCheckSiteKey) {
  const debugToken = import.meta.env.DEV ? import.meta.env.VITE_APP_CHECK_DEBUG_TOKEN : undefined
  if (debugToken) (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string }).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken
  initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey), isTokenAutoRefreshEnabled: true })
}

const auth = getAuth(app)
const db = getFirestore(app)
const googleProvider = new GoogleAuthProvider()
googleProvider.setCustomParameters({ prompt: 'select_account' })

if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}

/** Client ID Web do OAuth: com ele, o login usa o botão do Google Identity Services. */
const googleClientId = useEmulators ? undefined : import.meta.env.VITE_GOOGLE_CLIENT_ID || undefined

const firebaseConfigured = useEmulators || Boolean(import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_APP_ID)

export { app, auth, db, googleProvider, googleClientId, useEmulators, firebaseConfigured }
