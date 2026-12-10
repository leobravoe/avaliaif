import { signerLogin, stampDateTime } from '@avaliaif/shared'
import { SEAL, STAMP_GEOMETRY, SYMBOL_ROWS } from '../../certificates/stampGeometry.ts'

/** Cores do carimbo no PDF (verde e vermelho do símbolo do IFSC). */
const GREEN = '#359830'
const RED = '#c8191e'
const INK = '#212529'

const LOBES = Array.from({ length: 14 }, (_, index) => (index / 14) * Math.PI * 2)
const G = STAMP_GEOMETRY
const ICON_WIDTH = G.seal.cx + G.seal.outer
/** Elementos do símbolo nas proporções da marca, por fileira e coluna. */
const SYMBOL = SYMBOL_ROWS.flatMap((count, row) => Array.from({ length: count }, (_, col) => ({ row, col })))

/** Ícone do carimbo (quadro com o símbolo e o selo), com a mesma geometria do PDF, em mm. */
const StampIcon = () => {
  const { symbol, seal } = G
  const k = seal.scale
  return (
    <svg viewBox={`-0.2 -0.2 ${ICON_WIDTH + 0.4} ${G.height + 0.4}`} className="h-16 w-auto shrink-0" aria-hidden focusable="false">
      <rect x="0" y="0" width={G.frame.width} height={G.frame.height} fill="#fff" stroke={INK} strokeWidth="0.3" />
      {SYMBOL.map(({ row, col }) => {
        const x = symbol.x + col * symbol.pitch
        const y = symbol.y + row * symbol.pitch
        return row === 0 && col === 0
          ? <circle key="c" cx={x + symbol.cell / 2} cy={y + symbol.cell / 2} r={symbol.circleRadius} fill={RED} />
          : <rect key={`${row}-${col}`} x={x} y={y} width={symbol.cell} height={symbol.cell} fill={GREEN} />
      })}
      <text x={G.ifsc.x} y={G.ifsc.baseline} fontSize={(G.ifsc.size * 25.4) / 72} fontWeight="700" fontFamily="Helvetica, Arial, sans-serif" fill={INK}>IFSC</text>
      <g stroke={INK} strokeWidth={0.18 * k} fill="#fff">
        {[-1, 1].map((side) => {
          const point = (dx: number, dy: number) => `${seal.cx + side * dx * k},${seal.cy + dy * k}`
          return <polygon key={side} points={[point(0.2, 1.4), point(1.7, 1.1), point(2.7, SEAL.ribbonTip), point(1.85, SEAL.ribbonTip - 0.75), point(1, SEAL.ribbonTip)].join(' ')} />
        })}
        {LOBES.map((angle) => <circle key={angle} cx={seal.cx + Math.cos(angle) * SEAL.lobeOrbit * k} cy={seal.cy + Math.sin(angle) * SEAL.lobeOrbit * k} r={SEAL.lobeRadius * k} />)}
        <circle cx={seal.cx} cy={seal.cy} r={2.5 * k} stroke="none" />
        <circle cx={seal.cx} cy={seal.cy} r={1.95 * k} strokeWidth={0.22 * k} />
        <circle cx={seal.cx} cy={seal.cy} r={1.45 * k} fill={GREEN} />
      </g>
    </svg>
  )
}

interface SignatureStampProps {
  signature: { name: string; role: string; email: string; signedAt: Date }
  /** Endereço da validação mostrado na última linha, sem o protocolo. */
  validationAddress: string
}

/** Assinatura como aparece no PDF: carimbo, linha verde, nome e cargo. */
const SignatureStamp = ({ signature, validationAddress }: SignatureStampProps) => (
  <div className="flex w-72 max-w-full flex-col items-center">
    <div className="flex items-end gap-2 pb-1">
      <StampIcon />
      <p className="text-[0.7rem] leading-tight font-normal text-slate-800">
        <span className="mb-1 block">Documento assinado eletronicamente</span>
        <span className="block break-all">{signerLogin(signature.email) || signature.name}</span>
        <span className="block">Data: {stampDateTime(signature.signedAt)}</span>
        <span className="block">Verifique as assinaturas em</span>
        <span className="block break-all">{validationAddress}</span>
      </p>
    </div>
    <div className="w-full border-t-2 border-brand-600 pt-1 text-center">
      <p className="font-semibold">{signature.name}</p>
      <p className="text-sm font-normal text-slate-700">{signature.role}</p>
      <p className="text-xs font-normal text-slate-600">{signature.email}</p>
    </div>
  </div>
)

export { SignatureStamp }
