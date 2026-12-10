/**
 * PDF do certificado de colocação, gerado no navegador com o jsPDF. O layout segue os certificados
 * do IFSC (A4 paisagem, faixa verde com a marca à esquerda, texto corrido, local e data, assinaturas)
 * e o Manual da Marca IFSC: marca oficial em versão negativa sobre o verde institucional, símbolo
 * acima de 10 mm. O PDF apresenta os dados do registro; quem confere a autenticidade é a validação.
 */
import type { jsPDF as JsPDF } from 'jspdf'
import { campusLabel, certificateText, formatCertificateCode, longDate, rankLabel, signerLogin, stampDateTime, type TextRun } from '@avaliaif/shared'
import logoUrl from '../assets/certificado/ifsc-vertical-branco.png'
import { type CertificateView, validationDisplayUrl, validationUrl } from './view.ts'
import { SEAL, STAMP_GEOMETRY, SYMBOL_ROWS } from './stampGeometry.ts'

type Rgb = [number, number, number]

/** Verde e vermelho da marca IFSC (amostrados do arquivo oficial da marca). */
const IFSC_GREEN: Rgb = [53, 152, 48]
const GREEN_DARK: Rgb = [38, 118, 35]
const INK: Rgb = [33, 37, 41]
const MUTED: Rgb = [100, 108, 116]
const REVOKED: Rgb = [201, 12, 15]
/** Vermelho do círculo do símbolo do IFSC (amostrado do carimbo de assinatura do IFSC). */
const IFSC_RED: Rgb = [200, 25, 30]
/** Cinza do símbolo no carimbo da prévia. */
const STAMP_GRAY: Rgb = [173, 181, 189]
/** Metal da medalha: ouro, prata e bronze; do 4º lugar em diante, azul-aço (contrasta com a faixa verde). */
interface Metal {
  base: Rgb
  light: Rgb
  dark: Rgb
}
const MEDALS: Record<number, Metal> = {
  1: { base: [214, 168, 48], light: [242, 210, 116], dark: [146, 104, 18] },
  2: { base: [170, 176, 184], light: [220, 224, 230], dark: [106, 112, 122] },
  3: { base: [186, 116, 62], light: [226, 164, 110], dark: [118, 66, 28] },
}
const STEEL: Metal = { base: [80, 122, 164], light: [140, 178, 214], dark: [40, 70, 106] }

const PAGE = { width: 297, height: 210 }
const BAND = 78
/** Área de texto centrada no branco entre a faixa (78 mm) e a faixa fina da direita (290 mm). */
const MAIN = { left: 94, right: 274 }
/** Milímetros por ponto tipográfico. */
const PT = 25.4 / 72
/** Rodapé: QR Code de 22 mm a 9 mm da borda inferior e uma linha 3 mm acima dele. */
const QR = { size: 22, x: MAIN.right - 22, y: PAGE.height - 22 - 9 }
const FOOTER_TOP = QR.y - 3

const dataUrlOf = async (url: string): Promise<string> => {
  const blob = await (await fetch(url)).blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('Falha ao ler a marca do IFSC.'))
    reader.readAsDataURL(blob)
  })
}

/** Faixa lateral no verde da marca. */
const drawBand = (pdf: JsPDF) => {
  pdf.setFillColor(...IFSC_GREEN)
  pdf.rect(0, 0, BAND, PAGE.height, 'F')
  // Faixa fina à direita, como nos certificados do IFSC.
  pdf.setFillColor(...IFSC_GREEN)
  pdf.rect(PAGE.width - 7, 0, 7, PAGE.height, 'F')
  pdf.setFillColor(...GREEN_DARK)
  pdf.rect(PAGE.width - 7, 0, 1.4, PAGE.height, 'F')
}

const drawLogo = (pdf: JsPDF, logo: string | null, campus: string) => {
  // Marca vertical oficial (1200 × 1273 px); com 34 mm de largura, o símbolo fica com cerca de 11 mm.
  const width = 34
  const height = width * (1273 / 1200)
  const x = (BAND - width) / 2
  const y = 136
  if (logo) pdf.addImage(logo, 'PNG', x, y, width, height, 'logo-ifsc', 'FAST')
  const label = campusLabel(campus)
  if (label) {
    pdf.setTextColor(255, 255, 255)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(10)
    pdf.text(fitLines(pdf, label, BAND - 12, 3), BAND / 2, y + height + 5, { align: 'center' })
  }
}

