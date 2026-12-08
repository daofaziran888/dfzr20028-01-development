/**
 * 药后复查本应用服务：事件存储 + 命令入口 + 换序演练。
 *
 * 存储层可注入（测试传内存版），浏览器默认落 localStorage，
 * 与项目原有 localStorage 数据层风格保持一致、刷新不丢。
 */
import { fold, pump } from './engine'
import { backPhotoRetryEvent, seedEvents } from './scenario'
import type {
  DispositionStatus,
  LeafSurface,
  OrderDrillResult,
  PacketStatus,
  PestVerdict,
  RecheckEvent,
  RecheckState,
  TreeBookView,
} from './types'
import { buildTreeBook } from './engine'

const STORAGE_KEY = 'ancient-tree-patrol:recheck-events'

export interface EventSink {
  load(): RecheckEvent[]
  save(events: RecheckEvent[]): void
}

export class MemorySink implements EventSink {
  constructor(private events: RecheckEvent[] = []) {}
  load(): RecheckEvent[] {
    return this.events.map((event) => ({ ...event }))
  }
  save(events: RecheckEvent[]): void {
    this.events = events.map((event) => ({ ...event }))
  }
}

class LocalStorageSink implements EventSink {
  load(): RecheckEvent[] {
    if (typeof window === 'undefined' || !window.localStorage) return []
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      const parsed = raw ? (JSON.parse(raw) as RecheckEvent[]) : null
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }
  save(events: RecheckEvent[]): void {
    if (typeof window === 'undefined' || !window.localStorage) return
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(events))
  }
}

export interface SignoffInput {
  packetId: string
  treeId: string
  inspector: string
  observedAt: string
  surface: LeafSurface
  verdict: PestVerdict
  expectedPhotoIds: string[]
  claimedRoundId?: string | null
}

export class RecheckBook {
  private sink: EventSink

  constructor(sink?: EventSink) {
    this.sink = sink ?? new LocalStorageSink()
    // 入库的事件统一先过裁决：保证 events() 里就含采纳/挂起/结案结果，重放顺序无关。
    this.settle()
  }

  /** 把当前存储中的事件跑一遍裁决并落盘（幂等）。 */
  settle(): RecheckEvent[] {
    const settled = pump(this.sink.load(), this.now())
    this.sink.save(settled)
    return settled
  }

  /** 首次打开用树 21 场景播种；已有事件则原样保留。 */
  ensureSeeded(): RecheckEvent[] {
    const events = this.sink.load()
    if (events.length === 0) {
      this.sink.save(pump(seedEvents(), this.now()))
      return this.sink.load()
    }
    return events
  }

  events(): RecheckEvent[] {
    return this.sink.load()
  }

  state(): RecheckState {
    return fold(pump(this.sink.load(), this.now()))
  }

  treeBook(treeId: string): TreeBookView {
    return buildTreeBook(this.state(), treeId)
  }

  resetToSeed(): RecheckEvent[] {
    this.sink.save(pump(seedEvents(), this.now()))
    return this.sink.load()
  }

  /** 追加原始事件并跑裁决；按业务编号幂等去重。 */
  append(rawEvents: RecheckEvent[]): RecheckEvent[] {
    const current = this.sink.load()
    // 幂等：以业务编号去重，同一条签认/照片重复送达不产生重复事件。
    const existing = new Set(current.map((event) => eventKey(event)))
    const merged = [...current]
    for (const event of rawEvents) {
      if (!existing.has(eventKey(event))) merged.push(event)
    }
    const settled = pump(merged, this.now())
    this.sink.save(settled)
    return settled
  }

  /** 登记离线签认包；照片可随后补传，材料不齐前引擎不会裁决叶面。 */
  registerSignoff(input: SignoffInput): RecheckState {
    const event: RecheckEvent = {
      type: 'SignoffRegistered',
      at: this.now(),
      packetId: input.packetId,
      treeId: input.treeId,
      inspector: input.inspector,
      observedAt: input.observedAt,
      claimedRoundId: input.claimedRoundId ?? null,
      surface: input.surface,
      verdict: input.verdict,
      expectedPhotoIds: [...input.expectedPhotoIds],
    }
    this.append([event])
    return this.state()
  }

  receivePhoto(input: {
    photoId: string
    packetId: string
    treeId: string
    surface: LeafSurface
  }): RecheckState {
    const event: RecheckEvent = {
      type: 'PhotoReceived',
      at: this.now(),
      photoId: input.photoId,
      packetId: input.packetId,
      treeId: input.treeId,
      surface: input.surface,
    }
    this.append([event])
    return this.state()
  }

  /** 场景专用：补传树 21 背面第二张图，复查单此时才允许结案。 */
  retryBackPhoto(): RecheckState {
    this.append([backPhotoRetryEvent(this.now())])
    return this.state()
  }

