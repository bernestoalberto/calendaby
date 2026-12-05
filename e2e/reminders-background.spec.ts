import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.SHOTS_DIR ?? 'test-results'
const PHONE = { width: 360, height: 800 }
const PHOTO_SIZE = 900
const PHOTO_BLOCKS = 400
/** A strip at the page edge where only the page background shows, beside the cards. */
const EDGE_STRIP = { x: 0, y: 360, width: 6, height: 60 }
/** Mean channel change (0-255) that counts as the photo showing: an 88% veil lets ~12% of a dark photo through. */
const CLEAR_DIFFERENCE = 12

/** Lets every running CSS animation or transition end, so screenshots are not mid-fade. */
async function settle(page: Page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))))
}

/** Mean RGB of real screen pixels in the edge strip (not computed style). */
async function edgeColour(page: Page): Promise<number[]> {
  const png = (await page.screenshot({ clip: EDGE_STRIP })).toString('base64')
  return page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob())
    const canvas = new OffscreenCanvas(img.width, img.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no 2d context')
    ctx.drawImage(img, 0, 0)
    const data = ctx.getImageData(0, 0, img.width, img.height).data
    const sum = [0, 0, 0]
    for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += data[i + c]
    return sum.map((v) => v / (data.length / 4))
  }, png)
}

function meanDifference(a: number[], b: number[]): number {
  return a.reduce((acc, v, i) => acc + Math.abs(v - b[i]), 0) / a.length
}

async function openProfile(page: Page) {
  await page.getByRole('button', { name: 'Baby profile' }).click()
}

/** A dark, busy PNG drawn in the page: many small dark rectangles, the worst case for text on top. */
async function darkBusyPng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(
    ({ size, blocks }) => {
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('no 2d context')
      ctx.fillStyle = '#101014'
      ctx.fillRect(0, 0, size, size)
      for (let i = 0; i < blocks; i++) {
        const shade = (i * 37) % 70
        ctx.fillStyle = `rgb(${shade}, ${(shade * 3) % 60}, ${(shade * 7) % 80})`
        ctx.fillRect((i * 97) % size, (i * 53) % size, 20 + (i % 60), 20 + ((i * 7) % 60))
      }
      return canvas.toDataURL('image/png').split(',')[1]
    },
    { size: PHOTO_SIZE, blocks: PHOTO_BLOCKS },
  )
  return Buffer.from(base64, 'base64')
}

test('my own reminder can be added, edited, kept over a reload and deleted', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await page.goto('/')
  await openProfile(page)

  await page.getByRole('button', { name: 'Add a reminder' }).click()
  await page.getByLabel(/^Reminder \(up to/).fill('Vitamin D')
  await page.getByRole('textbox', { name: 'Time', exact: true }).fill('09:00')
  await page.getByRole('combobox', { name: 'Repeat', exact: true }).selectOption('daily')
  await settle(page)
  const sheet = page.locator('dialog.sheet[open]')
  const look = await sheet.evaluate((d) => ({ opacity: getComputedStyle(d).opacity, bg: getComputedStyle(d).backgroundColor }))
  expect(look.opacity).toBe('1')
  expect(look.bg).not.toMatch(/rgba\(.*,\s*0(\.\d+)?\)$|transparent/)
  const time = await page.getByRole('textbox', { name: 'Time', exact: true }).boundingBox()
  if (!time) throw new Error('Time field not laid out')
  const onTop = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('dialog.sheet') !== null, { x: time.x + time.width / 2, y: time.y + time.height / 2 })
  expect(onTop).toBe(true)
  const saveBox = await page.getByRole('button', { name: 'Save reminder' }).boundingBox()
  if (!saveBox) throw new Error('Save not laid out')
  const saveOnTop = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('dialog.sheet') !== null, { x: saveBox.x + saveBox.width / 2, y: saveBox.y + saveBox.height / 2 })
  expect(saveOnTop).toBe(true)
  await page.screenshot({ path: `${SHOTS}/smart-reminders-add-form-360.png` })
  await page.getByRole('button', { name: 'Save reminder' }).click()
  await expect(page.locator('.reminder-row', { hasText: 'Vitamin D' })).toContainText('09:00')

  await page.getByRole('button', { name: 'Edit Vitamin D' }).click()
  await page.getByLabel(/^Reminder \(up to/).fill('Vitamin D drops')
  await page.getByRole('button', { name: 'Save reminder' }).click()
  await expect(page.getByRole('button', { name: 'Edit Vitamin D drops' })).toBeVisible()

  await page.reload()
  await openProfile(page)
  await expect(page.getByRole('button', { name: 'Edit Vitamin D drops' })).toBeVisible()
  await page.getByRole('button', { name: 'Delete Vitamin D drops' }).click()
  await expect(page.locator('.reminder-row')).toHaveCount(0)
})

test('own background photo survives a reload and is hidden at night', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await page.goto('/')
  await openProfile(page)
  await page.getByRole('tab', { name: 'Light' }).click()
  await settle(page)
  const withoutPhoto = await edgeColour(page)
  const png = await darkBusyPng(page)
  await page.getByLabel('Background photo').setInputFiles({ name: 'busy.png', mimeType: 'image/png', buffer: png })
  await expect(page.locator('html')).toHaveAttribute('data-bg', 'photo')

  await page.reload()
  const root = page.locator('html')
  await expect(root).toHaveAttribute('data-bg', 'photo')
  const photoVar = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg-photo'))
  expect(photoVar).toContain('url(')
  const lightLayer = await page.evaluate(() => getComputedStyle(document.body, '::before').content)
  expect(lightLayer).not.toBe('none')
  await settle(page)
  expect(meanDifference(await edgeColour(page), withoutPhoto)).toBeGreaterThan(CLEAR_DIFFERENCE)
  await page.screenshot({ path: `${SHOTS}/today-photo-light-360.png` })

  await openProfile(page)
  await page.getByRole('tab', { name: 'Night' }).click()
  await expect(root).toHaveAttribute('data-theme', 'dark')
  const nightLayer = await page.evaluate(() => getComputedStyle(document.body, '::before').content)
  expect(nightLayer).toBe('none')

  await page.getByRole('button', { name: 'Remove photo' }).click()
  await expect(page.getByRole('button', { name: 'Remove photo' })).toHaveCount(0)
  await expect(root).not.toHaveAttribute('data-bg', 'photo')
})
