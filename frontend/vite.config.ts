import { execFileSync } from 'node:child_process'
import { copyFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { type Plugin, defineConfig, loadEnv } from 'vite'

/**
 * O GitHub Pages não reescreve rotas. Cópias do index.html cobrem os casos:
 * - `entrar.html`, `servidor.html`, `aluno.html` e `validar.html`: o Pages serve `/avaliaif/entrar` a partir de
 *   `entrar.html` com status 200, então as rotas fixas abrem sem 404 no console;
 * - `404.html`: qualquer outro caminho (ex.: F5 em /avaliaif/servidor/turmas/…) ainda abre o app,
 *   mas com status 404. Links gerados pelo app usam `?rota=` (veja `src/routing.ts`) para evitar isso.
 */
const STATIC_ROUTES = ['entrar', 'servidor', 'aluno', 'validar', '404']
const spaFallback = (): Plugin => ({
  name: 'avaliaif-spa-404',
  apply: 'build',
  closeBundle() {
    const dist = resolve(import.meta.dirname, 'dist')
    for (const route of STATIC_ROUTES) copyFileSync(resolve(dist, 'index.html'), resolve(dist, `${route}.html`))
  },
})

/**
 * Política de segurança de conteúdo. O GitHub Pages não envia cabeçalhos, então ela vai numa
 * `<meta http-equiv>`, só no build (o servidor de desenvolvimento usa scripts inline do Vite).
 * A meta não aceita `frame-ancestors`, `report-uri` nem modo report-only. O login usa
 * botão do Google Identity Services (`accounts.google.com/gsi`); sem Client ID, cai no
 * `signInWithPopup`, que carrega `apis.google.com` e o iframe do `authDomain`.
 */
// `env`: arquivos .env do modo (ex.: --mode emulators) somados às variáveis do processo (CI).
const contentSecurityPolicy = (env: Record<string, string>): Plugin => ({
  name: 'avaliaif-csp',
  apply: 'build',
  transformIndexHtml() {
    const emulators = env.VITE_USE_EMULATORS === 'true' ? ['http://127.0.0.1:8080', 'http://127.0.0.1:9099'] : []
    const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN || 'avaliaif-516321.firebaseapp.com'
    // App Check (reCAPTCHA Enterprise): script e iframe do reCAPTCHA e a troca do token.
    const appCheck = env.VITE_APP_CHECK_SITE_KEY && env.VITE_USE_EMULATORS !== 'true'
    const recaptchaScripts = appCheck ? ['https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/'] : []
    const recaptchaFrames = appCheck ? ['https://www.google.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/'] : []
    const recaptchaConnect = appCheck ? ['https://content-firebaseappcheck.googleapis.com', 'https://www.google.com/recaptcha/'] : []
    const policy = [
      "default-src 'self'",
      ["script-src 'self' https://apis.google.com https://accounts.google.com/gsi/client", ...recaptchaScripts].join(' '),
      ['connect-src', "'self'", 'https://firestore.googleapis.com', 'https://identitytoolkit.googleapis.com',
        'https://securetoken.googleapis.com', 'https://www.googleapis.com', 'https://apis.google.com',
        'https://accounts.google.com/gsi/', ...recaptchaConnect, ...emulators].join(' '),
      ['frame-src', "'self'", `https://${authDomain}`, 'https://accounts.google.com', ...recaptchaFrames, ...emulators].join(' '),
      "img-src 'self' data: blob: https:",
      "media-src 'self'",
      "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
      "font-src 'self' data:",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ')
    return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }]
  },
})

/**
 * Versão exibida no rodapé: a do package.json e o commit curto do build. No CI vem de GITHUB_SHA;
 * fora dele, do Git local; sem Git, fica "local".
 */
const appVersion = (JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')) as { version: string }).version
const appCommit = (() => {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7)
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { cwd: import.meta.dirname, encoding: 'utf8' }).trim()
  } catch {
    return 'local'
  }
})()

// GitHub Pages publica o site em https://<usuário>.github.io/avaliaif/.
// VITE_BASE permite outro caminho (ex.: "/" num domínio próprio).
export default defineConfig(({ command, mode }) => ({
  base: command === 'build' ? (process.env.VITE_BASE ?? '/avaliaif/') : '/',
  plugins: [react(), tailwindcss(), contentSecurityPolicy({ ...loadEnv(mode, import.meta.dirname), ...process.env } as Record<string, string>), spaFallback()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_COMMIT__: JSON.stringify(appCommit),
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
  server: { port: 5173 },
}))