  issueDisposition(input: {
    dispositionId: string
    recheckId: string
    treeId: string
    sourcePacketId: string
    task: string
  }): RecheckState {
    this.append([
      {
        type: 'DispositionIssued',
        at: this.now(),
        dispositionId: input.dispositionId,
        recheckId: input.recheckId,
        treeId: input.treeId,
        sourcePacketId: input.sourcePacketId,
        task: input.task,
      },
    ])
    return this.state()
  }

  /** 派工/接办：处置独立流转，复查单结案与否都不影响已派工单。 */
  assignDisposition(dispositionId: string, assignee: string): RecheckState {
    this.append([
      { type: 'DispositionAssigned', at: this.now(), dispositionId, assignee },
    ])
    return this.state()
  }

  completeDisposition(dispositionId: string): RecheckState {
    this.append([
      { type: 'DispositionCompleted', at: this.now(), dispositionId },
    ])
    return this.state()
  }

  /**
   * 换序演练：把两份签认的“送达次序”交换后分别重放，
   * 比较最终状态，验证顺序无关、只结一次。
   */
  runOrderDrill(): OrderDrillResult {
    const base = seedEvents()
    // 种子里正面包先登记、背面包后登记且缺一张图；
    // 演练时把两个登记事件的出现次序对调，再分别补传缺图。
    const frontRegister = base.find((e) => e.type === 'SignoffRegistered' && e.packetId === 'SG-2101-FRONT')!
    const backRegister = base.find((e) => e.type === 'SignoffRegistered' && e.packetId === 'SG-2101-BACK')!
    const rest = base.filter((e) => e !== frontRegister && e !== backRegister)

    const orderA = [...rest, frontRegister, backRegister]
    const orderB = [...rest, backRegister, frontRegister]
    const labelA = '次序一：上一班离线签认先到，接班人新照片后到'
    const labelB = '次序二：接班人新照片先到，上一班离线签认后到'

    const runOne = (label: string, events: RecheckEvent[], arrivalSequence: string[]) => {
      const settled = pump(events, this.now())
      const withRetry = pump([...settled, backPhotoRetryEvent(this.now())], this.now())
      const state = fold(withRetry)
      const finalStatuses: Record<string, PacketStatus> = {}
      for (const id of state.packetOrder) finalStatuses[id] = state.packets[id].status
      const dispositionStatuses: Record<string, DispositionStatus> = {}
      for (const id of state.dispositionOrder) dispositionStatuses[id] = state.dispositions[id].status
      return {
        label,
        arrivalSequence,
        finalStatuses,
        conclusionCount: state.conclusionNumbers.length,
        conclusionNo: state.rechecks['RC-2101'].conclusionNo,
        judgedSurfaces: state.rechecks['RC-2101'].surfaceJudgements.map((j) => ({
          surface: j.surface,
          packetId: j.packetId,
        })),
        dispositionStatuses,
      }
    }

    const resultA = runOne(labelA, orderA, ['SG-2101-FRONT → SG-2101-BACK → 补传 PH-2101-BACK-2'])
    const resultB = runOne(labelB, orderB, ['SG-2101-BACK → SG-2101-FRONT → 补传 PH-2101-BACK-2'])

    // 键序无关比较：送达次序只会改变材料的注册排列，不改变最终裁决。
    const signature = (r: OrderDrillResult['orders'][number]) =>
      JSON.stringify({
        s: Object.fromEntries(Object.entries(r.finalStatuses).sort(([a], [b]) => a.localeCompare(b))),
        c: r.conclusionCount,
        n: r.conclusionNo,
        j: [...r.judgedSurfaces].sort((a, b) => a.surface.localeCompare(b.surface)),
        d: Object.fromEntries(Object.entries(r.dispositionStatuses).sort(([a], [b]) => a.localeCompare(b))),
      })
    const converges = signature(resultA) === signature(resultB)

    return { scenario: '树 21 同一次施药后的两份叶面签认', orders: [resultA, resultB], converges }
  }

  private now(): string {
    return new Date().toISOString()
  }
}

function eventKey(event: RecheckEvent): string {
  switch (event.type) {
    case 'SignoffRegistered':
      return `signoff:${event.packetId}`
    case 'PhotoReceived':
      return `photo:${event.photoId}`
    case 'SprayRecorded':
      return `spray:${event.roundId}`
    case 'RecheckOpened':
      return `recheck-open:${event.recheckId}`
    case 'ShiftScheduled':
      return `shift:${event.shiftId}`
    case 'DispositionIssued':
      return `disp-issue:${event.dispositionId}`
    case 'DispositionAssigned':
      return `disp-assign:${event.dispositionId}:${event.assignee}`
    case 'DispositionCompleted':
      return `disp-complete:${event.dispositionId}`
    default:
      return `${event.type}:${JSON.stringify(event)}`
  }
}

let singleton: RecheckBook | null = null

export function recheckBook(): RecheckBook {
  if (!singleton) singleton = new RecheckBook()
  return singleton
}
