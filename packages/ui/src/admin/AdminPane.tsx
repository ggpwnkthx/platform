import { nameOf, schemasOf } from '../app/names.ts'
import { useSession } from '../session/session.ts'
import { NavLinkTo } from '../ui/links.tsx'
import { PaneIndent, PaneList, PaneSection } from '../ui/Pane.tsx'

const exact = { exact: true, includeSearch: false }

/** The administration's sections: the server, who may reach it, and what it is made of. */
export function AdminPane({ schema }: { schema?: string }) {
  const { catalog, presentations } = useSession()
  return (
    <PaneList>
      <PaneSection title="Server">
        <NavLinkTo to="/admin" label="Overview" activeOptions={exact} />
        <NavLinkTo to="/admin/sessions" label="Sessions" />
        <NavLinkTo to="/admin/storage" label="Storage" />
        <NavLinkTo to="/admin/extensions" label="Extensions" />
      </PaneSection>
      <PaneSection title="Access">
        <NavLinkTo to="/admin/roles" label="Roles" activeOptions={{ includeSearch: false }} />
      </PaneSection>
      <PaneSection title="Schemas">
        {schemasOf(catalog).map((s) => [
          <NavLinkTo
            key={s.name}
            to="/admin/schemas/$schema"
            params={{ schema: s.name }}
            label={nameOf(presentations, s.name)}
            activeOptions={exact}
          />,
          s.name === schema && (
            <PaneIndent key={`${s.name}/diagram`}>
              <NavLinkTo
                to="/admin/schemas/$schema/diagram"
                params={{ schema: s.name }}
                label="Diagram"
              />
            </PaneIndent>
          ),
        ])}
      </PaneSection>
    </PaneList>
  )
}
