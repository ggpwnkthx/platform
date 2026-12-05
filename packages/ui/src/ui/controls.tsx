import {
  ActionIcon,
  type ActionIconProps,
  Button,
  type ButtonProps,
  type PolymorphicComponentProps,
} from '@mantine/core'

/** What a button among the controls of a list or a pane is: the small one, and the quiet one. */
export const tool = { size: 'xs', variant: 'default' } as const satisfies ButtonProps

/** What an input among the controls of a list is: the small one. A form's own inputs are Mantine's, at their own size. */
export const control = { size: 'xs' } as const

/** What removes is: the light one, in red. */
export const danger = { color: 'red', variant: 'light' } as const satisfies ButtonProps

/**
 * A button among the controls of a list or a pane. It is quiet unless it is the one thing
 * to do (`variant="filled"`) or is held (`variant="light"`). The buttons of a dialog and of
 * a form are Mantine's own, at their own size.
 */
export const ToolButton = (props: PolymorphicComponentProps<'button', ButtonProps>) => (
  <Button {...tool} {...props} />
)

/** What removes, at the foot of a form or among the controls of a list. */
export const DangerButton = (props: PolymorphicComponentProps<'button', ButtonProps>) => (
  <Button {...danger} {...props} />
)

/** A button that removes, among the controls of a row: the subtle one, in red. */
export const DangerIcon = (props: PolymorphicComponentProps<'button', ActionIconProps>) => (
  <ActionIcon color="red" {...props} />
)
