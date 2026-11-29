import { Button } from '../kit/controls.tsx'
import { Selection as Bar } from '../kit/Selection.tsx'

/**
 * The bar of the chosen rows: how many there are, and what may be done to them. The rows
 * chosen are taken away when the statement that does it is run.
 */
export function Selection(props: {
  count: number
  /** The rows chosen are taken away: the statement is shown first. */
  onTake(): void
  /** The choice is forgotten, and nothing is taken away. */
  onClear(): void
}) {
  return (
    <Bar count={props.count}>
      <Button kind="danger" onClick={props.onTake}>
        Delete the chosen rows
      </Button>
      <Button onClick={props.onClear}>Choose nothing</Button>
    </Bar>
  )
}