interface Piece {
  text: string
  bold: boolean
  /** Precedido de espaço no texto original. */
  space: boolean
}

/** Parágrafo justificado com trechos em negrito (o jsPDF só justifica texto de uma fonte). */
const drawRichParagraph = (pdf: JsPDF, runs: TextRun[], x: number, y: number, width: number, lineHeight: number, draw = true): { end: number; lines: number } => {
  const pieces: Piece[] = []
  let pendingSpace = false
  for (const run of runs) {
    for (const part of run.text.split(/(\s+)/)) {
      if (/^\s+$/.test(part)) pendingSpace = true
      else if (part) {
        pieces.push({ text: part, bold: Boolean(run.bold), space: pendingSpace })
        pendingSpace = false
      }
    }
  }
  // Palavras: trechos colados (ex.: negrito seguido de vírgula) ficam juntos na quebra de linha.
  const words: Piece[][] = []
  for (const piece of pieces) {
    if (piece.space || words.length === 0) words.push([piece])
    else words[words.length - 1]!.push(piece)
  }
  const measure = (piece: Piece) => {
    pdf.setFont('helvetica', piece.bold ? 'bold' : 'normal')
    return pdf.getTextWidth(piece.text)
  }
  // Palavra mais larga que a linha (ex.: nome sem espaços) é partida em pedaços que cabem.
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!
    if (word.length !== 1 || measure(word[0]!) <= width) continue
    const piece = word[0]!
    const parts: Piece[][] = []
    let rest = piece.text
    while (rest) {
      let cut = rest.length
      while (cut > 1 && measure({ ...piece, text: rest.slice(0, cut) }) > width) cut--
      parts.push([{ ...piece, text: rest.slice(0, cut), space: parts.length === 0 ? piece.space : true }])
      rest = rest.slice(cut)
    }
    words.splice(i, 1, ...parts)
    i += parts.length - 1
  }
  const wordWidth = (word: Piece[]) => word.reduce((sum, piece) => sum + measure(piece), 0)
  pdf.setFont('helvetica', 'normal')
  const spaceWidth = pdf.getTextWidth(' ')

  const lines: Piece[][][] = [[]]
  let current = 0
  for (const word of words) {
    const w = wordWidth(word)
    const line = lines[lines.length - 1]!
    if (line.length > 0 && current + spaceWidth + w > width) {
      lines.push([word])
      current = w
    } else {
      current += (line.length > 0 ? spaceWidth : 0) + w
      line.push(word)
    }
  }
  if (draw) lines.forEach((line, index) => {
    const natural = line.reduce((sum, word) => sum + wordWidth(word), 0)
    const gaps = line.length - 1
    const last = index === lines.length - 1
    const gapWidth = !last && gaps > 0 ? (width - natural) / gaps : spaceWidth
    let cursor = x
    for (const word of line) {
      for (const piece of word) {
        pdf.setFont('helvetica', piece.bold ? 'bold' : 'normal')
        pdf.text(piece.text, cursor, y + index * lineHeight)
        cursor += measure(piece)
      }
      cursor += gapWidth
    }
  })
  return { end: y + (lines.length - 1) * lineHeight, lines: lines.length }
}

/** Texto quebrado em até `max` linhas; a última termina em "…" se o texto não couber. */
const fitLines = (pdf: JsPDF, text: string, width: number, max: number): string[] => {
  const lines = pdf.splitTextToSize(text, width) as string[]
  if (lines.length <= max) return lines
  const kept = lines.slice(0, max)
  let last = `${kept[max - 1]!.trimEnd()}…`
  while (last.length > 1 && pdf.getTextWidth(last) > width) last = `${last.slice(0, -2).trimEnd()}…`
  kept[max - 1] = last
  return kept
}

/** Polígono fechado a partir de pontos absolutos. */
const polygon = (pdf: JsPDF, points: Array<[number, number]>, style: 'F' | 'FD' = 'F') => {
  const [first, ...rest] = points
  let [px, py] = first!
  const deltas = rest.map(([x, y]) => {
    const delta: [number, number] = [x - px, y - py]
    px = x
    py = y
    return delta
  })
  pdf.lines(deltas, first![0], first![1], [1, 1], style, true)
}

