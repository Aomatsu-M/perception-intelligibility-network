import { useCallback, useMemo, useState } from 'react'
import {
  AudioLines,
  CalendarClock,
  ClipboardCheck,
  FilePenLine,
  Headphones,
  LayoutDashboard,
  Lock,
  Mic2,
  Play,
  Shield,
  Sparkles,
  Users,
} from 'lucide-react'

/* ------------------------------------------------------------------ */
/* データ（C6）。すべて 教材データ等/04 の正本を @data alias で直参照する */
/* ------------------------------------------------------------------ */
import sessionsData from '@data/sessions.json'
import contrastsData from '@data/contrasts.json'
import stimuliData from '@data/stimuli.json'
import intentCardsData from '@data/intent_cards.json'
import cueTagsData from '@data/cue_tags.json'
import strategyTagsData from '@data/strategy_tags.json'
import studentsData from '@data/students.mock.json'
import perceptionAttemptsData from '@data/perception_attempts.mock.json'
import speakingAttemptsData from '@data/speaking_attempts.mock.json'
import listenerJudgmentsData from '@data/listener_judgments.mock.json'

import {
  appendEvent,
  loadDayOffset,
  loadEvents,
  resetEvents,
  saveDayOffset,
} from './lib/store.js'
import { PHASES, SELF_ID, lockedCount, project, viewGate } from './lib/session.js'
import { attemptsAssignedTo, listenersFor, reproduceJudgments } from './lib/assign.js'
import { todayIso } from './lib/transfer.js'
import { EmptyState, Head } from './components/ui.jsx'
import Teacher from './components/TeacherViews.jsx'
import StudentPerception from './components/StudentPerception.jsx'
import StudentSpeak from './components/StudentSpeak.jsx'
import StudentListen from './components/StudentListen.jsx'
import {
  StudentPrivacy,
  StudentRecord,
  StudentReintegrate,
  StudentResult,
} from './components/StudentViews.jsx'

/* ------------------------------------------------------------------ */

const SESSION = sessionsData[0]
const STIM_BY_ID = Object.fromEntries(stimuliData.map((s) => [s.id, s]))
const STIMULUS_IDS = SESSION.stimulus_ids
const BASE_DATE = (SESSION.paper_lock_at || '2026-09-01').slice(0, 10)

/** 同梱モックのうち本人（SELF_ID）の行は除外し、モック39人＋本人の実データ＝40人にする（C7） */
const PEER_ATTEMPTS = perceptionAttemptsData.filter((a) => a.student_id !== SELF_ID)
const PEER_SPEAKING = speakingAttemptsData.filter((a) => a.student_id !== SELF_ID)
const PEER_JUDGMENTS = listenerJudgmentsData.filter(
  (j) => j.listener_id !== SELF_ID && !j.speaking_attempt_id.startsWith('sa-040-'),
)

const TEACHER_NAV = [
  ['home', '概要', LayoutDashboard],
  ['live', '授業を進行', Play],
  ['map', '混同マップ', AudioLines],
  ['queue', '確認キュー', ClipboardCheck],
  ['privacy', '音声管理', Shield],
]

const STUDENT_NAV = [
  ['perception', '聞き分け', Headphones],
  ['speak', '発話する', Mic2],
  ['listen', '聞き手になる', Users],
  ['result', '結果を見る', Sparkles],
  ['reintegrate', '紙で再統合', FilePenLine],
  ['record', '学びの記録', CalendarClock],
  ['privacy', '音声データ', Shield],
]

