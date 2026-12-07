import { describe, expect, it, vi } from 'vitest'
import { verifyHumanRequest } from './botid.js'

const makeReq = () =>
  new Request('https://calendaby.app/api/agent', {
    method: 'POST',
    headers: { 'x-botid-token': 'tok-123' },
  })

describe('verifyHumanRequest', () => {
  it('allows requests without calling checkBotId when not running on Vercel', async () => {
    const check = vi.fn()
    const ok = await verifyHumanRequest(makeReq(), { isVercel: false, check })
    expect(ok).toBe(true)
    expect(check).not.toHaveBeenCalled()
  })

  it('allows human requests on Vercel and forwards headers and extraAllowedHosts', async () => {
    const check = vi.fn().mockResolvedValue({ isHuman: true, isBot: false, isVerifiedBot: false, bypassed: false })
    const ok = await verifyHumanRequest(makeReq(), {
      isVercel: true,
      extraAllowedHosts: ['capacitor://localhost'],
      check,
    })
    expect(ok).toBe(true)
    expect(check).toHaveBeenCalledWith({
      advancedOptions: {
        checkLevel: 'basic',
        headers: { 'x-botid-token': 'tok-123' },
        extraAllowedHosts: ['capacitor://localhost'],
      },
    })
  })

  it('blocks unbypassed bots on Vercel', async () => {
    const check = vi.fn().mockResolvedValue({ isHuman: false, isBot: true, isVerifiedBot: false, bypassed: false })
    expect(await verifyHumanRequest(makeReq(), { isVercel: true, check })).toBe(false)
  })

  it('allows bypassed requests even when flagged as bot', async () => {
    const check = vi.fn().mockResolvedValue({ isHuman: false, isBot: true, isVerifiedBot: false, bypassed: true })
    expect(await verifyHumanRequest(makeReq(), { isVercel: true, check })).toBe(true)
  })

  it('fails closed when checkBotId throws on Vercel', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const check = vi.fn().mockRejectedValue(new Error('oidc unavailable'))
    expect(await verifyHumanRequest(makeReq(), { isVercel: true, check })).toBe(false)
    errSpy.mockRestore()
  })
})
