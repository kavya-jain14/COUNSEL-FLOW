import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import request from 'supertest'
import type { Collection } from 'mongodb'
import { CONTRACT_VERSION, candidateProfileSchema } from '@counselflow/contracts'
import { createApp, type StoredAudit, type StoredSnapshot } from '../src/app'
import fixture from '../../../packages/contracts/fixtures/profile.valid.json'
import { profileRevisionFor, listRevisionFor } from '../../../src/features/contracts/adapter'

function memoryCollections() {
  const auditRecords = new Map<string, StoredAudit>()
  const saved = new Map<string, StoredSnapshot>()
  const audits = {
    updateOne: async (
      filter: { tokenHash: string; runId?: number },
      update: { $set: StoredAudit | Partial<StoredAudit> },
    ) => {
      const previous = auditRecords.get(filter.tokenHash)
      if (filter.runId !== undefined && previous?.runId !== filter.runId) return { matchedCount: 0 }
      auditRecords.set(filter.tokenHash, { ...previous, ...update.$set } as StoredAudit)
      return { matchedCount: previous ? 1 : 0 }
    },
    findOne: async (filter: { tokenHash: string }) => auditRecords.get(filter.tokenHash) ?? null,
    deleteOne: async (filter: { tokenHash: string }) => { auditRecords.delete(filter.tokenHash) },
  } as unknown as Collection<StoredAudit>
  const snapshots = {
    insertOne: async (entry: StoredSnapshot) => { saved.set(entry.snapshotId, entry) },
    findOne: async (filter: { snapshotId: string; tokenHash: string }) => {
      const entry = saved.get(filter.snapshotId)
      return entry?.tokenHash === filter.tokenHash ? entry : null
    },
    deleteMany: async (filter: { tokenHash: string }) => {
      for (const [id, entry] of saved) if (entry.tokenHash === filter.tokenHash) saved.delete(id)
    },
  } as unknown as Collection<StoredSnapshot>
  return { audits, snapshots }
}

test('generate, reject forged facts, re-audit, persist a lock, and restrict retrieval', async () => {
  const { audits, snapshots } = memoryCollections()
  const app = createApp(snapshots, audits)
  const token = randomUUID()
  const profile = candidateProfileSchema.parse(fixture)
  const base = { contractVersion: CONTRACT_VERSION, requestId: 'test-1', profileRevision: profileRevisionFor(profile), profile }
  const headers = { 'X-Workspace-Token': token, 'X-Counselling-Authority': 'UPTAC' }

  const generated = await request(app).post('/api/strategy/generate').set(headers).send(base)
  assert.equal(generated.status, 200, JSON.stringify(generated.body))
  assert.ok(generated.body.items.length > 0)

  const forged = structuredClone(generated.body.items)
  forged[0].option.annualFee = 1
  const rejected = await request(app).post('/api/strategy/audit').set(headers).send({
    ...base, listRevision: listRevisionFor(forged), previousRunId: 1, items: forged, resolutions: [],
  })
  assert.equal(rejected.status, 409)

  const resolutions = generated.body.audit.conflicts
    .filter((conflict: { severity: string }) => conflict.severity === 'WARNING')
    .map((conflict: { id: string; code: string }) => ({
      conflictId: conflict.id, code: conflict.code, severity: 'WARNING', kind: 'OVERRIDDEN',
      actionLabel: 'Keep with reason', reason: 'I understand the documented tradeoff.', atAuditRun: 1,
    }))
  const audit = await request(app).post('/api/strategy/audit').set(headers).send({
    ...base, listRevision: generated.body.listRevision, previousRunId: 1,
    items: generated.body.items, resolutions,
  })
  assert.equal(audit.status, 200, JSON.stringify(audit.body))
  assert.equal(audit.body.audit.canLock, true)

  const staleAudit = await request(app).post('/api/strategy/audit').set(headers).send({
    ...base, listRevision: generated.body.listRevision, previousRunId: 1,
    items: generated.body.items, resolutions: [],
  })
  assert.equal(staleAudit.status, 409)
  assert.match(staleAudit.body.message, /newer audit/)

  const lockRequest = {
    ...base, listRevision: generated.body.listRevision, items: generated.body.items,
    resolutions, audit: audit.body.audit,
  }
  const locked = await request(app).post('/api/strategy/lock').set(headers).send(lockRequest)
  assert.equal(locked.status, 201, JSON.stringify(locked.body))
  const snapshotId = locked.body.snapshot.snapshotId
  assert.equal((await request(app).get(`/api/strategy/lock/${snapshotId}`).set(headers)).status, 200)
  assert.equal((await request(app).get(`/api/strategy/lock/${snapshotId}`).set('X-Workspace-Token', randomUUID())).status, 404)

  const stale = await request(app).post('/api/strategy/lock').set(headers).send({
    ...lockRequest, audit: { ...audit.body.audit, runId: 1 },
  })
  assert.equal(stale.status, 409)

  const otherToken = randomUUID()
  const otherHeaders = { ...headers, 'X-Workspace-Token': otherToken }
  assert.equal((await request(app).post('/api/strategy/generate').set(otherHeaders).send(base)).status, 200)
  const otherAudit = await request(app).post('/api/strategy/audit').set(otherHeaders).send({
    ...base, listRevision: generated.body.listRevision, previousRunId: 1,
    items: generated.body.items, resolutions,
  })
  assert.equal(otherAudit.status, 200)
  const otherLock = await request(app).post('/api/strategy/lock').set(otherHeaders).send({
    ...lockRequest, audit: otherAudit.body.audit,
  })
  assert.equal(otherLock.status, 201)
  const otherId = otherLock.body.snapshot.snapshotId

  assert.equal((await request(app).delete('/api/workspace')).status, 401)
  assert.equal((await request(app).delete('/api/workspace').set(headers)).status, 204)
  assert.equal((await request(app).get(`/api/strategy/lock/${snapshotId}`).set(headers)).status, 404)
  assert.equal((await request(app).get(`/api/strategy/lock/${otherId}`).set(otherHeaders)).status, 200)
  assert.equal((await request(app).delete('/api/workspace').set(headers)).status, 204)
})
