import type { EntryRow } from '@/data/types'

export const MODULE = 'pest'
export const ENTITY = '病虫害'
export const NAME = '病虫害记录'
export const OPERATION_TERM = "提交确认"
export const FIELDS = ["树木编号", "发现日期", "病虫害种类", "危害程度", "受害部位", "影像记录", "记录员"]
export const REQUIRED_FIELDS = ["树木编号", "发现日期", "病虫害种类"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"提交确认": "待确认", "提交病虫害": "已确认", "撤回记录": "已撤回"}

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
