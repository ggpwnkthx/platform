import type { Key, ReactElement, ReactNode } from 'react'

/**
 * The JSX of everything that is not the kit: components only. There is no intrinsic element,
 * so <div>, <svg> and <my-element> do not compile outside kit/.
 */
export { Fragment, jsx, jsxs } from 'react/jsx-runtime'
export namespace JSX {
  export type Element = ReactElement
  /**
   * What may be written as an element: a component, and nothing else. A name in lower case
   * is an element of the page's own, and there are none here.
   */
  export type ElementType = (props: never) => ReactNode
  export interface ElementChildrenAttribute {
    children: unknown
  }
  export interface IntrinsicAttributes {
    key?: Key
  }
  // biome-ignore lint/suspicious/noEmptyInterface: empty on purpose — no element may be drawn by hand
  export interface IntrinsicElements {}
}
