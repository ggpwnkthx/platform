import { Stack } from '@mantine/core'
import RjsfForm from '@rjsf/mantine'
import type {
  ObjectFieldTemplateProps,
  RegistryWidgetsType,
  RJSFSchema,
  UiSchema,
} from '@rjsf/utils'
import { validator } from './no-validator.ts'
import { ChoicesWidget, TagsWidget } from './lists.tsx'
import { builtin, siteWidgets } from '../data/widgets.tsx'

export type { RJSFSchema as Schema, UiSchema } from '@rjsf/utils'

/** A form's fields, one under the other. Mantine's grid would write a <style> for its gutters. */
function Fields({ properties, description }: ObjectFieldTemplateProps) {
  return (
    <Stack gap="md">
      {description}
      {properties.filter((field) => !field.hidden).map((field) => field.content)}
    </Stack>
  )
}

/**
 * The one form of the interface. Every form is drawn from a JSON Schema: a row's from the
 * table's columns, a role's or a policy's from its kind. So every form is alike, and none is
 * drawn by hand. It has no button of its own: what it says is shown as statements first.
 */
/** A list of free words is a tags input; a list of named choices, Mantine's multiselect. */
function withLists(schema: RJSFSchema, uiSchema: UiSchema = {}): UiSchema {
  const out: UiSchema = { ...uiSchema }
  for (const [name, field] of Object.entries(schema.properties ?? {})) {
    if (typeof field !== 'object' || field.type !== 'array' || out[name]?.['ui:widget']) continue
    const items = field.items as RJSFSchema | undefined
    out[name] = { ...out[name], 'ui:widget': items?.enum ? 'choices' : 'tags' }
  }
  return out
}

export function SchemaForm<T extends object>(props: {
  schema: RJSFSchema
  uiSchema?: UiSchema
  value: T
  onChange: (value: T) => void
  widgets?: RegistryWidgetsType
  disabled?: boolean
}) {
  return (
    <RjsfForm
      schema={props.schema}
      uiSchema={{
        ...withLists(props.schema, props.uiSchema),
        'ui:submitButtonOptions': { norender: true },
      }}
      formData={props.value}
      onChange={(event) => props.onChange(event.formData as T)}
      validator={validator}
      widgets={{
        tags: TagsWidget,
        choices: ChoicesWidget,
        ...builtin,
        ...props.widgets,
        // The site's own widgets are the last word: they replace the interface's.
        ...siteWidgets(),
      }}
      templates={{ ObjectFieldTemplate: Fields }}
      showErrorList={false}
      noHtml5Validate
      disabled={props.disabled}
      // The schema says what may be written; what is left out is left alone.
      omitExtraData={false}
    />
  )
}
