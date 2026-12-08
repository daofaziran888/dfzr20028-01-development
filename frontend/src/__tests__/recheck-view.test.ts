import { describe, expect, it, beforeEach } from 'vitest'
import { createApp, nextTick } from 'vue'
import RecheckBookView from '@/views/RecheckBookView.vue'
import {
  recheckBook,
  MemorySink,
  RecheckBook,
  seedEvents,
  TREE_21,
  PACKET_BACK,
  RECHECK_2101,
} from '@/business/recheck'

async function mountView(): Promise<HTMLElement> {
  const host = document.createElement('div')
  document.body.appendChild(host)
  createApp(RecheckBookView).mount(host)
  await nextTick()
  return host
}

describe('药后复查本页面（jsdom 冒烟）', () => {
  beforeEach(() => {
    window.localStorage.clear()
    document.body.innerHTML = ''
  })

  it('渲染施药轮次（原病斑/用药人）和三个分桶', async () => {
    const el = await mountView()
    expect(el.textContent).toContain('药后复查本')
    expect(el.textContent).toContain('周敏')
    expect(el.textContent).toContain('褐斑')
    expect(el.querySelector('[data-testid="bucket-judged"]')?.textContent).toContain('正面')
    expect(el.querySelector('[data-testid="bucket-pending"]')?.textContent).toContain(PACKET_BACK)
    expect(el.querySelector('[data-testid="bucket-disposition"]')?.textContent).toContain('赵防治')
    expect(el.querySelector('[data-testid="open-recheck"]')).toBeTruthy()
    expect(el.querySelector('[data-testid="closed-recheck"]')).toBeFalsy()
  })

  it('点击补传缺图后背面包采纳、复查单结案且只出现一个结论号', async () => {
    const el = await mountView()
    const retry = el.querySelector<HTMLButtonElement>('[data-testid="retry-photo"]')
    expect(retry).toBeTruthy()
    retry!.click()
    await nextTick()

    const state = recheckBook().state()
    expect(state.packets[PACKET_BACK].status).toBe('已采纳')
    expect(state.rechecks[RECHECK_2101].status).toBe('已结案')
    expect(state.conclusionNumbers).toEqual(['RC-2101'])
    expect(el.querySelector('[data-testid="closed-recheck"]')?.textContent).toContain('RC-2101')
  })

  it('换序演练按钮给出收敛结论', async () => {
    const el = await mountView()
    el.querySelector<HTMLButtonElement>('[data-testid="drill"]')!.click()
    await nextTick()
    const result = el.querySelector('[data-testid="drill-result"]')
    expect(result?.textContent).toContain('最终状态收敛一致')
    expect(result?.textContent).toContain('结案次数 1')
  })

  it('重置场景按钮把已结案单恢复成复查中', async () => {
    const el = await mountView()
    el.querySelector<HTMLButtonElement>('[data-testid="retry-photo"]')!.click()
    await nextTick()
    el.querySelector<HTMLButtonElement>('[data-testid="reset"]')!.click()
    await nextTick()
    expect(recheckBook().state().rechecks[RECHECK_2101].status).toBe('复查中')
    expect(el.querySelector('[data-testid="open-recheck"]')).toBeTruthy()
  })

  it('现场补签：越权观察被挂无值班权限并显示在待复核桶', async () => {
    const el = await mountView()
    const select = el.querySelector<HTMLSelectElement>('.rc-form select')!
    select.value = '王秀兰'
    select.dispatchEvent(new Event('change'))
    const timeInput = el.querySelector<HTMLInputElement>('.rc-form input[type="datetime-local"]')!
    timeInput.value = '2026-12-02T13:40'
    timeInput.dispatchEvent(new Event('input'))
    el.querySelector<HTMLButtonElement>('[data-testid="submit-signoff"]')!.click()
    await nextTick()

    const packet = Object.values(recheckBook().state().packets).find((p) => p.id.startsWith('SG-UI-'))
    expect(packet?.status).toBe('无值班权限')
    expect(el.querySelector('[data-testid="bucket-pending"]')?.textContent).toContain('无值班权限')
  })

  it('内存存储注入可独立于 localStorage 工作', () => {
    const book = new RecheckBook(new MemorySink(seedEvents()))
    expect(book.treeBook(TREE_21).treeId).toBe(TREE_21)
  })
})
