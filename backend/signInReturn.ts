const APP_RETURN_URI = 'com.eabonet.calendaby:/clerk-callback'
const PASSED_PARAMS = ['code', 'state', 'error']

/** The app deep link carrying only Clerk's code, state and error from the callback address. */
export function appReturnUrl(requestUrl: string): string {
  const from = new URL(requestUrl).searchParams
  const to = new URLSearchParams()
  for (const name of PASSED_PARAMS) {
    const value = from.get(name)
    if (value) to.set(name, value)
  }
  return `${APP_RETURN_URI}?${to.toString()}`
}

const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/**
 * Clerk only accepts web redirect addresses, so it returns here and this page hands the parent back to the app.
 * Chrome may block the automatic jump without a tap, so the button stays as a fallback.
 */
export function signInReturnPage(requestUrl: string): Response {
  const target = escapeHtml(appReturnUrl(requestUrl))
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="0;url=${target}">
<title>Back to Calendaby</title>
<style>body{font-family:system-ui,sans-serif;display:grid;place-content:center;min-height:90vh;text-align:center;gap:16px}a{padding:12px 24px;border-radius:999px;background:#5b4b8a;color:#fff;text-decoration:none}</style>
</head>
<body>
<p>Signed in. Returning to Calendaby…</p>
<a href="${target}">Open Calendaby</a>
</body>
</html>`
  return new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' },
  })
}
