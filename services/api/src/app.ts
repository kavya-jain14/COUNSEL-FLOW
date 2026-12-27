import { createHash, randomUUID } from 'node:crypto'
import express from 'express'
import type { Collection } from 'mongodb'
import { z } from 'zod'
import {
  CONTRACT_VERSION,
  auditStrategyRequestSchema,
  auditStrategyResponseSchema,
  lockStrategyRequestSchema,
  lockStrategyResponseSchema,
  strategyGenerateRequestSchema,
  strategyGenerateResponseSchema,
  type LockedStrategySnapshot,
} from '@counselflow/contracts'
import { runStrategyEngine } from '../../../src/mock/engine'
import { runAudit } from '../../../src/mock/audit'
import { profileRevisionFor, listRevisionFor } from '../../../src/features/contracts/adapter'
import { DATASET_LABEL, ENGINE_VERSION } from '../../../src/data/reference'
import { AUTHORITIES, type AuthorityId } from '../../../src/data/authorities'
import { latestSetFor } from '../../../src/data/generated'
import { CUTOFF_YEAR } from '../../../src/data/cutoffs'
import type { CandidateProfile, Resolution, StrategyItem } from '../../../src/types'

export type StoredSnapshot = {
  snapshotId: string
  tokenHash: string
  snapshot: LockedStrategySnapshot
  profile: CandidateProfile
  items: StrategyItem[]
}
export type StoredAudit = {
  tokenHash: string
  authority: AuthorityId
  profileRevision: string
  listRevision: string
  runId: number
  canLock: boolean
}

const authoritySchema = z.enum(['UPTAC', 'JOSAA', 'IPU'])

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function validOverrides(profile: CandidateProfile, items: StrategyItem[], resolutions: Resolution[]) {
  const conflicts = runAudit(profile, items, []).conflicts
  return resolutions.filter((r) =>
    r.kind === 'OVERRIDDEN' && r.severity === 'WARNING' &&
    Boolean(r.reason?.trim()) &&
    conflicts.some((c) => c.id === r.conflictId && c.code === r.code && c.severity === r.severity),
  )
}

function canonicalItems(profile: CandidateProfile, items: StrategyItem[], authority: AuthorityId): StrategyItem[] | null {
  const set = latestSetFor(authority)
  const generated = runStrategyEngine(profile, {
    authority,
    year: set?.year ?? CUTOFF_YEAR,
    round: set?.round ?? 1,
  })
  const byId = new Map(generated.map((item) => [item.itemId, item]))
  if (items.length === 0 || new Set(items.map((item) => item.itemId)).size !== items.length) return null
  const canonical = items.map((item, index) => {
    const original = byId.get(item.itemId)
    if (!original || JSON.stringify(item.option) !== JSON.stringify(original.option)) return null
    return { ...original, position: index + 1, manuallyPlaced: item.manuallyPlaced }
  })
  return canonical.every((item) => item !== null) ? canonical as StrategyItem[] : null
}

