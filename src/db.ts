import Dexie, { type EntityTable } from 'dexie'
import type { LiveSet, StoredAudio } from './types'

export const db = new Dexie('LiveMixer') as Dexie & {
  sets: EntityTable<LiveSet, 'id'>
  audio: EntityTable<StoredAudio, 'id'>
}

db.version(1).stores({
  sets: 'id, name, updatedAt',
  audio: 'id, name',
})

export async function saveSet(set: LiveSet) {
  await db.sets.put(set)
}

export async function deleteSet(id: string) {
  const set = await db.sets.get(id)
  if (set) await db.sets.delete(id)
  await db.audio.bulkDelete(set?.tracks.map((track) => track.fileId) ?? [])
}
