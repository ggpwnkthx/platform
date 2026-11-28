/** @jsxImportSource react */
import {
  grouped,
  Inline,
  isIcon,
  ItemIcon,
  Mark,
  Mono,
  numberOf,
  registerRenderer,
  textOf,
} from '@platform/ui/extensions'

/**
 * What the newsroom adds to the interface: renderers of its own, offered beside the
 * platform's wherever a column's owner chooses how it is drawn. A site names this module as
 * `extensions` in its platform.json, and every build of the folder carries it.
 */
const defaultPace = 230

registerRenderer({
  name: 'reading-time',
  label: 'As the time it takes to read',
  kinds: ['integer'],
  options: [
    {
      name: 'pace',
      label: 'Words read in a minute',
      type: 'number',
      placeholder: String(defaultPace),
    },
  ],
  render: ({ value, options }) => {
    const words = numberOf(value)
    if (words === null) return <Mono>{String(value)}</Mono>
    const pace = numberOf(options.pace) || defaultPace
    return (
      <Inline title={`${grouped(value)} words`}>
        {Math.max(1, Math.round(words / pace))} min read
      </Inline>
    )
  },
})

registerRenderer({
  name: 'icon',
  label: 'As the icon it names',
  kinds: ['text'],
  render: ({ value, situation }) => {
    const name = textOf(value).trim()
    if (!isIcon(name)) return name
    return (
      <Inline>
        <ItemIcon name={name} />
        {situation !== 'list' ? name : null}
      </Inline>
    )
  },
})

registerRenderer({
  name: 'colour',
  label: 'As the colour it names',
  kinds: ['text'],
  render: ({ value }) => {
    const name = textOf(value)
    if (!name) return name
    return (
      <Inline>
        <Mark color={name}>{name}</Mark>
      </Inline>
    )
  },
})

registerRenderer({
  name: 'marked',
  label: 'With an icon and a colour you pick',
  kinds: [],
  options: [
    { name: 'icon', label: 'The icon beside the value', type: 'icon' },
    { name: 'colour', label: 'The colour it is drawn in', type: 'colour' },
  ],
  render: ({ value, options }) => (
    <Inline>
      {isIcon(options.icon) ? <ItemIcon name={options.icon} /> : null}
      <Mark color={String(options.colour ?? '')}>{textOf(value)}</Mark>
    </Inline>
  ),
})
