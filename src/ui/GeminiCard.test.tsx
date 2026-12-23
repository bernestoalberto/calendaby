import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { FeatureRow } from '../domain/features'
import { copyGeminiAddress, COPIED_MESSAGE, COPY_FAILED_MESSAGE, GEMINI_ADDRESS, GEMINI_EXAMPLES, geminiVisible } from './geminiGuide'
import { GeminiCard } from './GeminiCard'
import { GeminiSection } from './GeminiSection'

const ADDRESS = 'https://calendaby.vercel.app/api/mcp'
const noop = () => undefined
const row = (enabled: boolean): FeatureRow => ({ id: 'gemini', label: 'Gemini', hint: '', group: 'Profile', enabled })

describe('GeminiCard', () => {
  const html = renderToStaticMarkup(<GeminiCard />)

  it('shows the address, the four steps in order and the examples', () => {
    expect(GEMINI_ADDRESS).toBe(ADDRESS)
    expect(html).toContain(ADDRESS)
    const steps = ['Copy the address', 'Add a custom app', 'same account as Calendaby', 'type @'].map((text) => html.indexOf(text))
    expect(steps.every((at) => at >= 0)).toBe(true)
    expect(steps).toEqual([...steps].sort((a, b) => a - b))
    for (const example of GEMINI_EXAMPLES) expect(html).toContain(example)
  })

  it('states the limits and how to disconnect, with no speaker claim', () => {
    for (const text of ['18 or over', 'History on', 'only from a computer', 'confirm before saving', 'Disconnect', 'only hides the Gemini card']) expect(html).toContain(text)
    expect(html).not.toMatch(/hey google|speaker/i)
  })

  it('keeps an empty status area outside the copy button', () => {
    expect(html).toMatch(/<button type="button"[^>]*>Copy address<\/button><output[^>]*><\/output>/)
  })
})

describe('GeminiSection', () => {
  const section = (visible: boolean) => renderToStaticMarkup(<GeminiSection visible={visible} open onToggle={noop} />)

  it('is a tour target when visible and nothing when not', () => {
    expect(section(true)).toContain('data-tour="gemini"')
    expect(section(false)).toBe('')
  })

  it('is visible only when signed in with the switch on', () => {
    expect(geminiVisible(true, [row(true)])).toBe(true)
    expect(geminiVisible(true, [row(false)])).toBe(false)
    expect(geminiVisible(false, [row(true)])).toBe(false)
    expect(geminiVisible(undefined, [row(true)])).toBe(false)
  })
})

describe('copyGeminiAddress', () => {
  it('writes the address and reports success', async () => {
    const write = vi.fn(async () => undefined)
    expect(await copyGeminiAddress(write)).toBe(COPIED_MESSAGE)
    expect(write).toHaveBeenCalledExactlyOnceWith(ADDRESS)
  })

  it('reports a refused clipboard', async () => {
    expect(await copyGeminiAddress(() => Promise.reject(new Error('denied')))).toBe(COPY_FAILED_MESSAGE)
  })
})
