/**
 * 药后复查本 —— 领域类型定义。
 *
 * 复查本围绕「施药轮次 → 复查单 → 叶面签认 → 处置工单」组织，
 * 所有状态变化都落为不可变事件（见 RecheckEvent），
 * 裁决规则只从事件重放得到，不依赖内存里的可变对象，
 * 这样离线签认包以任意顺序送回，结论都收敛到同一个状态。
 */

// ---------- 叶面与结论 ----------

/** 一次复查需要判断的叶面，同一叶面在同一复查单内只能被签认一次。 */
export type LeafSurface = '正面' | '背面'

export const LEAF_SURFACES: readonly LeafSurface[] = ['正面', '背面']

/** 虫情签认结论。 */
export type PestVerdict = '虫情已控' | '仍有虫情' | '需要复核'

// ---------- 班组与角色 ----------

export type InspectorRole = '巡查员' | '接班人' | '防治负责人'

/** 值班班次：决定“谁在什么时间对哪棵树有权补结论”。 */
export interface Shift {
  id: string
  treeId: string
  inspector: string
  role: InspectorRole
  /** 班次开始时间（含），ISO 字符串。 */
  startAt: string
  /** 班次结束时间（不含）；为空表示仍在岗。 */
  endAt: string | null
}

// ---------- 施药轮次 ----------

export interface SprayRound {
  id: string
  treeId: string
  roundNo: number
  sprayedAt: string
  pesticide: string
  applicator: string
  /** 原病斑描述，手机到树下要能原样调出。 */
  lesion: string
}

// ---------- 复查单 ----------

export type RecheckStatus = '复查中' | '已结案'

export type SurfaceVerdict = '虫情已控' | '仍有虫情' | '需要复核'

/** 单个叶面已经落定的判断，写入后不可被后到的签认覆盖。 */
export interface JudgedSurface {
  surface: LeafSurface
  verdict: SurfaceVerdict
  packetId: string
  inspector: string
  at: string
}

export interface Recheck {
  id: string
  treeId: string
  roundId: string
  openedAt: string
  requiredSurfaces: LeafSurface[]
  status: RecheckStatus
  surfaceJudgements: JudgedSurface[]
  /** 结案时生成的唯一结论编号；一次复查只允许出现一次。 */
  conclusionNo: string | null
  concludedAt: string | null
  concludedBy: string | null
}

// ---------- 签认包（离线提交的最小单元） ----------

/**
 * 签认包在裁决引擎里的生命周期：
 * - 待照片：只送到部分照片，任何叶面都不允许下判断，先挂起等补传。
 * - 待裁决：材料齐了，等待权限/轮次/叶面冲突裁决。
 * - 已采纳：叶面判断写入复查单。
 * - 已结案：材料齐时复查单已结案，只能挂在已结案桶里备查，不重开旧单。
 * 其余为硬性挂起原因，补齐材料也不会自动变成采纳。
 */
export type PacketStatus =
  | '待照片'
  | '待裁决'
  | '已采纳'
  | '已结案'
  | '无值班权限'
  | '无对应施药轮次'
  | '叶面已判断'

export interface SignoffPacket {
  id: string
  treeId: string
  inspector: string
  /** 设备端实际观察时间（离线时也真实），轮次归属按它而不是送达时间计算。 */
  observedAt: string
  /** 设备端声称归属的施药轮次；服务端只作参考，最终以重算结果为准。 */
  claimedRoundId: string | null
  surface: LeafSurface
  verdict: PestVerdict
  expectedPhotoIds: string[]
  receivedPhotoIds: string[]
  status: PacketStatus
  /** 每次裁决留下的原因，便于复查本界面解释“为什么挂起”。 */
  holdReason: string | null
  /** 服务端重算后真正可采纳的施药轮次。 */
  resolvedRoundId: string | null
  arrivedAt: string
}

export interface PhotoRecord {
  id: string
  packetId: string
  treeId: string
  surface: LeafSurface
  receivedAt: string
}

// ---------- 处置工单（“接走还欠的处置”） ----------

export type DispositionStatus = '待接办' | '已派工' | '已完成'

