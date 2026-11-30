import { MultiSelect, TagsInput } from '@mantine/core'
import type { RJSFSchema, WidgetProps } from '@rjsf/utils'

/** A list of words the reader writes. */
export function TagsWidget(props: WidgetProps) {
  return (
    <TagsInput
      label={props.label}
      description={props.schema.description}
      disabled={props.disabled || props.readonly}
      value={(props.value as string[] | undefined) ?? []}
      onChange={(next) => props.onChange(next)}
    />
  )
}

/** A list of named choices. */
export function ChoicesWidget(props: WidgetProps) {
  const items = props.schema.items as RJSFSchema | undefined
  return (
    <MultiSelect
      label={props.label}
      description={props.schema.description}
      disabled={props.disabled || props.readonly}
      searchable
      data={(items?.enum ?? []).map(String)}
      value={(props.value as string[] | undefined) ?? []}
      onChange={(next) => props.onChange(next)}
    />
  )
}
