/** 专家会诊→实施方案→跟踪结果的跨模块流程。 */
import { listRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

interface ExpertFlow {
  expertId: number
  treeCode: string
  diagnosisDate: string
  experts: string
  topic: string
  opinion: string
  plan: string
  result: string
  hasRestorePlan: boolean
  restorePlanIds: number[]
  hasImplementationResult: boolean
  flowComplete: boolean
  missingSteps: string[]
}

/** 分析专家会诊的完整流程链路 */
export function analyzeExpertFlow(expertId: number): ExpertFlow {
  const expert = listRows('expert').find((r: EntryRow) => Number(r.id) === expertId)
  if (!expert) throw new Error(`会诊记录${expertId}不存在`)

  const treeCode = String(expert['树木编号'] ?? '')
  const missingSteps: string[] = []

  // 检查是否有实施方案
  const plan = String(expert['实施方案'] ?? '')
  const hasPlan = plan.trim() !== ''
  if (!hasPlan) missingSteps.push('缺少实施方案')

  // 检查是否有复壮方案关联
  const restorePlans = listRows('restore').filter(
    (r: EntryRow) => String(r['树木编号']) === treeCode,
  )

  // 检查是否有跟踪结果
  const result = String(expert['跟踪结果'] ?? '')
  const hasResult = result.trim() !== '' && !result.includes('暂无')
  if (!hasResult) missingSteps.push('缺少跟踪结果')

  return {
    expertId,
    treeCode,
    diagnosisDate: String(expert['会诊日期']),
    experts: String(expert['参与专家']),
    topic: String(expert['会诊议题']),
    opinion: String(expert['会诊意见']),
    plan,
    result,
    hasRestorePlan: restorePlans.length > 0,
    restorePlanIds: restorePlans.map((r: EntryRow) => Number(r.id)),
    hasImplementationResult: hasResult,
    flowComplete: missingSteps.length === 0,
    missingSteps,
  }
}