<template>
  <section class="page recheck-page" data-module="recheck">
    <header class="page-head">
      <div>
        <h2>药后复查本 · 树 {{ book?.treeId ?? TREE_21 }}</h2>
        <p class="page-desc">
          到树下调出原病斑与用药人；复开旧记录按「已判断叶面 / 待复核新照片 / 已派处置」三栏分列。
        </p>
      </div>
      <div class="page-actions">
        <button class="btn" type="button" data-testid="drill" @click="runDrill">交换送达次序演练</button>
        <button class="btn ghost" type="button" data-testid="reset" @click="resetBook">重置场景</button>
      </div>
    </header>

    <template v-if="book">
      <!-- 施药轮次：原病斑、用药人随时可查 -->
      <section v-for="item in book.rounds" :key="item.round.id" class="rc-card rc-round" data-testid="round-card">
        <div class="rc-card-head">
          <strong>第 {{ item.round.roundNo }} 轮施药 · {{ item.round.id }}</strong>
          <span class="rc-chip" :class="item.recheck?.status === '已结案' ? 'chip-closed' : 'chip-open'">
            复查单 {{ item.recheck?.status ?? '未开单' }}
          </span>
        </div>
        <dl class="rc-grid">
          <div><dt>施药时间</dt><dd>{{ fmt(item.round.sprayedAt) }}</dd></div>
          <div><dt>用药人</dt><dd>{{ item.round.applicator }}</dd></div>
          <div><dt>用药</dt><dd>{{ item.round.pesticide }}</dd></div>
          <div class="rc-lesion"><dt>原病斑</dt><dd>{{ item.round.lesion }}</dd></div>
        </dl>
      </section>

      <!-- 复开旧记录：三个分桶 -->
      <section
        v-for="view in book.openRechecks"
        :key="view.recheck.id"
        class="rc-card"
        data-testid="open-recheck"
      >
        <div class="rc-card-head">
          <strong>复查单 {{ view.recheck.id }}（{{ view.recheck.status }}）</strong>
          <span class="rc-muted">要求叶面：{{ view.recheck.requiredSurfaces.join('、') }} · 尚缺：{{ view.missingSurfaces.join('、') || '无' }}</span>
        </div>

        <div class="rc-buckets">
          <!-- ① 已经判断过的叶面 -->
          <article class="rc-bucket bucket-judged" data-testid="bucket-judged">
            <h3>① 已判断叶面（落定锁定）</h3>
            <p v-if="!view.judged.length" class="rc-empty">暂无落定判断</p>
            <ul v-else class="rc-list">
              <li v-for="j in view.judged" :key="j.surface">
                <span class="rc-chip chip-judged">{{ j.surface }}</span>
                <strong>{{ j.verdict }}</strong>
                <small>{{ j.inspector }} · {{ fmt(j.at) }} · {{ j.packetId }}</small>
              </li>
            </ul>
          </article>

          <!-- ② 尚待复核的新照片 -->
          <article class="rc-bucket bucket-pending" data-testid="bucket-pending">
            <h3>② 待复核新照片 / 挂起签认</h3>
            <p v-if="!view.pendingPackets.length && !view.orphanPhotos.length" class="rc-empty">没有挂起材料</p>
            <ul v-else class="rc-list">
              <li v-for="p in view.pendingPackets" :key="p.id" :data-testid="`packet-${p.id}`">
                <div class="rc-line">
                  <span class="rc-chip" :class="packetChip(p.status)">{{ p.status }}</span>
                  <strong>{{ p.surface }} · {{ p.verdict }}</strong>
                  <small class="rc-muted">{{ p.id }}</small>
                </div>
                <small>{{ p.inspector }} 观察于 {{ fmt(p.observedAt) }}（设备声称轮次 {{ p.claimedRoundId ?? '无' }}，实归 {{ p.resolvedRoundId ?? '待裁决' }}）</small>
                <p class="rc-reason" v-if="p.holdReason">挂起原因：{{ p.holdReason }}</p>
                <p class="rc-reason">
                  照片 {{ p.receivedPhotoIds.length }}/{{ p.expectedPhotoIds.length }}：
                  {{ p.receivedPhotoIds.join('、') || '—' }}
                  <template v-if="p.id === PACKET_BACK && p.status === '待照片'">
                    <button class="link rc-inline-btn" type="button" data-testid="retry-photo" @click="retryPhoto">
                      信号恢复，补传缺图
                    </button>
                  </template>
                </p>
              </li>
              <li v-for="ph in view.orphanPhotos" :key="ph.id" class="rc-orphan">
                孤儿照片 {{ ph.id }}（找不到归属签认包）· {{ fmt(ph.receivedAt) }}
              </li>
            </ul>
          </article>

          <!-- ③ 已经实际派给人的处置 -->
          <article class="rc-bucket bucket-disposition" data-testid="bucket-disposition">
            <h3>③ 已派处置（独立流转，不随结案回退）</h3>
            <p v-if="!view.dispositions.length" class="rc-empty">暂无处置工单</p>
            <ul v-else class="rc-list">
              <li v-for="d in view.dispositions" :key="d.id" :data-testid="`disp-${d.id}`">
                <div class="rc-line">
                  <span class="rc-chip" :class="dispChip(d.status)">{{ d.status }}</span>
                  <strong>{{ d.task }}</strong>
                </div>
                <small>承办人：{{ d.assignee ?? '待接办' }}<template v-if="d.assignedAt"> · 派工 {{ fmt(d.assignedAt) }}</template></small>
                <button
                  v-if="d.status !== '已完成'"
                  class="link rc-inline-btn"
                  type="button"
                  @click="completeDisposition(d.id)"
                >
                  标记完成
                </button>
              </li>
            </ul>
          </article>
        </div>

        <!-- 现场补签：用于现场验证权限与叶面冲突规则 -->
        <form class="rc-form" @submit.prevent="submitSignoff(view.recheck.id)">
          <h3>现场补一份签认</h3>
          <label>值班人
            <select v-model="form.inspector">
              <option :value="INSPECTOR_A">{{ INSPECTOR_A }}（上一班 07:00–12:00）</option>
              <option :value="INSPECTOR_B">{{ INSPECTOR_B }}（接班人 12:00 起）</option>
            </select>
          </label>
          <label>叶面
            <select v-model="form.surface"><option value="正面">正面</option><option value="背面">背面</option></select>
          </label>
          <label>结论
            <select v-model="form.verdict">
              <option value="虫情已控">虫情已控</option>
              <option value="仍有虫情">仍有虫情</option>
              <option value="需要复核">需要复核</option>
            </select>
          </label>
          <label>观察时间
            <input v-model="form.observedAt" type="datetime-local" />
          </label>
          <button class="btn primary" type="submit" data-testid="submit-signoff">送签认（照片一并上传）</button>
        </form>
      </section>

      <!-- 已结案复查单：不重开 -->
      <section v-for="view in book.closedRechecks" :key="view.recheck.id" class="rc-card rc-closed" data-testid="closed-recheck">
        <div class="rc-card-head">
          <strong>复查单 {{ view.recheck.id }} 已结案</strong>
          <span class="rc-chip chip-closed">结论号 {{ view.recheck.conclusionNo }}</span>
        </div>
        <p class="rc-muted">
          结案人 {{ view.recheck.concludedBy }} · {{ fmt(view.recheck.concludedAt ?? '') }}；
          已判叶面：{{ view.judged.map((j) => `${j.surface}(${j.verdict})`).join('、') }}
        </p>
        <p v-if="view.pendingPackets.length" class="rc-reason">
          结案后到达 {{ view.pendingPackets.length }} 份材料，仅入待查桶不重开旧单：
          {{ view.pendingPackets.map((p) => `${p.id}[${p.status}]`).join('，') }}
        </p>
      </section>

      <!-- 值班班次：权限依据 -->
      <section class="rc-card rc-shifts" data-testid="shifts">
        <h3>值班班次（谁有权补本轮结论的依据）</h3>
        <ul class="rc-list">
          <li v-for="s in book.shifts" :key="s.id">
            <span class="rc-chip chip-shift">{{ s.role }}</span>
            <strong>{{ s.inspector }}</strong>
            <small>{{ fmt(s.startAt) }} ～ {{ s.endAt ? fmt(s.endAt) : '在岗中' }}</small>
          </li>
        </ul>
      </section>

      <!-- 换序演练结果 -->
      <section v-if="drill" class="rc-card rc-drill" data-testid="drill-result">
        <div class="rc-card-head">
          <h3>换序演练：两份签认交换到达次序</h3>
          <span class="rc-chip" :class="drill.converges ? 'chip-judged' : 'chip-deny'">
            {{ drill.converges ? '最终状态收敛一致' : '状态不一致' }}
          </span>
        </div>
        <div v-for="o in drill.orders" :key="o.label" class="rc-drill-order">
          <strong>{{ o.label }}</strong>
          <small class="rc-muted">到达序列：{{ o.arrivalSequence.join('；') }}</small>
          <ul class="rc-list">
            <li v-for="(status, id) in o.finalStatuses" :key="id">
              <span class="rc-chip" :class="packetChip(status)">{{ status }}</span>
              <span>{{ id }}</span>
            </li>
          </ul>
          <p class="rc-reason">
            结案次数 {{ o.conclusionCount }} · 结论号 {{ o.conclusionNo }} ·
            叶面归属 {{ o.judgedSurfaces.map((j) => `${j.surface}←${j.packetId}`).join('，') }}
          </p>
        </div>
      </section>
    </template>

    <footer class="page-foot">
      <span>事件只追加存储，刷新后状态由事件重放得到</span>
      <span v-if="message" class="error-text">{{ message }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import {
  recheckBook,
  TREE_21,
  PACKET_BACK,
  INSPECTOR_A,
  INSPECTOR_B,
} from '@/business/recheck'
import type { DispositionStatus, LeafSurface, OrderDrillResult, PacketStatus, PestVerdict, TreeBookView } from '@/business/recheck'

const book = ref<TreeBookView | null>(null)
const drill = ref<OrderDrillResult | null>(null)
const message = ref('')
const service = recheckBook()

const form = reactive({
  inspector: INSPECTOR_B,
  surface: '正面' as LeafSurface,
  verdict: '仍有虫情' as PestVerdict,
  observedAt: '2026-12-02T13:40',
})

function reload(): void {
  book.value = service.treeBook(TREE_21)
}

function fmt(value: string): string {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString('zh-CN', { hour12: false })
}

function packetChip(status: PacketStatus): string {
  const map: Record<PacketStatus, string> = {
    待照片: 'chip-hold',
    待裁决: 'chip-hold',
    已采纳: 'chip-judged',
    已结案: 'chip-closed',
    无值班权限: 'chip-deny',
    无对应施药轮次: 'chip-deny',
    叶面已判断: 'chip-warn',
  }
  return map[status]
}

function dispChip(status: DispositionStatus): string {
  return status === '已完成' ? 'chip-judged' : status === '已派工' ? 'chip-warn' : 'chip-hold'
}

function retryPhoto(): void {
  service.retryBackPhoto()
  reload()
}

function completeDisposition(id: string): void {
  service.completeDisposition(id)
  reload()
}

function submitSignoff(recheckId: string): void {
  const id = `SG-UI-${Date.now().toString(36)}`
  const photoId = `PH-UI-${Date.now().toString(36)}`
  service.registerSignoff({
    packetId: id,
    treeId: TREE_21,
    inspector: form.inspector,
    observedAt: new Date(form.observedAt).toISOString(),
    surface: form.surface,
    verdict: form.verdict,
    expectedPhotoIds: [photoId],
  })
  service.receivePhoto({ photoId, packetId: id, treeId: TREE_21, surface: form.surface })
  reload()
  message.value = `签认 ${id} 已送裁决，归属与权限见复查单分桶（${recheckId}）`
}

function runDrill(): void {
  drill.value = service.runOrderDrill()
}

function resetBook(): void {
  service.resetToSeed()
  drill.value = null
  message.value = '已重置为树 21 初始场景'
  reload()
}

onMounted(() => {
  service.ensureSeeded()
  reload()
})
</script>
