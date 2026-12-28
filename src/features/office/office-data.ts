export type StockStatus = 'stockout' | 'critical' | 'low' | 'overstock' | 'ok'
export type OfficeTab = 'ana' | 'chat' | 'tk'
export type WidgetType = 'top' | 'br' | 'sug' | 'sup' | 'pos' | 'cap' | 'sal' | 'rop-eq'
export type RunMode = 0 | 1 | 2 // 0: idle, 1: running, 2: waiting_approval

export interface AgentConfig {
  id: number
  name: string
  role: string
  color: string
  tools: string
  toolLabel: string
  idleActivities: string[]
  stageActivities: string[]
  activeStages: number[]
  analysisWidgets: WidgetType[]
  tasks: { label: string; widget: WidgetType }[]
}

export interface ChatMessage {
  id: string
  sender: 'agent' | 'user'
  text: string
  widget?: WidgetType
}

export interface InventoryRow {
  b: number
  i: number
  v: number
  s: StockStatus
  d: number
}

export const SKUS = [
  'Mie Goreng',
  'Kopi Sachet',
  'Susu UHT',
  'Teh Botol',
  'Gula 1 kg',
  'Sabun Cair',
  'Minyak Goreng',
]

export const BRANCHES = ['Cabang A', 'Cabang B', 'Cabang C', 'Cabang D']
export const AVG_DAILY = [9, 14, 11, 10, 8, 6, 7]
export const SIGMA_DAILY = [4.9, 5, 4, 3, 3, 2, 3]
export const LEAD_TIME = [3, 2, 3, 2, 4, 3, 3]

export const DEFAULT_OH: number[][] = [
  [18, 120, 40, 200, 0, 55, 70],
  [60, 30, 15, 90, 100, 10, 25],
  [45, 70, 60, 30, 150, 40, 200],
  [30, 0, 50, 40, 60, 100, 35],
]

export const STAGE_NAMES = [
  'Memindai stok',
  'Menghitung kebutuhan',
  'Memilih supplier',
  'Menyusun PO',
  'Persetujuan',
]

export const AGENTS: AgentConfig[] = [
  {
    id: 0,
    name: 'Ino',
    role: 'Inventory',
    color: '#2E9E6B',
    tools: 'get_inventory_snapshot, forecast_demand',
    toolLabel: 'membaca snapshot stok dan menghitung perkiraan kebutuhan',
    idleActivities: ['Standby', 'Memantau stok 4 cabang', 'Mengecek tren 28 hari'],
    stageActivities: [
      'Memindai stok pada snapshot yang sama',
      'Menghitung forecast dan ROP',
      'Menunggu divisi lain (paralel)',
      'Mengecek angka brief',
      'Standby',
    ],
    activeStages: [0, 1],
    analysisWidgets: ['top', 'br'],
    tasks: [
      { label: 'Scan semua cabang', widget: 'top' },
      { label: 'Bandingkan antar cabang', widget: 'br' },
    ],
  },
  {
    id: 1,
    name: 'Wiro',
    role: 'Gudang',
    color: '#3B7DDD',
    tools: 'get_warehouse_stock, propose_stock_transfer',
    toolLabel: 'memeriksa stok gudang dan mengusulkan transfer antar lokasi',
    idleActivities: ['Standby', 'Menghitung pallet di gudang', 'Menyiapkan jadwal transfer'],
    stageActivities: [
      'Memeriksa stok gudang pusat',
      'Menghitung kapasitas transfer (paralel)',
      'Menyiapkan rute kirim',
      'Standby',
      'Standby',
    ],
    activeStages: [0, 1, 2],
    analysisWidgets: ['sug', 'cap'],
    tasks: [
      { label: 'Usulkan transfer antar cabang', widget: 'sug' },
      { label: 'Cek kapasitas gudang', widget: 'cap' },
    ],
  },
  {
    id: 2,
    name: 'Prima',
    role: 'Procurement',
    color: '#E5732B',
    tools: 'get_supplier_options, draft_purchase_order',
    toolLabel: 'membandingkan supplier dan menyusun draft purchase order',
    idleActivities: ['Standby', 'Membandingkan harga supplier', 'Memantau PO berjalan'],
    stageActivities: [
      'Menunggu hasil scan',
      'Membandingkan 3 supplier (paralel)',
      'Menilai konflik transfer vs PO',
      'Menyusun draft PO dari brief',
      'PO siap, menunggu keputusan!',
    ],
    activeStages: [0, 1, 2, 3, 4],
    analysisWidgets: ['sup', 'pos'],
    tasks: [
      { label: 'Bandingkan supplier', widget: 'sup' },
      { label: 'Cek status PO berjalan', widget: 'pos' },
    ],
  },
  {
    id: 3,
    name: 'Tari',
    role: 'Toko',
    color: '#8A5CE0',
    tools: 'get_sales_history, propose_shelf_replenishment',
    toolLabel: 'melihat riwayat penjualan dan mengusulkan pengisian rak',
    idleActivities: ['Standby', 'Mencatat penjualan harian', 'Mengisi rak dari backroom'],
    stageActivities: [
      'Menarik data penjualan (paralel)',
      'Memeriksa kondisi rak cabang',
      'Menyiapkan tugas isi rak',
      'Standby',
      'Standby',
    ],
    activeStages: [0, 1, 2],
    analysisWidgets: ['sal', 'top'],
    tasks: [
      { label: 'Ringkas penjualan', widget: 'sal' },
      { label: 'Cek produk paling mendesak', widget: 'top' },
    ],
  },
]

