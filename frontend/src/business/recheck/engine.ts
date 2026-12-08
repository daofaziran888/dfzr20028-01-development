/**
 * 药后复查本裁决引擎（纯函数，无存储依赖）。
 *
 * 设计要点：
 * 1. fold(events) 把只追加事件重放成唯一聚合状态；
 * 2. evaluatePacket 对一份签认包依次做「照片完整性 → 值班权限 →
 *    施药轮次归属 → 叶面是否已判断 → 是否能结案」五道裁决；
 * 3. pump() 在每次新材料到达后多轮重放直到没有新裁决，
 *    因此两份签认即使交换送达次序，最终状态仍然收敛；
 * 4. 结案只在复查单仍为「复查中」且全部要求叶面判齐时触发一次，
 *    后到的同树叶片只能进「叶面已判断 / 已结案」桶，不能把同一复查结两次。
 */
import type {
  LeafSurface,
  PacketStatus,
  PhotoRecord,
  RecheckEvent,
  RecheckState,
  RecheckView,
  RoundView,
  SignoffPacket,
  TreeBookView,
} from './types'
import { LEAF_SURFACES } from './types'

export const HOLD_REASON = {
  photoIncomplete: '照片未全部送达，暂不裁决叶面',
  noShift: '观察时间不在该树的有效值班班次内，无权补本轮结论',
  noRound: '观察时间早于任何一次施药，没有可归属的施药轮次',
  surfaceTaken: '该叶面已有落定判断，不能以同树叶片重复签认',
  recheckClosed: '复查单已结案，新签认只入待查桶不重开旧单',
} as const

function emptyState(): RecheckState {
  return {
    rounds: {},
    roundOrder: [],
    rechecks: {},
    recheckIdByRound: {},
    shifts: [],
    packets: {},
    packetOrder: [],
    photos: {},
    dispositions: {},
    dispositionOrder: [],
    conclusionNumbers: [],
  }
}

/** 事件重放：同一段事件无论被重放多少次，得到的状态逐字段相等。 */
export function fold(events: readonly RecheckEvent[]): RecheckState {
  const state = emptyState()
  for (const event of events) applyEvent(state, event)
  return state
}

