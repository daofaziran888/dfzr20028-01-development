/**
 * 树 21 药后复查场景种子数据。
 *
 * 时间线（2026-12 月）：
 * - 12-02 08:00 第一轮施药（多菌灵，施药人周敏），原病斑：东向枝叶片褐斑；
 * - 12-02 08:30 开出复查单 RC-2101，要求正面、背面两面都判；
 * - 王秀兰上一班 07:00–12:00 在岗，接班人陈立冬 12:00 起在岗；
 * - 王秀兰离线签正面（观察 09:10），陈立冬到场拍背面（观察 13:20），
 *   陈立冬送回时只上传成功一张图，签认包先挂「待照片」；
 * - 防治负责人赵防治已从复查单领走下一项处置工单 D-2101。
 */
import type { LeafSurface, PestVerdict, RecheckEvent } from './types'

export const TREE_21 = 'TREE-021'
export const ROUND_2101 = 'SP-2101'
export const RECHECK_2101 = 'RC-2101'
export const PACKET_FRONT = 'SG-2101-FRONT'
export const PACKET_BACK = 'SG-2101-BACK'
export const PHOTO_FRONT = 'PH-2101-FRONT'
export const PHOTO_BACK = 'PH-2101-BACK'
export const DISPOSITION_2101 = 'D-2101'

export const INSPECTOR_A = '王秀兰' // 上一班，离线签过虫情
export const INSPECTOR_B = '陈立冬' // 接班人，到场拍到另一面叶片
export const CONTROL_LEAD = '赵防治' // 防治负责人

/** 场景固定事件：到“两份签认都已登记、背面只到一张图、处置已派工”为止。 */
export function seedEvents(): RecheckEvent[] {
  return [
    {
      type: 'SprayRecorded',
      at: '2026-12-02T08:00:00+08:00',
      roundId: ROUND_2101,
      treeId: TREE_21,
      roundNo: 1,
      pesticide: '多菌灵 500 倍液',
      applicator: '周敏',
      lesion: '东向枝中下部叶片褐斑，病斑直径 3–5mm，沿叶缘扩展',
    },
    {
      type: 'RecheckOpened',
      at: '2026-12-02T08:30:00+08:00',
      recheckId: RECHECK_2101,
      treeId: TREE_21,
      roundId: ROUND_2101,
      requiredSurfaces: ['正面', '背面'] as LeafSurface[],
    },
    {
      type: 'ShiftScheduled',
      at: '2026-12-02T07:00:00+08:00',
      shiftId: 'SHIFT-21-MORNING',
      treeId: TREE_21,
      inspector: INSPECTOR_A,
      role: '巡查员',
      startAt: '2026-12-02T07:00:00+08:00',
      endAt: '2026-12-02T12:00:00+08:00',
    },
    {
      type: 'ShiftScheduled',
      at: '2026-12-02T12:00:00+08:00',
      shiftId: 'SHIFT-21-AFTERNOON',
      treeId: TREE_21,
      inspector: INSPECTOR_B,
      role: '接班人',
      startAt: '2026-12-02T12:00:00+08:00',
      endAt: null,
    },
    // 上一班离线签认：正面，观察于 09:10，设备声称归属第一轮。
    {
      type: 'SignoffRegistered',
      at: '2026-12-02T09:10:00+08:00',
      packetId: PACKET_FRONT,
      treeId: TREE_21,
      inspector: INSPECTOR_A,
      observedAt: '2026-12-02T09:10:00+08:00',
      claimedRoundId: ROUND_2101,
      surface: '正面',
      verdict: '虫情已控' as PestVerdict,
      expectedPhotoIds: [PHOTO_FRONT],
    },
    {
      type: 'PhotoReceived',
      at: '2026-12-02T09:12:00+08:00',
      photoId: PHOTO_FRONT,
      packetId: PACKET_FRONT,
      treeId: TREE_21,
      surface: '正面',
    },
    // 接班人到场拍到另一面叶片：背面，观察于 13:20，应到两张图只成功一张。
    {
      type: 'SignoffRegistered',
      at: '2026-12-02T13:20:00+08:00',
      packetId: PACKET_BACK,
      treeId: TREE_21,
      inspector: INSPECTOR_B,
      observedAt: '2026-12-02T13:20:00+08:00',
      claimedRoundId: ROUND_2101,
      surface: '背面',
      verdict: '仍有虫情' as PestVerdict,
      expectedPhotoIds: [PHOTO_BACK, 'PH-2101-BACK-2'],
    },
    {
      type: 'PhotoReceived',
      at: '2026-12-02T13:25:00+08:00',
      photoId: PHOTO_BACK,
      packetId: PACKET_BACK,
      treeId: TREE_21,
      surface: '背面',
    },
    // 防治负责人已经从复查单领走下一项处置。
    {
      type: 'DispositionIssued',
      at: '2026-12-02T14:00:00+08:00',
      dispositionId: DISPOSITION_2101,
      recheckId: RECHECK_2101,
      treeId: TREE_21,
      sourcePacketId: PACKET_BACK,
      task: '补喷叶背并剪除重病叶，48 小时内复查',
    },
    {
      type: 'DispositionAssigned',
      at: '2026-12-02T14:05:00+08:00',
      dispositionId: DISPOSITION_2101,
      assignee: CONTROL_LEAD,
    },
  ]
}

/** 补传第二张背面图的事件，供“信号恢复后补传”按钮使用。 */
export function backPhotoRetryEvent(now: string): RecheckEvent {
  return {
    type: 'PhotoReceived',
    at: now,
    photoId: 'PH-2101-BACK-2',
    packetId: PACKET_BACK,
    treeId: TREE_21,
    surface: '背面',
  }
}
