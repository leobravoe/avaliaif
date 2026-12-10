import { describe, expect, it, vi } from 'vitest'
import { GState, jsPDF } from 'jspdf'
import { BAND, MAIN, PAGE, QR, renderCertificate } from '../../frontend/src/certificates/pdf.ts'
import type { CertificateView } from '../../frontend/src/certificates/view.ts'

/** Caixa ocupada por um elemento da página, em mm. */
interface Box {
  kind: 'text' | 'line' | 'image' | 'stamp'
  label: string
  x1: number
  y1: number
  x2: number
  y2: number
}

// O rodapé imprime o endereço de validação do site publicado.
vi.stubGlobal('window', { location: { origin: 'https://leobravoe.github.io' } })

const PT = 25.4 / 72
const EPSILON = 0.05
/** PNG 1 × 1 no lugar da marca e do QR Code. */
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

/** Desenha o certificado registrando as caixas de textos, linhas e imagens até as marcas d'água. */
const render = (view: CertificateView) => {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const boxes: Box[] = []
  let recording = true
  const text = pdf.text.bind(pdf)
  const line = pdf.line.bind(pdf)
  const addImage = pdf.addImage.bind(pdf) as (...args: unknown[]) => jsPDF
  pdf.text = ((value: string | string[], x: number, y: number, options?: Parameters<jsPDF['text']>[3]) => {
    if (recording && !options?.angle) {
      const size = pdf.getFontSize() * PT
      const lines = Array.isArray(value) ? value : [value]
      const step = size * pdf.getLineHeightFactor()
      const charSpace = (pdf as unknown as { getCharSpace(): number }).getCharSpace()
      lines.forEach((content, index) => {
        if (!content.trim()) return
        // Como no jsPDF: o alinhamento usa a largura sem o espaçamento entre letras.
        const base = pdf.getTextWidth(content)
        const width = base + charSpace * Math.max(0, content.length - 1)
        const left = options?.align === 'center' ? x - base / 2 : options?.align === 'right' ? x - base : x
        const baseline = y + index * step
        boxes.push({ kind: 'text', label: content, x1: left, x2: left + width, y1: baseline - 0.8 * size, y2: baseline + 0.21 * size })
      })
    }
    return text(value, x, y, options)
  }) as typeof pdf.text
  pdf.line = ((x1: number, y1: number, x2: number, y2: number) => {
    const half = pdf.getLineWidth() / 2
    if (recording) boxes.push({ kind: 'line', label: `linha ${y1.toFixed(1)}`, x1: Math.min(x1, x2), x2: Math.max(x1, x2), y1: Math.min(y1, y2) - half, y2: Math.max(y1, y2) + half })
    return line(x1, y1, x2, y2)
  }) as typeof pdf.line
  pdf.addImage = ((...args: unknown[]) => {
    const [, , x, y, w, h, alias] = args as [unknown, unknown, number, number, number, number, string | undefined]
    if (recording) boxes.push({ kind: 'image', label: alias ?? 'imagem', x1: x, y1: y, x2: x + w, y2: y + h })
    return addImage(...args)
  }) as typeof pdf.addImage
  const layout = renderCertificate(pdf, view, { logo: PIXEL, qr: view.preview ? null : PIXEL, GState }, () => { recording = false })
  layout.stamps.forEach((stamp, index) => boxes.push({ kind: 'stamp', label: `carimbo ${index + 1}`, ...stamp }))
  return { boxes, layout, output: pdf.output('arraybuffer') }
}

const overlaps = (a: Box, b: Box) =>
  a.x1 < b.x2 - EPSILON && b.x1 < a.x2 - EPSILON && a.y1 < b.y2 - EPSILON && b.y1 < a.y2 - EPSILON

const inBand = (box: Box) => box.x2 <= BAND

const contains = (outer: Box, inner: Box) =>
  inner.x1 >= outer.x1 - EPSILON && inner.x2 <= outer.x2 + EPSILON && inner.y1 >= outer.y1 - EPSILON && inner.y2 <= outer.y2 + EPSILON

