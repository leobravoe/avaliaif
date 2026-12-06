/// <reference types="vite/client" />

/** Versão do package.json, injetada pelo vite.config.ts. */
declare const __APP_VERSION__: string
/** Commit curto do build (GITHUB_SHA no CI, Git local ou "local"). */
declare const __APP_COMMIT__: string

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  readonly VITE_FIREBASE_APP_ID?: string
  /** Client ID Web do OAuth (público), usado pelo botão do Google Identity Services. */
  readonly VITE_GOOGLE_CLIENT_ID?: string
  /** Chave de site (pública) do reCAPTCHA Enterprise usada pelo App Check. */
  readonly VITE_APP_CHECK_SITE_KEY?: string
  /** Token de depuração do App Check para desenvolver em localhost contra o projeto real (só no .env.local). */
  readonly VITE_APP_CHECK_DEBUG_TOKEN?: string
  readonly VITE_USE_EMULATORS?: string
}
