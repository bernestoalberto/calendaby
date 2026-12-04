import { Capacitor } from '@capacitor/core'

const ANDROID_PLATFORM = 'android'

/** True only inside the Android app, never in a browser on an Android phone. */
export const isAndroidNative = (): boolean => Capacitor.isNativePlatform() && Capacitor.getPlatform() === ANDROID_PLATFORM
