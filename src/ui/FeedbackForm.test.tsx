import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FEEDBACK_BODY_MAX, FEEDBACK_TITLE_MAX, FeedbackInputSchema } from '../domain/feedback'
import { FeedbackForm } from './FeedbackForm'

describe('FeedbackForm', () => {
  it('asks a signed-out parent to sign in and shows no form', () => {
    const html = renderToStaticMarkup(<FeedbackForm signedIn={false} />)
    expect(html).toContain('Sign in under Account')
    expect(html).not.toContain('<form')
  })

  it('shows a labelled title and message, both required and limited, with a status area', () => {
    const html = renderToStaticMarkup(<FeedbackForm signedIn />)
    expect(html).toContain('<form')
    expect(html).toContain('<h3')
    expect(html).toMatch(new RegExp(`<input[^>]*name="title"[^>]*maxLength="${FEEDBACK_TITLE_MAX}"|<input[^>]*maxLength="${FEEDBACK_TITLE_MAX}"[^>]*name="title"`, 'i'))
    expect(html).toMatch(new RegExp(`<textarea[^>]*maxLength="${FEEDBACK_BODY_MAX}"`, 'i'))
    expect(html.match(/required=""/g)).toHaveLength(2)
    expect(html).toContain('<output')
    expect(html).toContain('Send feedback')
  })
})

describe('FeedbackInputSchema', () => {
  it('trims, needs both parts and refuses long text or extra fields', () => {
    expect(FeedbackInputSchema.parse({ title: '  Idea ', body: ' more naps ' })).toEqual({ title: 'Idea', body: 'more naps' })
    expect(FeedbackInputSchema.safeParse({ title: ' ', body: 'x' }).success).toBe(false)
    expect(FeedbackInputSchema.safeParse({ title: 'x', body: '' }).success).toBe(false)
    expect(FeedbackInputSchema.safeParse({ title: 'x'.repeat(FEEDBACK_TITLE_MAX + 1), body: 'x' }).success).toBe(false)
    expect(FeedbackInputSchema.safeParse({ title: 'x', body: 'x', extra: 1 }).success).toBe(false)
  })
})
