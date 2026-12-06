/**
 * Service worker do AvaliaIF: só evita o 404 do GitHub Pages ao dar F5 numa página profunda.
 *
 * O Pages não reescreve rotas: /avaliaif/servidor/turmas/… não é um arquivo e volta com status 404
 * (o 404.html, que é uma cópia do app). Com este worker instalado, toda navegação dentro do site
 * busca a raiz /avaliaif/ (status 200), e o roteador mostra a página pedida pelo endereço.
 *
 * Nada fica em cache: a raiz vem sempre da rede, então uma publicação nova vale no próximo
 * carregamento. O pedido usa `cache: 'no-cache'`: o Pages manda guardar o HTML por 10 minutos
 * (max-age=600), e sem revalidar o F5 logo depois de uma publicação recebia o index antigo, que
 * aponta para arquivos que a publicação nova apagou (404 nos módulos). A primeira visita a um
 * endereço profundo, antes da instalação, ainda recebe 404.
 */
const scope = new URL(self.registration.scope)

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.mode !== 'navigate' || request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return
  const path = url.pathname.slice(scope.pathname.length)
  // Raiz e arquivos reais (com extensão, como .html, .pdf ou .mp4) seguem direto para a rede.
  if (path === '' || /\.[a-z0-9]+$/i.test(path)) return
  event.respondWith(fetch(scope.href, { credentials: 'same-origin', cache: 'no-cache' }).catch(() => fetch(request)))
})
