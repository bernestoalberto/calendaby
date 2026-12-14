const DAY_PART_WIDTH = 2

const pad = (n: number) => String(n).padStart(DAY_PART_WIDTH, '0')

/** The local calendar day of `d` as `YYYY-MM-DD`. */
export const dayKey = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
