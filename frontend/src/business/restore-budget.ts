/** 复壮工程预算校验。 */
import { listRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

interface BudgetCheck {
  restoreId: number
  treeCode: string
  budget: number
  expectedRange: { min: number; max: number }
  isValid: boolean
  message: string
}

/** 根据树龄估算复壮预算合理区间（万元） */
function estimateBudgetRange(treeAge: number): { min: number; max: number } {
  if (treeAge > 1000) return { min: 10, max: 100 }
  if (treeAge > 500) return { min: 5, max: 50 }
  if (treeAge > 100) return { min: 1, max: 20 }
  return { min: 0.5, max: 5 }
}

/** 校验复壮工程预算金额是否合理 */
export function validateBudget(restoreId: number): BudgetCheck {
  const restore = listRows('restore').find((r: EntryRow) => Number(r.id) === restoreId)
  if (!restore) throw new Error(`复壮方案${restoreId}不存在`)

  const treeCode = String(restore['树木编号'] ?? '')
  const tree = listRows('tree').find((t: EntryRow) => String(t.id) === treeCode || String(t['树种']) === treeCode)
  const treeAge = tree ? parseInt(String(tree['树龄'] ?? '0'), 10) : 0
  const budget = Number(restore['预算金额'] ?? 0)
  const range = estimateBudgetRange(treeAge || 100)
  const isValid = budget >= range.min && budget <= range.max

  let message = ''
  if (!isValid) {
    if (budget < range.min) {
      message = `预算${budget}万元低于最小合理值${range.min}万元（树龄${treeAge || '未知'}年）`
    } else {
      message = `预算${budget}万元超出最大合理值${range.max}万元（树龄${treeAge || '未知'}年）`
    }
  } else {
    message = `预算${budget}万元在合理范围[${range.min}, ${range.max}]内`
  }

  return { restoreId, treeCode, budget, expectedRange: range, isValid, message }
}