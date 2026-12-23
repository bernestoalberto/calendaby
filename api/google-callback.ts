import { GOOGLE_RETURN_URI, signInReturnPage } from '../backend/signInReturn.js'

/** Google's redirect address for the phone's Gmail and Calendar connect; hands the code back to the app by deep link. */
export function GET(request: Request): Response {
  return signInReturnPage(request.url, GOOGLE_RETURN_URI)
}