const star = (pdf: JsPDF, cx: number, cy: number, outer: number) => {
  const points: Array<[number, number]> = []
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? outer : outer * 0.45
    const angle = -Math.PI / 2 + (i * Math.PI) / 5
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius])
  }
  polygon(pdf, points)
}

/** Folha em forma de lente, da base até a ponta. */
const leaf = (pdf: JsPDF, bx: number, by: number, angle: number, length: number, width: number) => {
  const ux = Math.cos(angle)
  const uy = Math.sin(angle)
  const steps = 6
  const left: Array<[number, number]> = []
  const right: Array<[number, number]> = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const half = (Math.sin(Math.PI * t) * width) / 2
    const x = bx + ux * length * t
    const y = by + uy * length * t
    left.push([x - uy * half, y + ux * half])
    right.push([x + uy * half, y - ux * half])
  }
  polygon(pdf, [...left, ...right.reverse().slice(1, -1)])
}

/** Ramo de louro em arco: haste fina e pares de folhas inclinadas, crescendo de baixo para cima. */
const laurel = (pdf: JsPDF, cx: number, cy: number, radius: number, from: number, to: number, k: number) => {
  const dir = Math.sign(to - from)
  const steps = 24
  const stem: Array<[number, number]> = []
  for (let i = 0; i <= steps; i++) {
    const angle = from + ((to - from) * i) / steps
    stem.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius])
  }
  pdf.setLineWidth(0.16 * k)
  for (let i = 1; i < stem.length; i++) pdf.line(stem[i - 1]![0], stem[i - 1]![1], stem[i]![0], stem[i]![1])
  const leaves = 6
  for (let i = 0; i < leaves; i++) {
    const angle = from + ((to - from) * (i + 0.6)) / leaves
    const px = cx + Math.cos(angle) * radius
    const py = cy + Math.sin(angle) * radius
    // Direção do ramo (tangente) e inclinação das folhas para fora e para dentro.
    const tangent = angle + (dir * Math.PI) / 2
    const size = 1 - i * 0.05
    leaf(pdf, px, py, tangent - dir * 0.75, 1.9 * k * size, 0.8 * k * size)
    leaf(pdf, px, py, tangent + dir * 0.55, 1.6 * k * size, 0.7 * k * size)
  }
  // Folha na ponta do ramo.
  leaf(pdf, stem[stem.length - 1]![0], stem[stem.length - 1]![1], to + (dir * Math.PI) / 2, 1.5 * k, 0.65 * k)
}

/** Disco com borda ondulada (roseta). */
const rosette = (pdf: JsPDF, cx: number, cy: number, k: number) => {
  const lobes = 16
  for (let i = 0; i < lobes; i++) {
    const angle = (i / lobes) * Math.PI * 2
    pdf.circle(cx + Math.cos(angle) * 8.3 * k, cy + Math.sin(angle) * 8.3 * k, 1.85 * k, 'F')
  }
  pdf.circle(cx, cy, 8.6 * k, 'F')
}

