import type { Tab } from '../app.model'
import { LogoIcon, PlusIcon } from '../ui/icons'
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
  calendar: 'Appointments',
  agent: 'Agent',
  profile: 'Profile',
}

const LOG_TAB: Tab = 'log'
const LOG_LABEL = PAGE_NAMES[LOG_TAB]

export function TopBar({
  theme,
  baby,
  babyPhoto,
  kids,
  activeChildId,
  onSelectChild,
  age,
  caregiver,
  caregiverPhoto,
  tab,
  onOpenProfile,
  onOpenLog,
}: Readonly<TopBarProps>) {
  return (
    <header className="topbar" {...sectionProps(theme, 'topbar')}>
      <div className="topbar-left">
        <span className="logo" aria-hidden="true">
          {babyPhoto ? <img className="baby-avatar" src={babyPhoto} alt="" /> : <LogoIcon />}
        </span>
        <button type="button" className="baby-switch" onClick={onOpenProfile} aria-label="Baby profile">
          <b>
            {baby}
            {age ? ` • ${age}` : ''}
          </b>
          <span>{PAGE_NAMES[tab]}</span>
        </button>
        {kids && kids.length > 1 && onSelectChild && (
          <select className="kid-switch" aria-label="Active child" value={activeChildId} onChange={(e) => onSelectChild(e.target.value)}>
            {kids.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="topbar-right">
        <button
          type="button"
          className="log-plus"
          aria-label={LOG_LABEL}
          aria-current={tab === LOG_TAB ? 'page' : undefined}
          onClick={onOpenLog}
        >
          <PlusIcon />
        </button>
        <button type="button" className="avatar" aria-label={`Caregiver: ${caregiver}`} onClick={onOpenProfile}>
          {caregiverPhoto ? <img className="avatar-img" src={caregiverPhoto} alt="" /> : caregiver.slice(0, 1).toUpperCase()}
        </button>
      </div>
    </header>
  )
}
