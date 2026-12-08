import { describe, expect, it, beforeEach } from 'vitest'
import {
  RecheckBook,
  MemorySink,
  fold,
  pump,
  evaluatePacket,
  HOLD_REASON,
  seedEvents,
  backPhotoRetryEvent,
  TREE_21,
  ROUND_2101,
  RECHECK_2101,
  PACKET_FRONT,
  PACKET_BACK,
  INSPECTOR_A,
  INSPECTOR_B,
  CONTROL_LEAD,
} from './index'
import type { RecheckEvent } from './types'

const NOW = '2026-12-02T15:00:00+08:00'

function freshBook(): RecheckBook {
  return new RecheckBook(new MemorySink(seedEvents()))
}

describe('树21场景：复开旧记录的三个分桶', () => {
  it('种子状态下区分已判断叶面、待复核新照片、已派给人的处置', () => {
    const book = freshBook()
    const state = book.state()
    const view = book.treeBook(TREE_21)

    // 上一班正面签认材料齐全且有权限，已落定；背面缺图挂起。
    expect(state.packets[PACKET_FRONT].status).toBe('已采纳')
    expect(state.packets[PACKET_BACK].status).toBe('待照片')
    expect(state.rechecks[RECHECK_2101].status).toBe('复查中')

    const open = view.openRechecks[0]
    expect(open.judged.map((j) => j.surface)).toEqual(['正面'])
    expect(open.pendingPackets.map((p) => p.id)).toContain(PACKET_BACK)
    expect(open.missingSurfaces).toEqual(['背面'])
    // 防治负责人已实际领走处置，独立挂在处置桶。
    expect(open.dispositions[0].assignee).toBe(CONTROL_LEAD)
    expect(open.dispositions[0].status).toBe('已派工')
  })

  it('手机到树下能调出原病斑与用药人', () => {
    const view = freshBook().treeBook(TREE_21)
    const round = view.rounds[0].round
    expect(round.applicator).toBe('周敏')
    expect(round.lesion).toContain('褐斑')
    expect(round.pesticide).toContain('多菌灵')
  })
})

describe('只有一张图上传完成：不得凭单图裁决', () => {
  it('背面签认包在第二张图到达前一直挂「待照片」，复查不结案', () => {
    const state = freshBook().state()
    expect(state.packets[PACKET_BACK].holdReason).toBe(HOLD_REASON.photoIncomplete)
    expect(state.rechecks[RECHECK_2101].conclusionNo).toBeNull()
    expect(state.conclusionNumbers).toHaveLength(0)
  })

  it('补传缺图后才采纳背面并把复查单结案，且只结一次', () => {
    const book = freshBook()
    book.retryBackPhoto()
    const state = book.state()
    const recheck = state.rechecks[RECHECK_2101]
    expect(state.packets[PACKET_BACK].status).toBe('已采纳')
    expect(recheck.status).toBe('已结案')
    expect(recheck.conclusionNo).toBe('RC-2101')
    expect(state.conclusionNumbers).toEqual(['RC-2101'])
    expect(recheck.surfaceJudgements.map((j) => j.surface).sort()).toEqual(['正面', '背面'])
  })
})

describe('交换两份签认的到达次序', () => {
  it('两种次序最终状态完全收敛：同一批叶面、同一结论号、只结一次', () => {
    const drill = freshBook().runOrderDrill()
    expect(drill.converges).toBe(true)
    for (const order of drill.orders) {
      expect(order.finalStatuses[PACKET_FRONT]).toBe('已采纳')
      expect(order.finalStatuses[PACKET_BACK]).toBe('已采纳')
      expect(order.conclusionCount).toBe(1)
      expect(order.conclusionNo).toBe('RC-2101')
      const surfaces = order.judgedSurfaces.map((j) => j.surface).sort()
      expect(surfaces).toEqual(['正面', '背面'])
      // 每个叶面只保留一个落定判断，两张同树叶片没有重复结。
      const unique = new Set(order.judgedSurfaces.map((j) => j.surface))
      expect(unique.size).toBe(order.judgedSurfaces.length)
      expect(order.dispositionStatuses['D-2101']).toBe('已派工')
    }
  })

  it('任一单次重放都不会出现两个结案事件', () => {
    const base = seedEvents()
    const front = base.find((e) => e.type === 'SignoffRegistered' && e.packetId === PACKET_FRONT)!
    const back = base.find((e) => e.type === 'SignoffRegistered' && e.packetId === PACKET_BACK)!
    const rest = base.filter((e) => e !== front && e !== back)
    for (const order of [
      [...rest, front, back],
      [...rest, back, front],
    ]) {
      const settled = pump([...pump(order, NOW), backPhotoRetryEvent(NOW)], NOW)
      expect(fold(settled).conclusionNumbers).toEqual(['RC-2101'])
    }
  })
})