/** Medalha no estilo de premiação: roseta metálica, fitas cruzadas, louros, estrelas e a posição gravada. */
const drawMedal = (pdf: JsPDF, rank: number, cx: number, cy: number, k = 1) => {
  const metal = MEDALS[rank] ?? STEEL
  // Fitas cruzadas atrás da medalha, com ponta em V e uma dobra mais clara.
  for (const side of [1, -1]) {
    const x = (dx: number) => cx + side * dx * k
    const y = (dy: number) => cy + dy * k
    pdf.setFillColor(...metal.dark)
    polygon(pdf, [[x(-3.5), y(2)], [x(2), y(2)], [x(-2.2), y(20)], [x(-5), y(17.6)], [x(-8), y(20)]])
    pdf.setFillColor(...metal.base)
    polygon(pdf, [[x(-1.2), y(2)], [x(2), y(2)], [x(-2.2), y(20)], [x(-3.6), y(18.8)]])
  }
  // Sombra, borda e relevo do disco.
  pdf.setFillColor(...metal.dark)
  rosette(pdf, cx + 0.35 * k, cy + 0.45 * k, k)
  pdf.setFillColor(...metal.base)
  rosette(pdf, cx, cy, k)
  pdf.setFillColor(...metal.light)
  pdf.circle(cx - 0.2 * k, cy - 0.2 * k, 6.9 * k, 'F')
  pdf.setFillColor(...metal.dark)
  pdf.circle(cx + 0.15 * k, cy + 0.15 * k, 6.7 * k, 'F')
  pdf.setFillColor(...metal.base)
  pdf.circle(cx, cy, 6.5 * k, 'F')
  // Louros, estrelas e número em baixo-relevo.
  pdf.setFillColor(...metal.dark)
  pdf.setDrawColor(...metal.dark)
  laurel(pdf, cx, cy, 5.1 * k, (110 * Math.PI) / 180, (222 * Math.PI) / 180, k)
  laurel(pdf, cx, cy, 5.1 * k, (70 * Math.PI) / 180, (-42 * Math.PI) / 180, k)
  star(pdf, cx, cy - 4.5 * k, 0.95 * k)
  star(pdf, cx - 1.7 * k, cy - 4.1 * k, 0.6 * k)
  star(pdf, cx + 1.7 * k, cy - 4.1 * k, 0.6 * k)
  const label = `${rank}º`
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize((rank >= 10 ? 12 : 17) * k)
  const baseline = cy + 2.3 * k
  pdf.setTextColor(...metal.light)
  pdf.text(label, cx + 0.2 * k, baseline + 0.2 * k, { align: 'center' })
  pdf.setTextColor(...metal.dark)
  pdf.text(label, cx, baseline, { align: 'center' })
}

/** Medidas do bloco de assinaturas (em mm), iguais no cálculo do layout e no desenho. */
const SIGNATURE = { nameSize: 10, roleSize: 9, nameLine: 4.2, roleLine: 3.8 }

/**
 * Carimbo de assinatura acima da linha, no modelo dos documentos assinados do IFSC: quadro com o
 * símbolo e a sigla, selo com fitas e, à direita, cinco linhas de texto. Medidas em mm na escala 1
 * (geometria em `stampGeometry.ts`); com três colunas o carimbo encolhe se não couber.
 */
const STAMP = {
  ...STAMP_GEOMETRY,
  /** Ícone e a área de texto (37 mm cabem as linhas de 6 pt). */
  width: STAMP_GEOMETRY.textX + 37,
  /** Espaço entre a base do carimbo (ponta das fitas) e a linha da assinatura. */
  gap: 1.2,
  textSize: 6,
  minTextSize: 4.5,
}

interface Stamp {
  /** Escala do desenho. */
  k: number
  fontSize: number
  lines: string[]
  /** Largura total (ícone e texto), usada para centrar o carimbo na coluna. */
  width: number
  /** Endereço aberto pelo clique nas linhas da verificação; null na prévia. */
  url: string | null
  preview: boolean
}

interface SignatureColumn {
  cx: number
  width: number
  name: string[]
  role: string[]
  stamp: Stamp
}

/** Textos do carimbo já medidos: a fonte diminui até caberem; o login longo termina em "…". */
const measureStamp = (pdf: JsPDF, signature: CertificateView['issue']['signatures'][number], view: Pick<CertificateView, 'code' | 'preview'>, columnWidth: number): Stamp => {
  const k = Math.min(1, (columnWidth - 4) / STAMP.width)
  const available = (STAMP.width - STAMP.textX) * k
  const preview = view.preview === true
  const fixed = preview
    ? ['Prévia sem validade', 'A assinatura eletrônica', 'é feita na emissão do', 'certificado válido.']
    : ['Documento assinado eletronicamente', `Data: ${stampDateTime(signature.signedAt)}`, 'Verifique as assinaturas em', validationDisplayUrl()]
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(STAMP.textSize * k)
  const widest = Math.max(...fixed.map((line) => pdf.getTextWidth(line)))
  const fontSize = Math.max(STAMP.minTextSize * k, Math.min(STAMP.textSize * k, (STAMP.textSize * k * available) / widest))
  pdf.setFontSize(fontSize)
  const login = signerLogin(signature.email) || signature.name
  const lines = preview ? fixed : [fixed[0]!, fitLines(pdf, login, available, 1)[0] ?? '', fixed[1]!, fixed[2]!, fixed[3]!]
  const textWidth = Math.min(available, Math.max(...lines.map((line) => pdf.getTextWidth(line))))
  return { k, fontSize, lines, width: STAMP.textX * k + textWidth, url: preview ? null : validationUrl(view.code), preview }
}

