import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { AgentName, type AgentDefinition } from './memory.model.ts'

const DIR = new URL('../../.claude/agents/', import.meta.url)
// A whole MCP tool: server and tool, so neither a bare server nor a wildcard.
const MCP_TOOL = /^mcp__[A-Za-z0-9-]+(?:_[A-Za-z0-9-]+)*__\w+$/
const BROWSER_TOOLS = ['navigate', 'snapshot', 'click', 'type', 'fill_form', 'select_option', 'press_key', 'wait_for', 'resize', 'take_screenshot', 'console_messages', 'close']
  .map((tool) => `mcp__playwright__browser_${tool}`)

function definition(file: string): AgentDefinition {
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(new URL(file, DIR), 'utf8'))?.[1] ?? ''
  const field = (key: string) => new RegExp(`^${key}:[ \t]*(.*?)[ \t\r]*$`, 'm').exec(front)?.[1] ?? ''
  return { file, name: field('name'), tools: field('tools').split(',').map((tool) => tool.trim()).filter(Boolean) }
}

const definitions = readdirSync(DIR).filter((file) => file.endsWith('.md')).map(definition)
const toolsOf = (name: string) => definitions.find((agent) => agent.name === name)?.tools

describe('agent definitions', () => {
  it('covers every agent name but master', () => {
    assert.deepEqual(definitions.map((agent) => agent.name).sort(), AgentName.options.filter((name) => name !== 'master').sort())
  })

  for (const { file, name, tools } of definitions) {
    it(`${file} has a known name and an explicit, narrow tool list`, () => {
      assert.equal(AgentName.safeParse(name).success, true, `unknown name "${name}"`)
      assert.equal(file, `${name}.md`)
      assert.notEqual(tools.length, 0, 'no tools: line')
      for (const tool of tools) {
        assert.doesNotMatch(tool, /\*/)
        if (tool.startsWith('mcp__')) assert.match(tool, MCP_TOOL)
      }
    })
  }

  it('keeps standards-reviewer read-only', () => {
    assert.deepEqual(toolsOf('standards-reviewer'), ['Read', 'Grep', 'Glob', 'PowerShell', 'Skill', 'ToolSearch', 'mcp__claude-vscode__getDiagnostics'])
  })

  it('gives simplifier and dead-code-remover editing tools and diagnostics', () => {
    const editing = ['Read', 'Edit', 'Write', 'Grep', 'Glob', 'PowerShell', 'Skill', 'ToolSearch', 'mcp__claude-vscode__getDiagnostics']
    assert.deepEqual(toolsOf('simplifier'), editing)
    assert.deepEqual(toolsOf('dead-code-remover'), editing)
  })

  it('gives implementer, lint-checker and browser-tester the planned lists', () => {
    assert.deepEqual(toolsOf('implementer'), ['Read', 'Edit', 'Write', 'Grep', 'Glob', 'PowerShell', 'Skill'])
    assert.deepEqual(toolsOf('lint-checker'), ['PowerShell', 'Read', 'ToolSearch', 'mcp__claude-vscode__getDiagnostics'])
    assert.deepEqual(toolsOf('browser-tester'), ['Read', 'Glob', 'PowerShell', 'ToolSearch', ...BROWSER_TOOLS])
  })
})
