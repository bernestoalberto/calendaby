/// <reference path="./build-info.d.ts" />
import type { BuildInfo } from './domain/sync.model'

const UNKNOWN = 'dev'

/** Which build this phone runs; falls back when the bundler did not inject the values. */
export const BUILD_INFO: BuildInfo = {
  sha: typeof __BUILD_SHA__ === 'string' ? __BUILD_SHA__ : UNKNOWN,
  date: typeof __BUILD_DATE__ === 'string' ? __BUILD_DATE__ : UNKNOWN,
}

/** One label per build; a change means skipped sync entries may now be readable. */
export const BUILD_LABEL = `${BUILD_INFO.sha} ${BUILD_INFO.date}`