function applyEvent(state: RecheckState, event: RecheckEvent): void {
  switch (event.type) {
    case 'SprayRecorded': {
      state.rounds[event.roundId] = {
        id: event.roundId,
        treeId: event.treeId,
        roundNo: event.roundNo,
        sprayedAt: event.at,
        pesticide: event.pesticide,
        applicator: event.applicator,
        lesion: event.lesion,
      }
      state.roundOrder.push(event.roundId)
      return
    }
    case 'RecheckOpened': {
      state.rechecks[event.recheckId] = {
        id: event.recheckId,
        treeId: event.treeId,
        roundId: event.roundId,
        openedAt: event.at,
        requiredSurfaces: [...event.requiredSurfaces],
        status: '复查中',
        surfaceJudgements: [],
        conclusionNo: null,
        concludedAt: null,
        concludedBy: null,
      }
      state.recheckIdByRound[event.roundId] = event.recheckId
      return
    }
    case 'ShiftScheduled': {
      state.shifts.push({
        id: event.shiftId,
        treeId: event.treeId,
        inspector: event.inspector,
        role: event.role,
        startAt: event.startAt,
        endAt: event.endAt,
      })
      return
    }
    case 'SignoffRegistered': {
      // 照片事件可能因换序重放先于登记事件到达：从已收照片回填，保证重放顺序无关。
      const receivedPhotoIds = Object.values(state.photos)
        .filter((photo) => photo.packetId === event.packetId)
        .map((photo) => photo.id)
      state.packets[event.packetId] = {
        id: event.packetId,
        treeId: event.treeId,
        inspector: event.inspector,
        observedAt: event.observedAt,
        claimedRoundId: event.claimedRoundId,
        surface: event.surface,
        verdict: event.verdict,
        expectedPhotoIds: [...event.expectedPhotoIds],
        receivedPhotoIds,
        status: '待照片',
        holdReason: HOLD_REASON.photoIncomplete,
        resolvedRoundId: null,
        arrivedAt: event.at,
      }
      state.packetOrder.push(event.packetId)
      return
    }
    case 'PhotoReceived': {
      state.photos[event.photoId] = {
        id: event.photoId,
        packetId: event.packetId,
        treeId: event.treeId,
        surface: event.surface,
        receivedAt: event.at,
      }
      state.packets[event.packetId]?.receivedPhotoIds.push(event.photoId)
      return
    }
    case 'PacketHeld': {
      const packet = state.packets[event.packetId]
      if (!packet) return
      packet.status = event.status
      packet.holdReason = event.reason
      packet.resolvedRoundId = event.resolvedRoundId
      return
    }
    case 'SurfaceAccepted': {
      const packet = state.packets[event.packetId]
      const recheck = state.rechecks[event.recheckId]
      if (!packet || !recheck) return
      packet.status = '已采纳'
      packet.holdReason = null
      packet.resolvedRoundId = event.roundId
      recheck.surfaceJudgements.push({
        surface: event.surface,
        verdict: event.verdict,
        packetId: event.packetId,
        inspector: event.inspector,
        at: event.at,
      })
      return
    }
    case 'RecheckConcluded': {
      const recheck = state.rechecks[event.recheckId]
      // 不变量：已结案的复查单忽略任何后续结案事件，同一复查只结一次。
      if (!recheck || recheck.status === '已结案') return
      recheck.status = '已结案'
      recheck.conclusionNo = event.conclusionNo
      recheck.concludedAt = event.at
      recheck.concludedBy = event.concludedBy
      state.conclusionNumbers.push(event.conclusionNo)
      return
    }
    case 'DispositionIssued': {
      state.dispositions[event.dispositionId] = {
        id: event.dispositionId,
        recheckId: event.recheckId,
        treeId: event.treeId,
        sourcePacketId: event.sourcePacketId,
        task: event.task,
        status: '待接办',
        assignee: null,
        assignedAt: null,
        completedAt: null,
      }
      state.dispositionOrder.push(event.dispositionId)
      return
    }
    case 'DispositionAssigned': {
      const item = state.dispositions[event.dispositionId]
      if (!item) return
      item.status = '已派工'
      item.assignee = event.assignee
      item.assignedAt = event.at
      return
    }
    case 'DispositionCompleted': {
      const item = state.dispositions[event.dispositionId]
      if (!item) return
      item.status = '已完成'
      item.completedAt = event.at
      return
    }
  }
}

// ---------- 五道裁决规则 ----------

/** 规则一：值班权限——观察时刻必须落在本人在该树的班次区间内。 */
export function isOnDuty(
  state: RecheckState,
  treeId: string,
  inspector: string,
  observedAt: string,
): boolean {
  return state.shifts.some(
    (shift) =>
      shift.treeId === treeId &&
      shift.inspector === inspector &&
      shift.startAt <= observedAt &&
      (shift.endAt === null || observedAt < shift.endAt),
  )
}

/** 规则二：轮次归属——取观察时刻之前最近一次施药（按观察时间，不按送达时间）。 */
export function resolveRoundId(
  state: RecheckState,
  treeId: string,
  observedAt: string,
): string | null {
  const candidates = state.roundOrder
    .map((id) => state.rounds[id])
    .filter((round) => round.treeId === treeId && round.sprayedAt <= observedAt)
    .sort((a, b) => (a.sprayedAt < b.sprayedAt ? 1 : -1))
  return candidates[0]?.id ?? null
}

function photosComplete(packet: SignoffPacket): boolean {
  return (
    packet.expectedPhotoIds.length > 0 &&
    packet.expectedPhotoIds.every((id) => packet.receivedPhotoIds.includes(id))
  )
}