/** Confere que nada se sobrepõe e que tudo fica na sua área. Devolve os problemas encontrados. */
const problems = (boxes: Box[]) => {
  const found: string[] = []
  const describe = (box: Box) => `${box.kind} "${box.label.slice(0, 40)}" [${box.x1.toFixed(1)}, ${box.y1.toFixed(1)}, ${box.x2.toFixed(1)}, ${box.y2.toFixed(1)}]`
  const texts = boxes.filter((box) => box.kind === 'text')
  for (const box of boxes.filter((item) => item.kind === 'stamp')) {
    if (box.x1 < MAIN.left - EPSILON || box.x2 > MAIN.right + EPSILON) found.push(`carimbo fora da área branca: ${describe(box)}`)
  }
  for (const box of texts) {
    if (inBand(box)) {
      if (box.x1 < 0 || box.y1 < 0 || box.y2 > PAGE.height) found.push(`fora da faixa: ${describe(box)}`)
    } else if (box.x1 < MAIN.left - EPSILON || box.x2 > MAIN.right + EPSILON || box.y1 < 0 || box.y2 > PAGE.height) {
      found.push(`fora da área branca: ${describe(box)}`)
    }
  }
  // Textos da faixa (medalha e câmpus) só são comparados com a marca e entre si fora da medalha,
  // que desenha o número duas vezes (relevo).
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!
      const b = boxes[j]!
      // Carimbos não podem encostar uns nos outros; textos dentro do próprio carimbo são dele.
      if (a.kind === 'stamp' && b.kind === 'stamp') {
        if (overlaps(a, b)) found.push(`${describe(a)} × ${describe(b)}`)
        continue
      }
      if (a.kind !== 'text' && b.kind !== 'text') continue
      if ((a.kind === 'stamp' && contains(a, b)) || (b.kind === 'stamp' && contains(b, a))) continue
      if (inBand(a) && inBand(b) && a.kind === 'text' && b.kind === 'text') continue
      if (overlaps(a, b)) found.push(`${describe(a)} × ${describe(b)}`)
    }
  }
  return found
}

const NOW = new Date(2026, 11, 8, 14, 30)
const long = (base: string, length: number) => {
  let text = ''
  while (text.length < length) text += `${base} `
  return text.slice(0, length).trim()
}

const signature = (index: number, name = `Servidora ${index + 1} da Silva`, role = 'Professora EBTT') =>
  ({ name, role, email: `servidor${index}@ifsc.edu.br`, signedAt: NOW })

const view = (overrides: Partial<CertificateView> = {}, issue: Partial<CertificateView['issue']> = {}): CertificateView => ({
  code: 'ABCD2345EFGH',
  holderName: 'Estudante de Exemplo',
  rank: 1,
  projectTitle: 'Sistema de gestão de horta',
  teamName: 'Equipe Verde',
  category: '',
  valid: true,
  revokedReason: null,
  ...overrides,
  issue: {
    version: 1,
    cycleTitle: 'Apresentação final',
    className: 'Programação Web',
    subject: 'Programação Web',
    course: 'Técnico em Informática',
    campus: 'florianopolis',
    year: 2026,
    semester: '2',
    startAt: new Date(2026, 10, 3),
    endAt: new Date(2026, 11, 1),
    scope: 'overall',
    createdAt: NOW,
    signatures: [signature(0)],
    ...issue,
  },
})

const longest = {
  holderName: long('Maria Aparecida dos Santos Oliveira Albuquerque', 200),
  projectTitle: long('Plataforma colaborativa para monitoramento ambiental', 200),
  teamName: long('Equipe Desenvolvedores Unidos', 120),
  category: long('Categoria Ensino Médio Integrado', 60),
}
const longestIssue = {
  cycleTitle: long('Feira de Ciência e Tecnologia do Câmpus', 200),
  className: long('Turma de Informática Integrado', 120),
  subject: long('Desenvolvimento de Sistemas Web', 120),
  course: long('Técnico em Informática Integrado ao Ensino Médio', 120),
  semester: long('Semestre', 20),
}
const longSignature = (index: number) =>
  signature(index, long('Ana Beatriz Cavalcanti de Albuquerque Figueiredo', 200), long('Professora do Ensino Básico, Técnico e Tecnológico', 120))

