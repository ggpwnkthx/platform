import {
  Anchor,
  type AnchorProps,
  Button,
  type ButtonProps,
  Menu,
  type MenuItemProps,
  NavLink,
  type NavLinkProps,
} from '@mantine/core'
import { createLink } from '@tanstack/react-router'
import { type AnchorHTMLAttributes, forwardRef } from 'react'
import { tool } from './controls.tsx'

/**
 * Mantine's links, as the router's: the address is typed, and the link is a real <a>.
 * TanStack Router's own way of joining a component library to its links.
 */
type Native = AnchorHTMLAttributes<HTMLAnchorElement>
/**
 * A pane's link, as the router's: the address is typed, and the link is a real <a>. It is
 * inset and rounded, so that the row under the pointer and the row that is current are
 * drawn as chips, and not as bands across the pane.
 */
export const PaneLinkTo = createLink(
  forwardRef<HTMLAnchorElement, NavLinkProps & Native>((props, ref) => (
    <NavLink component="a" ref={ref} className="pane-link" {...props} />
  ))
)
export const ButtonTo = createLink(
  forwardRef<HTMLAnchorElement, ButtonProps & Native>((props, ref) => (
    <Button component="a" ref={ref} {...props} />
  ))
)
/** A button that goes somewhere, among the controls of a list or a pane. */
export const ToolButtonTo = createLink(
  forwardRef<HTMLAnchorElement, ButtonProps & Native>((props, ref) => (
    <Button component="a" ref={ref} {...tool} {...props} />
  ))
)
export const AnchorTo = createLink(
  forwardRef<HTMLAnchorElement, AnchorProps & Native>((props, ref) => (
    <Anchor component="a" ref={ref} {...props} />
  ))
)
export const MenuItemTo = createLink(
  forwardRef<HTMLAnchorElement, MenuItemProps & Native>((props, ref) => (
    <Menu.Item component="a" ref={ref} {...props} />
  ))
)