/** Símbolo do IFSC nas proporções da marca: círculo vermelho e quadrados verdes em fileiras de 3, 2, 3 e 2. */
const drawIfscSymbol = (pdf: JsPDF, x: number, y: number, k: number, gray: boolean) => {
  const { cell: side, pitch, circleRadius } = STAMP.symbol
  const cell = side * k
  SYMBOL_ROWS.forEach((count, row) => {
    for (let col = 0; col < count; col++) {
      const cx = x + col * pitch * k
      const cy = y + row * pitch * k
      if (row === 0 && col === 0) {
        pdf.setFillColor(...(gray ? MUTED : IFSC_RED))
        pdf.circle(cx + cell / 2, cy + cell / 2, circleRadius * k, 'F')
      } else {
        pdf.setFillColor(...(gray ? STAMP_GRAY : IFSC_GREEN))
        pdf.rect(cx, cy, cell, cell, 'F')
      }
    }
  })
}

/** Selo com borda ondulada, anel duplo, miolo verde e duas fitas em V. */
const drawSeal = (pdf: JsPDF, cx: number, cy: number, scale: number, gray: boolean) => {
  const k = scale
  pdf.setDrawColor(...INK)
  pdf.setFillColor(255, 255, 255)
  pdf.setLineWidth(0.18 * k)
  // Fitas atrás do selo.
  for (const side of [-1, 1]) {
    const point = (dx: number, dy: number): [number, number] => [cx + side * dx * k, cy + dy * k]
    // Da base do selo até a ponta, com o corte em V embaixo.
    polygon(pdf, [point(0.2, 1.4), point(1.7, 1.1), point(2.7, SEAL.ribbonTip), point(1.85, SEAL.ribbonTip - 0.75), point(1.0, SEAL.ribbonTip)], 'FD')
  }
  // Borda ondulada: lóbulos contornados e um disco branco por cima, que apaga os traços internos.
  const lobes = 14
  for (let i = 0; i < lobes; i++) {
    const angle = (i / lobes) * Math.PI * 2
    pdf.circle(cx + Math.cos(angle) * SEAL.lobeOrbit * k, cy + Math.sin(angle) * SEAL.lobeOrbit * k, SEAL.lobeRadius * k, 'FD')
  }
  pdf.circle(cx, cy, 2.5 * k, 'F')
  pdf.setLineWidth(0.22 * k)
  pdf.circle(cx, cy, 1.95 * k, 'S')
  pdf.setFillColor(...(gray ? STAMP_GRAY : IFSC_GREEN))
  pdf.circle(cx, cy, 1.45 * k, 'FD')
}

/** Carimbo centrado na coluna, com a base logo acima da linha da assinatura. */
const drawStamp = (pdf: JsPDF, column: SignatureColumn, lineY: number) => {
  const { stamp } = column
  const { k } = stamp
  const x0 = column.cx - stamp.width / 2
  const y0 = lineY - STAMP.gap - STAMP.height * k
  // Quadro com o símbolo e a sigla.
  pdf.setDrawColor(...INK)
  pdf.setLineWidth(0.3 * k)
  pdf.setFillColor(255, 255, 255)
  pdf.rect(x0, y0, STAMP.frame.width * k, STAMP.frame.height * k, 'S')
  drawIfscSymbol(pdf, x0 + STAMP.symbol.x * k, y0 + STAMP.symbol.y * k, k, stamp.preview)
  pdf.setTextColor(...(stamp.preview ? MUTED : INK))
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(STAMP.ifsc.size * k)
  pdf.text('IFSC', x0 + STAMP.ifsc.x * k, y0 + STAMP.ifsc.baseline * k)
  drawSeal(pdf, x0 + STAMP.seal.cx * k, y0 + STAMP.seal.cy * k, STAMP.seal.scale * k, stamp.preview)
  // Texto à direita, linha a linha (a prévia tem uma linha a menos e começa na segunda).
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(stamp.fontSize)
  pdf.setTextColor(...(stamp.preview ? MUTED : INK))
  const baselines = stamp.preview ? STAMP.baselines.slice(1) : STAMP.baselines
  const textX = x0 + STAMP.textX * k
  stamp.lines.forEach((line, index) => pdf.text(line, textX, y0 + baselines[index]! * k))
  if (stamp.url) {
    // As duas últimas linhas ("Verifique…" e o endereço) abrem a validação deste certificado.
    const top = y0 + (STAMP.baselines[3]! - 2.1) * k
    pdf.link(textX, top, stamp.width - STAMP.textX * k, y0 + STAMP.height * k - top, { url: stamp.url })
  }
}

