import { describe, expect, it } from 'vitest'
import { STAMP_GEOMETRY, stampGeometry } from '../../frontend/src/certificates/stampGeometry.ts'

describe('geometria do carimbo de assinatura', () => {
  it('mantém as proporções do símbolo do IFSC (quadrado 47, espaço 9, círculo 51)', () => {
    for (const cell of [1.45, 2.3, 3]) {
      const { symbol } = stampGeometry(cell)
      expect(symbol.gap / symbol.cell).toBeCloseTo(9 / 47, 6)
      expect((symbol.circleRadius * 2) / symbol.cell).toBeCloseTo(51 / 47, 6)
      expect(symbol.width).toBeCloseTo(3 * cell + 2 * symbol.gap, 6)
      expect(symbol.height).toBeCloseTo(4 * cell + 3 * symbol.gap, 6)
    }
  })

  it('o espaço entre os quadrados passa de 1,6 px na tela a 100% (96 dpi)', () => {
    expect((STAMP_GEOMETRY.symbol.gap / 25.4) * 96).toBeGreaterThan(1.6)
  })

  it('símbolo e sigla ficam dentro do quadro, e o selo não encosta neles', () => {
    const { symbol, ifsc, frame, seal } = STAMP_GEOMETRY
    expect(symbol.x + symbol.width).toBeLessThan(frame.width)
    expect(ifsc.baseline).toBeLessThan(frame.height)
    // O selo não alcança o canto do quadrado mais próximo (3ª coluna da 3ª fileira) e fica à direita da sigla.
    const corner = symbol.y + 2 * symbol.pitch + symbol.cell
    const cornerX = symbol.x + 2 * symbol.pitch + symbol.cell
    expect(Math.hypot(seal.cx - cornerX, seal.cy - corner)).toBeGreaterThan(seal.outer + 0.3)
    expect(seal.cx - seal.outer).toBeGreaterThan(symbol.x + 0.82 * symbol.width)
    expect(STAMP_GEOMETRY.textX).toBeGreaterThan(seal.cx + seal.outer)
  })
})
