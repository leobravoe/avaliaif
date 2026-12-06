import { useSyncExternalStore } from 'react'
import { cx } from './cx.ts'
import type { HelpVideoId } from '../../help/types.ts'

/**
 * Vídeos de ajuda gerados por scripts/videos (docs/VIDEOS.md). Cada vídeo tem uma versão para o
 * computador (paisagem) e outra para o celular (retrato, com o toque na tela).
 */
const files = import.meta.glob<string>('../../assets/videos/*.mp4', { eager: true, query: '?url', import: 'default' })
const source = (id: string, device: 'computador' | 'celular') => files[`../../assets/videos/${id}-${device}.mp4`]

/** Mesma largura do breakpoint `sm` do Tailwind: abaixo dela, a interface está no tamanho de celular. */
const PHONE_QUERY = '(max-width: 639.98px)'

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(PHONE_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

const usePhoneLayout = () => useSyncExternalStore(subscribe, () => window.matchMedia(PHONE_QUERY).matches, () => false)

/** Vídeo de ajuda que troca para a versão de celular quando a tela está no tamanho de celular. */
const HelpVideo = ({ id, label, className }: { id: HelpVideoId; label: string; className?: string }) => {
  const phone = usePhoneLayout()
  const src = source(id, phone ? 'celular' : 'computador') ?? source(id, 'computador')
  return (
    <video
      key={src}
      className={cx('w-full bg-slate-900', phone && 'mx-auto max-h-[80vh] w-auto max-w-full', className)}
      src={src}
      controls
      muted
      playsInline
      preload="metadata"
      aria-label={label}
    />
  )
}

export { HelpVideo, usePhoneLayout }
export type { HelpVideoId }
