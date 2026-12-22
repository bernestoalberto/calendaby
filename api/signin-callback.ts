import { signInReturnPage } from '../backend/signInReturn.js'

/** Clerk's redirect address for the Android app's sign-in; hands the code back to the app by deep link. */
export function GET(request: Request): Response {
  return signInReturnPage(request.url)
}
