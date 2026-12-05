import type { SqlDriver } from '../db/driver'
import { parseChoiceRow } from './choices'
import type { UiChoice, UiChoiceDbRow } from './choices.model'

/** Every component's option lists, one row per group and value. Per phone, never synced. */
export const CREATE_UI_CHOICE_SQL = `CREATE TABLE IF NOT EXISTS ui_choice (
  grp TEXT NOT NULL,
  value TEXT NOT NULL,
  label TEXT NOT NULL,
  hint TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',
  features TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (grp, value)
)`
const LIST_UI_CHOICES_SQL = 'SELECT grp, value, label, hint, icon, features, sort, enabled FROM ui_choice ORDER BY grp, sort, value'

/** Every readable choice row, enabled or not. A corrupt row is left out and left in place. */
export async function listChoices(db: SqlDriver): Promise<UiChoice[]> {
  const rows = await db.query<UiChoiceDbRow>(LIST_UI_CHOICES_SQL)
  return rows.flatMap((row) => parseChoiceRow(row) ?? [])
}
