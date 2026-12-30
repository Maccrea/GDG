import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useSearchParams } from 'react-router'
import { chatWithAgent, type AgentId } from '../../services/jagarak/agent.service'
import { AgentCharacter } from './components/AgentCharacter'
import { AnalysisCard } from './components/AnalysisCard'
import { OfficeDecor, WallClock, WallPoster } from './components/OfficeDecor'
import {
  AGENTS,
  DEFAULT_OH,
  QUICK_QUESTIONS,
  STAGE_NAMES,
  buildInitialChats,
  getActivityText,
  isAgentWorking,
  makeId,
  type ChatMessage,
  type OfficeTab,
  type RunMode,
  type WidgetType,
} from './office-data'
import './office.css'
import './office-decor.css'

const TABS: readonly [OfficeTab, string][] = [
  ['ana', 'Analisis'],
  ['chat', 'Obrolan'],
  ['tk', 'Tugas'],
]

const AGENT_ID_MAP: readonly AgentId[] = ['ino', 'wiro', 'prima', 'tari']

const INTENT_WIDGET_MAP: Partial<Record<string, WidgetType>> = {
  stok_kritis: 'top',
  gudang: 'cap',
  supplier: 'sup',
  alasan: 'rop-eq',
}

export function OfficePage({
  onNotify,
  onAgentStatusChange,
  onStartTeamWork,
}: {
  onNotify?: (message: string) => void
  onAgentStatusChange?: (statuses: Record<string, string>) => void
  onStartTeamWork?: () => void
}) {
  const [searchParams, setSearchParams] = useSearchParams()

  const rawAgent = searchParams.get('agent')
  const matchedIdx =
    rawAgent !== null
      ? AGENTS.findIndex(
          (a) =>
            String(a.id) === rawAgent ||
            a.name.toLowerCase() === rawAgent.toLowerCase(),
        )
      : -1
  const selectedAgent = matchedIdx >= 0 ? matchedIdx : 1

  const rawTab = searchParams.get('tab')
  const activeTab: OfficeTab =
    rawTab === 'ana' || rawTab === 'chat' || rawTab === 'tk' ? rawTab : 'chat'

  const updateSelection = (agentIdx: number, tab: OfficeTab = activeTab) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('agent', String(AGENTS[agentIdx].id))
        next.set('tab', tab)
        return next
      },
      { replace: true },
    )
  }

  const [oh] = useState<number[][]>(DEFAULT_OH)
  const [stage, setStage] = useState<number>(4)
  const [runMode, setRunMode] = useState<RunMode>(2)
  const [busyAgent, setBusyAgent] = useState<number>(-1)
  const [talkingAgent, setTalkingAgent] = useState<number>(-1)
  const [tick, setTick] = useState<number>(0)
  const [chats, setChats] = useState<ChatMessage[][]>(buildInitialChats)
  const [draft, setDraft] = useState('')

  const scrollRef = useRef<HTMLDivElement>(null)
  const timersRef = useRef<number[]>([])

  const schedule = (fn: () => void, ms: number) => {
    timersRef.current.push(window.setTimeout(fn, ms))
  }

  useEffect(() => {
    const timers = timersRef.current
    return () => timers.forEach((id) => window.clearTimeout(id))
  }, [])

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 4000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    if (!onAgentStatusChange) return
    const next: Record<string, string> = {}
    AGENTS.forEach((a, i) => {
      next[a.name] = isAgentWorking(i, busyAgent, runMode, stage)
        ? 'Sedang bekerja'
        : stage === 4 && i === 2 && runMode > 0
          ? 'Menunggu'
          : 'Standby'
    })
    onAgentStatusChange(next)
  }, [busyAgent, runMode, stage, onAgentStatusChange])

  const currentChat = chats[selectedAgent]
  useEffect(() => {
    if (activeTab === 'chat' && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [activeTab, selectedAgent, currentChat, talkingAgent])

  const active = AGENTS[selectedAgent]
  const progress = stage < 0 ? 0 : Math.min(100, (stage + 1) * 20)
  const statusLabel =
    talkingAgent === selectedAgent
      ? 'sedang mengetik…'
      : isAgentWorking(selectedAgent, busyAgent, runMode, stage)
        ? 'sedang bekerja'
        : 'online'

  const appendMessage = (agentIdx: number, message: ChatMessage) => {
    setChats((prev) =>
      prev.map((msgs, idx) => (idx === agentIdx ? [...msgs, message] : msgs)),
    )
  }

  const sendMessage = async (preset?: string) => {
    const text = (preset ?? draft).trim()
    if (!text || talkingAgent === selectedAgent) return
    if (!preset) setDraft('')

    const targetIdx = selectedAgent
    const agentId = AGENT_ID_MAP[targetIdx] ?? 'wiro'
    updateSelection(targetIdx, 'chat')
    setTalkingAgent(targetIdx)
    appendMessage(targetIdx, { id: makeId('u'), sender: 'user', text })

    try {
      const res = await chatWithAgent({ agent_id: agentId, message: text })
      const replyText =
        typeof res.text === 'string' && res.text.trim()
          ? res.text
          : 'Maaf, aku belum punya jawaban untuk itu.'
      const widget =
        typeof res.intent === 'string' ? INTENT_WIDGET_MAP[res.intent] : undefined
      appendMessage(targetIdx, {
        id: makeId('a'),
        sender: 'agent',
        text: replyText,
        widget,
      })
    } catch {
      appendMessage(targetIdx, {
        id: makeId('a'),
        sender: 'agent',
        text: 'Gagal terhubung ke layanan AI. Pastikan kamu sudah login dan VITE_AI_BASE_URL sudah diatur.',
      })
    } finally {
      setTalkingAgent(-1)
    }
  }

  const runTask = (taskIdx: number) => {
    const targetIdx = selectedAgent
    const task = AGENTS[targetIdx].tasks[taskIdx]
    setBusyAgent(targetIdx)
    updateSelection(targetIdx, 'chat')
    appendMessage(targetIdx, { id: makeId('t'), sender: 'user', text: task.label })

    schedule(() => {
      setBusyAgent(-1)
      appendMessage(targetIdx, {
        id: makeId('tr'),
        sender: 'agent',
        text: 'Selesai! Ini hasilnya:',
        widget: task.widget,
      })
      onNotify?.(`Agen ${AGENTS[targetIdx].name} selesai menjalankan: ${task.label}`)
    }, 1500)
  }

  const startTeamWork = () => {
    if (runMode === 1) {
      onNotify?.('Tim AI masih bekerja.')
      return
    }
    onStartTeamWork?.()
    onNotify?.('Manajer memulai analisis: snapshot stok dibekukan, 4 divisi bekerja paralel pada snapshot yang sama')
    setRunMode(1)
    setStage(0)

    schedule(() => setStage(1), 1100)
    schedule(() => setStage(2), 2300)
    schedule(() => {
      setStage(3)
      onNotify?.('AI Manager menyintesis laporan, mendeteksi konflik, dan menyusun Brief')
    }, 3400)
    schedule(() => {
      setStage(4)
      setRunMode(2)
      onNotify?.('Usulan masuk antrean persetujuan (Manajer Operasional / Staf Procurement)')
    }, 4400)
  }

  return (
    <section className="office-page">
      <div className="office-grid">
        <div className="office-room" data-tour="office-room">
          <div className="office-wall">
            <div className="office-window" />
            <WallPoster />
            <div className="office-board">
              <div className="office-board-head">
                <b>Alur kerja</b>
                <small>
                  {stage < 0 ? 'Belum dimulai' : stage === 5 ? 'Selesai' : STAGE_NAMES[stage]}
                  {runMode === 1 ? ' · 4 divisi paralel' : ''}
                </small>
              </div>
              <i>
                <u style={{ width: `${progress}%` }} />
              </i>
            </div>
            <WallClock />
            <div className="office-window" />
          </div>

          <div className="office-floor">
            <OfficeDecor />
            {AGENTS.map((agent, i) => {
              const working = isAgentWorking(i, busyAgent, runMode, stage) && stage !== 4
              const waiting = stage === 4 && i === 2 && runMode > 0
              const talking = talkingAgent === i
              const selected = selectedAgent === i
              const activity = getActivityText(i, stage, tick)

              return (
                <div
                  key={agent.id}
                  role="button"
                  tabIndex={0}
                  style={{ '--agent': agent.color } as CSSProperties}
                  className={`office-desk${working ? ' work' : ''}${waiting ? ' wait' : ''}${
                    talking ? ' talk' : ''
                  }${selected ? ' sel' : ''}`}
                  onClick={() => updateSelection(i)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      updateSelection(i)
                    }
                  }}
                  aria-label={`Pilih agen ${agent.name} (${agent.role})`}
                >
                  <div className="office-bubble" title={activity}>
                    <span>{activity}</span>
                  </div>
                  <div className="office-who">
                    <AgentCharacter index={i} color={agent.color} />
                  </div>
                  <div className="office-table">
                    <div className="office-monitor">
                      <i />
                      <i />
                      <i />
                    </div>
                    <div className="office-kb" />
                    <span className="office-mug" />
                    <span className="office-lamp" />
                    <span className="office-papers" />
                    <span className="office-pot" />
                  </div>
                  <div className="office-tag">
                    {agent.name}
                    <small>{agent.role}</small>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="office-room-footer">
            <p className="office-hint">
              Klik karakter untuk mengobrol atau memantau tugas sesuai tahapnya.
            </p>
            <button
              type="button"
              className="office-btn"
              disabled={runMode === 1}
              onClick={startTeamWork}
            >
              {runMode === 1 ? 'Tim sedang bekerja…' : 'Suruh tim bekerja'}
            </button>
          </div>
        </div>

        <div className="office-chat-card" data-tour="office-chat">
          <div className="office-chat-header">
            <AgentCharacter index={selectedAgent} color={active.color} variant="header" />
            <div>
              <b>{active.name}</b>
              <div className="office-sub">
                Agen {active.role} · {statusLabel}
              </div>
            </div>
          </div>

          <div className="office-tabs" role="tablist" aria-label="Panel agen">
            {TABS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                className={`office-tab${activeTab === key ? ' on' : ''}`}
                onClick={() => updateSelection(selectedAgent, key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="office-chat-body" ref={scrollRef}>
            {activeTab === 'ana' && (
              <>
                <div className="office-card-inner">
                  <b>Sedang mengerjakan</b>
                  <div className="office-sub">{getActivityText(selectedAgent, stage, tick)}</div>
                  <small>Tool: {active.tools.split(',')[0]}</small>
                </div>
                {active.analysisWidgets.map((w) => (
                  <AnalysisCard key={w} type={w} oh={oh} />
                ))}
              </>
            )}

            {activeTab === 'tk' && (
              <>
                <div className="office-sub">
                  Beri {active.name} tugas. Hasilnya muncul sebagai kartu di tab Obrolan.
                </div>
                {active.tasks.map((task, idx) => (
                  <button
                    key={task.label}
                    type="button"
                    className="office-task-btn"
                    onClick={() => runTask(idx)}
                  >
                    <b>{task.label}</b>
                    <small>{active.role}</small>
                  </button>
                ))}
              </>
            )}

            {activeTab === 'chat' && (
              <>
                {currentChat.map((m) => (
                  <div key={m.id} className={`office-msg${m.sender === 'user' ? ' user' : ''}`}>
                    {m.text}
                    {m.widget && <AnalysisCard type={m.widget} oh={oh} />}
                  </div>
                ))}
                {talkingAgent === selectedAgent && (
                  <div className="office-msg">
                    <span className="office-typing">
                      <span />
                      <span />
                      <span />
                    </span>
                  </div>
                )}
              </>
            )}
          </div>

          {activeTab === 'chat' && (
            <>
              <div className="office-quick-list" aria-label="Pertanyaan cepat">
                {QUICK_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="office-quick"
                    onClick={() => void sendMessage(q)}
                  >
                    {q}
                  </button>
                ))}
              </div>
              <div className="office-chat-input">
                <input
                  value={draft}
                  placeholder="Tulis pesan…"
                  aria-label="Pesan"
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void sendMessage()
                  }}
                />
                <button
                  type="button"
                  className="office-btn"
                  disabled={talkingAgent === selectedAgent}
                  onClick={() => void sendMessage()}
                >
                  Kirim
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  )
}