function surfaceAlreadyJudged(
  state: RecheckState,
  recheckId: string,
  surface: LeafSurface,
): boolean {
  return state.rechecks[recheckId].surfaceJudgements.some((item) => item.surface === surface)
}

/**
 * 评估一份签认包，返回应当追加的事件（可能为空）。
 * 纯函数：同一事件历史 + 同一签认包永远得到同一裁决。
 */
export function evaluatePacket(
  history: readonly RecheckEvent[],
  packetId: string,
  now: string,
): RecheckEvent[] {
  const state = fold(history)
  const packet = state.packets[packetId]
  if (!packet || packet.status === '已采纳') return []

  // ① 照片不完整：挂「待照片」，不允许凭单图给叶面下结论。
  if (!photosComplete(packet)) {
    return holdIfChanged(packet, '待照片', HOLD_REASON.photoIncomplete, null)
  }

  // ② 权限：谁在观察时刻对这棵树在岗，谁才有权补本轮结论。
  if (!isOnDuty(state, packet.treeId, packet.inspector, packet.observedAt)) {
    return holdIfChanged(packet, '无值班权限', HOLD_REASON.noShift, null)
  }

  // ③ 轮次：服务端重算，设备端声称的轮次只作参考。
  const roundId = resolveRoundId(state, packet.treeId, packet.observedAt)
  if (!roundId) {
    return holdIfChanged(packet, '无对应施药轮次', HOLD_REASON.noRound, null)
  }
  const recheckId = state.recheckIdByRound[roundId]
  if (!recheckId) {
    return holdIfChanged(packet, '无对应施药轮次', HOLD_REASON.noRound, roundId)
  }
  const recheck = state.rechecks[recheckId]

  // ④ 复查单已结案：新叶片只入待查桶，绝不重开、绝不重复结案。
  if (recheck.status === '已结案') {
    return holdIfChanged(packet, '已结案', HOLD_REASON.recheckClosed, roundId)
  }

  // ⑤ 同一叶面只能判断一次：两张同树叶片不能把同一复查结两次。
  if (surfaceAlreadyJudged(state, recheckId, packet.surface)) {
    return holdIfChanged(packet, '叶面已判断', HOLD_REASON.surfaceTaken, roundId)
  }

  // 通过全部裁决：采纳叶面判断，并在采纳后的状态上判断是否齐活。
  const accept: RecheckEvent = {
    type: 'SurfaceAccepted',
    at: now,
    packetId: packet.id,
    recheckId,
    roundId,
    surface: packet.surface,
    verdict: packet.verdict,
    inspector: packet.inspector,
  }
  const afterAccept = fold([...history, accept])
  const nextRecheck = afterAccept.rechecks[recheckId]
  const allJudged = recheck.requiredSurfaces.every((surface) =>
    nextRecheck.surfaceJudgements.some((item) => item.surface === surface),
  )
  const events: RecheckEvent[] = [accept]
  if (allJudged) {
    // 齐活才生成唯一结案事件；fold 本身还会再挡一层重复结案。
    events.push({
      type: 'RecheckConcluded',
      at: now,
      recheckId,
      roundId,
      conclusionNo: `RC-${recheck.id.replace(/^RC-/, '')}`,
      concludedBy: packet.inspector,
    })
  }
  return events
}

function holdIfChanged(
  packet: SignoffPacket,
  status: Exclude<PacketStatus, '待裁决' | '已采纳'>,
  reason: string,
  resolvedRoundId: string | null,
): RecheckEvent[] {
  if (packet.status === status && packet.holdReason === reason) return []
  return [
    {
      type: 'PacketHeld',
      at: packet.arrivedAt,
      packetId: packet.id,
      status,
      reason,
      resolvedRoundId,
    },
  ]
}

/**
 * 驱动裁决：拿到一批新事件后，反复重放并评估所有未决签认包，
 * 直到一轮之内不再产生新事件。确定性排序（observedAt, id）
 * 保证同材料不同送达次序收敛到同一最终状态。
 */