const cases: Array<[string, CertificateView]> = [
  ['curto, 1 assinatura', view()],
  ['curto, 2 assinaturas', view({}, { signatures: [signature(0), signature(1)] })],
  ['curto, 3 assinaturas', view({}, { signatures: [signature(0), signature(1), signature(2)] })],
  ['nome e cargo no limite, 1 assinatura', view({}, { signatures: [longSignature(0)] })],
  ['nome e cargo no limite, 3 assinaturas', view({}, { signatures: [longSignature(0), longSignature(1), longSignature(2)] })],
  ['textos no limite, 1 assinatura', view(longest, longestIssue)],
  ['textos no limite, 2 assinaturas', view(longest, { ...longestIssue, signatures: [longSignature(0), longSignature(1)] })],
  ['textos no limite, 3 assinaturas', view(longest, { ...longestIssue, signatures: [longSignature(0), longSignature(1), longSignature(2)] })],
  ['10º lugar por categoria', view({ rank: 10, category: 'Ensino médio' }, { scope: 'category', signatures: [signature(0), signature(1)] })],
  ['10º lugar, tudo no limite', view({ ...longest, rank: 10 }, { ...longestIssue, scope: 'category', signatures: [longSignature(0), longSignature(1), longSignature(2)] })],
  ['revogado', view({ valid: false, revokedReason: long('Erro na lista de integrantes da equipe', 500) }, { signatures: [signature(0), signature(1)] })],
  ['prévia', view({ preview: true, code: 'PREVIA-x' }, { signatures: [signature(0)] })],
  ['prévia, tudo no limite', view({ ...longest, preview: true, code: 'PREVIA-x' }, { ...longestIssue, signatures: [longSignature(0), longSignature(1), longSignature(2)] })],
  ['nome sem espaços', view({ holderName: 'A'.repeat(200) }, { signatures: [signature(0, 'B'.repeat(200), 'C'.repeat(120))] })],
]

