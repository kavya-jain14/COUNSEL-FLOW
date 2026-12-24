import {
  CONTRACT_VERSION,
  auditStrategyResponseSchema,
  lockStrategyResponseSchema,
  strategyGenerateResponseSchema,
  type AuditResult,
  type Resolution,
  type StrategyItem,
} from '@counselflow/contracts'
import type { CandidateProfile } from '../types'
import type { AuthorityId } from '../data/authorities'
import { nextRequestId, profileRevisionFor, listRevisionFor } from '../features/contracts'
import { toPayload } from '../lib/validation'

const API_BASE = import.meta.env.VITE_API_URL ?? ''
const TOKEN_KEY = 'counselflow-workspace-token'

function workspaceToken(): string {
  let token = localStorage.getItem(TOKEN_KEY)
  if (!token) {
    token = crypto.randomUUID()
    localStorage.setItem(TOKEN_KEY, token)
  }
  return token
}

async function post(path: string, body: object, authority: AuthorityId) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Counselling-Authority': authority,
      'X-Workspace-Token': workspaceToken(),
    },
    body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.message ?? 'CounselFlow server request failed.')
  return result
}

export async function generateStrategy(profile: CandidateProfile, authority: AuthorityId) {
  const payload = toPayload(profile)
  return strategyGenerateResponseSchema.parse(await post('/api/strategy/generate', {
    contractVersion: CONTRACT_VERSION,
    requestId: nextRequestId('generate'),
    profileRevision: profileRevisionFor(payload),
    profile: payload,
  }, authority))
}

export async function auditStrategy(
  profile: CandidateProfile, items: StrategyItem[], resolutions: Resolution[],
  previousRunId: number, authority: AuthorityId,
): Promise<AuditResult> {
  const payload = toPayload(profile)
  const response = auditStrategyResponseSchema.parse(await post('/api/strategy/audit', {
    contractVersion: CONTRACT_VERSION,
    requestId: nextRequestId('audit'),
    profileRevision: profileRevisionFor(payload),
    listRevision: listRevisionFor(items),
    previousRunId,
    profile: payload,
    items,
    resolutions,
  }, authority))
  return response.audit
}

export async function lockStrategy(
  profile: CandidateProfile, items: StrategyItem[], resolutions: Resolution[],
  audit: AuditResult, authority: AuthorityId,
) {
  const payload = toPayload(profile)
  return lockStrategyResponseSchema.parse(await post('/api/strategy/lock', {
    contractVersion: CONTRACT_VERSION,
    requestId: nextRequestId('lock'),
    profileRevision: profileRevisionFor(payload),
    listRevision: listRevisionFor(items),
    profile: payload,
    items,
    resolutions,
    audit,
  }, authority))
}

export async function deleteWorkspace(): Promise<void> {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token) {
    const response = await fetch(`${API_BASE}/api/workspace`, {
      method: 'DELETE',
      headers: { 'X-Workspace-Token': token },
    })
    if (!response.ok) throw new Error('Could not erase the server workspace. Please retry.')
  }
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem('counselflow-draft-v1')
}
