import type { EntryRow } from '@/data/types'

export const MODULE = 'signboard'
export const ENTITY = '标识牌'
export const NAME = '标识牌管理'
export const OPERATION_TERM = "提交确认"
export const FIELDS = ["树木编号", "牌面内容", "安装日期", "牌面状态", "上次维护", "维护人", "备注"]
export const REQUIRED_FIELDS = ["树木编号", "牌面内容", "安装日期"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"提交确认": "待确认", "提交标识牌": "已确认", "撤回记录": "已撤回"}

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
