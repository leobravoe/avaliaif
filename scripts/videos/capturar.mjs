/**
 * Captura as telas do AvaliaIF de cada vídeo, nos emuladores com dados fictícios, e grava as cenas
 * (imagem, legenda e ações do mouse ou do toque) em dados-locais/videos/<id>/<dispositivo>/.
 * Depois, `python scripts/videos/montar.py` gera os MP4. Protocolo completo: docs/VIDEOS.md.
 *
 * Uso: node scripts/videos/capturar.mjs [computador|celular] [id...] [--sem-reiniciar]
 * Pré-requisitos: emuladores e `npm run dev:emulators` ligados. Sem --sem-reiniciar, apaga os dados
 * dos emuladores e roda o seed antes de capturar.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'
import { chromium } from 'playwright-core'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const config = JSON.parse(readFileSync(resolve(here, 'videos.json'), 'utf8'))
const NOTA_APP = 'Ambiente de teste, dados fictícios'

/**
 * Grava as cenas de um vídeo. Cada `shot` abre uma cena com a imagem atual da página; as ações
 * seguintes (mover, clicar, digitar, segurar) são animadas sobre ela na montagem.
 */
const recorder = (page, dir, device) => {
  const { escala } = config.dispositivos[device]
  const scenes = []
  let caption = { step: '', text: '', note: NOTA_APP }
  const current = () => scenes[scenes.length - 1]
  const push = (action) => current().actions.push(action)
  const settle = async (ms = 700) => {
    await page.waitForTimeout(ms)
    await page.evaluate(() => document.fonts.ready)
  }
  const shot = async () => {
    const file = `${String(scenes.length + 1).padStart(2, '0')}.png`
    await page.screenshot({ path: resolve(dir, file) })
    scenes.push({ image: file, ...caption, actions: [] })
  }
  /** Centro do elemento, em pixels da imagem; rola até ele (com nova cena) se estiver fora da tela. */
  const point = async (locator, { x = 0.5, y = 0.5 } = {}) => {
    await locator.waitFor({ state: 'visible' })
    const viewport = page.viewportSize()
    let box = await locator.boundingBox()
    // Fora da tela ou atrás da barra fixa do rodapé: rola até o centro e abre uma cena.
    if (!box || box.y < 0 || box.y + box.height > viewport.height - 90) {
      await locator.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await settle(400)
      await shot()
      box = await locator.boundingBox()
    }
    // Em títulos e textos, aponta para o texto, não para o meio da linha vazia.
    const text = await locator.evaluate((el) => {
      if (!/^(H[1-6]|P|SPAN|DIV|LI|TD|TH|SUMMARY|LABEL|STRONG|DT|DD)$/.test(el.tagName) || el.querySelector('input,button,textarea,select')) return null
      const range = document.createRange()
      range.selectNodeContents(el)
      const rect = range.getBoundingClientRect()
      return rect.width > 0 ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null
    })
    if (text && text.width < box.width) box = text
    return [Math.round((box.x + box.width * x) * escala), Math.round((box.y + box.height * y) * escala)]
  }
  const rec = {
    page,
    device,
    mobile: device === 'celular',
    /** Muda a legenda; a próxima cena já sai com ela. */
    caption: (step, text, note = NOTA_APP) => {
      caption = { step, text, note }
      if (current() && current().actions.length === 0) Object.assign(current(), caption)
    },
    shot,
    settle,
    hold: (seconds) => push({ kind: 'hold', seconds }),
    move: async (locator, seconds = 1, at) => push({ kind: 'move', to: await point(locator, at), seconds }),
    /** Anima o clique, clica de verdade e abre uma cena com o resultado. */
    click: async (locator, { seconds = 1, wait = 700, at, before = 0.2 } = {}) => {
      const to = await point(locator, at)
      push({ kind: 'move', to, seconds })
      push({ kind: 'click', seconds: 0.5 })
      if (before) push({ kind: 'hold', seconds: before })
      // Clica (ou toca) exatamente no ponto mostrado no vídeo.
      const [px, py] = [to[0] / escala, to[1] / escala]
      if (device === 'celular') await page.touchscreen.tap(px, py)
      else await page.mouse.click(px, py)
      await settle(wait)
      await shot()
    },
    /** Digita mostrando o texto crescer em algumas cenas. */
    type: async (locator, text, { parts = 3, seconds = 0.9 } = {}) => {
      const to = await point(locator)
      push({ kind: 'move', to, seconds })
      push({ kind: 'click', seconds: 0.4 })
      await locator.click()
      const words = text.split(' ')
      for (let i = 1; i <= parts; i += 1) {
        await locator.fill(words.slice(0, Math.ceil((words.length * i) / parts)).join(' '))
        await settle(150)
        await shot()
        push({ kind: 'hold', seconds: 0.35 })
      }
    },
    /**
     * Escolhe uma opção de um <select>. A lista nativa não aparece na captura, por isso o vídeo
     * mostra o clique no campo e, na cena seguinte, o valor já escolhido.
     */
    select: async (locator, value, { seconds = 1, wait = 400 } = {}) => {
      const to = await point(locator)
      push({ kind: 'move', to, seconds })
      push({ kind: 'click', seconds: 0.5 })
      push({ kind: 'hold', seconds: 0.3 })
      await locator.selectOption(value)
      await settle(wait)
      await shot()
    },
    /** Atalho de teclado mostrado na tela (no celular, o nome da ação). */
    keys: (keys, label, seconds = 2) => push({ kind: 'keys', keys, label, seconds }),
    /** Rola até o elemento e abre uma cena (transição suave na montagem). */
    scrollTo: async (locator, block = 'start', offset = 0) => {
      await locator.evaluate((el, b) => el.scrollIntoView({ block: b }), block)
      if (offset) await page.evaluate((o) => window.scrollBy(0, o), offset)
      await settle(450)
      await shot()
    },
    save: () => writeFileSync(resolve(dir, 'cenas.json'), JSON.stringify({ device, escala, scenes }, null, 2)),
  }
  return rec
}

