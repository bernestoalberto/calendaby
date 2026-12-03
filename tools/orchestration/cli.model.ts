export type CliIo = {
  readFile: (path: string) => Promise<string>
  writeFile?: (path: string, content: string) => Promise<void>
}

export type CliResult = {
  code: 0 | 1 | 2
  output: string
}
