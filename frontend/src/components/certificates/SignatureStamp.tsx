import { signerLogin, stampDateTime } from '@avaliaif/shared'

/** Cores do carimbo no PDF (verde e vermelho do símbolo do IFSC). */
const GREEN = '#359830'
const RED = '#c8191e'
const INK = '#212529'

/** Fileiras do símbolo do IFSC: círculo vermelho e quadrados verdes em 3, 2, 3 e 2. */
const SYMBOL = [3, 2, 3, 2].flatMap((count, row) => Array.from({ length: count }, (_, col) => ({ row, col })))
const LOBES = Array.from({ length: 14 }, (_, index) => (index / 14) * Math.PI * 2)
const SEAL = { cx: 9.9, cy: 9.5 }

/** Ícone do carimbo (quadro com o símbolo e o selo), com as medidas do PDF em mm. */
const StampIcon = () => (
  <svg viewBox="-0.2 -0.2 13.2 15.2" className="h-14 w-auto shrink-0" aria-hidden focusable="false">
    <rect x="0" y="0" width="10.3" height="12" fill="#fff" stroke={INK} strokeWidth="0.3" />
    {SYMBOL.map(({ row, col }) => {
      const x = 1.15 + col * 1.77
      const y = 0.75 + row * 1.77
      return row === 0 && col === 0
        ? <circle key="c" cx={x + 0.725} cy={y + 0.725} r="0.725" fill={RED} />
        : <rect key={`${row}-${col}`} x={x} y={y} width="1.45" height="1.45" fill={GREEN} />
    })}
    <text x="1.05" y="10.4" fontSize="2" fontWeight="700" fontFamily="Helvetica, Arial, sans-serif" fill={INK}>IFSC</text>
    <g stroke={INK} strokeWidth="0.18" fill="#fff">
      {[-1, 1].map((side) => {
        const point = (dx: number, dy: number) => `${SEAL.cx + side * dx},${SEAL.cy + dy}`
        return <polygon key={side} points={[point(0.2, 1.4), point(1.7, 1.1), point(2.7, 5.3), point(1.85, 4.55), point(1, 5.3)].join(' ')} />
      })}
      {LOBES.map((angle) => <circle key={angle} cx={SEAL.cx + Math.cos(angle) * 2.45} cy={SEAL.cy + Math.sin(angle) * 2.45} r="0.62" />)}
      <circle cx={SEAL.cx} cy={SEAL.cy} r="2.5" stroke="none" />
      <circle cx={SEAL.cx} cy={SEAL.cy} r="1.95" strokeWidth="0.22" />
      <circle cx={SEAL.cx} cy={SEAL.cy} r="1.45" fill={GREEN} />
    </g>
  </svg>
)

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
