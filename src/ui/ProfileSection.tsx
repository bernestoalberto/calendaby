import type { ReactNode } from 'react'

interface ProfileSectionProps {
  id: string
  title: string
  icon?: ReactNode
  badge?: ReactNode
  open: boolean
  onToggle: (id: string, open: boolean) => void
  dataTour?: string
  children: ReactNode
}

/**
 * Collapsible Profile card built on native `<details>`/`<summary>`.
 * Keeps the title in a `<span>` (never a heading) inside `<summary>` so screen readers expose it cleanly as a disclosure button.
 */
export function ProfileSection({
  id,
  title,
  icon,
  badge,
  open,
  onToggle,
  dataTour,
  children,
}: Readonly<ProfileSectionProps>) {
  return (
    <details
      id={`profile-${id}`}
      className="card profile-section"
      open={open}
      aria-labelledby={`profile-${id}-title`}
      data-tour={dataTour}
      onToggle={(e) => {
        if (e.currentTarget.open !== open) onToggle(id, e.currentTarget.open)
      }}
    >
      <summary className="profile-section-summary">
        <span className="profile-section-title">
          {icon}
          <span id={`profile-${id}-title`}>{title}</span>
        </span>
        {badge && <span className="profile-section-meta">{badge}</span>}
      </summary>
      <div className="profile-section-body">{children}</div>
    </details>
  )
}
