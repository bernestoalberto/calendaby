// Renders the owner's logo (assets/logo-source.jpg) and the SVG sources in assets/ to every icon and
// splash the app ships: PWA, Android and iOS. Uses headless Edge or Chrome instead of an image library.
// Run after changing assets/:  node scripts/make-icons.mjs
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const LOGO_SOURCE = 'assets/logo-source.png'
const LOGO_SOURCE_SIZE = 1024
/** Square crops of the source (x, y, side). The wreath spans the center of the 1024x1024 canvas. */
const CROP_TIGHT = { x: 162, y: 150, side: 700 } // wreath fills most of the square
const CROP_SAFE = { x: 0, y: 0, side: 1024 } // whole wreath inside the central 66% circle
const SPLASH_LIGHT_BG = '#fffdfd'
const SPLASH_DARK_BG = '#16131a'
const SPLASH_LOGO_SHARE = 0.32 // logo side relative to the shorter splash edge
const ROUNDED_RADIUS = '22%'
const ROUND_RADIUS = '50%'
const ANDROID_DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }
const ANDROID_LEGACY_DP = 48
const ANDROID_ADAPTIVE_DP = 108
const SPLASH_SIZES = {
  'drawable': [480, 320],
  'drawable-port-mdpi': [320, 480],
  'drawable-port-hdpi': [480, 800],
  'drawable-port-xhdpi': [720, 1280],
  'drawable-port-xxhdpi': [960, 1600],
  'drawable-port-xxxhdpi': [1280, 1920],
  'drawable-land-mdpi': [480, 320],
  'drawable-land-hdpi': [800, 480],
  'drawable-land-xhdpi': [1280, 720],
  'drawable-land-xxhdpi': [1600, 960],
  'drawable-land-xxxhdpi': [1920, 1280],
}
const IOS_ICON_SIZE = 1024
const IOS_SPLASH_SIZE = 2732

const browser = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find(existsSync)
if (!browser) {
  console.error('Needs Edge or Chrome installed to render the icons.')
  process.exit(1)
}

const work = mkdtempSync(join(tmpdir(), 'calendaby-icons-'))
const logoUrl = pathToFileURL(join(process.cwd(), LOGO_SOURCE)).href

/** Screenshots an HTML body into a w x h PNG with a transparent page background. */
function shoot(body, out, w, h, bg = 'transparent') {
  const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;width:${w}px;height:${h}px;background:${bg};overflow:hidden;display:grid;place-items:center}</style>${body}`
  const page = join(work, `${out.replaceAll(/\W/g, '_')}.html`)
  writeFileSync(page, html)
  mkdirSync(dirname(out), { recursive: true })
  const res = spawnSync(
    browser,
    ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--default-background-color=00000000', `--window-size=${w},${h}`, `--screenshot=${join(process.cwd(), out)}`, pathToFileURL(page).href],
    { stdio: 'ignore' },
  )
  if (res.status !== 0 || !existsSync(out)) throw new Error(`Could not render ${out}`)
}

/** A `side` px square showing `crop` of the logo, its corners clipped to `radius`. */
function logoBox(side, crop, radius = '0', extra = '') {
  const scale = side / crop.side
  return `<div style="width:${side}px;height:${side}px;border-radius:${radius};background:url('${logoUrl}') no-repeat;background-size:${LOGO_SOURCE_SIZE * scale}px;background-position:${-crop.x * scale}px ${-crop.y * scale}px;${extra}"></div>`
}

const logo = (out, side, crop, radius, bg = 'transparent') => shoot(logoBox(side, crop, radius), out, side, side, bg)
const svg = (out, source, side) =>
  shoot(`<img style="width:${side}px;height:${side}px" src="data:image/svg+xml;base64,${readFileSync(join('assets', source)).toString('base64')}">`, out, side, side)

function splash(out, w, h, bg, badge) {
  const side = Math.round(Math.min(w, h) * SPLASH_LOGO_SHARE)
  const extra = badge ? `box-shadow:0 0 0 ${Math.round(side * 0.04)}px #2a2530` : ''
  shoot(logoBox(side, CROP_TIGHT, badge ? ROUNDED_RADIUS : ROUND_RADIUS, extra), out, w, h, bg)
}

// PWA and browser
logo('public/icon-192.png', 192, CROP_TIGHT)
logo('public/icon-512.png', 512, CROP_TIGHT)
logo('public/icon-maskable-512.png', 512, CROP_SAFE)
logo('public/apple-touch-icon.png', 512, CROP_SAFE)
logo('public/favicon.png', 64, CROP_TIGHT)
logo('public/logo-96.png', 96, CROP_TIGHT)

// Android launcher: legacy square and round icons, adaptive foreground and monochrome (108dp canvas)
const res = 'android/app/src/main/res'
for (const [d, dp] of Object.entries(ANDROID_DENSITIES)) {
  logo(`${res}/mipmap-${d}/ic_launcher.png`, ANDROID_LEGACY_DP * dp, CROP_TIGHT, ROUNDED_RADIUS)
  logo(`${res}/mipmap-${d}/ic_launcher_round.png`, ANDROID_LEGACY_DP * dp, CROP_TIGHT, ROUND_RADIUS)
  logo(`${res}/mipmap-${d}/ic_launcher_foreground.png`, ANDROID_ADAPTIVE_DP * dp, CROP_SAFE)
  svg(`${res}/mipmap-${d}/ic_launcher_monochrome.png`, 'icon-monochrome.svg', ANDROID_ADAPTIVE_DP * dp)
}
for (const [dir, [w, h]] of Object.entries(SPLASH_SIZES)) splash(`${res}/${dir}/splash.png`, w, h, SPLASH_LIGHT_BG, false)

// iOS
logo('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', IOS_ICON_SIZE, CROP_TIGHT)
const iosSplash = 'ios/App/App/Assets.xcassets/Splash.imageset'
splash(`${iosSplash}/splash-2732x2732.png`, IOS_SPLASH_SIZE, IOS_SPLASH_SIZE, SPLASH_LIGHT_BG, false)
splash(`${iosSplash}/splash-2732x2732-1.png`, IOS_SPLASH_SIZE, IOS_SPLASH_SIZE, SPLASH_LIGHT_BG, false)
splash(`${iosSplash}/splash-2732x2732-2.png`, IOS_SPLASH_SIZE, IOS_SPLASH_SIZE, SPLASH_DARK_BG, true)

console.log('Icons and splash screens regenerated. Run npm run android:install to see them.')