export function pump(baseEvents: readonly RecheckEvent[], now: string): RecheckEvent[] {
  let working = [...baseEvents]
  for (let guard = 0; guard < 64; guard += 1) {
    const state = fold(working)
    const candidates = state.packetOrder
      .map((id) => state.packets[id])
      .filter((packet) => packet.status !== '已采纳')
      .sort((a, b) =>
        a.observedAt === b.observedAt
          ? a.id.localeCompare(b.id)
          : a.observedAt < b.observedAt
            ? -1
            : 1,
      )
    const additions: RecheckEvent[] = []
    for (const packet of candidates) {
      additions.push(...evaluatePacket([...working, ...additions], packet.id, now))
    }
    if (additions.length === 0) return working
    working = [...working, ...additions]
  }
  return working
}

// ---------- 视图模型 ----------

export function photosOfPacket(state: RecheckState, packetId: string): PhotoRecord[] {
  return Object.values(state.photos).filter((photo) => photo.packetId === packetId)
}

export function buildRecheckView(state: RecheckState, recheckId: string): RecheckView | null {
  const recheck = state.rechecks[recheckId]
  if (!recheck) return null
  const round = state.rounds[recheck.roundId]
  const judgedSurfaces = new Set(recheck.surfaceJudgements.map((item) => item.surface))
  const pendingPackets = state.packetOrder
    .map((id) => state.packets[id])
    .filter((packet) => packet.treeId === recheck.treeId && packet.status !== '已采纳')
  // 已登记签认包（含已采纳）的照片都不算孤儿；孤儿专指找不到归属包的照片。
  const linkedPacketIds = new Set(
    state.packetOrder
      .map((id) => state.packets[id])
      .filter((packet) => packet.treeId === recheck.treeId)
      .map((packet) => packet.id),
  )
  const orphanPhotos = Object.values(state.photos).filter(
    (photo) => photo.treeId === recheck.treeId && !linkedPacketIds.has(photo.packetId),
  )
  const dispositions = state.dispositionOrder
    .map((id) => state.dispositions[id])
    .filter((item) => item.recheckId === recheckId)
  return {
    recheck,
    round,
    judged: [...recheck.surfaceJudgements],
    pendingPackets,
    orphanPhotos,
    dispositions,
    missingSurfaces: recheck.requiredSurfaces.filter(
      (surface) => !judgedSurfaces.has(surface),
    ) as LeafSurface[],
  }
}

export function buildTreeBook(state: RecheckState, treeId: string): TreeBookView {
  const rounds: RoundView[] = state.roundOrder
    .map((id) => state.rounds[id])
    .filter((round) => round.treeId === treeId)
    .map((round) => {
      const recheckId = state.recheckIdByRound[round.id]
      return {
        round,
        recheck: recheckId ? state.rechecks[recheckId] : null,
        packets: state.packetOrder
          .map((id) => state.packets[id])
          .filter((packet) => packet.treeId === treeId && packet.resolvedRoundId === round.id),
        dispositions: state.dispositionOrder
          .map((id) => state.dispositions[id])
          .filter((item) => item.treeId === treeId && item.recheckId === recheckId),
      }
    })
  const toView = (recheckId: string): RecheckView | null => buildRecheckView(state, recheckId)
  const openRechecks = Object.values(state.rechecks)
    .filter((recheck) => recheck.treeId === treeId && recheck.status === '复查中')
    .map((recheck) => toView(recheck.id))
    .filter((view): view is RecheckView => view !== null)
  const closedRechecks = Object.values(state.rechecks)
    .filter((recheck) => recheck.treeId === treeId && recheck.status === '已结案')
    .map((recheck) => toView(recheck.id))
    .filter((view): view is RecheckView => view !== null)
  return {
    treeId,
    shifts: state.shifts.filter((shift) => shift.treeId === treeId),
    rounds,
    openRechecks,
    closedRechecks,
  }
}

export { LEAF_SURFACES }
