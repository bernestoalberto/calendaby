import { describe, expect, it } from 'vitest'
import { appReturnUrl, signInReturnPage } from './signInReturn'

const BASE = 'https://calendaby.vercel.app/api/signin-callback'

describe('sign-in return page', () => {
  it('passes only the code, state and error to the app', () => {
    expect(appReturnUrl(`${BASE}?code=c1&state=s1&evil=x`)).toBe('com.eabonet.calendaby:/clerk-callback?code=c1&state=s1')
    expect(appReturnUrl(`${BASE}?error=access_denied`)).toBe('com.eabonet.calendaby:/clerk-callback?error=access_denied')
  })

  it('links back to the app with the values escaped', async () => {
    const res = signInReturnPage(`${BASE}?code=a%22%3E%3Cscript%3E&state=s`)
    const html = await res.text()
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(html).not.toContain('<script>')
    expect(html).toContain('href="com.eabonet.calendaby:/clerk-callback?code=a%22%3E%3Cscript%3E&amp;state=s"')
  })
})