export default function App() {
  const [events, setEvents] = useState(loadEvents)
  const [role, setRole] = useState('teacher')
  const [teacherView, setTeacherView] = useState('home')
  const [studentView, setStudentView] = useState('perception')
  const [toast, setToast] = useState('')
  const [dayOffset, setDayOffset] = useState(loadDayOffset)

  const state = useMemo(() => project(events, SESSION), [events])
  const today = todayIso(dayOffset)

  const say = useCallback((text) => {
    setToast(text)
    window.setTimeout(() => setToast(''), 2600)
  }, [])

  const append = useCallback((type, payload) => {
    setEvents(appendEvent(type, payload))
  }, [])

  /* ---------------------------------------------------------------- */
  /* 本人の実データをモック39人分と同じ形に揃えて集計母集団にする       */
  /* ---------------------------------------------------------------- */

  const selfAttempts = useMemo(
    () =>
      STIMULUS_IDS.map((id) => {
        const revs = state.perceptionRevisions[id] || []
        const latest = revs.length ? revs[revs.length - 1] : state.perception[id]
        return latest ? { ...latest, id: `pa-self-${id}`, student_id: SELF_ID } : null
      }).filter(Boolean),
    [state.perception, state.perceptionRevisions],
  )

  const selfSpeaking = useMemo(
    () =>
      [1, 2]
        .filter((n) => state.speaking[n])
        .map((n) => ({ ...state.speaking[n], id: `sa-self-${n}`, student_id: SELF_ID })),
    [state.speaking],
  )

  /** 本人の発話に対する聞き手3名の回答（単独端末では決定論的に再現する。AI採点ではない） */
  const selfSpeakingJudgments = useMemo(
    () =>
      selfSpeaking.flatMap((sa) => {
        const card = intentCardsData.find((c) => c.id === sa.intent_card_id)
        return reproduceJudgments({
          listenerIds: listenersFor(studentsData, SELF_ID, sa.attempt_no),
          attemptKey: `${SELF_ID}-${sa.attempt_no}`,
          targetKey: sa.target_key,
          distractorKey: (card && card.distractor_keys[0]) || sa.target_key,
          attemptNo: sa.attempt_no,
        }).map((j, i) => ({ ...j, id: `lj-self-${sa.attempt_no}-${i}`, speaking_attempt_id: sa.id }))
      }),
    [selfSpeaking],
  )

  /** 本人が聞き手として提出した回答 */
  const selfListenerJudgments = useMemo(
    () =>
      Object.values(state.judged).map((j) => ({
        ...j,
        id: `lj-self-in-${j.speaking_attempt_id}`,
        listener_id: SELF_ID,
      })),
    [state.judged],
  )

  const allAttempts = useMemo(() => PEER_ATTEMPTS.concat(selfAttempts), [selfAttempts])
  const allSpeaking = useMemo(() => PEER_SPEAKING.concat(selfSpeaking), [selfSpeaking])
  const attemptById = useMemo(
    () => Object.fromEntries(allSpeaking.map((s) => [s.id, s])),
    [allSpeaking],
  )
  const allJudgments = useMemo(
    () => PEER_JUDGMENTS.concat(selfSpeakingJudgments, selfListenerJudgments),
    [selfSpeakingJudgments, selfListenerJudgments],
  )

  /* ---------------------------------------------------------------- */
  /* 本人が取り組む対立。初答で最も外した対立を選ぶ（無ければ第1対立）   */
  /* ---------------------------------------------------------------- */
  const focusContrastId = useMemo(() => {
    const miss = new Map()
    for (const a of selfAttempts) {
      const s = STIM_BY_ID[a.stimulus_id]
      if (!s || a.selected_key === s.correct_key) continue
      miss.set(s.contrast_id, (miss.get(s.contrast_id) || 0) + 1)
    }
    const top = [...miss.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]
    return top ? top[0] : SESSION.contrast_ids[0]
  }, [selfAttempts])

  /* ---------------------------------------------------------------- */
  /* 聞き手としての割当（FR-04-006 / FR-04-011）                        */
  /* ---------------------------------------------------------------- */
  const assignments = useMemo(() => {
    const out = []
    for (const attemptNo of [1, 2]) {
      const speakers = attemptsAssignedTo(studentsData, SELF_ID, attemptNo)
      speakers.forEach((speakerId, i) => {
        const sa = PEER_SPEAKING.find(
          (s) => s.student_id === speakerId && s.attempt_no === attemptNo,
        )
        if (!sa) return
        out.push({
          speaking_attempt_id: sa.id,
          intent_card_id: sa.intent_card_id,
          contrast_id: sa.contrast_id,
          audio_uri: sa.audio_uri,
          attempt_no: attemptNo,
          /** 話者は匿名。誰の発話かは聞き手に出さない（§9-5） */
          display_code: `発話 ${attemptNo === 1 ? 'A' : 'B'}-${String(i + 1).padStart(2, '0')}`,
        })
      })
    }
    return out
  }, [])

  const listenersByAttempt = useMemo(
    () => ({
      1: listenersFor(studentsData, SELF_ID, 1),
      2: listenersFor(studentsData, SELF_ID, 2),
    }),
    [],
  )

  /* ---------------------------------------------------------------- */

  const view = role === 'teacher' ? teacherView : studentView
  const setView = role === 'teacher' ? setTeacherView : setStudentView
  const nav = role === 'teacher' ? TEACHER_NAV : STUDENT_NAV

  const gateOf = (id) =>
    viewGate(id, {
      role,
      phase: state.phase,
      state,
      stimulusIds: STIMULUS_IDS,
      assignedCount: assignments.length,
    })
  const currentGate = gateOf(view)

  const goto = (id) => {
    const gate = gateOf(id)
    if (!gate.allowed) {
      say(gate.reason)
      return
    }
    setView(id)
  }

  const switchRole = (next) => {
    setRole(next)
    if (next === 'teacher') setTeacherView('home')
    else setStudentView('perception')
  }

  const teacherProps = {
    view: teacherView,
    session: SESSION,
    students: studentsData,
    contrasts: contrastsData,
    state,
    stimById: STIM_BY_ID,
    allAttempts,
    allJudgments,
    attemptById,
    attemptsData: PEER_ATTEMPTS,
    speakingData: allSpeaking,
    today,
    append,
    say,
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="logo" aria-hidden="true">
            <AudioLines size={19} />
          </div>
          <span>Perception → Intelligibility</span>
        </div>
        <div className="top-actions">
          <span className="pill phase-pill">
            現在のフェーズ: {PHASES.find((p) => p.id === state.phase)?.label || state.phase}
          </span>
          <div className="role" role="group" aria-label="役割の切り替え">
            <button
              type="button"
              className={role === 'teacher' ? 'active' : ''}
              aria-pressed={role === 'teacher'}
              onClick={() => switchRole('teacher')}
            >
              教員
            </button>
            <button
              type="button"
              className={role === 'student' ? 'active' : ''}
              aria-pressed={role === 'student'}
              onClick={() => switchRole('student')}
            >
              生徒
            </button>
          </div>
        </div>
      </header>

      <div className="shell">
        <aside>
          <p className="nav-label" id="nav-label">
            Sound network
          </p>
          <nav className="nav" aria-labelledby="nav-label">
            {nav.map(([id, label, Icon]) => {
              const gate = gateOf(id)
              return (
                <button
                  key={id}
                  type="button"
                  className={view === id ? 'active' : ''}
                  aria-current={view === id ? 'page' : undefined}
                  disabled={!gate.allowed}
                  title={gate.allowed ? undefined : gate.reason}
                  onClick={() => goto(id)}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{label}</span>
                  {!gate.allowed && <Lock size={13} aria-hidden="true" className="nav-lock" />}
                </button>
              )
            })}
          </nav>

          {/* C3: 開けない理由を文言で示す */}
          {nav.some(([id]) => !gateOf(id).allowed) && (
            <ul className="gate-notes">
              {nav
                .filter(([id]) => !gateOf(id).allowed)
                .map(([id, label]) => (
                  <li key={id}>
                    <b>{label}</b>
                    {gateOf(id).reason}
                  </li>
                ))}
            </ul>
          )}

          <div className="side-note">
            <strong>点数ではなく、届いた意味。</strong>
            <p>
              複数の人が何と理解したかを主要な結果にします。発音の採点は行いません。
              初答は {lockedCount(state, STIMULUS_IDS)} / {STIMULUS_IDS.length} 件が確定済みです。
            </p>
          </div>
        </aside>

        <main>
          {!currentGate.allowed ? (
            <>
              <Head eyebrow="LOCKED" title="まだ開けません。" text={currentGate.reason} />
              <EmptyState>{currentGate.reason}</EmptyState>
            </>
          ) : role === 'teacher' ? (
            <Teacher {...teacherProps} />
          ) : (
            <Student
              view={studentView}
              setView={setStudentView}
              state={state}
              assignments={assignments}
              listenersByAttempt={listenersByAttempt}
              focusContrastId={focusContrastId}
              today={today}
              dayOffset={dayOffset}
              setDayOffset={(d) => setDayOffset(saveDayOffset(d))}
              resetAll={() => {
                setEvents(resetEvents())
                say('この端末の記録を消去しました')
              }}
              append={append}
              say={say}
            />
          )}
        </main>
      </div>

      {/* C10: 900px 以下でもナビを失わない */}
      <nav className="bottom-tabs" aria-label="画面切り替え（モバイル）">
        {nav.map(([id, label, Icon]) => {
          const gate = gateOf(id)
          return (
            <button
              key={id}
              type="button"
              className={view === id ? 'active' : ''}
              aria-current={view === id ? 'page' : undefined}
              disabled={!gate.allowed}
              title={gate.allowed ? undefined : gate.reason}
              onClick={() => goto(id)}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
            </button>
          )
        })}
      </nav>

      <div className="toast-region" role="status" aria-live="polite">
        {toast && <div className="toast">{toast}</div>}
      </div>
    </div>
  )
}

