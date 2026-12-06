import { CHOICE_ICON_COMPONENTS } from '../ui/choiceIcons'
import { useChoices } from '../ui/choicesContext'
import { sectionProps } from '../ui/themeContext'
import type { BottomNavProps } from './shell.model'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function scrollToTop() {
  const reduced = globalThis.matchMedia?.(REDUCED_MOTION_QUERY).matches
  globalThis.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
}

export function BottomNav({ theme, tab, on, onSelect }: Readonly<BottomNavProps>) {
  const items = useChoices('bottomNav', on)
  return (
    <nav className="nav" aria-label="Main" {...sectionProps(theme, 'nav')}>
      {items.map((item) => {
        const Icon = item.icon ? CHOICE_ICON_COMPONENTS[item.icon] : undefined
        const screen = item.value as BottomNavProps['tab']
        return (
          <button key={item.value} type="button" aria-current={tab === screen} onClick={() => {
              onSelect(screen)
              scrollToTop()
            }}>
            {Icon && <Icon />}
            {item.label}
          </button>
        )
      })}
    </nav>
  )
}
