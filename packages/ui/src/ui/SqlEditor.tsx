import { PostgreSQL, sql } from '@codemirror/lang-sql'
import { keymap } from '@codemirror/view'
import { basicSetup, EditorView } from 'codemirror'
import { useEffect, useRef } from 'react'

/**
 * CodeMirror, in a shadow root of its own: there it mounts its styles as constructed
 * stylesheets, where in the document it would write a <style> the site's policy refuses.
 */
export function SqlEditor(props: {
  value: string
  onChange?: (value: string) => void
  onRun?: () => void
  schema?: Record<string, string[]>
  readOnly?: boolean
  label: string
}) {
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  latest.current = props
  const view = useRef<EditorView | null>(null)
  const schemaKey = JSON.stringify(props.schema ?? {})
  // biome-ignore lint/correctness/useExhaustiveDependencies: the editor is made again only when the catalog changes
  useEffect(() => {
    const element = host.current!
    const root = element.shadowRoot ?? element.attachShadow({ mode: 'open' })
    const editor = new EditorView({
      doc: latest.current.value,
      parent: root,
      root,
      extensions: [
        keymap.of([
          {
            key: 'Mod-Enter',
            run: () => {
              latest.current.onRun?.()
              return true
            },
          },
        ]),
        basicSetup,
        sql({ dialect: PostgreSQL, schema: latest.current.schema, upperCaseKeywords: true }),
        EditorView.editable.of(!latest.current.readOnly),
        EditorView.contentAttributes.of({ 'aria-label': latest.current.label }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) latest.current.onChange?.(update.state.doc.toString())
        }),
      ],
    })
    view.current = editor
    return () => editor.destroy()
  }, [schemaKey])
  useEffect(() => {
    const editor = view.current
    if (editor && editor.state.doc.toString() !== props.value)
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: props.value } })
  }, [props.value])
  return <div ref={host} />
}
