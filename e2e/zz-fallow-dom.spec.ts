// Temporary: records every screen's markup and computed styles, so the refactor can be compared before and after.
// Deleted once the fallow clean-up is verified.
import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const OUT = process.env.FALLOW_DOM_OUT ?? 'test-results/fallow-dom'
const NOW = new Date(2026, 10, 20, 18, 40)
const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).getTime()

let n = 0
const ev = (e: Record<string, unknown>) => ({ id: `e${n++}`, loggedBy: 'Dad', ...e })
const events = [
  ev({ kind: 'sleep', at: at(18, 20), phase: 'start' }),
  ev({ kind: 'sleep', at: at(19, 6), phase: 'end' }),
  ev({ kind: 'sleep', at: at(19, 9), phase: 'start' }),
  ev({ kind: 'sleep', at: at(19, 10), phase: 'end' }),
  ev({ kind: 'sleep', at: at(19, 13), phase: 'start' }),
  ev({ kind: 'sleep', at: at(19, 14, 10), phase: 'end' }),
  ev({ kind: 'sleep', at: at(19, 20), phase: 'start' }),
  ev({ kind: 'sleep', at: at(20, 5, 50), phase: 'end' }),
  ev({ kind: 'sleep', at: at(20, 8), phase: 'start', note: 'in the crib' }),
  ev({ kind: 'sleep', at: at(20, 9), phase: 'end' }),
  ev({ kind: 'sleep', at: at(20, 11), phase: 'start' }),
  ev({ kind: 'sleep', at: at(20, 12), phase: 'end' }),
  ev({ kind: 'sleep', at: at(20, 13), phase: 'end' }),
  ev({ kind: 'sleep', at: at(20, 17), phase: 'start' }),
  ...[19, 20].flatMap((d) => [
    ev({ kind: 'feed', at: at(d, 6, 15), method: 'bottle', amountMl: 120 }),
    ev({ kind: 'feed', at: at(d, 9, 15), method: 'breast', side: 'left', leftMin: 12, rightMin: 8 }),
    ev({ kind: 'feed', at: at(d, 12, 15), method: 'bottle', amountMl: 150, note: 'took it all' }),
    ev({ kind: 'feed', at: at(d, 15, 15), method: 'solids' }),
    ev({ kind: 'diaper', at: at(d, 7), contents: 'wet' }),
    ev({ kind: 'diaper', at: at(d, 10), contents: 'both' }),
    ev({ kind: 'activity', at: at(d, 10, 30), type: 'tummy', durationMin: 10 }),
    ev({ kind: 'pump', at: at(d, 11), amountMl: 60, side: 'both', durationMin: 15 }),
    ev({ kind: 'med', at: at(d, 14), name: 'vitamin d', doseMl: 1 }),
    ev({ kind: 'note', at: at(d, 16), note: 'a little fussy' }),
  ]),
  ev({ kind: 'measure', at: at(1, 9), weightG: 5800, lengthMm: 600, headMm: 400 }),
  ev({ kind: 'measure', at: at(19, 9), weightG: 6200, lengthMm: 620, headMm: 410 }),
  ev({ kind: 'vaccine', at: at(10, 9), vaccineId: 'hepb', label: 'Hepatitis B', dose: 2, lot: 'A1', place: 'Clinic', note: 'fine' }),
]

const PROPS = [
  'display', 'position', 'top', 'right', 'bottom', 'left', 'width', 'height', 'margin', 'padding', 'color', 'background-color', 'background-image',
  'border', 'border-radius', 'box-shadow', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-align', 'flex', 'flex-direction',
  'flex-wrap', 'align-items', 'justify-content', 'gap', 'grid-template-columns', 'grid-column', 'opacity', 'transform', 'overflow', 'white-space', 'z-index', 'outline', 'text-decoration-line', 'cursor', 'fill', 'stroke',
]

async function record(page: Page, name: string) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.mouse.move(0, 0)
  await page.waitForTimeout(400)
  const html = await page.evaluate(() => document.querySelector('#root')!.innerHTML.replaceAll(/(«r[0-9a-z]+»|_r_[0-9a-z]+_|:r[0-9a-z]+:)/g, 'RID'))
  writeFileSync(`${OUT}/${name}.html`, html.replaceAll('><', '>\n<'))
  const styles = await page.evaluate((props) => {
    document.getAnimations().forEach((a) => {
      try {
        a.finish()
      } catch {
        a.cancel()
      }
    })
    return [...document.querySelectorAll('#root, #root *')].map((el) => {
      const read = (pseudo?: string) => {
        const s = getComputedStyle(el, pseudo)
        return props.map((p) => `${p}:${s.getPropertyValue(p)}`).join(';')
      }
      return `${el.tagName}.${el.getAttribute('class') ?? ''} ${read()} ||before ${read('::before')} ||after ${read('::after')}`
    })
  }, PROPS)
  writeFileSync(`${OUT}/${name}.css.txt`, styles.join('\n'))
}