export interface Disposition {
  id: string
  recheckId: string
  treeId: string
  sourcePacketId: string
  task: string
  status: DispositionStatus
  assignee: string | null
  assignedAt: string | null
  completedAt: string | null
}

// ---------- 事件（只追加、不可变） ----------

export type RecheckEvent =
  | { type: 'SprayRecorded'; at: string; roundId: string; treeId: string; roundNo: number; pesticide: string; applicator: string; lesion: string }
  | { type: 'RecheckOpened'; at: string; recheckId: string; treeId: string; roundId: string; requiredSurfaces: LeafSurface[] }
  | { type: 'ShiftScheduled'; at: string; shiftId: string; treeId: string; inspector: string; role: InspectorRole; startAt: string; endAt: string | null }
  | { type: 'SignoffRegistered'; at: string; packetId: string; treeId: string; inspector: string; observedAt: string; claimedRoundId: string | null; surface: LeafSurface; verdict: PestVerdict; expectedPhotoIds: string[] }
  | { type: 'PhotoReceived'; at: string; photoId: string; packetId: string; treeId: string; surface: LeafSurface }
  | {
      type: 'PacketHeld'
      at: string
      packetId: string
      status: Exclude<PacketStatus, '待裁决' | '已采纳'>
      reason: string
      resolvedRoundId: string | null
    }
  | {
      type: 'SurfaceAccepted'
      at: string
      packetId: string
      recheckId: string
      roundId: string
      surface: LeafSurface
      verdict: SurfaceVerdict
      inspector: string
    }
  | {
      type: 'RecheckConcluded'
      at: string
      recheckId: string
      roundId: string
      conclusionNo: string
      concludedBy: string
    }
  | { type: 'DispositionIssued'; at: string; dispositionId: string; recheckId: string; treeId: string; sourcePacketId: string; task: string }
  | { type: 'DispositionAssigned'; at: string; dispositionId: string; assignee: string }
  | { type: 'DispositionCompleted'; at: string; dispositionId: string }

// ---------- 重放后的聚合状态 ----------

export interface RecheckState {
  rounds: Record<string, SprayRound>
  roundOrder: string[]
  rechecks: Record<string, Recheck>
  recheckIdByRound: Record<string, string>
  shifts: Shift[]
  packets: Record<string, SignoffPacket>
  packetOrder: string[]
  photos: Record<string, PhotoRecord>
  dispositions: Record<string, Disposition>
  dispositionOrder: string[]
  /** 结案事件编号集合，用于断言“同一复查只结一次”。 */
  conclusionNumbers: string[]
}

// ---------- 复查本界面视图模型 ----------

/** 复开旧记录时的三个分桶，严格对应需求里的三类材料。 */
export interface RecheckView {
  recheck: Recheck
  round: SprayRound
  /** ① 已经判断过的叶面（落定即锁定）。 */
  judged: JudgedSurface[]
  /** ② 尚待复核的新照片：挂起签认包与已到照片。 */
  pendingPackets: SignoffPacket[]
  orphanPhotos: PhotoRecord[]
  /** ③ 已经实际派给人的处置（独立流转，不随复查结案回退）。 */
  dispositions: Disposition[]
  missingSurfaces: LeafSurface[]
}

export interface RoundView {
  round: SprayRound
  recheck: Recheck | null
  packets: SignoffPacket[]
  dispositions: Disposition[]
}

export interface TreeBookView {
  treeId: string
  shifts: Shift[]
  rounds: RoundView[]
  openRechecks: RecheckView[]
  closedRechecks: RecheckView[]
}

// ---------- 换序演练结果 ----------

export interface OrderDrillResult {
  scenario: string
  orders: Array<{
    label: string
    arrivalSequence: string[]
    finalStatuses: Record<string, PacketStatus>
    conclusionCount: number
    conclusionNo: string | null
    judgedSurfaces: Array<{ surface: LeafSurface; packetId: string }>
    dispositionStatuses: Record<string, DispositionStatus>
  }>
  /** 两种到达次序下最终状态是否完全一致（除“谁触发结案”外都应一致）。 */
  converges: boolean
}
