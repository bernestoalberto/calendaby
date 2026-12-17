const ID_BYTES = 16
const HEX_RADIX = 16
const HEX_WIDTH = 2

/** A random hex id. crypto.randomUUID exists only on https or localhost; getRandomValues works everywhere. */
export function randomId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(ID_BYTES)), (b) => b.toString(HEX_RADIX).padStart(HEX_WIDTH, '0')).join('')
}
