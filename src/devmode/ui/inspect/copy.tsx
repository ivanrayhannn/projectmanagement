import { createContext, useContext, type ReactNode } from 'react'

export type CopyFn = (text: string) => void
export const CopyContext = createContext<CopyFn>(() => {})
export const useCopy = () => useContext(CopyContext)

/** Any value in the panel: click (or Enter) copies `text` to the clipboard. */
export function CopyValue({ text, children, className = '', title }: { text: string; children?: ReactNode; className?: string; title?: string }) {
  const copy = useCopy()
  return (
    <button type="button" className={`iv ${className}`} data-copy={text} title={title ?? `Salin "${text}"`} onClick={() => copy(text)}>
      {children ?? text}
    </button>
  )
}
