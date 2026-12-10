/**
 * Geometria do carimbo de assinatura (mm, na escala 1), a mesma no PDF e na página de validação.
 * O símbolo segue as proporções do arquivo oficial da marca (quadrado de 47 px, espaço de 9 px e
 * círculo de 51 px de diâmetro). O tamanho do quadrado foi escolhido para o espaço entre os quadrados
 * continuar visível na tela a 100% de zoom (DECISIONS, 09/12/2026).
 */

/** Proporções do símbolo do IFSC, medidas em `assets/certificado/ifsc-vertical-branco.png`. */
const SYMBOL_GAP_RATIO = 9 / 47
const SYMBOL_CIRCLE_RATIO = 51 / 47
/** Fileiras do símbolo: 3, 2, 3 e 2 elementos; o primeiro é o círculo vermelho. */
const SYMBOL_ROWS = [3, 2, 3, 2]

/** Largura de "IFSC" em Helvetica Bold, em em (I 0,278 + F 0,611 + S 0,667 + C 0,722). */
const IFSC_WIDTH_EM = 2.278
const CAP_HEIGHT_EM = 0.718
const MM_PER_PT = 25.4 / 72

/** Selo original (escala 1): raio dos lóbulos, raio de cada lóbulo e ponta das fitas abaixo do centro. */
const SEAL = { lobeOrbit: 2.45, lobeRadius: 0.62, ribbonTip: 5.3 }
/** Bloco de cinco linhas de texto, com a primeira linha de base em 0 (fonte de 6 pt, 12,8 mm de altura). */
const TEXT_BASELINES = [0, 3.8, 6.2, 8.7, 11.3]
const TEXT_TOP = -1.5
const TEXT_BOTTOM = 11.3

const stampGeometry = (cell: number) => {
  const gap = cell * SYMBOL_GAP_RATIO
  const pitch = cell + gap
  const pad = 0.38 * cell
  const symbol = {
    x: pad,
    y: pad,
    cell,
    gap,
    pitch,
    circleRadius: (cell * SYMBOL_CIRCLE_RATIO) / 2,
    width: 3 * cell + 2 * gap,
    height: 4 * cell + 3 * gap,
  }
  // "IFSC" abaixo do símbolo, com 82% da largura dele, como no carimbo de referência.
  const ifscSize = (0.82 * symbol.width) / IFSC_WIDTH_EM / MM_PER_PT
  const ifscBaseline = symbol.y + symbol.height + 0.4 * cell + CAP_HEIGHT_EM * ifscSize * MM_PER_PT
  const ifscRight = symbol.x + 0.82 * symbol.width
  const frameHeight = ifscBaseline + pad
  // Selo na quina inferior direita, proporcional à altura do quadro, sem tocar a sigla.
  const sealScale = (0.256 * frameHeight) / (SEAL.lobeOrbit + SEAL.lobeRadius)
  const sealOuter = (SEAL.lobeOrbit + SEAL.lobeRadius) * sealScale
  const frameWidth = Math.max(symbol.x + symbol.width + pad, ifscRight + 1.1 + sealOuter + 0.4 * sealScale)
  const seal = { cx: frameWidth - 0.4 * sealScale, cy: frameHeight - 2.5 * sealScale, scale: sealScale, outer: sealOuter }
  const height = seal.cy + SEAL.ribbonTip * sealScale
  const textX = seal.cx + sealOuter + 1.5
  // Texto centrado na altura do carimbo.
  const textOffset = (height - (TEXT_BOTTOM - TEXT_TOP)) / 2 - TEXT_TOP
  return {
    symbol,
    ifsc: { x: symbol.x - 0.1, baseline: ifscBaseline, size: ifscSize },
    frame: { width: frameWidth, height: frameHeight },
    seal,
    height,
    textX,
    baselines: TEXT_BASELINES.map((baseline) => baseline + textOffset),
  }
}

/** Lado do quadrado do símbolo: 2,3 mm deixa o espaço com 0,44 mm (cerca de 1,7 px na tela a 100%). */
const STAMP_SYMBOL_CELL = 2.3
const STAMP_GEOMETRY = stampGeometry(STAMP_SYMBOL_CELL)

export { SEAL, SYMBOL_ROWS, STAMP_GEOMETRY, stampGeometry }
