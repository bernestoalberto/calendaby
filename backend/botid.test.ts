import { describe, expect, it, vi } from 'vitest'
import { verifyHumanRequest } from './botid.js'

const GOOD_JWT = 'header.payload.signature'
const DEV_TOKEN = `dev_${'a'.repeat(64)}`
const NATIVE_ORIGIN = 'https://localhost'
const CAPACITOR_ORIGIN = 'capacitor://localhost'
const WEB_ORIGIN = 'https://calendaby.app'

const verify = (token: string) => Promise.resolve(token === GOOD_JWT ? 'user_1' : null)

const nativeReq = (authorization?: string, origin = NATIVE_ORIGIN) =>
  new Request('https://calendaby.app/api/backend/listAppointments', {
    method: 'POST',
    headers: { origin, ...(authorization === undefined ? {} : { authorization }) },
  })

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

describe('verifyHumanRequest for native app requests', () => {
  const botVerdict = { isHuman: false, isBot: true, isVerifiedBot: false, bypassed: false }
  const blockingCheck = () => vi.fn().mockResolvedValue(botVerdict)

  it.each([NATIVE_ORIGIN, CAPACITOR_ORIGIN])('skips BotID for %s with a verified Clerk session', async (origin) => {
    const check = blockingCheck()
    expect(await verifyHumanRequest(nativeReq(`Bearer ${GOOD_JWT}`, origin), { isVercel: true, check, verify })).toBe(
      true,
    )
    expect(check).not.toHaveBeenCalled()
  })

  it.each([
    ['a forged JWT', 'Bearer forged.jwt.token'],
    ['an empty header', ''],
    ['an empty bearer', 'Bearer '],
    ['a non-Bearer scheme', `Basic ${GOOD_JWT}`],
  ])('does not skip BotID for a native origin with %s', async (_label, authorization) => {
    const check = blockingCheck()
    expect(await verifyHumanRequest(nativeReq(authorization), { isVercel: true, check, verify })).toBe(false)
    expect(check).toHaveBeenCalledOnce()
  })

  it('does not skip BotID for a native origin with no Authorization header', async () => {
    const check = blockingCheck()
    expect(await verifyHumanRequest(nativeReq(), { isVercel: true, check, verify })).toBe(false)
    expect(check).toHaveBeenCalledOnce()
  })

  it('skips BotID for a native origin with a dev_ device token', async () => {
    const check = blockingCheck()
    expect(await verifyHumanRequest(nativeReq(`Bearer ${DEV_TOKEN}`), { isVercel: true, check, verify })).toBe(true)
    expect(check).not.toHaveBeenCalled()
  })

  it('does not skip BotID for a malformed device token', async () => {
    const check = blockingCheck()
    expect(await verifyHumanRequest(nativeReq('Bearer dev_short'), { isVercel: true, check, verify })).toBe(false)
    expect(check).toHaveBeenCalledOnce()
  })

  it('does not skip BotID for a web origin with a device token', async () => {
    const check = blockingCheck()
    expect(
      await verifyHumanRequest(nativeReq(`Bearer ${DEV_TOKEN}`, WEB_ORIGIN), { isVercel: true, check, verify }),
    ).toBe(false)
    expect(check).toHaveBeenCalledOnce()
  })

  it('never asks Clerk about a dev_ device token', async () => {
    const spyVerify = vi.fn(verify)
    await verifyHumanRequest(nativeReq(`Bearer ${DEV_TOKEN}`), { isVercel: true, check: blockingCheck(), verify: spyVerify })
    expect(spyVerify).not.toHaveBeenCalled()
  })

  it('does not skip BotID for a web origin even with a valid JWT', async () => {
    const check = blockingCheck()
    expect(await verifyHumanRequest(nativeReq(`Bearer ${GOOD_JWT}`, WEB_ORIGIN), { isVercel: true, check, verify })).toBe(
      false,
    )
    expect(check).toHaveBeenCalledOnce()
  })

  it('does not skip BotID when the verifier throws', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const check = blockingCheck()
    const throwing = vi.fn().mockRejectedValue(new Error('clerk down'))
    expect(await verifyHumanRequest(nativeReq(`Bearer ${GOOD_JWT}`), { isVercel: true, check, verify: throwing })).toBe(
      false,
    )
    expect(check).toHaveBeenCalledOnce()
    errSpy.mockRestore()
  })

  it('does not skip BotID when no verifier and no CLERK_SECRET_KEY are configured', async () => {
    const check = blockingCheck()
    expect(await verifyHumanRequest(nativeReq(`Bearer ${GOOD_JWT}`), { isVercel: true, check })).toBe(false)
    expect(check).toHaveBeenCalledOnce()
  })

  it('still lets a native human through BotID when the session is not verified', async () => {
    const check = vi.fn().mockResolvedValue({ isHuman: true, isBot: false, isVerifiedBot: false, bypassed: false })
    expect(await verifyHumanRequest(nativeReq('Bearer forged'), { isVercel: true, check, verify })).toBe(true)
  })
})