/** Roda uma operação do app (services/operations.ts) como o usuário logado, sem passar pela tela. */
const operation = (page, body, args = {}) => page.evaluate(async ({ body, args }) => {
  const ops = await import('/src/services/operations.ts')
  const { auth, db } = await import('/src/config/firebase.ts')
  const actor = { uid: auth.currentUser.uid, email: auth.currentUser.email }
  const fn = new (Object.getPrototypeOf(async () => {}).constructor)('ops', 'db', 'actor', 'args', body)
  return fn(ops, db, actor, args)
}, { body, args })

const signIn = async (page, email) => {
  await page.context().clearCookies()
  await page.goto(`${config.app}/entrar`)
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); indexedDB.databases?.().then((list) => list.forEach((db) => indexedDB.deleteDatabase(db.name))) })
  await page.goto(`${config.app}/entrar`)
  await page.getByLabel('E-mail fictício').fill(email)
  await page.getByRole('button', { name: 'Entrar como conta fictícia' }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/entrar'))
  await page.waitForTimeout(800)
}

/** Apaga os dados dos emuladores e roda o seed de novo: cada captura parte do mesmo estado. */
const reset = async () => {
  const project = 'demo-avaliaif'
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' })
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${project}/accounts`, { method: 'DELETE' })
  execSync('npm run seed', { cwd: root, stdio: 'ignore' })
}

const args = process.argv.slice(2)
const fresh = !args.includes('--sem-reiniciar')
const [device = 'computador', ...only] = args.filter((arg) => !arg.startsWith('--'))
if (fresh) await reset()
if (!config.dispositivos[device]) throw new Error(`Dispositivo desconhecido: ${device}`)
const spec = config.dispositivos[device]
const browser = await chromium.launch({ channel: 'chrome' })
const state = {}
try {
  for (const video of config.videos) {
    if (only.length && !only.includes(video.id)) continue
    if (!video.partes.includes('app')) continue
    const script = await import(`./roteiros/${video.id}.mjs`)
    const context = await browser.newContext({
      viewport: { width: spec.largura, height: spec.altura },
      deviceScaleFactor: spec.escala,
      isMobile: device === 'celular',
      hasTouch: device === 'celular',
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
    })
    const page = await context.newPage()
    const dir = resolve(root, config.pastaQuadros, video.id, device)
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    const rec = recorder(page, dir, device)
    const helpers = { page, signIn: (email) => signIn(page, email), operation: (body, args) => operation(page, body, args), go: (path) => page.goto(config.app + path), state }
    console.info(`${video.id} (${device})…`)
    if (script.preparar) await script.preparar(helpers, rec)
    await script.gravar(rec, helpers)
    rec.save()
    await context.close()
  }
} finally {
  await browser.close()
}
