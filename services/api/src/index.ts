import { MongoClient } from 'mongodb'
import { createApp, type StoredSnapshot, type StoredAudit } from './app'

const uri = process.env.MONGODB_URI
if (!uri) throw new Error('Set MONGODB_URI before starting the API.')
const client = new MongoClient(uri)
await client.connect()
const snapshots = client.db(process.env.MONGODB_DB ?? 'counselflow').collection<StoredSnapshot>('locked_strategies')
const audits = client.db(process.env.MONGODB_DB ?? 'counselflow').collection<StoredAudit>('workspace_audits')
await snapshots.createIndex({ snapshotId: 1 }, { unique: true })
await audits.createIndex({ tokenHash: 1 }, { unique: true })
createApp(snapshots, audits).listen(Number(process.env.PORT ?? 4000), '0.0.0.0', () => {
  console.log(`CounselFlow API listening on ${process.env.PORT ?? 4000}`)
})