for (const scheme of ['light', 'dark'] as const) {
  test(`record every screen, ${scheme}`, async ({ page }) => {
    test.setTimeout(240_000)
    mkdirSync(OUT, { recursive: true })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await page.clock.setFixedTime(NOW)
    await page.addInitScript((data) => localStorage.setItem('calendaby.events.v1', data), JSON.stringify(events))
    const snap = (name: string) => record(page, `${scheme}-${name}`)
    const nav = page.getByRole('navigation', { name: 'Main' })
    const go = async (label: string) => nav.getByRole('button', { name: label }).click()
    const profile = () => page.getByRole('button', { name: 'Baby profile' }).click()

    await page.goto('/')
    await expect(nav).toBeVisible()
    await snap('today-fresh')
    await profile()
    await snap('profile-fresh')
    await page.locator('input[type=date]').fill('2026-07-20')
    await page.getByLabel('Sex (for growth charts, optional)').selectOption('girl')
    await go('Today')
    await snap('today')

    await go('Timeline')
    await expect(page.locator('.thread-dot').first()).toBeVisible()
    await snap('timeline')
    for (const f of ['Sleep', 'Feeds', 'Diapers', 'Meds', 'Activities']) {
      await page.getByRole('tab', { name: f }).click()
      await snap(`timeline-${f}`)
    }
    await page.getByRole('tab', { name: 'All Events' }).click()
    await page.getByRole('button', { name: 'Previous day' }).click()
    await snap('timeline-yesterday')
    await page.getByRole('button', { name: 'Previous day' }).click()
    await page.getByRole('button', { name: 'Previous day' }).click()
    await page.getByRole('button', { name: 'Previous day' }).click()
    await snap('timeline-empty')

    await go('Activity')
    await expect(page.locator('.progress')).toBeVisible()
    await snap('activity')

    await go('Calendar')
    await expect(page.getByRole('heading', { name: 'Calendar' })).toBeVisible()
    await snap('calendar')

    await go('Agent')
    await expect(page.locator('.agent-composer')).toBeVisible()
    await snap('agent')

    await go('Log')
    await expect(page.locator('.save-bar').first()).toBeVisible()
    await snap('log')
    await page.getByRole('tab', { name: 'Sleep', exact: true }).click()
    await snap('log-sleep')
    await page.locator('.sleep-toggle, .big-toggle').first().click({ timeout: 2000 }).catch(() => undefined)
    await snap('log-sleep-after')

    await go('Today')
    await page.getByRole('button', { name: /Full stats|All stats|Trends/i }).first().click({ timeout: 5000 }).then(
      async () => {
        await expect(page.getByRole('heading', { name: 'Trends' })).toBeVisible()
        await snap('analytics-7')
        await page.getByRole('tab', { name: 'Past 30 Days' }).click()
        await snap('analytics-30')
      },
      () => console.log('no analytics link'),
    )

    await go('Today')
    await page.getByRole('button', { name: /Growth & milestones/ }).click()
    await expect(page.getByRole('heading', { name: 'Growth & milestones' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Milestones', exact: true })).toBeVisible()
    await snap('growth')
    await page.getByRole('group', { name: /Answer for:/ }).first().getByRole('button', { name: 'Not yet' }).click()
    await expect(page.getByText('Worth raising at the next checkup')).toBeVisible()
    await snap('growth-answered')

    await go('Today')
    await page.getByRole('button', { name: /vaccin/i }).first().click({ timeout: 5000 })
    await expect(page.getByRole('heading', { name: /vaccination record/ })).toBeVisible()
    await snap('vaccines')
    await page.getByRole('button', { name: /^Edit Hepatitis B/ }).click()
    await snap('edit-sheet')
    await page.keyboard.press('Escape')

    await profile()
    await expect(page.getByRole('heading', { name: 'Look & feel' })).toBeVisible()
    await snap('profile')
    for (const summary of await page.locator('.section-style summary').all()) await summary.click()
    await snap('profile-sections')
    const picker = page.locator('input[type=color].picker')
    await picker.nth(1).fill('#336699')
    await snap('profile-section-colour')
    await page.getByRole('button', { name: 'Reset all' }).click()
    await page.getByRole('button', { name: 'Delete all my data' }).click()
    await snap('profile-delete')
    await page.getByRole('button', { name: 'Cancel' }).click()
    const hand = page.getByRole('button', { name: 'Hand off to the next caregiver' })
    await hand.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await snap('handoff')
    await page.keyboard.press('Escape')

    await go('Today')
    await page.getByRole('button', { name: /^(Wake|Sleep|Wake up|Start sleep|Woke up)/i }).first().click({ timeout: 5000 }).catch(() => console.log('no sleep button'))
    await snap('sleep-prompt')
    await page.keyboard.press('Escape')

    await go('Timeline')
    await page.getByRole('button', { name: /^Delete Diaper/ }).first().click()
    await expect(page.locator('.toast')).toBeVisible()
    await snap('toast-delete')
    expect(errors).toEqual([])
  })
}