export function createApp(snapshots: Collection<StoredSnapshot>, audits: Collection<StoredAudit>) {
  const app = express()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    const origin = process.env.FRONTEND_ORIGIN
    if (origin && req.header('Origin') === origin) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Workspace-Token, X-Counselling-Authority')
      if (req.method === 'OPTIONS') return res.sendStatus(204)
    }
    next()
  })
  app.use(express.json({ limit: '1mb' }))

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }))

  app.post('/api/strategy/generate', async (req, res) => {
    const input = strategyGenerateRequestSchema.parse(req.body)
    const authority = authoritySchema.parse(req.header('X-Counselling-Authority') ?? 'UPTAC')
    const profile = input.profile as CandidateProfile
    const set = latestSetFor(authority)
    const items = runStrategyEngine(profile, {
      authority,
      year: set?.year ?? CUTOFF_YEAR,
      round: set?.round ?? 1,
    })
    if (items.length === 0) return res.status(422).json({ message: 'No options match this profile.' })
    const profileRevision = profileRevisionFor(input.profile)
    const listRevision = listRevisionFor(items)
    const audit = { runId: 1, profileRevision, listRevision, ...runAudit(profile, items, []) }
    const token = req.header('X-Workspace-Token') ?? ''
    if (!/^[0-9a-f-]{36}$/i.test(token)) return res.status(401).json({ message: 'Workspace token required.' })
    await audits.updateOne({ tokenHash: tokenHash(token) }, { $set: {
      tokenHash: tokenHash(token), authority, profileRevision, listRevision,
      runId: audit.runId, canLock: audit.canLock,
    } }, { upsert: true })
    return res.json(strategyGenerateResponseSchema.parse({
      contractVersion: CONTRACT_VERSION, requestId: input.requestId, profileRevision, listRevision,
      datasetVersion: AUTHORITIES[authority].datasetLabel || DATASET_LABEL,
      engineVersion: ENGINE_VERSION, items, audit,
    }))
  })

  app.post('/api/strategy/audit', async (req, res) => {
    const input = auditStrategyRequestSchema.parse(req.body)
    const authority = authoritySchema.parse(req.header('X-Counselling-Authority') ?? 'UPTAC')
    const profile = input.profile as CandidateProfile
    const items = canonicalItems(profile, input.items as StrategyItem[], authority)
    if (!items) return res.status(409).json({ message: 'List contains unavailable or altered options. Regenerate it.' })
    const resolutions = validOverrides(profile, items, input.resolutions as Resolution[])
    const audit = {
      runId: input.previousRunId + 1,
      profileRevision: profileRevisionFor(input.profile),
      listRevision: listRevisionFor(input.items),
      ...runAudit(profile, items, resolutions),
    }
    const token = req.header('X-Workspace-Token') ?? ''
    if (!/^[0-9a-f-]{36}$/i.test(token)) return res.status(401).json({ message: 'Workspace token required.' })
    const updated = await audits.updateOne(
      { tokenHash: tokenHash(token), runId: input.previousRunId },
      { $set: {
        authority, profileRevision: audit.profileRevision, listRevision: audit.listRevision,
        runId: audit.runId, canLock: audit.canLock,
      } },
    )
    if (updated.matchedCount !== 1) {
      return res.status(409).json({ message: 'This workspace has a newer audit. Refresh or regenerate before re-auditing.' })
    }
    return res.json(auditStrategyResponseSchema.parse({ contractVersion: CONTRACT_VERSION, requestId: input.requestId, audit }))
  })

  app.post('/api/strategy/lock', async (req, res) => {
    const input = lockStrategyRequestSchema.parse(req.body)
    const authority = authoritySchema.parse(req.header('X-Counselling-Authority') ?? 'UPTAC')
    const token = req.header('X-Workspace-Token') ?? ''
    if (!/^[0-9a-f-]{36}$/i.test(token)) return res.status(401).json({ message: 'Workspace token required.' })
    const profile = input.profile as CandidateProfile
    const items = canonicalItems(profile, input.items as StrategyItem[], authority)
    if (!items) return res.status(409).json({ message: 'List contains unavailable or altered options. Regenerate it.' })
    const overrides = validOverrides(profile, items, input.resolutions as Resolution[])
    const audit = runAudit(profile, items, overrides)
    const serverAudit = await audits.findOne({ tokenHash: tokenHash(token) })
    if (!audit.canLock || input.profileRevision !== profileRevisionFor(input.profile) ||
      input.listRevision !== listRevisionFor(input.items) ||
      !serverAudit?.canLock || serverAudit.authority !== authority ||
      serverAudit.runId !== input.audit.runId ||
      serverAudit.profileRevision !== input.profileRevision ||
      serverAudit.listRevision !== input.listRevision) {
      return res.status(409).json({ message: 'Strategy requires a fresh, clear audit before locking.' })
    }
    const snapshot: LockedStrategySnapshot = {
      locked: true,
      snapshotId: randomUUID(),
      lockedAt: new Date().toISOString(),
      profileRevision: input.profileRevision,
      listRevision: input.listRevision,
      datasetVersion: AUTHORITIES[authority].datasetLabel,
      engineVersion: ENGINE_VERSION,
      auditRunId: input.audit.runId,
      acknowledgedWarnings: overrides,
      itemOrder: items.map((item) => item.itemId),
    }
    await snapshots.insertOne({ snapshotId: snapshot.snapshotId, tokenHash: tokenHash(token), snapshot, profile, items })
    return res.status(201).json(lockStrategyResponseSchema.parse({
      contractVersion: CONTRACT_VERSION, requestId: input.requestId, snapshot,
    }))
  })

  app.get('/api/strategy/lock/:id', async (req, res) => {
    const token = req.header('X-Workspace-Token') ?? ''
    if (!/^[0-9a-f-]{36}$/i.test(token)) return res.sendStatus(401)
    const stored = await snapshots.findOne({ snapshotId: req.params.id, tokenHash: tokenHash(token) })
    return stored ? res.json({ snapshot: stored.snapshot, profile: stored.profile, items: stored.items }) : res.sendStatus(404)
  })

  app.delete('/api/workspace', async (req, res) => {
    const token = req.header('X-Workspace-Token') ?? ''
    if (!/^[0-9a-f-]{36}$/i.test(token)) return res.sendStatus(401)
    const hash = tokenHash(token)
    await snapshots.deleteMany({ tokenHash: hash })
    await audits.deleteOne({ tokenHash: hash })
    return res.sendStatus(204)
  })

  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (error instanceof z.ZodError) return res.status(400).json({ message: 'Invalid request.', issues: error.issues })
    console.error(error)
    return res.status(500).json({ message: 'Server unavailable. Please retry.' })
  })
  return app
}
