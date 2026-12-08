/**
 * PDF do certificado de colocação, gerado no navegador com o jsPDF. O layout segue os certificados
 * do IFSC (A4 paisagem, faixa verde com a marca à esquerda, texto corrido, local e data, assinaturas)
 * e o Manual da Marca IFSC: marca oficial em versão negativa sobre o verde institucional, símbolo
 * acima de 10 mm. O PDF apresenta os dados do registro; quem confere a autenticidade é a validação.
 */
import type { jsPDF as JsPDF } from 'jspdf'
import { campusLabel, certificateText, formatCertificateCode, longDate, rankLabel, shortDateTime, type TextRun } from '@avaliaif/shared'
import logoUrl from '../assets/certificado/ifsc-vertical-branco.png'
import { type CertificateView, validationDisplayUrl, validationUrl } from './view.ts'

type Rgb = [number, number, number]

/** Verde e vermelho da marca IFSC (amostrados do arquivo oficial da marca). */
const IFSC_GREEN: Rgb = [53, 152, 48]
const GREEN_DARK: Rgb = [38, 118, 35]
const INK: Rgb = [33, 37, 41]
const MUTED: Rgb = [100, 108, 116]
const REVOKED: Rgb = [201, 12, 15]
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

const drawLogo = (pdf: JsPDF, logo: string, campus: string) => {
  // Marca vertical oficial (1200 × 1273 px); com 34 mm de largura, o símbolo fica com cerca de 11 mm.
  const width = 34
  const height = width * (1273 / 1200)
  const x = (BAND - width) / 2
  const y = 136
  pdf.addImage(logo, 'PNG', x, y, width, height, 'logo-ifsc', 'FAST')
  const label = campusLabel(campus)
  if (label) {
    pdf.setTextColor(255, 255, 255)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(10)
    pdf.text(pdf.splitTextToSize(label, BAND - 12) as string[], BAND / 2, y + height + 5, { align: 'center' })
  }
}

interface Piece {
  text: string
  bold: boolean
  /** Precedido de espaço no texto original. */
  space: boolean
}

/** Parágrafo justificado com trechos em negrito (o jsPDF só justifica texto de uma fonte). */
const drawRichParagraph = (pdf: JsPDF, runs: TextRun[], x: number, y: number, width: number, lineHeight: number): number => {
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
  lines.forEach((line, index) => {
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
  return y + (lines.length - 1) * lineHeight
}

/** Polígono fechado a partir de pontos absolutos. */
const polygon = (pdf: JsPDF, points: Array<[number, number]>) => {
  const [first, ...rest] = points
  let [px, py] = first!
  const deltas = rest.map(([x, y]) => {
    const delta: [number, number] = [x - px, y - py]
    px = x
    py = y
    return delta
  })
  pdf.lines(deltas, first![0], first![1], [1, 1], 'F', true)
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

const drawSignatures = (pdf: JsPDF, signatures: CertificateView['issue']['signatures'], y: number, preview = false) => {
  const width = MAIN.right - MAIN.left
  const columns = Math.max(1, signatures.length)
  const column = width / columns
  signatures.forEach((signature, index) => {
    const cx = MAIN.left + column * index + column / 2
    pdf.setDrawColor(...IFSC_GREEN)
    pdf.setLineWidth(0.4)
    pdf.line(cx - Math.min(28, column / 2 - 4), y, cx + Math.min(28, column / 2 - 4), y)
    pdf.setTextColor(...INK)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(10)
    pdf.text(pdf.splitTextToSize(signature.name, column - 6) as string[], cx, y + 5, { align: 'center' })
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(9)
    pdf.text(pdf.splitTextToSize(signature.role, column - 6) as string[], cx, y + 9.5, { align: 'center' })
    pdf.setTextColor(...MUTED)
    pdf.setFontSize(7.5)
    pdf.text(preview ? 'Assinatura eletrônica feita na emissão' : `Assinado eletronicamente em ${shortDateTime(signature.signedAt)}`, cx, y + 14, { align: 'center', maxWidth: column - 4 })
  })
}

const drawFooter = (pdf: JsPDF, view: CertificateView, qr: string | null) => {
  const qrSize = 22
  const qrX = MAIN.right - qrSize
  const qrY = PAGE.height - qrSize - 9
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
    pdf.setFontSize(9)
    pdf.text(`Motivo: ${reason}`.slice(0, 160), (MAIN.left + MAIN.right) / 2, 132, { align: 'center' })
  }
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
  drawBand(pdf)
  drawLogo(pdf, logo, view.issue.campus)
  // Medalha da posição na faixa, acima da marca.
  drawMedal(pdf, view.rank, BAND / 2, 48, 2.3)

  const center = (MAIN.left + MAIN.right) / 2
  pdf.setTextColor(...INK)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(32)
  pdf.setCharSpace(1.5)
  pdf.text('CERTIFICADO', center, 36, { align: 'center' })
  pdf.setCharSpace(0)
  pdf.setDrawColor(...IFSC_GREEN)
  pdf.setLineWidth(0.8)
  pdf.line(center - 22, 41, center + 22, 41)

  pdf.setTextColor(...INK)
  pdf.setFontSize(12.5)
  const bodyEnd = drawRichParagraph(pdf, certificateText({ ...view, ...view.issue, campus: view.issue.campus }), MAIN.left, 66, MAIN.right - MAIN.left, 7.2)

  const city = campusLabel(view.issue.campus).replace(/^Câmpus\s+/, '') || 'Santa Catarina'
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(11)
  pdf.text(`${city}, ${longDate(view.issue.createdAt)}.`, MAIN.right, Math.max(bodyEnd + 14, 118), { align: 'right' })

  drawSignatures(pdf, view.issue.signatures, Math.max(bodyEnd + 32, 145), view.preview)
  drawFooter(pdf, view, qr)
  if (view.preview) drawPreviewMark(pdf, GState)
  else if (!view.valid) drawRevoked(pdf, view.revokedReason)
  return pdf
}

const fileSlug = (value: string) =>
  value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)

const downloadCertificatePdf = async (view: CertificateView) => {
  const pdf = await buildCertificatePdf(view)
  pdf.save(`${view.preview ? 'previa-' : ''}certificado-${view.rank}o-lugar-${fileSlug(view.holderName)}.pdf`)
}

export { buildCertificatePdf, downloadCertificatePdf }