describe('谁有权补本轮结论', () => {
  it('观察时刻不在本人班次内的签认被挂「无值班权限」', () => {
    // 王秀兰班次 07:00–12:00，用她的账号在 13:30 观察即越权。
    const book = freshBook()
    book.registerSignoff({
      packetId: 'SG-X-1',
      treeId: TREE_21,
      inspector: INSPECTOR_A,
      observedAt: '2026-12-02T13:30:00+08:00',
      surface: '正面',
      verdict: '需要复核',
      expectedPhotoIds: ['PH-X-1'],
    })
    book.receivePhoto({
      photoId: 'PH-X-1',
      packetId: 'SG-X-1',
      treeId: TREE_21,
      surface: '正面',
    })
    const packet = book.state().packets['SG-X-1']
    expect(packet.status).toBe('无值班权限')
    expect(packet.holdReason).toBe(HOLD_REASON.noShift)
  })

  it('接班人在自己班次内的观察有效，但不能覆盖上一班已判的叶面', () => {
    const book = freshBook()
    // 陈立冬 13:40 又拍正面（该叶面已被王秀兰判断）。
    book.registerSignoff({
      packetId: 'SG-X-2',
      treeId: TREE_21,
      inspector: INSPECTOR_B,
      observedAt: '2026-12-02T13:40:00+08:00',
      surface: '正面',
      verdict: '仍有虫情',
      expectedPhotoIds: ['PH-X-2'],
    })
    book.receivePhoto({
      photoId: 'PH-X-2',
      packetId: 'SG-X-2',
      treeId: TREE_21,
      surface: '正面',
    })
    const packet = book.state().packets['SG-X-2']
    expect(packet.status).toBe('叶面已判断')
    // 原判断保持不变。
    const judged = book.state().rechecks[RECHECK_2101].surfaceJudgements
    expect(judged.filter((j) => j.surface === '正面')).toHaveLength(1)
    expect(judged.find((j) => j.surface === '正面')?.inspector).toBe(INSPECTOR_A)
  })

  it('离线签认只要观察时间落在交班之前的班次，晚送达仍有效', () => {
    // 构造一个只含施药/复查/班次的空库，再“晚送达”王秀兰的离线包。
    const header = seedEvents().filter(
      (e) =>
        e.type === 'SprayRecorded' ||
        e.type === 'RecheckOpened' ||
        e.type === 'ShiftScheduled',
    )
    const latePacket: RecheckEvent = {
      type: 'SignoffRegistered',
      at: '2026-12-02T18:00:00+08:00', // 送达很晚
      packetId: 'SG-LATE',
      treeId: TREE_21,
      inspector: INSPECTOR_A,
      observedAt: '2026-12-02T09:30:00+08:00', // 观察在其班次内
      claimedRoundId: ROUND_2101,
      surface: '正面',
      verdict: '虫情已控',
      expectedPhotoIds: ['PH-LATE'],
    }
    const photo: RecheckEvent = {
      type: 'PhotoReceived',
      at: '2026-12-02T18:01:00+08:00',
      photoId: 'PH-LATE',
      packetId: 'SG-LATE',
      treeId: TREE_21,
      surface: '正面',
    }
    const state = fold(pump([...header, latePacket, photo], NOW))
    expect(state.packets['SG-LATE'].status).toBe('已采纳')
  })
})

