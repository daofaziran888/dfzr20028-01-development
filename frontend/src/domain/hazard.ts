import type { EntryRow } from '@/data/types'

export const MODULE = 'hazard'
export const ENTITY = '风险评估'
export const NAME = '风险评估'
export const OPERATION_TERM = "提交确认"
export const FIELDS = ["树木编号", "评估日期", "风险类别", "风险等级", "评估依据", "评估人", "建议措施"]
export const REQUIRED_FIELDS = ["树木编号", "评估日期", "风险类别"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"提交确认": "待确认", "提交风险评估": "已确认", "撤回记录": "已撤回"}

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
