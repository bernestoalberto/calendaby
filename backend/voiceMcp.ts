import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { z } from 'zod'
import type { SharedStore } from './household.js'
import { voiceLog, voiceUndo } from './voice.js'
import { voiceNext, voiceToday } from './voiceAnswers.js'
import type { VoiceRequest } from './voice.model.js'

const SERVER_INFO = { name: 'calendaby', title: 'Calendaby', version: '1.0.0' }
const MAX_SAID_LENGTH = 500

const VOICE_INSTRUCTIONS =
  "Calendaby is the family's baby log. Use log_baby_event whenever the parent reports a feed, diaper, sleep, wake, medicine, " +
  "pumping or measurement, passing their words as they said them. Read each tool's reply back to the parent as it is. " +
  'Calendaby is a tracker, not a doctor: for anything worrying, tell the parent to call their pediatrician.'

const TOOLS = {
  log: {
    name: 'log_baby_event',
    title: 'Log a baby entry',
    description:
      'Saves what the parent says happened, such as "she drank 4 ounces", "wet and dirty diaper", "she fell asleep at 2", ' +
      '"woke up", "gave vitamin D". Times like "at 3" or "20 minutes ago" are understood. Replies with what was saved.',
  },
  undo: {
    name: 'undo_last_entry',
    title: 'Undo the last entry',
    description: 'Removes the last entry this parent logged by voice in the past 10 minutes, for example after "undo" or "that was wrong".',
  },
  today: {
    name: 'get_today_summary',
    title: "Today's summary",
    description: 'When the baby last ate, whether the baby is asleep now, and today\'s feeds, sleep and diapers so far.',
  },
  next: {
    name: 'get_upcoming_predictions',
    title: 'What comes next',
    description: "The baby's expected next nap, wake, feed and bedtime as time ranges, from the family's own logs.",
  },
} as const

const spoken = (text: string) => ({ content: [{ type: 'text' as const, text }] })

/** The MCP tools a voice assistant calls for one signed-in parent. `clock` is fixed in tests. */
export function voiceServer(store: SharedStore, who: Omit<VoiceRequest, 'now'>, clock: () => Date = () => new Date()): McpServer {
  const server = new McpServer(SERVER_INFO, { instructions: VOICE_INSTRUCTIONS })
  const request = () => ({ ...who, now: clock() })
  const { log, undo, today, next } = TOOLS

  server.registerTool(
    log.name,
    {
      title: log.title,
      description: log.description,
      inputSchema: { text: z.string().trim().min(1).max(MAX_SAID_LENGTH).describe("The parent's words, as said") },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async ({ text }) => spoken((await voiceLog(store, { ...request(), text })).reply),
  )
  server.registerTool(
    undo.name,
    { title: undo.title, description: undo.description, annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false } },
    async () => spoken((await voiceUndo(store, request())).reply),
  )
  server.registerTool(
    today.name,
    { title: today.title, description: today.description, annotations: { readOnlyHint: true, openWorldHint: false } },
    async () => spoken(await voiceToday(store, request())),
  )
  server.registerTool(
    next.name,
    { title: next.title, description: next.description, annotations: { readOnlyHint: true, openWorldHint: false } },
    async () => spoken(await voiceNext(store, request())),
  )
  return server
}

/** Answers one MCP HTTP request. Stateless: every request gets its own server, so serverless instances share nothing. */
export async function handleVoiceMcp(request: Request, store: SharedStore, who: Omit<VoiceRequest, 'now'>): Promise<Response> {
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await voiceServer(store, who).connect(transport)
  return transport.handleRequest(request)
}