export const OPEN_POS = [
  { id: 'PO-0412', sp: 'PT Sumber Pangan', status: 'shipped', label: 'Dalam pengiriman' },
  { id: 'PO-0411', sp: 'CV Mitra Kopi', status: 'confirmed', label: 'Dikonfirmasi' },
  { id: 'PO-0409', sp: 'PT Susu Nusantara', status: 'sent', label: 'Dikirim ke supplier' },
]

export const QUICK_QUESTIONS = [
  'Kamu lagi ngapain?',
  'Siapa kamu?',
  'Stok yang kritis apa?',
  'Jelaskan rumus ROP',
  'Apakah semua divisi pakai snapshot yang sama?',
  'Siapa yang memutuskan persetujuan?',
]

export const calcSafetyStock = (i: number) =>
  Math.round(1.65 * SIGMA_DAILY[i] * Math.sqrt(LEAD_TIME[i]))

export const calcRop = (i: number) =>
  Math.round(AVG_DAILY[i] * LEAD_TIME[i] + calcSafetyStock(i))

export function getStockStatus(v: number, i: number): StockStatus {
  const rop = calcRop(i)
  if (v === 0) return 'stockout'
  if (v < rop / 2) return 'critical'
  if (v < rop) return 'low'
  if (v > rop * 3.5) return 'overstock'
  return 'ok'
}

export const buildRows = (oh: number[][]): InventoryRow[] =>
  oh.flatMap((row, b) =>
    row.map((v, i) => ({
      b,
      i,
      v,
      s: getStockStatus(v, i),
      d: Math.round(v / AVG_DAILY[i]),
    })),
  )

export function countStatus(oh: number[][]): Record<StockStatus, number> {
  const counts: Record<StockStatus, number> = {
    stockout: 0,
    critical: 0,
    low: 0,
    overstock: 0,
    ok: 0,
  }
  buildRows(oh).forEach((r) => {
    counts[r.s] += 1
  })
  return counts
}

