/** 生长监测自动判定：年增长低于阈值自动警告。 */
import { listRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

const HEIGHT_GROWTH_THRESHOLD = 0.05  // 年增长低于5cm警告
const DBH_GROWTH_THRESHOLD = 0.5      // 胸径年增长低于0.5cm警告
const CROWN_GROWTH_THRESHOLD = 0.1    // 冠幅年增长低于0.1m警告

interface GrowthAlert {
  treeCode: string
  measureDates: string[]
  heightChange: number
  dbhChange: number
  crownChange: number
  warnings: string[]
  severity: '正常' | '注意' | '警告'
}

/** 解析胸径数值 (cm) */
function parseDbh(raw: string | number | boolean | undefined): number {
  const s = String(raw ?? '0')
  const match = s.match(/[\d.]+/)
  return match ? parseFloat(match[0]) : 0
}

/** 解析树高 (m) */
function parseHeight(raw: string | number | boolean | undefined): number {
  const s = String(raw ?? '0')
  const match = s.match(/[\d.]+/)
  return match ? parseFloat(match[0]) : 0
}

/** 解析冠幅 (m) 取平均值 */
function parseCrown(raw: string | number | boolean | undefined): number {
  const s = String(raw ?? '0')
  const dims = s.match(/[\d.]+/g)
  if (!dims || dims.length === 0) return 0
  const nums = dims.map(Number)
  return nums.reduce((a, b) => a + b, 0) / nums.length
}

/** 分析单棵树木的生长趋势 */
export function analyzeGrowth(treeCode: string): GrowthAlert {
  const allGrowth = listRows('growth')
    .filter((r: EntryRow) => String(r['树木编号']) === treeCode)
    .sort((a, b) => String(a['测量日期']).localeCompare(String(b['测量日期'])))

  const warnings: string[] = []
  let heightChange = 0
  let dbhChange = 0
  let crownChange = 0

  if (allGrowth.length >= 2) {
    const first = allGrowth[0]
    const last = allGrowth[allGrowth.length - 1]
    heightChange = parseHeight(last['树高']) - parseHeight(first['树高'])
    dbhChange = parseDbh(last['胸径']) - parseDbh(first['胸径'])
    crownChange = parseCrown(last['冠幅']) - parseCrown(first['冠幅'])

    const years = Math.max(
      (new Date(String(last['测量日期'])).getTime() - new Date(String(first['测量日期'])).getTime()) /
        (365 * 24 * 3600 * 1000),
      0.5,
    )
    const annualHeight = heightChange / years
    const annualDbh = dbhChange / years
    const annualCrown = crownChange / years

    if (annualHeight < HEIGHT_GROWTH_THRESHOLD) {
      warnings.push(`树高年增长${annualHeight.toFixed(2)}m低于阈值${HEIGHT_GROWTH_THRESHOLD}m`)
    }
    if (annualDbh < DBH_GROWTH_THRESHOLD) {
      warnings.push(`胸径年增长${annualDbh.toFixed(2)}cm低于阈值${DBH_GROWTH_THRESHOLD}cm`)
    }
    if (annualCrown < CROWN_GROWTH_THRESHOLD) {
      warnings.push(`冠幅年增长${annualCrown.toFixed(2)}m低于阈值${CROWN_GROWTH_THRESHOLD}m`)
    }
  }

  let severity: '正常' | '注意' | '警告' = '正常'
  if (warnings.length >= 2) severity = '警告'
  else if (warnings.length === 1) severity = '注意'

  return {
    treeCode,
    measureDates: allGrowth.map((r: EntryRow) => String(r['测量日期'])),
    heightChange,
    dbhChange,
    crownChange,
    warnings,
    severity,
  }
}

/** 批量分析所有有生长数据的树木 */
export function batchAnalyzeGrowth(): GrowthAlert[] {
  const trees = new Set(listRows('growth').map((r: EntryRow) => String(r['树木编号'])))
  return Array.from(trees)
    .map(analyzeGrowth)
    .filter((r) => r.severity !== '正常')
    .sort((a, b) => (a.severity === '警告' ? -1 : 1))
}