/** Colunas de assinatura com os textos já quebrados (nome e cargo em até 2 linhas) e o carimbo medido. */
const signatureColumns = (pdf: JsPDF, view: CertificateView): SignatureColumn[] => {
  const { signatures } = view.issue
  const width = MAIN.right - MAIN.left
  const column = width / Math.max(1, signatures.length)
  return signatures.map((signature, index) => {
    const textWidth = column - 6
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(SIGNATURE.nameSize)
    const name = fitLines(pdf, signature.name, textWidth, 2)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(SIGNATURE.roleSize)
    const role = fitLines(pdf, signature.role, textWidth, 2)
    const stamp = measureStamp(pdf, signature, view, column)
    return { cx: MAIN.left + column * index + column / 2, width: column, name, role, stamp }
  })
}

/** Altura do bloco abaixo da linha: da linha da assinatura até a base da última linha da coluna mais alta. */
const signaturesHeight = (columns: SignatureColumn[]) =>
  columns.reduce((max, column) => Math.max(max,
    5 + (column.name.length - 1) * SIGNATURE.nameLine
    + 4.5 + (column.role.length - 1) * SIGNATURE.roleLine + 1), 0)

/** Altura acima da linha: o carimbo mais alto e o espaço até ele. */
const stampsHeight = (columns: SignatureColumn[]) =>
  columns.reduce((max, column) => Math.max(max, STAMP.height * column.stamp.k + STAMP.gap), 0)

const drawSignatures = (pdf: JsPDF, columns: SignatureColumn[], y: number) => {
  for (const column of columns) {
    const { cx } = column
    drawStamp(pdf, column, y)
    const half = Math.min(28, column.width / 2 - 4)
    pdf.setDrawColor(...IFSC_GREEN)
    pdf.setLineWidth(0.4)
    pdf.line(cx - half, y, cx + half, y)
    let cursor = y + 5
    pdf.setTextColor(...INK)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(SIGNATURE.nameSize)
    pdf.setLineHeightFactor(SIGNATURE.nameLine / (SIGNATURE.nameSize * PT))
    pdf.text(column.name, cx, cursor, { align: 'center' })
    cursor += (column.name.length - 1) * SIGNATURE.nameLine + 4.5
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(SIGNATURE.roleSize)
    pdf.setLineHeightFactor(SIGNATURE.roleLine / (SIGNATURE.roleSize * PT))
    pdf.text(column.role, cx, cursor, { align: 'center' })
  }
  pdf.setLineHeightFactor(1.15)
}

const drawFooter = (pdf: JsPDF, view: CertificateView, qr: string | null) => {
  const qrSize = QR.size
  const qrX = QR.x
  const qrY = QR.y
  if (qr) pdf.addImage(qr, 'PNG', qrX, qrY, qrSize, qrSize, undefined, 'FAST')
  else {
    // Prévia: lugar do QR Code, que só existe depois da emissão.
    pdf.setDrawColor(...MUTED)
    pdf.setLineWidth(0.3)
    pdf.setLineDashPattern([1.2, 1.2], 0)
    pdf.rect(qrX, qrY, qrSize, qrSize, 'S')
    pdf.setLineDashPattern([], 0)
    pdf.setTextColor(...MUTED)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7)
    pdf.text(['QR Code', 'na emissão'], qrX + qrSize / 2, qrY + qrSize / 2 - 1, { align: 'center' })
  }
  const textWidth = qrX - MAIN.left - 6
  pdf.setDrawColor(220, 224, 228)
  pdf.setLineWidth(0.3)
  pdf.line(MAIN.left, qrY - 3, MAIN.right, qrY - 3)
  pdf.setTextColor(...INK)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(9.5)
  pdf.text(view.preview ? 'Código de verificação: gerado na emissão' : `Código de verificação: ${formatCertificateCode(view.code)}`, MAIN.left, qrY + 4)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(8)
  pdf.setTextColor(...MUTED)
  const lines = view.preview ? [
    'Prévia sem validade, gerada na Visão do aluno com resultados ainda não publicados. O certificado válido, com código e QR Code, é emitido depois da publicação.',
  ] : [
    `A autenticidade deste certificado pode ser conferida em ${validationDisplayUrl()}, informando o código acima, ou pela leitura do QR Code.`,
    `Emitido pelo AvaliaIF com base na versão ${view.issue.version} dos resultados publicados do ciclo.`,
  ]
  let y = qrY + 9
  for (const line of lines) {
    const wrapped = pdf.splitTextToSize(line, textWidth) as string[]
    pdf.text(wrapped, MAIN.left, y)
    y += wrapped.length * 3.6 + 0.8
  }
}

