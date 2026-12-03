import type { Tab } from '../app.model'
import { LogoIcon } from '../ui/icons'
import { sectionProps } from '../ui/themeContext'
import type { TopBarProps } from './shell.model'

const PAGE_NAMES: Record<Tab, string> = {
  today: 'Today',
  timeline: 'Timeline',
  activity: 'Activity',
  log: 'Log',
  analytics: 'Analytics',
  growth: 'Growth & milestones',
  vaccines: 'Vaccines',
  calendar: 'Calendar',
  agent: 'Agent',
  profile: 'Profile',
}

export function TopBar({ theme, baby, age, caregiver, tab, onOpenProfile }: Readonly<TopBarProps>) {
  return (
    <header className="topbar" {...sectionProps(theme, 'topbar')}>
      <div className="topbar-left">
        <span className="logo" aria-hidden="true">
          <LogoIcon />
        </span>
        <button type="button" className="baby-switch" onClick={onOpenProfile} aria-label="Baby profile">
          <b>
            {baby}
            {age ? ` • ${age}` : ''}
          </b>
          <span>{PAGE_NAMES[tab]}</span>
        </button>
      </div>
      <div className="topbar-right">
        <button type="button" className="avatar" aria-label={`Caregiver: ${caregiver}`} onClick={onOpenProfile}>
          {caregiver.slice(0, 1).toUpperCase()}
        </button>
      </div>
    </header>
  )
}
