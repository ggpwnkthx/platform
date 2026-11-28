/** @jsxImportSource react */
import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import type { Sealed } from './sealed.ts'

/** Tabs: the arrow keys walk them, as a tablist says they should. */
export function Tabs(props: Sealed & { tabs: { said: string; body: ReactNode }[] }) {
  const [active, setActive] = useState(0)
  const id = useId()
  const walk = (by: number) => setActive((at) => (at + by + props.tabs.length) % props.tabs.length)
  return (
    <div className="kit-tabs">
      <div role="tablist" aria-label="Sections" className="kit-tabs__list">
        {props.tabs.map((tab, at) => (
          <button
            key={tab.said}
            type="button"
            role="tab"
            id={`${id}-tab-${at}`}
            aria-selected={at === active}
            aria-controls={`${id}-panel-${at}`}
            tabIndex={at === active ? 0 : -1}
            className={at === active ? 'kit-tab kit-tab--active' : 'kit-tab'}
            onClick={() => setActive(at)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') walk(1)
              if (event.key === 'ArrowLeft') walk(-1)
            }}
          >
            {tab.said}
          </button>
        ))}
      </div>
      {props.tabs.map((tab, at) => (
        <div
          key={tab.said}
          role="tabpanel"
          id={`${id}-panel-${at}`}
          aria-labelledby={`${id}-tab-${at}`}
          hidden={at !== active}
          className="kit-tabs__panel"
        >
          {at === active ? tab.body : null}
        </div>
      ))}
    </div>
  )
}
