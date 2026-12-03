import { useId } from 'react'
import type { TodayCardProps } from './today.model'

/** Logo, title, body, then the actions pinned to the foot: the shape every Today card shares. */
export function TodayCard({ tone, icon, title, badge, className, section, role, label, live, children, actions = [] }: Readonly<TodayCardProps>) {
  const titleId = useId()
  // An article may not take the alert role, so a card with a role is a section.
  const Root = role ? 'section' : 'article'
  const shown = actions.filter((action) => action !== false)
  return (
    <Root
      className={['card today-card', className].filter(Boolean).join(' ')}
      role={role}
      aria-label={label}
      aria-labelledby={label ? undefined : titleId}
      aria-live={live ? 'polite' : undefined}
      aria-atomic={live || undefined}
      {...section}
    >
      <header className="card-top">
        <span className={`round-icon card-logo ${tone}`} aria-hidden="true">
          {icon}
        </span>
        <h3 id={titleId} className="card-title">
          {title}
        </h3>
        {badge && <span className="card-badge">{badge}</span>}
      </header>
      {children}
      {shown.length > 0 && (
        <footer className="card-actions">
          {shown.map((action) => (
            <button key={action.label} type="button" className="card-action" aria-label={action.name} onClick={action.onClick}>
              {action.icon}
              {action.label}
            </button>
          ))}
        </footer>
      )}
    </Root>
  )
}
