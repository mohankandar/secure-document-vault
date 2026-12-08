import { useEffect, useState } from 'react'
import { PRODUCT_NAME } from './brand'

/**
 * Task 0111 (docs/design/vero-v2/boards/Main.dc.html): the mark, a page sealed by a yellow bar. No letters, so it
 * survives a rename; the name beside it comes from brand.ts. Stroke and seal widen as it gets smaller.
 */
export function Mark({ size = 26, title }: { size?: number; title?: string }) {
  const stroke = size <= 16 ? 7 : size <= 26 ? 5 : 4
  return (
    <svg className="v-mark" width={size} height={size} viewBox="0 0 64 64" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <path d="M16 6h22l12 12v40H16z" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinejoin="round" />
      {size > 26 && <path d="M38 6v12h12" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinejoin="round" />}
      <rect x="10" y={size <= 16 ? 30 : 32} width="46" height={size <= 16 ? 12 : size <= 26 ? 9 : 8} rx="1" fill="var(--needs)" />
    </svg>
  )
}

/**
 * Task 0111 (SPEC §3): what a wait shows. Nothing for the first 0.3 s; then the mark draws in (outline, then the seal),
 * with the sentence under it. Under reduced motion the mark stands still and pulses gently (CSS).
 */
export function Loading({ label = `Connecting to ${PRODUCT_NAME}…`, delayMs = 300 }: { label?: string; delayMs?: number }) {
  const [shown, setShown] = useState(delayMs <= 0)
  useEffect(() => {
    if (delayMs <= 0) return
    const t = window.setTimeout(() => setShown(true), delayMs)
    return () => window.clearTimeout(t)
  }, [delayMs])
  return (
    <div className="v-loading" role="status" aria-live="polite">
      {shown && (
        <>
          <svg className="v-mark v-mark-draw" width={48} height={48} viewBox="0 0 64 64" aria-hidden>
            <path pathLength={1} d="M16 6h22l12 12v40H16z" fill="none" stroke="currentColor" strokeWidth={4} strokeLinejoin="round" />
            <path pathLength={1} d="M38 6v12h12" fill="none" stroke="currentColor" strokeWidth={4} strokeLinejoin="round" />
            <rect x="10" y="32" width="46" height="8" rx="1" fill="var(--needs)" />
          </svg>
          <span>{label}</span>
        </>
      )}
      {!shown && <span className="sr-only">{label}</span>}
    </div>
  )
}
