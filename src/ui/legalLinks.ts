import { Capacitor } from '@capacitor/core'

export const PRIVACY_URL = Capacitor.isNativePlatform() ? 'https://calendaby.vercel.app/privacy.html' : '/privacy.html'
export const TERMS_URL = Capacitor.isNativePlatform() ? 'https://calendaby.vercel.app/terms.html' : '/terms.html'
