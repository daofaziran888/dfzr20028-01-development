/** 离线草稿：保存、恢复、同步到在线记录。 */
import { allRows, listRows, saveRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

const DRAFT_KEY = 'draft-sync-queue'
const LOCAL_QUEUE_KEY = 'ancient-tree-patrol:offline-queue'

interface OfflineDraft {
  id: string
  moduleKey: string
  values: Record<string, string>
  createdAt: string
  synced: boolean
}

/** 读取离线草稿队列 */
export function getDraftQueue(): OfflineDraft[] {
  try {
    const raw = localStorage.getItem(LOCAL_QUEUE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function saveDraftQueue(queue: OfflineDraft[]): void {
  localStorage.setItem(LOCAL_QUEUE_KEY, JSON.stringify(queue))
}

/** 保存离线草稿：将记录暂存到localStorage队列 */
export function saveOfflineDraft(moduleKey: string, values: Record<string, string>): OfflineDraft {
  const queue = getDraftQueue()
  const draft: OfflineDraft = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    moduleKey,
    values: { ...values },
    createdAt: new Date().toISOString(),
    synced: false,
  }
  queue.push(draft)
  saveDraftQueue(queue)
  return draft
}

/** 尝试同步所有未同步的离线草稿到本地数据存储 */
export function syncDrafts(): { synced: number; failed: number; total: number } {
  const queue = getDraftQueue()
  let synced = 0
  let failed = 0

  for (const draft of queue) {
    if (draft.synced) continue
    try {
      const rows = listRows(draft.moduleKey)
      const id = Math.max(0, ...rows.map((r: EntryRow) => Number(r.id) || 0)) + 1
      const entry: EntryRow = {
        id,
        status: '草稿',
        pending: true,
        abnormal: false,
      }
      for (const [key, val] of Object.entries(draft.values)) {
        entry[key] = val
      }
      saveRows(draft.moduleKey, [...rows, entry])
      draft.synced = true
      synced++
    } catch {
      failed++
    }
  }
  saveDraftQueue(queue)
  return { synced, failed, total: queue.length }
}

/** 获取未同步草稿数 */
export function pendingDraftCount(): number {
  return getDraftQueue().filter((d) => !d.synced).length
}

/** 清空已同步的草稿 */
export function clearSyncedDrafts(): void {
  const queue = getDraftQueue().filter((d) => !d.synced)
  saveDraftQueue(queue)
}

/** 删除指定草稿 */
export function removeDraft(draftId: string): void {
  const queue = getDraftQueue().filter((d) => d.id !== draftId)
  saveDraftQueue(queue)
}