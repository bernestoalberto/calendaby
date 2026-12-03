const MAIN_ID = 'main'

export const mainProps = { id: MAIN_ID, tabIndex: -1 }

export const focusMain = () => document.getElementById(MAIN_ID)?.focus()
