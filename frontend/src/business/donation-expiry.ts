/** 认养到期提醒。 */
import { listRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

interface DonationExpiry {
  donationId: number
  treeCode: string
  donor: string
  donorUnit: string
  term: string
  expiryDate: string
  daysRemaining: number
  status: '已过期' | '即将到期' | '正常'
  warning: string
}

/** 检查认养记录到期情况 */
export function checkDonationExpiry(donationId?: number): DonationExpiry[] {
  const allDonations = listRows('donation').filter((d) =>
    donationId ? Number(d.id) === donationId : true,
  )
  const now = new Date()
  const results: DonationExpiry[] = []

  for (const d of allDonations) {
    const term = String(d['认养期限'] ?? '')
    // 解析结束日期：格式 "YYYY-MM-DD至YYYY-MM-DD"
    const match = term.match(/至(\d{4}-\d{2}-\d{2})/)
    const expiryDate = match ? match[1] : term
    let daysRemaining = 0
    let status: '已过期' | '即将到期' | '正常' = '正常'

    try {
      const expiry = new Date(expiryDate)
      daysRemaining = Math.ceil((expiry.getTime() - now.getTime()) / (1000 * 3600 * 24))
      if (daysRemaining < 0) status = '已过期'
      else if (daysRemaining <= 30) status = '即将到期'
    } catch {
      daysRemaining = 0
    }

    let warning = ''
    if (status === '已过期') {
      warning = `⚠ 认养已过期${Math.abs(daysRemaining)}天，请提醒续约`
    } else if (status === '即将到期') {
      warning = `⏰ 认养将在${daysRemaining}天后到期，请提前联系认养人`
    }

    results.push({
      donationId: Number(d.id),
      treeCode: String(d['树木编号']),
      donor: String(d['认养人'] ?? ''),
      donorUnit: String(d['认养单位'] ?? ''),
      term,
      expiryDate,
      daysRemaining,
      status,
      warning,
    })
  }

  return results.sort((a, b) => a.daysRemaining - b.daysRemaining)
}