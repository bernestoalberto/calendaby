/** The one copy of the Gemini instructions, shown on the Profile card and given to the assistant through the app guide. */
export const GEMINI_STEPS: readonly string[] = [
  'Copy the address with the "Copy address" button.',
  'On a computer, open gemini.google.com > Settings > Connected Apps > Add a custom app. If Connected Apps is missing, look under Personal Intelligence.',
  'Paste the address, choose Next, and sign in with the same account as Calendaby.',
  'In Gemini on the web or phone, type @, choose Calendaby, and say what happened.',
]
export const GEMINI_LIMITS =
  'Google requires a personal Google account, 18 or over, in the US, in English, with History on. You can connect only from a computer. Gemini asks you to confirm before saving.'
export const GEMINI_DISCONNECT =
  'To disconnect, open Settings > Connected Apps > Calendaby in Gemini and turn it off or choose Disconnect. Turning off the Gemini switch in Features only hides the Gemini card.'
