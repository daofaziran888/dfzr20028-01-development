/** 巡查路线覆盖树木数自动汇总。 */
import { listRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

interface RouteCoverage {
  routeId: number
  routeName: string
  routeCode: string
  treeCodes: string[]
  treeCount: number
  treeDetails: Array<{
    code: string
    species: string
    age: string
    unit: string
  }>
}

/** 统计路线的树木覆盖情况 */
export function getRouteCoverage(routeId: number): RouteCoverage {
  const route = listRows('route').find((r: EntryRow) => Number(r.id) === routeId)
  if (!route) throw new Error(`路线${routeId}不存在`)

  const treeCodeStr = String(route['途经树木'] ?? '')
  const treeCodes = treeCodeStr.split(',').map((s) => s.trim()).filter(Boolean)
  const allTrees = listRows('tree')

  const treeDetails = treeCodes.map((code) => {
    const tree = allTrees.find((t: EntryRow) => String(t.id) === code || String(t['树种']) === code)
    return {
      code,
      species: tree ? String(tree['树种']) : '未知',
      age: tree ? String(tree['树龄']) : '未知',
      unit: tree ? String(tree['管护单位']) : '未知',
    }
  })

  return {
    routeId,
    routeName: String(route['路线名称']),
    routeCode: String(route['路线编号']),
    treeCodes,
    treeCount: treeCodes.length,
    treeDetails,
  }
}