import { createContext } from 'react'

/** Opens Profile > Dashboard cards; the icon on each Today card uses it. Undefined where there is no such screen. */
export const DashboardSettingsContext = createContext<(() => void) | undefined>(undefined)
