import { PostgreSQL, sql } from '@codemirror/lang-sql'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { keymap } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { basicSetup, EditorView } from 'codemirror'
import { useEffect, useRef } from 'react'

/**
 * The editor in the page's colours: the ground, the caret, the line, and the words' own
 * colours. They are the theme's variables, so the editor is in the page's scheme without
 * being made again when the scheme changes.
 */
const editorTheme = EditorView.theme({
  '&': { backgroundColor: 'var(--mantine-color-body)', color: 'var(--mantine-color-text)' },
  '.cm-content': { caretColor: 'var(--mantine-color-text)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--mantine-color-text)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
    backgroundColor: 'var(--mantine-primary-color-light)',
  },
  '.cm-activeLine': { backgroundColor: 'var(--platform-surface)' },
  '.cm-gutters': {
    backgroundColor: 'var(--mantine-color-body)',
    color: 'var(--mantine-color-dimmed)',
    border: 'none',
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'var(--platform-surface)',
    color: 'var(--mantine-color-text)',
  },
  '.cm-panels': {
    backgroundColor: 'var(--mantine-color-default)',
    color: 'var(--mantine-color-text)',
  },
  '.cm-searchMatch': { backgroundColor: 'var(--mantine-color-yellow-light)' },
  '.cm-tooltip': {
    backgroundColor: 'var(--mantine-color-default)',
    border: '1px solid var(--platform-border)',
  },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
    backgroundColor: 'var(--mantine-primary-color-filled)',
    color: 'var(--mantine-primary-color-contrast)',
  },
})

/** The words of the code, in the theme's colours. */
const words = HighlightStyle.define([
  {
    tag: [tags.keyword, tags.modifier, tags.operatorKeyword],
    color: 'var(--platform-code-keyword)',
  },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--platform-code-string)' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--platform-code-number)' },
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment],
    color: 'var(--platform-code-comment)',
  },
  {
    tag: [tags.function(tags.variableName), tags.definition(tags.variableName)],
    color: 'var(--platform-code-function)',
  },
  { tag: [tags.typeName, tags.className, tags.namespace], color: 'var(--platform-code-type)' },
])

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
        editorTheme,
        syntaxHighlighting(words),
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