/** Marca d'água translúcida, para o texto continuar legível. */
const drawPreviewMark = (pdf: JsPDF, GState: typeof import('jspdf').GState) => {
  pdf.saveGraphicsState()
  pdf.setGState(new GState({ opacity: 0.18 }))
  pdf.setTextColor(...MUTED)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(80)
  pdf.text('PRÉVIA', (MAIN.left + MAIN.right) / 2, 126, { align: 'center', angle: 18 })
  pdf.restoreGraphicsState()
}

const drawRevoked = (pdf: JsPDF, reason: string | null) => {
  pdf.setTextColor(...REVOKED)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(54)
  pdf.text('REVOGADO', (MAIN.left + MAIN.right) / 2, 118, { align: 'center', angle: 18 })
  if (reason) {
    // Logo abaixo do título, onde não há texto nem carimbo (no meio da página ficam os carimbos).
    pdf.setFontSize(8.5)
    pdf.text(fitLines(pdf, `Motivo da revogação: ${reason}`, MAIN.right - MAIN.left, 2), (MAIN.left + MAIN.right) / 2, 46, { align: 'center' })
  }
}

interface CertificateAssets {
  /** Marca do IFSC em data URL; null só nos testes. */
  logo: string | null
  /** QR Code em data URL; null na prévia. */
  qr: string | null
  GState: typeof import('jspdf').GState
}

/** Escolhas do layout que dependem do tamanho dos textos. */
interface CertificateLayout {
  bodySize: number
  bodyTop: number
  lineHeight: number
  dateY: number
  signaturesY: number
  /** Caixas dos carimbos de assinatura (mm), para a conferência de sobreposição. */
  stamps: Array<{ x1: number; y1: number; x2: number; y2: number }>
}

const BODY_SIZES = [12.5, 12, 11.5, 11, 10.5, 10, 9.5, 9]
const DATE = { size: 11, line: 4.8 }

/** Folga entre a base da data e o topo dos carimbos. */
const STAMP_CLEARANCE = 4

/**
 * Layout que cabe na página: o primeiro que deixa as assinaturas acima do rodapé, reduzindo a fonte
 * do texto, depois aproximando data e assinaturas e, por fim, subindo o texto. Com textos curtos,
 * é sempre o layout padrão (12,5 pt, texto em 66 mm, assinaturas em 145 mm). Entre a data e a linha
 * das assinaturas sempre cabem os carimbos.
 */
const chooseLayout = (pdf: JsPDF, runs: TextRun[], dateLines: number, signaturesHeightMm: number, stampsHeightMm: number): Omit<CertificateLayout, 'stamps'> => {
  const width = MAIN.right - MAIN.left
  const dateHeight = (dateLines - 1) * DATE.line
  const stampGap = stampsHeightMm + STAMP_CLEARANCE
  const gaps = [{ date: 14, minDate: 118, signatures: Math.max(18, stampGap), minSignatures: 145 }, { date: 10, minDate: 0, signatures: Math.max(13, stampGap), minSignatures: 0 }]
  let last: Omit<CertificateLayout, 'stamps'> | null = null
  for (const bodyTop of [66, 54]) {
    for (const bodySize of BODY_SIZES) {
      const lineHeight = bodySize * 0.576
      pdf.setFontSize(bodySize)
      const { end } = drawRichParagraph(pdf, runs, MAIN.left, bodyTop, width, lineHeight, false)
      for (const gap of gaps) {
        const dateY = Math.max(end + gap.date, gap.minDate)
        const signaturesY = Math.max(dateY + dateHeight + gap.signatures, gap.minSignatures)
        last = { bodySize, bodyTop, lineHeight, dateY, signaturesY }
        if (signaturesY + signaturesHeightMm <= FOOTER_TOP - 2) return last
      }
    }
  }
  return last!
}