describe('哪轮施药可以采用该签认', () => {
  it('服务端按观察时间重算轮次，忽略设备端错误声称', () => {
    const book = freshBook()
    // 第二轮施药在次日；陈立冬声称归属第二轮，但观察发生在第二轮之前。
    const events: RecheckEvent[] = [
      {
        type: 'SprayRecorded',
        at: '2026-12-03T08:00:00+08:00',
        roundId: 'SP-2102',
        treeId: TREE_21,
        roundNo: 2,
        pesticide: '苯醚甲环唑',
        applicator: '周敏',
        lesion: '一轮后残留少量叶背虫道',
      },
      {
        type: 'RecheckOpened',
        at: '2026-12-03T08:30:00+08:00',
        recheckId: 'RC-2102',
        treeId: TREE_21,
        roundId: 'SP-2102',
        requiredSurfaces: ['正面', '背面'],
      },
      {
        type: 'SignoffRegistered',
        at: '2026-12-02T13:50:00+08:00',
        packetId: 'SG-ROUND',
        treeId: TREE_21,
        inspector: INSPECTOR_B,
        observedAt: '2026-12-02T13:50:00+08:00',
        claimedRoundId: 'SP-2102', // 错误声称第二轮
        surface: '背面',
        verdict: '仍有虫情',
        expectedPhotoIds: ['PH-ROUND'],
      },
      {
        type: 'PhotoReceived',
        at: '2026-12-02T13:51:00+08:00',
        photoId: 'PH-ROUND',
        packetId: 'SG-ROUND',
        treeId: TREE_21,
        surface: '背面',
      },
    ]
    for (const event of events) book.append([event])
    const packet = book.state().packets['SG-ROUND']
    // 观察在 12-02，只能采用 12-02 的第一轮；背面在第一轮已判齐后冲突或采纳取决于时序，
    // 这里轮次必须重算为第一轮而不是设备声称的第二轮。
    expect(packet.resolvedRoundId).toBe(ROUND_2101)
  })

  it('观察早于任何施药的签认挂「无对应施药轮次」', () => {
    const header = seedEvents().filter(
      (e) => e.type === 'ShiftScheduled' || e.type === 'SprayRecorded' || e.type === 'RecheckOpened',
    )
    // 给 12-01 补一个有效班次，把“无权限”与“无轮次”两条规则隔离开。
    const earlyShift: RecheckEvent = {
      type: 'ShiftScheduled',
      at: '2026-12-01T07:00:00+08:00',
      shiftId: 'SHIFT-EARLY',
      treeId: TREE_21,
      inspector: INSPECTOR_A,
      role: '巡查员',
      startAt: '2026-12-01T07:00:00+08:00',
      endAt: '2026-12-01T12:00:00+08:00',
    }
    const events: RecheckEvent[] = [
      ...header,
      earlyShift,
      {
        type: 'SignoffRegistered',
        at: '2026-12-01T09:00:00+08:00',
        packetId: 'SG-EARLY',
        treeId: TREE_21,
        inspector: INSPECTOR_A,
        observedAt: '2026-12-01T09:00:00+08:00',
        claimedRoundId: null,
        surface: '正面',
        verdict: '需要复核',
        expectedPhotoIds: ['PH-EARLY'],
      },
      {
        type: 'PhotoReceived',
        at: '2026-12-01T09:01:00+08:00',
        photoId: 'PH-EARLY',
        packetId: 'SG-EARLY',
        treeId: TREE_21,
        surface: '正面',
      },
    ]
    const state = fold(pump(events, NOW))
    expect(state.packets['SG-EARLY'].status).toBe('无对应施药轮次')
  })
})

describe('结案后新叶片不能重开旧单、不能重复结案', () => {
  it('复查已结案后到达的完整签认进入「已结案」桶', () => {
    const book = freshBook()
    book.retryBackPhoto() // 判齐两面，RC-2101 结案
    book.registerSignoff({
      packetId: 'SG-AFTER',
      treeId: TREE_21,
      inspector: INSPECTOR_B,
      observedAt: '2026-12-02T16:00:00+08:00',
      surface: '背面',
      verdict: '虫情已控',
      expectedPhotoIds: ['PH-AFTER'],
    })
    book.receivePhoto({
      photoId: 'PH-AFTER',
      packetId: 'SG-AFTER',
      treeId: TREE_21,
      surface: '背面',
    })
    const state = book.state()
    expect(state.packets['SG-AFTER'].status).toBe('已结案')
    expect(state.conclusionNumbers).toEqual(['RC-2101'])
    expect(state.rechecks[RECHECK_2101].surfaceJudgements).toHaveLength(2)
  })

  it('fold 对重复结案事件本身也幂等', () => {
    const book = freshBook()
    book.retryBackPhoto()
    const events = book.events()
    const dup = events.find((e) => e.type === 'RecheckConcluded')!
    const state = fold([...events, dup])
    expect(state.conclusionNumbers).toEqual(['RC-2101'])
  })
})

describe('幂等与处置独立流转', () => {
  it('同一签认包/照片重复送回不产生重复材料', () => {
    const book = freshBook()
    const before = book.events().length
    book.retryBackPhoto()
    const first = book.events().length
    book.retryBackPhoto()
    expect(book.events().length).toBe(first)
    expect(first).toBeGreaterThan(before)
  })

  it('处置工单不随复查结案回退，完成处置不改动复查结论', () => {
    const book = freshBook()
    book.retryBackPhoto()
    book.completeDisposition('D-2101')
    const state = book.state()
    expect(state.dispositions['D-2101'].status).toBe('已完成')
    expect(state.rechecks[RECHECK_2101].status).toBe('已结案')
    expect(state.conclusionNumbers).toEqual(['RC-2101'])
  })

  it('evaluatePacket 对已采纳包再次评估返回空事件', () => {
    const book = freshBook()
    const events = book.events()
    expect(evaluatePacket(events, PACKET_FRONT, NOW)).toEqual([])
  })
})

describe('播种与重置', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('空库首次读取自动播种树21场景，再次读取保留数据', () => {
    const book = new RecheckBook()
    book.ensureSeeded()
    expect(book.state().rounds[ROUND_2101].treeId).toBe(TREE_21)
    const count = book.events().length
    book.ensureSeeded()
    expect(book.events().length).toBe(count)
  })

  it('resetToSeed 回到初始场景', () => {
    const book = new RecheckBook()
    book.ensureSeeded()
    book.retryBackPhoto()
    expect(book.state().rechecks[RECHECK_2101].status).toBe('已结案')
    book.resetToSeed()
    expect(book.state().rechecks[RECHECK_2101].status).toBe('复查中')
  })
})
