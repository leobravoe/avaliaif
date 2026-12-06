import './config/firebaseDefaults.ts'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { AuthProvider } from './contexts/AuthContext.tsx'
import { basename, restoreRouteFromQuery } from './routing.ts'
import './index.css'

// Endereços limpos (https://…/avaliaif/servidor/…). O GitHub Pages não reescreve rotas: veja
// `spaFallback` em vite.config.ts e `src/routing.ts`.
restoreRouteFromQuery()

// Evita o 404 do Pages no F5 de páginas profundas (veja public/sw.js). Só no build publicado.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => undefined)
}

// Aba aberta antes de uma publicação: os módulos antigos somem do Pages e abrir uma página ainda não
// visitada falha. Recarrega uma vez para pegar a versão nova; se falhar de novo em menos de um minuto,
// deixa o erro aparecer em vez de entrar em laço.
window.addEventListener('vite:preloadError', (event) => {
  const key = 'avaliaif:recarregado-por-versao'
  const last = Number(sessionStorage.getItem(key))
  if (Date.now() - last < 60_000) return
  sessionStorage.setItem(key, String(Date.now()))
  event.preventDefault()
  window.location.reload()
})

// Links antigos com "#/" (inclusive QR Codes já impressos) viram o endereço equivalente sem "#".
if (window.location.hash.startsWith('#/')) {
  window.history.replaceState(null, '', `${basename}${window.location.hash.slice(1)}`)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={basename || '/'}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
