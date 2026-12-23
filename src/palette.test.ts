import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEFAULT_THEME, themeVars } from './domain/theme'

// The dark palette is written twice (OS setting and Mode switch), so each block is read and checked on its own.
const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8')

function block(selector: string): Map<string, string> {
  const from = css.indexOf(selector)
  expect(from, selector).toBeGreaterThanOrEqual(0)
  const body = css.slice(css.indexOf('{', from) + 1, css.indexOf('}', from))
  return new Map([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
}

const light = block(':root {')
const palettes = {
  light,
  'OS night': block(":root:not([data-theme='light']) {"),
  'Mode night': block(":root[data-theme='dark'] {"),
}

type Rgb = number[]
const rgb = (hex: string): Rgb => {
  expect(hex).toMatch(/^#[0-9a-f]{6}$/i)
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
}
const luminance = (c: Rgb) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const KINDS = ['feed', 'diaper', 'sleep']

describe.each(Object.entries(palettes))('%s palette', (_, tokens) => {
  const value = (name: string) => rgb(tokens.get(name) ?? '')

  it.each(KINDS)('reads text on the %s colour', (kind) => {
    expect(contrast(value(`--on-${kind}`), value(`--${kind}`))).toBeGreaterThanOrEqual(4.5)
  })

  it.each(['--primary', '--primary-2'])('shows the top-bar "+" icon on %s', (fill) => {
    expect(contrast(value('--on-primary'), value(fill))).toBeGreaterThanOrEqual(3)
  })

  it('reads the words on the main button', () => {
    expect(contrast(value('--on-primary'), value('--primary-2'))).toBeGreaterThanOrEqual(TEXT_CONTRAST)
  })

  it.each(KINDS)('shows the %s mark on the day map', (kind) => {
    expect(contrast(value(`--${kind}-mark`), value('--surface-high'))).toBeGreaterThanOrEqual(3)
  })
})

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6]
const TEXT_CONTRAST = 4.5
const LINE_CONTRAST = 3

describe.each(Object.entries(palettes))('%s weekday colours', (_, tokens) => {
  const value = (name: string) => rgb(tokens.get(name) ?? '')

  it.each(WEEKDAYS)('reads the date pill text on day %i', (day) => {
    expect(contrast(value(`--on-day-${day}`), value(`--day-${day}`))).toBeGreaterThanOrEqual(TEXT_CONTRAST)
  })

  it.each(WEEKDAYS.flatMap((day) => [[day, '--bg'], [day, '--surface']] as const))('shows the day %i line on %s', (day, under) => {
    expect(contrast(value(`--day-${day}`), value(under))).toBeGreaterThanOrEqual(LINE_CONTRAST)
  })
})

it('gives each weekday its own colour, apart from feed, diaper and sleep', () => {
  for (const tokens of Object.values(palettes)) {
    const days = WEEKDAYS.map((day) => tokens.get(`--day-${day}`))
    const kinds = KINDS.flatMap((k) => [tokens.get(`--${k}`), tokens.get(`--${k}-mark`)])
    expect(new Set(days).size).toBe(WEEKDAYS.length)
    expect(days.filter((d) => kinds.includes(d))).toEqual([])
  }
})

it('never lets a picked colour repaint a weekday colour', () => {
  expect([...block(':is(:root, [data-sec])[data-accent] {').keys()].filter((name) => name.includes('day'))).toEqual([])
})

it('picks the weekday colour from data-weekday', () => {
  for (const day of WEEKDAYS) {
    const rule = block(`[data-weekday='${day}'] {`)
    expect(rule.get('--day')).toBe(`var(--day-${day})`)
    expect(rule.get('--on-day')).toBe(`var(--on-day-${day})`)
  }
})

const TEMPERATURE_BANDS = ['low', 'normal', 'warm', 'fever']

describe.each(Object.entries(palettes))('%s temperature colours', (_, tokens) => {
  it.each(TEMPERATURE_BANDS)('reads the word on the %s colour', (band) => {
    expect(contrast(rgb(tokens.get(`--on-temp-${band}`) ?? ''), rgb(tokens.get(`--temp-${band}`) ?? ''))).toBeGreaterThanOrEqual(TEXT_CONTRAST)
  })

  it('gives each band its own colour', () => {
    expect(new Set(TEMPERATURE_BANDS.map((band) => tokens.get(`--temp-${band}`))).size).toBe(TEMPERATURE_BANDS.length)
  })
})

it('never lets a picked colour repaint a temperature colour', () => {
  expect([...block(':is(:root, [data-sec])[data-accent] {').keys()].filter((name) => name.includes('temp'))).toEqual([])
})

it('picks the temperature colour from data-temp-band', () => {
  for (const band of TEMPERATURE_BANDS) {
    const rule = block(`[data-temp-band='${band}'] {`)
    expect(rule.get('--band')).toBe(`var(--temp-${band})`)
    expect(rule.get('--on-band')).toBe(`var(--on-temp-${band})`)
  }
})

it('paints badges and quick picks from the band, with a border in forced colors', () => {
  const app = readFileSync(new URL('./App.css', import.meta.url), 'utf8')
  const rule = /^:is\(\.badge, \.chip, [^{]*\[data-temp-band\] \{([^}]*)\}/m.exec(app)?.[1] ?? ''
  expect(rule).toMatch(/background:\s*var\(--band\)/)
  expect(rule).toMatch(/color:\s*var\(--on-band\)/)
  expect(app).toMatch(/@media \(forced-colors: active\) \{\s*:is\(\.badge, \.chip, \.presets button\)\[data-temp-band\] \{\s*border: 1px solid/)
})

it('keeps both night blocks the same', () => {
  expect([...palettes['OS night']]).toEqual([...palettes['Mode night']])
})

it('keeps page text readable on the darkest gingham square, where two stripes cross', () => {
  const stripe = /rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/.exec(light.get('--gingham') ?? '')
  expect(stripe).not.toBeNull()
  const [r, g, b, alpha] = (stripe ?? []).slice(1).map(Number)
  const over = (under: Rgb) => under.map((v, i) => v * (1 - alpha) + [r, g, b][i] * alpha)
  const darkest = over(over(rgb(light.get('--gingham-base') ?? '')))
  for (const name of ['--text', '--text-2', '--muted']) expect(contrast(rgb(light.get(name) ?? ''), darkest), name).toBeGreaterThanOrEqual(4.5)
})

it('never lets a picked colour repaint feed, diaper or sleep', () => {
  expect([...block(':is(:root, [data-sec])[data-accent] {').keys()].filter((name) => KINDS.some((k) => name.includes(k)))).toEqual([])
})

it('draws the top-bar "+" icon in the on-primary colour, not a fixed white', () => {
  const app = readFileSync(new URL('./App.css', import.meta.url), 'utf8')
  const rule = /\.log-plus \{([^}]*)\}/.exec(app)?.[1] ?? ''
  expect(rule).toMatch(/color:\s*var\(--on-primary\)/)
})

it('keeps the band colour on a picked temperature button and rings it, so colour is not the only cue', () => {
  const app = readFileSync(new URL('./App.css', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
  const rule = /\n\.presets button\[data-temp-band\]\[aria-pressed='true'\] \{([^}]*)\}/.exec(app)?.[1] ?? ''
  expect(rule).toMatch(/background:\s*var\(--band\)/)
  expect(rule).toMatch(/box-shadow:\s*inset 0 0 0 3px var\(--on-band\)/)
})

it('lets no tinted card repaint a temperature badge', () => {
  const app = readFileSync(new URL('./App.css', import.meta.url), 'utf8')
  const repaints = [...app.matchAll(/^(\.card[^{}\n]*\.badge\b[^{}\n]*)\{([^}]*)\}/gm)].filter(([, , body]) => /background|(?<!-)color:/.test(body))
  expect(repaints.length).toBeGreaterThan(0)
  for (const [, selector] of repaints) expect(selector).toContain('.badge:where(:not([data-temp-band]))')
})

const WIDGET_COLOR_MAP: readonly [string, string][] = [
  ['widget_surface', '--surface'],
  ['widget_feed_bg', '--feed'],
  ['widget_feed_fg', '--on-feed'],
  ['widget_diaper_bg', '--diaper'],
  ['widget_diaper_fg', '--on-diaper'],
  ['widget_sleep_bg', '--sleep'],
  ['widget_sleep_fg', '--on-sleep'],
]

function androidColors(relPath: string): Map<string, string> {
  const xml = readFileSync(new URL(relPath, import.meta.url), 'utf8')
  return new Map([...xml.matchAll(/<color\s+name="([^"]+)">([^<]+)<\/color>/g)].map((m) => [m[1], m[2].trim()]))
}

describe.each([
  ['light', '../android/app/src/main/res/values/colors.xml', palettes.light],
  ['night', '../android/app/src/main/res/values-night/colors.xml', palettes['OS night']],
] as const)('Android widget %s colours match index.css', (_, relPath, cssTokens) => {
  it.each(WIDGET_COLOR_MAP)('%s matches %s', (androidName, cssName) => {
    const colors = androidColors(relPath)
    expect(colors.get(androidName)?.toLowerCase()).toBe(cssTokens.get(cssName)?.toLowerCase())
  })
})

// Light and night photo modes: the photo sits under a --bg veil, so text on the page is checked against the veil
// over pure black and pure white photos (the two extremes), composited in sRGB the way the browser draws it.
describe.each([
  ['light', light],
  ['night', palettes['OS night']],
] as const)('%s photo background', (_, themeTokens) => {
  const photo = block(":root[data-bg='photo'] {")
  const veil = Number.parseFloat(photo.get('--bg-photo-veil-strength') ?? '') / 100
  const resolve = (token: string): string => {
    const value = photo.get(token) ?? themeTokens.get(token) ?? ''
    const ref = /^var\((--[\w-]+)\)$/.exec(value)
    return ref ? resolve(ref[1]) : value
  }
  const over = (photoRgb: Rgb): Rgb => rgb(resolve('--bg')).map((v, i) => v * veil + photoRgb[i] * (1 - veil))
  const PAGE_TEXT = ['--text', '--text-2', '--muted', '--primary', '--danger']

  it.each(PAGE_TEXT.flatMap((t) => [[t, 'black', [0, 0, 0]], [t, 'white', [255, 255, 255]]] as const))('%s over a %s photo is at least 4.5:1', (token, _, photoRgb) => {
    expect(contrast(rgb(resolve(token)), over([...photoRgb]))).toBeGreaterThanOrEqual(4.5)
  })
})

describe('a picked colour on the main button', () => {
  it.each(['#ffcc00', '#00ff88', '#4466ff', '#000000', '#ffffff', '#cc2255'])('reads the words on %s', (picked) => {
    const theme = themeVars({ ...DEFAULT_THEME, accent: picked })
    expect(contrast(rgb(theme.style['--button-ink']), rgb(theme.style['--accent']))).toBeGreaterThanOrEqual(TEXT_CONTRAST)
  })
})