/* ================================================================== */
/* 生徒画面の振り分け                                                  */
/* ================================================================== */

function Student({
  view,
  setView,
  state,
  assignments,
  listenersByAttempt,
  focusContrastId,
  today,
  dayOffset,
  setDayOffset,
  resetAll,
  append,
  say,
}) {
  if (view === 'speak')
    return (
      <StudentSpeak
        session={SESSION}
        state={state}
        intentCards={intentCardsData}
        contrasts={contrastsData}
        strategyTags={strategyTagsData}
        focusContrastId={focusContrastId}
        append={append}
        say={say}
      />
    )

  if (view === 'listen')
    return (
      <StudentListen
        assignments={assignments}
        intentCards={intentCardsData}
        state={state}
        append={append}
        say={say}
      />
    )

  if (view === 'result')
    return (
      <StudentResult
        state={state}
        listenersByAttempt={listenersByAttempt}
        intentCards={intentCardsData}
        strategyTags={strategyTagsData}
        setView={setView}
      />
    )

  if (view === 'reintegrate')
    return (
      <StudentReintegrate
        state={state}
        cueTags={cueTagsData}
        strategyTags={strategyTagsData}
        contrasts={contrastsData}
        focusContrastId={focusContrastId}
        append={append}
        say={say}
      />
    )

  if (view === 'record')
    return (
      <StudentRecord
        state={state}
        stimuli={stimuliData}
        baseDate={BASE_DATE}
        today={today}
        focusContrastId={focusContrastId}
        dayOffset={dayOffset}
        setDayOffset={setDayOffset}
        resetAll={resetAll}
        append={append}
        say={say}
      />
    )

  if (view === 'privacy')
    return <StudentPrivacy state={state} session={SESSION} today={today} />

  return (
    <StudentPerception
      session={SESSION}
      state={state}
      stimById={STIM_BY_ID}
      stimulusIds={STIMULUS_IDS}
      cueTags={cueTagsData}
      phase={state.phase}
      append={append}
      say={say}
    />
  )
}
