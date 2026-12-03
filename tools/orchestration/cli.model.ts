export type CliIo = {
  readFile: (path: string) => Promise<string>
}

export type CliResult = {
  code: 0 | 1 | 2
  output: string
}
