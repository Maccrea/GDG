import sampleResponses from './sample_responses.json'
import { ApiError } from '../types/api'
import type { AgentRun, AgentRunStatus } from '../types/agent'

type FixtureEndpoint = {
  status_code: number
  response?: unknown
  events?: Array<{ event: string; data: unknown }>
}

type FixtureEntry = {
  name: string
  endpoint: FixtureEndpoint
}

type RecordValue = Record<string, unknown>

const fixtures: FixtureEntry[] = Object.entries(sampleResponses.endpoints).map(([name, value]) => ({
  name,
  endpoint: value as FixtureEndpoint,
}))

let runs: AgentRun[] = []
let resolvedApprovals = new Set<string>()

function isRecord(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function payloadRecord(value: unknown): RecordValue {
  return isRecord(value) ? value : {}
}

function normalizePath(path: string): string {
  return path.replace(/^\/api\/v1(?=\/)/, '')
}

function routeMatches(template: string, pathname: string): boolean {
  const expected = normalizePath(template).split('/').filter(Boolean)
  const actual = normalizePath(pathname).split('/').filter(Boolean)
  return expected.length === actual.length && expected.every((segment, index) =>
    segment.startsWith(':') || segment === actual[index],
  )
}

function findFixture(method: string, pathname: string, scenario?: string): FixtureEndpoint | undefined {
  const matches = fixtures.flatMap(({ name, endpoint }) => {
    const separator = name.indexOf(' ')
    if (separator < 0 || name.slice(0, separator) !== method) return []
    const endpointName = name.slice(separator + 1)
    const annotation = endpointName.match(/\(([^)]+)\)$/)?.[1]
    const template = endpointName.replace(/\s+\([^)]+\)$/, '').split('?')[0]
    if (!routeMatches(template, pathname)) return []
    if (annotation && scenario && !annotation.includes(scenario)) return []
    return [{ endpoint, score: annotation && scenario ? 1 : 0 }]
  })
  return matches.sort((a, b) => b.score - a.score)[0]?.endpoint
}

function responseFor(endpoint: FixtureEndpoint | undefined, method: string, pathname: string) {
  if (!endpoint) throw new ApiError(`Contoh response tidak tersedia: ${method} ${pathname}`, 404, 'fixture_not_found')
  if (endpoint.status_code >= 400) {
    throw new ApiError(`Contoh response gagal dengan status ${endpoint.status_code}.`, endpoint.status_code)
  }
  return clone(endpoint.response)
}

export function updateMockRunStatus(runId: string, status: AgentRunStatus) {
  const run = runs.find((item) => item.id === runId)
  if (run) {
    run.status = status
    if (['awaiting_approval', 'completed', 'failed', 'cancelled'].includes(status)) {
      run.finishedAt = new Date().toISOString()
    }
  }
}

export function getMockAgentStreamEvents() {
  return findFixture('GET', '/agent/runs/mock/stream')?.events ?? []
}

export async function handleMockRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  await new Promise((resolve) => window.setTimeout(resolve, 60))
  const url = new URL(path, window.location.origin)
  const pathname = url.pathname
  const input = payloadRecord(body)
  const endpoint = findFixture(method, pathname, typeof input.scenario === 'string' ? input.scenario : undefined)

  if (method === 'POST' && pathname === '/auth/login') {
    const response = responseFor(endpoint, method, pathname)
    if (isRecord(response)) response.access_token = `mock-token-${String(input.email ?? 'manager')}`
    return response as T
  }

  if (method === 'POST' && pathname === '/agent/runs') {
    const fixtureResponse = responseFor(endpoint, method, pathname)
    const run: AgentRun = {
      id: `RUN-${Date.now()}`,
      goal: String(input.goal ?? ''),
      trigger: input.trigger === 'simulation' ? 'simulation' : 'manual',
      status: 'queued',
      startedAt: new Date().toISOString(),
      steps: [],
    }
    runs = [run, ...runs]
    return { ...payloadRecord(fixtureResponse), run_id: run.id } as T
  }

  if (method === 'GET' && pathname === '/agent/runs') {
    const response = payloadRecord(responseFor(endpoint, method, pathname))
    return { ...response, data: [...(Array.isArray(response.data) ? response.data : []), ...runs] } as T
  }

  if (method === 'GET' && pathname.startsWith('/agent/runs/')) {
    const runId = pathname.split('/')[3]
    const run = runs.find((item) => item.id === runId)
    if (run) return run as T
  }

  if (method === 'POST' && pathname.endsWith('/cancel') && pathname.startsWith('/agent/runs/')) {
    const runId = pathname.split('/')[3]
    updateMockRunStatus(runId, 'cancelled')
    return { status: 'cancelled' } as T
  }

  if (method === 'GET' && pathname === '/approvals') {
    const response = payloadRecord(responseFor(endpoint, method, pathname))
    const approvals = Array.isArray(response.data)
      ? response.data.filter((approval) => !isRecord(approval) || !resolvedApprovals.has(String(approval.id)))
      : []
    return { ...response, data: approvals } as T
  }

  if (method === 'GET' && pathname.startsWith('/approvals/')) {
    return responseFor(endpoint, method, pathname) as T
  }

  if (method === 'POST' && pathname.startsWith('/approvals/')) {
    const approvalId = pathname.split('/')[2]
    resolvedApprovals.add(approvalId)
    const response = responseFor(endpoint, method, pathname)
    if (isRecord(response) && isRecord(response.approval)) response.approval.id = approvalId
    return response as T
  }

  if (method === 'POST' && pathname === '/dev/simulate' && input.scenario === 'reset') {
    runs = []
    resolvedApprovals = new Set<string>()
    return { ok: true, scenario: 'reset' } as T
  }

  return responseFor(endpoint, method, pathname) as T
}