describe('layout do PDF do certificado', () => {
  it.each(cases)('%s: nada se sobrepõe e tudo fica na página', (_, certificate) => {
    const { boxes, output } = render(certificate)
    expect(output.byteLength).toBeGreaterThan(1000)
    expect(problems(boxes)).toEqual([])
  })

  it('cada assinatura aparece, acima do rodapé', () => {
    for (const count of [1, 2, 3]) {
      const signatures = Array.from({ length: count }, (_, index) => longSignature(index))
      const { boxes } = render(view(longest, { ...longestIssue, signatures }))
      const lines = boxes.filter((box) => box.kind === 'line' && box.x1 >= MAIN.left && box.y1 > 100 && box.y2 < QR.y - 4)
      expect(lines).toHaveLength(count)
      const lowest = Math.max(...boxes.filter((box) => box.kind === 'text' && !inBand(box) && box.y1 < QR.y - 3).map((box) => box.y2))
      expect(lowest).toBeLessThanOrEqual(QR.y - 3)
      expect(boxes.filter((box) => box.label.endsWith('…')).length).toBeGreaterThan(0)
    }
  })

  it('a conferência acusa sobreposição e texto fora da área', () => {
    const { boxes } = render(view())
    expect(boxes.filter((box) => box.kind === 'text').length).toBeGreaterThan(20)
    const footer = boxes.find((box) => box.label.startsWith('Código de verificação'))!
    expect(problems([...boxes, { ...footer, label: 'cópia', x1: footer.x1 + 1, x2: footer.x2 + 1 }])).not.toEqual([])
    expect(problems([{ kind: 'text', label: 'largo', x1: MAIN.left, x2: MAIN.right + 2, y1: 100, y2: 104 }])).not.toEqual([])
  })

  it('cada assinatura tem um carimbo logo acima da própria linha, abaixo da data', () => {
    for (const [, certificate] of cases) {
      const { boxes, layout } = render(certificate)
      const stamps = boxes.filter((box) => box.kind === 'stamp')
      expect(stamps).toHaveLength(certificate.issue.signatures.length)
      const date = boxes.find((box) => box.kind === 'text' && /de \d{4}\.$/.test(box.label) && box.x2 > MAIN.right - 1)!
      for (const stamp of stamps) {
        expect(stamp.y2).toBeLessThan(layout.signaturesY)
        expect(stamp.y2).toBeGreaterThan(layout.signaturesY - 2)
        expect(stamp.y1).toBeGreaterThan(date.y2)
        expect(stamp.y2 - stamp.y1).toBeGreaterThan(12)
      }
    }
  })

  it('o carimbo traz o login, a data com fuso e o endereço inteiro, com link para a validação', () => {
    const { boxes, output } = render(view({}, { signatures: [signature(0), signature(1), signature(2)] }))
    const labels = boxes.filter((box) => box.kind === 'text').map((box) => box.label)
    expect(labels.filter((label) => label === 'Documento assinado eletronicamente')).toHaveLength(3)
    expect(labels).toContain('servidor0')
    // NOW é hora local da máquina; o horário exato é conferido em certificates.test.ts.
    expect(labels.filter((label) => /^Data: \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}-0300$/.test(label))).toHaveLength(3)
    expect(labels.filter((label) => label === 'leobravoe.github.io/validar')).toHaveLength(3)
    expect(labels.some((label) => /^Assinado eletronicamente em/.test(label))).toBe(false)
    const pdf = new TextDecoder('latin1').decode(output)
    expect(pdf.match(/\/URI \(https:\/\/leobravoe\.github\.io\/validar\?codigo=ABCD2345EFGH\)/g)).toHaveLength(3)
  })

  it('na prévia, o carimbo não tem data, login nem link', () => {
    const { boxes, output } = render(view({ preview: true, code: 'PREVIA-x' }))
    const labels = boxes.filter((box) => box.kind === 'text').map((box) => box.label)
    expect(labels).toContain('Prévia sem validade')
    expect(labels.some((label) => label.startsWith('Data:') || label === 'servidor0' || label.includes('github.io/validar'))).toBe(false)
    expect(new TextDecoder('latin1').decode(output)).not.toContain('/URI')
  })

  it('a conferência acusa texto sobre o carimbo', () => {
    const { boxes } = render(view())
    const stamp = boxes.find((box) => box.kind === 'stamp')!
    expect(problems([...boxes, { kind: 'text', label: 'invasor', x1: stamp.x1 - 3, x2: stamp.x1 + 3, y1: stamp.y1 + 1, y2: stamp.y1 + 3 }])).not.toEqual([])
  })

  it('o título fica centrado na área branca, entre a faixa e a faixa fina da direita', () => {
    const { boxes } = render(view())
    const title = boxes.find((box) => box.label === 'CERTIFICADO')!
    // A última letra não leva espaçamento depois dela.
    expect((title.x1 + title.x2) / 2).toBeCloseTo((BAND + PAGE.width - 7) / 2, 1)
  })

  it('textos curtos usam o layout padrão', () => {
    const { layout } = render(view({}, { signatures: [signature(0), signature(1), signature(2)] }))
    expect(layout).toMatchObject({ bodySize: 12.5, bodyTop: 66, signaturesY: 145 })
  })

  it('textos no limite reduzem a fonte, sem passar de 9 pt', () => {
    const { layout } = render(view(longest, { ...longestIssue, signatures: [longSignature(0), longSignature(1), longSignature(2)] }))
    expect(layout.bodySize).toBeLessThan(12.5)
    expect(layout.bodySize).toBeGreaterThanOrEqual(9)
  })
})
