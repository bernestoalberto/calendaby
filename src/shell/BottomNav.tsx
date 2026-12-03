import { ClockIcon, FaceIcon, ListIcon, PlusIcon, SparkIcon, TodayIcon } from '../ui/icons'
import { sectionProps } from '../ui/themeContext'
import type { BottomNavProps } from './shell.model'

export function BottomNav({ theme, tab, on, onSelect }: Readonly<BottomNavProps>) {
  return (
    <nav className="nav" aria-label="Main" {...sectionProps(theme, 'nav')}>
      <button type="button" aria-current={tab === 'today'} onClick={() => onSelect('today')}>
        <ClockIcon />
        Today
      </button>
      {on('timeline') && (
        <button type="button" aria-current={tab === 'timeline'} onClick={() => onSelect('timeline')}>
          <ListIcon />
          Timeline
        </button>
      )}
      {on('activities') && (
        <button type="button" aria-current={tab === 'activity'} onClick={() => onSelect('activity')}>
          <FaceIcon />
          Activity
        </button>
      )}
      <button type="button" className="fab" aria-current={tab === 'log'} onClick={() => onSelect('log')}>
        <PlusIcon />
        Log
      </button>
      {on('calendar') && (
        <button type="button" aria-current={tab === 'calendar'} onClick={() => onSelect('calendar')}>
          <TodayIcon />
          Calendar
        </button>
      )}
      {on('agent') && (
        <button type="button" aria-current={tab === 'agent'} onClick={() => onSelect('agent')}>
          <SparkIcon />
          Agent
        </button>
      )}
    </nav>
  )
}
