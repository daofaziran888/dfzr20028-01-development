import type { EntryRow } from '@/data/types'

export const MODULE = 'tree'
export const ENTITY = '古树'
export const NAME = '树木档案'
export const OPERATION_TERM = "提交确认"
export const FIELDS = ["树种", "树龄", "树高", "胸径", "冠幅", "位置坐标", "管护单位"]
export const REQUIRED_FIELDS = ["树种", "树龄", "树高"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"提交确认": "待确认", "提交古树": "已确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}