export const buildInitialChats = (): ChatMessage[][] =>
  AGENTS.map((a) =>
    a.id === 1
      ? [
          { id: 'wiro-u1', sender: 'user', text: 'Siapa kamu?' },
          {
            id: 'wiro-a1',
            sender: 'agent',
            text: `Aku ${a.name}, agen ${a.role}. Tugasku ${a.toolLabel}.`,
          },
          { id: 'wiro-u2', sender: 'user', text: 'Cek kapasitas gudang' },
          { id: 'wiro-a2', sender: 'agent', text: 'Selesai! Ini hasilnya:', widget: 'cap' },
        ]
      : [
          {
            id: `init-${a.id}`,
            sender: 'agent',
            text: `Halo! Aku ${a.name}, ${a.role} di tim ini. Mau tanya apa?`,
          },
        ],
  )

export function getActivityText(agentIdx: number, stage: number, tick: number) {
  const agent = AGENTS[agentIdx]
  if (stage >= 0 && stage < 5) return agent.stageActivities[stage]
  return agent.idleActivities[tick % agent.idleActivities.length]
}

export const isAgentWorking = (
  agentIdx: number,
  busy: number,
  runMode: RunMode,
  stage: number,
) => busy === agentIdx || (runMode === 1 && AGENTS[agentIdx].activeStages.includes(stage))

export const makeId = (prefix: string) =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

export function buildAgentReply(
  agentIdx: number,
  raw: string,
  oh: number[][],
  stage: number,
  tick: number,
): { text: string; widget?: WidgetType } {
  const agent = AGENTS[agentIdx]
  const q = raw.toLowerCase()
  const counts = countStatus(oh)

  if (/ngapain|lagi apa|sedang apa|kerja|kabar/.test(q)) {
    return {
      text: `Lagi kerja nih 😄 ${getActivityText(agentIdx, stage, tick)}. Semua langkahku dicatat rapi di audit log.`,
    }
  }
  if (/rumus|rop|safety|hitung/.test(q)) {
    return {
      text: 'Safety stock = 1,65 × σ × √lead time. ROP = rata-rata harian × lead time + SS. Untuk Mie Goreng: 1,65 × 4,9 × √3 = 14, jadi ROP = 9×3+14 = 41. Buka detail produk untuk melihatnya bergambar.',
      widget: 'rop-eq',
    }
  }
  if (/stok|kritis|habis|aman/.test(q)) {
    const worst = buildRows(oh).sort((a, b) => a.d - b.d)[0]
    return {
      text: `Sekarang ada ${counts.stockout} produk habis, ${counts.critical} hampir habis, dan ${counts.low} mulai menipis. Yang paling gawat: ${SKUS[worst.i]} di ${BRANCHES[worst.b]}, sisa ${worst.v} unit (cukup ±${worst.d} hari).`,
      widget: 'top',
    }
  }
  if (/siapa|nama|tugas|kenal/.test(q)) {
    return { text: `Aku ${agent.name}, agen ${agent.role}. Tugasku ${agent.toolLabel}.` }
  }
  if (/order|approve|setuju|po\b|izin|manusia/.test(q)) {
    return {
      text: 'Aku nggak boleh memutuskan sendiri. Usulan masuk antrean Persetujuan dan diputuskan Manajer Operasional atau Staf Procurement (tolak wajib pakai alasan).',
    }
  }
  if (/snapshot|paralel|paralell|divisi/.test(q)) {
    return {
      text: 'Semua 4 divisi (Ino, Wiro, Prima, Tari) membaca snapshot_id yang sama yang dibekukan saat Manajer menekan Mulai analisis, lalu melapor paralel ke AI Manager untuk disintesis jadi Brief.',
    }
  }
  if (/makasih|thanks|terima kasih|keren|hebat/.test(q)) {
    return { text: 'Sama-sama! Aku lanjut kerja ya 😊' }
  }
  if (/halo|hai|hi\b/.test(q)) {
    return { text: `Halo juga! ${agent.name} di sini.` }
  }
  return {
    text: `Hmm, itu di luar bidang ${agent.role}-ku. Coba tanya soal stok, rumus ROP, atau apa yang lagi kukerjakan.`,
  }
}