/** Desenha o certificado numa página A4 paisagem já criada. `onOverlay` marca o início das marcas d'água. */
const renderCertificate = (pdf: JsPDF, view: CertificateView, assets: CertificateAssets, onOverlay?: () => void) => {
  drawBand(pdf)
  drawLogo(pdf, assets.logo, view.issue.campus)
  // Medalha da posição na faixa, acima da marca.
  drawMedal(pdf, view.rank, BAND / 2, 48, 2.3)

  const center = (MAIN.left + MAIN.right) / 2
  pdf.setTextColor(...INK)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(32)
  // O jsPDF centra pela largura sem o espaçamento entre letras; o título é posicionado pela largura real.
  const title = 'CERTIFICADO'
  const titleSpacing = 1.5
  pdf.setCharSpace(titleSpacing)
  pdf.text(title, center - (pdf.getTextWidth(title) + titleSpacing * (title.length - 1)) / 2, 36)
  pdf.setCharSpace(0)
  pdf.setDrawColor(...IFSC_GREEN)
  pdf.setLineWidth(0.8)
  pdf.line(center - 22, 41, center + 22, 41)

  const runs = certificateText({ ...view, ...view.issue, campus: view.issue.campus })
  const city = campusLabel(view.issue.campus).replace(/^Câmpus\s+/, '') || 'Santa Catarina'
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(DATE.size)
  const dateLines = fitLines(pdf, `${city}, ${longDate(view.issue.createdAt)}.`, MAIN.right - MAIN.left, 2)
  const columns = signatureColumns(pdf, view)
  const chosen = chooseLayout(pdf, runs, dateLines.length, signaturesHeight(columns), stampsHeight(columns))
  const layout: CertificateLayout = {
    ...chosen,
    stamps: columns.map(({ cx, stamp }) => {
      const y2 = chosen.signaturesY - STAMP.gap
      return { x1: cx - stamp.width / 2, x2: cx + stamp.width / 2, y1: y2 - STAMP.height * stamp.k, y2 }
    }),
  }

  pdf.setTextColor(...INK)
  pdf.setFontSize(layout.bodySize)
  drawRichParagraph(pdf, runs, MAIN.left, layout.bodyTop, MAIN.right - MAIN.left, layout.lineHeight)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(DATE.size)
  pdf.setLineHeightFactor(DATE.line / (DATE.size * PT))
  pdf.text(dateLines, MAIN.right, layout.dateY, { align: 'right' })
  pdf.setLineHeightFactor(1.15)

  drawSignatures(pdf, columns, layout.signaturesY)
  drawFooter(pdf, view, assets.qr)
  onOverlay?.()
  if (view.preview) drawPreviewMark(pdf, assets.GState)
  else if (!view.valid) drawRevoked(pdf, view.revokedReason)
  return layout
}

/** Monta o PDF. Um certificado revogado sai com a marca "REVOGADO" (a validação mostra o mesmo). */
const buildCertificatePdf = async (view: CertificateView): Promise<JsPDF> => {
  const [{ jsPDF, GState }, qrcode, logo] = await Promise.all([import('jspdf'), import('qrcode'), dataUrlOf(logoUrl)])
  const qr = view.preview ? null : await qrcode.toDataURL(validationUrl(view.code), { margin: 0, width: 360, errorCorrectionLevel: 'M', color: { dark: '#212529', light: '#ffffff' } })
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
  pdf.setProperties({
    title: `Certificado — ${rankLabel(view.rank)} — ${view.holderName}`,
    subject: `${view.issue.cycleTitle} · ${view.preview ? 'prévia sem validade' : `código ${formatCertificateCode(view.code)}`}`,
    creator: 'AvaliaIF',
  })
  renderCertificate(pdf, view, { logo, qr, GState })
  return pdf
}

const fileSlug = (value: string) =>
  value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)

const downloadCertificatePdf = async (view: CertificateView) => {
  const pdf = await buildCertificatePdf(view)
  pdf.save(`${view.preview ? 'previa-' : ''}certificado-${view.rank}o-lugar-${fileSlug(view.holderName)}.pdf`)
}

export { buildCertificatePdf, downloadCertificatePdf, renderCertificate, BAND, FOOTER_TOP, MAIN, PAGE, QR }
export type { CertificateLayout }
