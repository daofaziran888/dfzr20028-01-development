import { describe, it, expect, beforeEach } from 'vitest'
import { saveRows, allRows, listRows, resetRows } from '@/data/local-store'
import { createEntry, runAction, listEntries, loadOverview } from '@/api/local-service'
import {
  analyzeGrowth,
  batchAnalyzeGrowth,
  checkPestControl,
  scanUncontrolledPests,
  getRouteCoverage,
  validateBudget,
  checkDonationExpiry,
  analyzeExpertFlow,
  generateDashboard,
  getGrowthTimeline,
  getExportTimeline,
  saveOfflineDraft,
  syncDrafts,
  pendingDraftCount,
} from '@/business'

describe('localStorage persistence', () => {
  it('should persist and retrieve data', () => {
    const rows = listRows('tree')
    expect(rows.length).toBeGreaterThan(0)
    expect(rows[0]).toHaveProperty('树种')
  })

  it('should handle create and action workflow', () => {
    const result = createEntry('tree', {
      '树种': '测试树',
      '树龄': '100',
      '树高': '10m',
      '胸径': '50cm',
      '冠幅': '5m',
      '位置坐标': '0,0',
      '管护单位': '测试单位',
    })
    expect(result.ok).toBe(true)
  })

  it('should reject create with missing fields', () => {
    const result = createEntry('tree', { '树种': '' })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('缺少必填字段')
  })

  it('should run action transitions', () => {
    // 先创建一条记录
    const createResult = createEntry('tree', {
      '树种': '榕树',
      '树龄': '200',
      '树高': '15m',
      '胸径': '80cm',
      '冠幅': '10m',
      '位置坐标': '1,1',
      '管护单位': '测试',
    })
    expect(createResult.ok).toBe(true)

    const rows = listRows('tree')
    const lastRow = rows[rows.length - 1]
    expect(lastRow.status).toBe('草稿')

    const actionResult = runAction('tree', Number(lastRow.id), '提交确认')
    expect(actionResult.ok).toBe(true)
  })
})

describe('growth monitoring alerts', () => {
  it('should analyze growth data', () => {
    const result = analyzeGrowth('TREE-001')
    expect(result).toHaveProperty('treeCode')
    expect(result).toHaveProperty('severity')
    expect(result).toHaveProperty('warnings')
  })

  it('should batch analyze all growth data', () => {
    const results = batchAnalyzeGrowth()
    expect(Array.isArray(results)).toBe(true)
  })
})

describe('pest-control linkage', () => {
  it('should check pest control status', () => {
    const result = checkPestControl(1)
    expect(result).toHaveProperty('hasControl')
    expect(result).toHaveProperty('pestId', 1)
  })

  it('should scan uncontrolled pests', () => {
    const results = scanUncontrolledPests()
    expect(Array.isArray(results)).toBe(true)
  })
})

describe('route coverage', () => {
  it('should get route tree coverage', () => {
    const result = getRouteCoverage(1)
    expect(result).toHaveProperty('treeCount')
    expect(result).toHaveProperty('treeDetails')
  })
})

describe('restore budget validation', () => {
  it('should validate restore budget', () => {
    const result = validateBudget(1)
    expect(result).toHaveProperty('isValid')
    expect(result).toHaveProperty('budget')
  })
})

describe('donation expiry', () => {
  it('should check donation expiry dates', () => {
    const results = checkDonationExpiry()
    expect(Array.isArray(results)).toBe(true)
    if (results.length > 0) {
      expect(results[0]).toHaveProperty('daysRemaining')
      expect(results[0]).toHaveProperty('status')
    }
  })
})

describe('expert flow analysis', () => {
  it('should analyze expert diagnosis flow', () => {
    const result = analyzeExpertFlow(1)
    expect(result).toHaveProperty('flowComplete')
    expect(result).toHaveProperty('missingSteps')
  })
})

describe('dashboard generation', () => {
  it('should generate dashboard data', () => {
    const result = generateDashboard()
    expect(result).toHaveProperty('overview')
    expect(result).toHaveProperty('alerts')
    expect(result.overview.totalTrees).toBeGreaterThan(0)
  })
})

describe('timeline', () => {
  it('should generate growth timeline', () => {
    const timeline = getGrowthTimeline('TREE-001')
    expect(Array.isArray(timeline)).toBe(true)
  })

  it('should generate export timeline', () => {
    const timeline = getExportTimeline()
    expect(Array.isArray(timeline)).toBe(true)
  })
})

describe('offline draft sync', () => {
  it('should save and sync offline drafts', () => {
    const draft = saveOfflineDraft('tree', {
      '树种': '离线测试',
      '树龄': '300',
      '树高': '20m',
    })
    expect(draft).toHaveProperty('id')
    expect(draft.synced).toBe(false)
    expect(pendingDraftCount()).toBeGreaterThan(0)
  })

  it('should sync drafts', () => {
    const result = syncDrafts()
    expect(result).toHaveProperty('synced')
    expect(result).toHaveProperty('failed')
  })
})

describe('overview', () => {
  it('should load overview data', () => {
    const result = loadOverview()
    expect(result).toHaveProperty('cards')
    expect(result).toHaveProperty('modules')
    expect(result.cards.length).toBeGreaterThan(0)
  })
})