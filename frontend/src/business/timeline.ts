/** 生长监测时间线和导出报告时间线。 */
import { listRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

interface TimelineEvent {
  date: string
  type: string
  title: string
  detail: string
}

/** 生成树木的生长监测时间线 */
export function getGrowthTimeline(treeCode: string): TimelineEvent[] {
  const records = listRows('growth')
    .filter((r: EntryRow) => String(r['树木编号']) === treeCode)
    .sort((a, b) => String(a['测量日期']).localeCompare(String(b['测量日期'])))

  return records.map((r) => ({
    date: String(r['测量日期']),
    type: '生长监测',
    title: `${treeCode} 生长测量`,
    detail: `树高:${r['树高']} 胸径:${r['胸径']} 冠幅:${r['冠幅']} 新梢:${r['新梢长度']} 测量员:${r['测量员']}`,
  }))
}

/** 生成导出报告时间线 */
export function getExportTimeline(): TimelineEvent[] {
  const records = listRows('export')
    .sort((a, b) => String(a['生成日期']).localeCompare(String(b['生成日期'])))

  return records.map((r) => ({
    date: String(r['生成日期']),
    type: '导出报告',
    title: String(r['报告名称']),
    detail: `周期:${r['报告周期']} 覆盖:${r['覆盖树木数']}棵 异常:${r['异常数量']}条 状态:${r['审核状态']}`,
  }))
}