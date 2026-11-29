/** @jsxImportSource react */
import { Search as SearchIcon } from 'lucide-react'
import { iconSize } from './icons.tsx'

/**
 * A search field: what the reader is looking for, and where it is looked for. The field is
 * the browser's own, and the words beside it are the label.
 */
export function Search(props: {
  label: string
  value: string
  onChange(value: string): void
  placeholder?: string
}) {
  return (
    <div className="kit-search">
      <SearchIcon size={iconSize} aria-hidden />
      <input
        type="search"
        className="kit-input"
        aria-label={props.label}
        placeholder={props.placeholder}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </div>
  )
}
