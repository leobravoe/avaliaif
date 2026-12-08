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
const GREEN_LIGHT: Rgb = [92, 178, 84]
const INK: Rgb = [33, 37, 41]
const MUTED: Rgb = [100, 108, 116]
const REVOKED: Rgb = [201, 12, 15]
/** Ouro, prata e bronze para os três primeiros; verde para as demais posições. */
const MEDAL: Record<number, Rgb> = { 1: [196, 154, 34], 2: [140, 150, 160], 3: [170, 104, 58] }

const PAGE = { width: 297, height: 210 }
const BAND = 78
const MAIN = { left: 94, right: 280 }

const dataUrlOf = async (url: string): Promise<string> => {
  const blob = await (await fetch(url)).blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('Falha ao ler a marca do IFSC.'))
    reader.readAsDataURL(blob)
  })
}

/** Gerador determinístico (o mesmo código desenha sempre a mesma faixa). */
const seeded = (seed: string) => {
  let state = [...seed].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7)
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

/** Faixa lateral: o verde da marca com quadrados que lembram o símbolo do IF, mais densos no alto. */
const drawBand = (pdf: JsPDF, code: string) => {
  pdf.setFillColor(...IFSC_GREEN)
  pdf.rect(0, 0, BAND, PAGE.height, 'F')
  const random = seeded(code)
  const size = 9
  const gap = 2.2
  for (let row = 0; row * (size + gap) < 128; row++) {
    for (let col = 0; col * (size + gap) < BAND; col++) {
      const chance = 0.62 - row * 0.05
      const roll = random()
      if (roll > chance) continue
      pdf.setFillColor(...(random() < 0.55 ? GREEN_LIGHT : GREEN_DARK))
      pdf.roundedRect(3 + col * (size + gap), 4 + row * (size + gap), size, size, 1.1, 1.1, 'F')
    }
  }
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

const drawMedal = (pdf: JsPDF, rank: number, cx: number, cy: number) => {
  const color = MEDAL[rank] ?? IFSC_GREEN
  // Fitas.
  pdf.setFillColor(...GREEN_DARK)
  pdf.triangle(cx - 6, cy + 4, cx - 1, cy + 4, cx - 7.5, cy + 15, 'F')
  pdf.triangle(cx + 1, cy + 4, cx + 6, cy + 4, cx + 7.5, cy + 15, 'F')
  pdf.setFillColor(...color)
  pdf.circle(cx, cy, 8.5, 'F')
  pdf.setDrawColor(255, 255, 255)
  pdf.setLineWidth(0.6)
  pdf.circle(cx, cy, 6.8, 'S')
  pdf.setTextColor(255, 255, 255)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(rank >= 10 ? 12 : 15)
  pdf.text(`${rank}º`, cx, cy + 2, { align: 'center' })
}

const drawSignatures = (pdf: JsPDF, signatures: CertificateView['issue']['signatures'], y: number) => {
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
    pdf.text(`Assinado eletronicamente em ${shortDateTime(signature.signedAt)}`, cx, y + 14, { align: 'center', maxWidth: column - 4 })
  })
}

const drawFooter = (pdf: JsPDF, view: CertificateView, qr: string) => {
  const qrSize = 22
  const qrX = MAIN.right - qrSize
  const qrY = PAGE.height - qrSize - 9
  pdf.addImage(qr, 'PNG', qrX, qrY, qrSize, qrSize, undefined, 'FAST')
  const textWidth = qrX - MAIN.left - 6
  pdf.setDrawColor(220, 224, 228)
  pdf.setLineWidth(0.3)
  pdf.line(MAIN.left, qrY - 3, MAIN.right, qrY - 3)
  pdf.setTextColor(...INK)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(9.5)
  pdf.text(`Código de verificação: ${formatCertificateCode(view.code)}`, MAIN.left, qrY + 4)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(8)
  pdf.setTextColor(...MUTED)
  const lines = [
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
  const [{ jsPDF }, qrcode, logo] = await Promise.all([import('jspdf'), import('qrcode'), dataUrlOf(logoUrl)])
  const qr = await qrcode.toDataURL(validationUrl(view.code), { margin: 0, width: 360, errorCorrectionLevel: 'M', color: { dark: '#212529', light: '#ffffff' } })
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true })
  pdf.setProperties({
    title: `Certificado — ${rankLabel(view.rank)} — ${view.holderName}`,
    subject: `${view.issue.cycleTitle} · código ${formatCertificateCode(view.code)}`,
    creator: 'AvaliaIF',
  })
  drawBand(pdf, view.code)
  drawLogo(pdf, logo, view.issue.campus)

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
  drawMedal(pdf, view.rank, center, 55)

  pdf.setTextColor(...INK)
  pdf.setFontSize(12.5)
  const bodyEnd = drawRichParagraph(pdf, certificateText({ ...view, ...view.issue, campus: view.issue.campus }), MAIN.left, 82, MAIN.right - MAIN.left, 7.2)

  const city = campusLabel(view.issue.campus).replace(/^Câmpus\s+/, '') || 'Santa Catarina'
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(11)
  pdf.text(`${city}, ${longDate(view.issue.createdAt)}.`, MAIN.right, Math.max(bodyEnd + 13, 128), { align: 'right' })

  drawSignatures(pdf, view.issue.signatures, Math.max(bodyEnd + 30, 150))
  drawFooter(pdf, view, qr)
  if (!view.valid) drawRevoked(pdf, view.revokedReason)
  return pdf
}

const fileSlug = (value: string) =>
  value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)

const downloadCertificatePdf = async (view: CertificateView) => {
  const pdf = await buildCertificatePdf(view)
  pdf.save(`certificado-${view.rank}o-lugar-${fileSlug(view.holderName)}.pdf`)
}

export { buildCertificatePdf, downloadCertificatePdf }
