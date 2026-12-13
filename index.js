/**
 * dsh-session-plugin-picker — 让每个会话自己决定能看见哪些工具（v5）。
 *
 * 解析顺序：显式会话记录 > 父会话继承（子代理） > pending（一次性） > 新会话默认 > 无。
 * 能力包 = 显式配置 + 自动归组（mcp__<server>__x / <prefix>_x）；always 的工具关不掉。
 *
 * v5（DSH >= 0.3.0-rc.1）：会话级屏蔽改用 agent.ctx.tools.restrict({ deny })；
 * 旧的 tools.resolve() 包装与 ctx.tools.schemas() 在 v0.2.3-alpha.2 已整组移除。
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const name = 'session-plugin-picker'
export const inject = ['tools']
export const optionalInject = ['agents', 'webServer']

const ROUTE = '/session-plugins/api'
const EMPTY = new Set()
const STATE_VERSION = 4
const MAX_SESSIONS = 500
const SCHEMA_CACHE_MS = 2000
const MAX_INHERIT_DEPTH = 8
const NO_STORE = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }

/** 关不掉的核心入口（含主 AI 给子代理派工具的入口）。 */
const ALWAYS_TOOLS = ['run_code', 'meta_search', 'meta_invoke', 'subagent_tools']
/** 预设白名单不会顺手砍掉的常用工具：否则「生图会话」连图都存不下来。 */
const ESSENTIAL_TOOLS = ['ask_user_question', 'todo_write', 'read', 'write', 'edit', 'ops_bash', 'ops_inspect_local_file']

/** 自动归组时的中文别名；没命中的前缀直接用前缀本身。 */
const AUTO_LABELS = {
  ops: { name: '运维与文件', emoji: '🛠' },
  office: { name: '文档办公', emoji: '📄' },
  acp: { name: '上下文与记忆', emoji: '🧩' },
  chaoxing: { name: '学习通', emoji: '📚' },
  github: { name: 'GitHub', emoji: '🐙' },
  desktop: { name: '桌面操控', emoji: '🖱' },
  image: { name: '生图', emoji: '🎨' },
  video: { name: '视频理解', emoji: '🎬' },
  web: { name: '联网检索', emoji: '🔎' },
  search: { name: '联网检索', emoji: '🔎' },
  agent: { name: '多智能体', emoji: '👥' },
  agents: { name: '多智能体', emoji: '👥' },
  team: { name: '多智能体', emoji: '👥' },
  schedule: { name: '定时任务', emoji: '⏰' },
}

/** 能力包默认定义；config.packages 可整体覆盖（core 始终由插件自己补在最前）。 */
const DEFAULT_PACKAGES = [
  { id: 'image', name: '生图', emoji: '🎨', desc: '生成、批量生成、编辑图片，拆图层与取灵感', match: ['generate_image', 'generate_images', 'edit_image', 'decompose_image_layers', 'find_inspiration', 'canvas_state', 'view_canvas'] },
  { id: 'video', name: '视频理解', emoji: '🎬', desc: '抽帧看画面、找台词、读弹幕、视频索引', match: ['video_*'] },
  { id: 'search', name: '联网检索', emoji: '🔎', desc: '网页搜索、多引擎合并、抓正文、天气', match: ['web_search', 'advanced_search', 'multi_search', 'research', 'cache_search', 'platform_search', 'video_search', 'domain_search', 'free_search_test', 'weather', 'web_fetch'] },
  { id: 'github', name: 'GitHub', emoji: '🐙', desc: '搜仓库/代码/issue，读仓库与配额', match: ['github_*'] },
  { id: 'files', name: '文件与代码', emoji: '🗂', desc: '读写文件、grep/glob、跑 shell、切换工作目录', match: ['read', 'write', 'edit', 'fl_bash', 'ops_bash', 'ops_glob', 'ops_grep', 'ops_inspect_local_file', 'ops_load_sdk', 'ops_status', 'ops_stat', 'working_directory', 'load_workspace_dependencies'] },
  { id: 'office', name: '文档办公', emoji: '📄', desc: 'Office 文档/PDF 的读写与转换（没装相关插件时为空）', match: ['office_*'] },
  { id: 'desktop', name: '桌面操控', emoji: '🖱', desc: '截屏、点击、键盘、窗口控制（Windows）', match: ['desktop_control', 'desktop_sequence', 'screen_view', 'windows_*'] },
  { id: 'chaoxing', name: '学习通', emoji: '📚', desc: '课程扫描、刷视频/文档、章节测验与作业', match: ['chaoxing_*'] },
  { id: 'context', name: '上下文与记忆', emoji: '🧩', desc: '压缩/恢复上下文、缓存检索、丢弃或找回结果', match: ['acp_*', 'compress', 'decompress', 'search_context', 'forget', 'necromancy'] },
  { id: 'agents', name: '多智能体', emoji: '👥', desc: '派生子代理、消息、团队任务', match: ['subagent', 'subagent_fork', 'list_agents', 'send_message', 'interrupt_agent', 'subagent_tools', 'team_task_*', 'wait_agent', 'ask_user_question'] },
]

const CORE_PACKAGE = { id: 'core', name: '核心对话', emoji: '🧠', desc: '运行代码、按需检索/调用其他能力的入口；始终可见，关不掉', match: ALWAYS_TOOLS.slice(), always: true }

/** 一键预设：keep = 要保留的包 id；null = 全开。 */
const PRESETS = [
  { id: 'image', name: '生图会话', keep: ['core', 'image'], hint: '核心 + 生图（含落盘工具）' },
  { id: 'chat', name: '纯聊天', keep: ['core'], hint: '只留核心对话' },
  { id: 'web', name: '查资料', keep: ['core', 'search'], hint: '核心 + 联网检索' },
  { id: 'all', name: '全开', keep: null, hint: '不做任何隐藏' },
]

function dshHome() {
  const raw = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  return raw.length > 0 ? raw : join(homedir(), '.dsh')
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE })
}

function groupOf(toolName) {
  if (typeof toolName !== 'string') return 'other'
  if (toolName.startsWith('mcp__')) {
    const rest = toolName.slice(5)
    const cut = rest.indexOf('__')
    return cut > 0 ? rest.slice(0, cut) : rest
  }
  return 'dsh'
}

/** 工具名 -> 自动归组的 id / 名字 / emoji。 */
function autoGroupOf(toolName) {
  if (typeof toolName !== 'string' || toolName.length === 0) return null
  if (toolName.startsWith('mcp__')) {
    const rest = toolName.slice(5)
    const cut = rest.indexOf('__')
    const server = cut > 0 ? rest.slice(0, cut) : rest
    if (server.length === 0) return null
    return { id: 'mcp:' + server, name: 'MCP · ' + server, emoji: '🔌' }
  }
  const cut = toolName.indexOf('_')
  if (cut <= 0) return null
  const prefix = toolName.slice(0, cut)
  const label = AUTO_LABELS[prefix]
  return { id: 'auto:' + prefix, name: label ? label.name : prefix, emoji: label ? label.emoji : '📦' }
}

/** 能力包匹配：精确名，或以 * 结尾的前缀。 */
function matchesPattern(toolName, pattern) {
  if (typeof toolName !== 'string' || typeof pattern !== 'string' || pattern.length === 0) return false
  return pattern.endsWith('*') ? toolName.startsWith(pattern.slice(0, -1)) : toolName === pattern
}

function normalizePackages(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return DEFAULT_PACKAGES
  const specs = []
  for (const entry of raw) {
    if (entry === null || typeof entry !== 'object') continue
    const id = typeof entry.id === 'string' && entry.id.trim().length > 0 ? entry.id.trim() : ''
    if (id.length === 0 || id === 'core') continue
    specs.push({
      id,
      name: typeof entry.name === 'string' && entry.name.length > 0 ? entry.name : id,
      emoji: typeof entry.emoji === 'string' ? entry.emoji : '📦',
      desc: typeof entry.desc === 'string' ? entry.desc : '',
      match: Array.isArray(entry.match) ? entry.match.filter((value) => typeof value === 'string') : [],
      always: entry.always === true,
    })
  }
  return specs.length > 0 ? specs : DEFAULT_PACKAGES
}

/** 粗略 token 估算：工具说明 + 参数描述的字符数 / 4。 */
function estimateTokens(schema) {
  if (schema === null || typeof schema !== 'object') return 0
  let text = ''
  try { text = JSON.stringify({ d: schema.description ?? '', p: schema.parameters ?? null }) } catch { text = '' }
  return Math.ceil(text.length / 4)
}

/** ToolDefinition（0.3 起 ctx.tools.getAll() 返回）→ 面板用的精简 schema 视图。 */
function schemasFrom(definition) {
  if (definition === null || typeof definition !== 'object') return null
  const name = typeof definition.name === 'string' ? definition.name : ''
  if (name.length === 0) return null
  const parameters = definition.parameters !== null && typeof definition.parameters === 'object' ? definition.parameters : {}
  return {
    name,
    description: typeof definition.description === 'string' ? definition.description : '',
    parameters,
  }
}

function sessionIdOf(context) {
  if (context === undefined || context === null) return ''
  const agent = context.agent
  if (agent && agent.session && typeof agent.session.id === 'string' && agent.session.id.length > 0) return agent.session.id
  if (typeof context.sessionId === 'string' && context.sessionId.length > 0) return context.sessionId
  if (context.session && typeof context.session.id === 'string') return context.session.id
  return ''
}
export function apply(ctx, config) {
  const cfg = config && typeof config === 'object' ? config : {}
  const reserved = new Set(['meta_search', 'meta_invoke'])
  if (Array.isArray(cfg.reserved)) for (const entry of cfg.reserved) if (typeof entry === 'string') reserved.add(entry)

  const packageSpecs = [CORE_PACKAGE].concat(normalizePackages(cfg.packages))
  const subagentPolicy = cfg.subagentPolicy === 'all' ? 'all' : 'inherit'
  const pendingTtlRaw = Number(cfg.pendingTtlMs)
  const pendingTtlMs = Number.isFinite(pendingTtlRaw) && pendingTtlRaw > 0 ? pendingTtlRaw : 30 * 60 * 1000

  const stateFile = typeof cfg.stateFile === 'string' && cfg.stateFile.trim().length > 0
    ? cfg.stateFile.trim()
    : join(dshHome(), 'session-plugin-picker', 'state.json')

  const emptyPending = () => ({ hiddenTools: [], atMs: 0, expiresAtMs: 0, note: '' })
  const emptyState = () => ({
    version: STATE_VERSION,
    defaults: { hiddenTools: [], updatedAtMs: 0, updatedAt: '' },
    sessions: {},
    pending: emptyPending(),
  })
  const pendingConsumed = new Set()
  let state = emptyState()
  let loaded = false
  let loading = null
  let writing = Promise.resolve()
  /** agent -> { names, key, dispose }：每个 agent 当前生效的 restrict 句柄。 */
  const restrictions = new Map()
  let schemaCacheAt = 0
  let schemaCacheAll = null
  const schemaCacheBySession = new Map()
  let subagentToolInstalled = false

  const logger = () => {
    try {
      const found = typeof ctx.get === 'function' ? ctx.get('logger') : undefined
      return found ?? ctx.logger ?? null
    } catch {
      return null
    }
  }

  const log = (level, message, error) => {
    const target = logger()
    if (target === null || typeof target[level] !== 'function') return
    const suffix = error === undefined || error === null ? '' : ' :: ' + String(error && error.message ? error.message : error)
    try { target[level]('[session-plugin-picker] ' + message + suffix) } catch {}
  }

  const canonicalId = (sessionId) => {
    const raw = typeof sessionId === 'string' ? sessionId.trim() : ''
    if (raw.length === 0) return ''
    return raw.startsWith('session-') ? raw.slice(8) : raw
  }

  const ensureLoaded = async () => {
    if (loaded) return
    if (loading !== null) return loading
    loading = (async () => {
      try {
        const raw = await readFile(stateFile, 'utf8')
        const parsed = JSON.parse(raw)
        const rawSessions = parsed && typeof parsed.sessions === 'object' && parsed.sessions !== null ? parsed.sessions : {}
        const sessions = {}
        for (const [key, value] of Object.entries(rawSessions)) {
          const normalized = canonicalId(key)
          if (normalized.length === 0) continue
          const existing = sessions[normalized]
          const record = value && typeof value === 'object' ? value : {}
          const previous = existing && typeof existing === 'object' && Array.isArray(existing.hiddenTools) ? existing.hiddenTools : []
          const merged = Array.from(new Set([...(Array.isArray(record.hiddenTools) ? record.hiddenTools : []), ...previous]))
          sessions[normalized] = { ...record, hiddenTools: merged }
        }
        const rawDefaults = parsed && typeof parsed.defaults === 'object' && parsed.defaults !== null ? parsed.defaults : {}
        const defaultTools = Array.isArray(rawDefaults.hiddenTools)
          ? Array.from(new Set(rawDefaults.hiddenTools.filter((entry) => typeof entry === 'string' && entry.length > 0)))
          : []
        const seenMs = Number(rawDefaults.updatedAtMs)
        const updatedAtMs = Number.isFinite(seenMs) && seenMs > 0 ? seenMs : 0
        const rawPending = parsed && typeof parsed.pending === 'object' && parsed.pending !== null ? parsed.pending : {}
        const pendingTools = Array.isArray(rawPending.hiddenTools)
          ? Array.from(new Set(rawPending.hiddenTools.filter((entry) => typeof entry === 'string' && entry.length > 0)))
          : []
        const atMs = Number(rawPending.atMs)
        const expiresAtMs = Number(rawPending.expiresAtMs)
        const pendingAlive = pendingTools.length > 0 && Number.isFinite(atMs) && atMs > 0 && (!(expiresAtMs > 0) || Date.now() <= expiresAtMs)
        state = {
          version: STATE_VERSION,
          defaults: {
            hiddenTools: defaultTools,
            updatedAtMs,
            updatedAt: typeof rawDefaults.updatedAt === 'string' ? rawDefaults.updatedAt : '',
          },
          sessions,
          pending: pendingAlive
            ? {
                hiddenTools: pendingTools,
                atMs,
                expiresAtMs: Number.isFinite(expiresAtMs) ? expiresAtMs : 0,
                note: typeof rawPending.note === 'string' ? rawPending.note : '',
              }
            : emptyPending(),
        }
      } catch (error) {
        if (!error || error.code !== 'ENOENT') log('warn', 'state read failed; starting empty', error)
        state = emptyState()
      }
      loaded = true
    })()
    try { await loading } finally { loading = null }
  }

  /** 原子写：先写 .tmp 再 rename；写操作串行，避免并发写坏文件。 */
  const persist = () => {
    const snapshot = JSON.stringify(state, null, 2) + '\n'
    writing = writing.then(async () => {
      try {
        await mkdir(dirname(stateFile), { recursive: true })
        const tmp = stateFile + '.tmp'
        await writeFile(tmp, snapshot, 'utf8')
        await rename(tmp, stateFile)
      } catch (error) {
        log('warn', 'state write failed', error)
      }
    })
    return writing
  }

  /** sessions 超过上限时按 updatedAt 淘汰最旧的。 */
  const pruneSessions = (sessions) => {
    const keys = Object.keys(sessions)
    if (keys.length <= MAX_SESSIONS) return sessions
    const ordered = keys.slice().sort((a, b) => {
      const left = Date.parse(String((sessions[a] || {}).updatedAt || '')) || 0
      const right = Date.parse(String((sessions[b] || {}).updatedAt || '')) || 0
      return left - right
    })
    const drop = new Set(ordered.slice(0, keys.length - MAX_SESSIONS))
    const next = {}
    for (const key of keys) if (!drop.has(key)) next[key] = sessions[key]
    return next
  }

  const cleanNames = (entries) => {
    const clean = []
    const seen = new Set()
    if (Array.isArray(entries)) {
      for (const entry of entries) {
        if (typeof entry !== 'string' || entry.length === 0) continue
        if (reserved.has(entry) || ALWAYS_TOOLS.indexOf(entry) >= 0 || seen.has(entry)) continue
        seen.add(entry)
        clean.push(entry)
      }
    }
    return clean
  }

  const setOf = (entries) => (entries.length === 0 ? EMPTY : new Set(entries))
  const defaultNames = () => cleanNames(state.defaults && state.defaults.hiddenTools)

  const sessionRecord = (sessionId) => {
    const key = canonicalId(sessionId)
    if (key.length === 0) return undefined
    const record = state.sessions[key]
    if (record === undefined || record === null || !Array.isArray(record.hiddenTools)) return undefined
    return record
  }

  const headerOfAgent = (agent) => {
    if (agent === undefined || agent === null) return undefined
    const session = agent.session
    if (session === undefined || session === null) return undefined
    if (session.header && typeof session.header === 'object') return session.header
    return typeof session === 'object' ? session : undefined
  }

  /** 会话的父会话 id（子代理会话有 header.parentSession）。 */
  const parentOf = (agent) => {
    const header = headerOfAgent(agent)
    if (header === undefined || header === null) return ''
    return typeof header.parentSession === 'string' ? canonicalId(header.parentSession) : ''
  }

  /** 新会话默认是否适用：只对「设置默认之后创建的顶层会话」生效。 */
  const defaultsApply = (agent) => {
    const names = defaultNames()
    if (names.length === 0) return false
    const header = headerOfAgent(agent)
    if (header === undefined) return false
    if (header.origin === 'subagent') return false
    const depth = Number(header.delegationDepth)
    if (Number.isFinite(depth) && depth > 0) return false
    const createdAt = Number(header.createdAt)
    const updatedAtMs = Number(state.defaults && state.defaults.updatedAtMs)
    if (!(createdAt > 0) || !(updatedAtMs > 0)) return false
    return createdAt >= updatedAtMs
  }

  const pendingRecord = () => {
    const raw = state.pending
    if (raw === undefined || raw === null || !Array.isArray(raw.hiddenTools)) return undefined
    const names = cleanNames(raw.hiddenTools)
    if (names.length === 0) return undefined
    const atMs = Number(raw.atMs)
    if (!(atMs > 0)) return undefined
    const expiresAtMs = Number(raw.expiresAtMs)
    if (expiresAtMs > 0 && Date.now() > expiresAtMs) return undefined
    return raw
  }

  const pendingApply = (agent, pending) => {
    const header = headerOfAgent(agent)
    if (header === undefined) return false
    if (header.origin === 'subagent') return false
    const depth = Number(header.delegationDepth)
    if (Number.isFinite(depth) && depth > 0) return false
    const createdAt = Number(header.createdAt)
    if (!(createdAt > 0)) return false
    return createdAt >= Number(pending.atMs || 0)
  }

  const consumePending = (sessionId, names) => {
    const key = canonicalId(sessionId)
    if (key.length === 0 || pendingConsumed.has(key)) return
    pendingConsumed.add(key)
    const sessions = { ...state.sessions }
    if (sessions[key] === undefined) {
      sessions[key] = { hiddenTools: names, updatedAt: new Date().toISOString(), from: 'pending' }
    }
    state = { ...state, version: STATE_VERSION, sessions: pruneSessions(sessions), pending: emptyPending() }
    void persist()
    sweepRestrictions()
  }

  /**
   * 生效的隐藏集合：显式会话记录 > 父会话继承 > pending（一次性） > 新会话默认 > 无。
   * 子代理默认继承父会话，避免「父会话藏了工具、子代理全拿到」的绕过。
   */
  const resolveHidden = (sessionId, agent, depth = 0, consume = true) => {
    const record = sessionRecord(sessionId)
    if (record !== undefined) return { names: cleanNames(record.hiddenTools), source: 'session' }
    const live = agent === undefined || agent === null ? agentOf(sessionId) : agent
    if (subagentPolicy !== 'all' && depth < MAX_INHERIT_DEPTH) {
      const parent = parentOf(live)
      if (parent.length > 0) {
        const inherited = resolveHidden(parent, agentOf(parent), depth + 1, consume)
        if (inherited.names.length > 0 || inherited.source === 'session') return { names: inherited.names, source: 'parent', parentSession: parent }
      }
    }
    const pending = pendingRecord()
    if (pending !== undefined && pendingApply(live, pending)) {
      const names = cleanNames(pending.hiddenTools)
      if (consume) consumePending(sessionId, names)
      return { names, source: 'pending' }
    }
    if (defaultsApply(live)) return { names: defaultNames(), source: 'default' }
    return { names: [], source: 'none' }
  }

  const hiddenSet = (sessionId, agent) => setOf(resolveHidden(sessionId, agent).names)

  const agentOf = (sessionId) => {
    const key = canonicalId(sessionId)
    if (key.length === 0) return undefined
    const candidates = [key, 'session-' + key]
    try {
      const agents = typeof ctx.get === 'function' ? ctx.get('agents') : undefined
      if (agents === undefined || agents === null) return undefined
      if (typeof agents.get === 'function') {
        for (const candidate of candidates) {
          let direct
          try { direct = agents.get(candidate) } catch { direct = undefined }
          if (direct !== undefined && direct !== null) return direct
        }
      }
      if (typeof agents.list === 'function') {
        const live = agents.list()
        if (Array.isArray(live)) {
          for (const candidate of live) {
            if (candidate === undefined || candidate === null) continue
            const session = candidate.session
            if (session && typeof session.id === 'string' && canonicalId(session.id) === key) return candidate
          }
        }
      }
    } catch (error) {
      log('warn', 'agent lookup failed', error)
    }
    return undefined
  }

  const liveAgents = () => {
    try {
      const agents = typeof ctx.get === 'function' ? ctx.get('agents') : undefined
      if (agents === undefined || agents === null || typeof agents.list !== 'function') return []
      const list = agents.list()
      return Array.isArray(list) ? list.filter((entry) => entry !== null && entry !== undefined) : []
    } catch (error) {
      log('warn', 'agent listing failed', error)
      return []
    }
  }

  const namesKey = (names) => names.slice().sort().join('\u0000')

  /** 把一个 agent 的隐藏集落到它的 scope 上：集合没变不动，变了先撤旧的 restriction。 */
  const applyRestriction = (agent, names) => {
    if (agent === null || agent === undefined) return
    const key = namesKey(names)
    const current = restrictions.get(agent)
    if (current !== undefined && current.key === key) return
    if (current !== undefined) {
      try { current.dispose() } catch {}
      restrictions.delete(agent)
    }
    if (names.length === 0) return
    const scoped = agent.ctx && agent.ctx.tools
    if (scoped === null || scoped === undefined || typeof scoped.restrict !== 'function') {
      log('warn', 'agent ctx tools.restrict unavailable; session gate skipped')
      return
    }
    try {
      restrictions.set(agent, { key, names, dispose: scoped.restrict({ deny: names }) })
    } catch (error) {
      log('warn', 'tools.restrict() failed', error)
    }
  }

  const releaseRestriction = (agent) => {
    const current = restrictions.get(agent)
    if (current === undefined) return
    try { current.dispose() } catch {}
    restrictions.delete(agent)
  }

  /** 状态或 agent 集合变化后重算：在线的收紧到当前隐藏集，消失的释放。 */
  const sweepRestrictions = () => {
    const live = liveAgents()
    for (const agent of live) {
      const session = agent.session
      const sid = session && typeof session.id === 'string' ? session.id : ''
      applyRestriction(agent, resolveHidden(sid, agent, 0, false).names)
    }
    for (const agent of Array.from(restrictions.keys())) if (live.indexOf(agent) < 0) releaseRestriction(agent)
    return live.length
  }

  const invalidateSchemas = () => {
    schemaCacheAt = 0
    schemaCacheAll = null
    schemaCacheBySession.clear()
  }

  const collectSchemas = (sessionId) => {
    const key = canonicalId(sessionId)
    const fresh = schemaCacheAt > 0 && Date.now() - schemaCacheAt < SCHEMA_CACHE_MS
    if (fresh && schemaCacheBySession.has(key)) return schemaCacheBySession.get(key)
    const seen = new Map()
    for (const [toolName, schema] of schemaCacheAll !== null && fresh ? schemaCacheAll : collectAllSchemas()) {
      seen.set(toolName, schema)
    }
    const agent = agentOf(sessionId)
    if (agent !== undefined) {
      try { for (const definition of ctx.tools.getAll(agent)) {
        const schema = schemasFrom(definition)
        if (schema === null) continue
        if (!seen.has(schema.name)) seen.set(schema.name, schema)
      } } catch {}
    }
    if (fresh) schemaCacheBySession.set(key, seen)
    return seen
  }

  /** 所有在线 agent 的工具并集：空白页没有 session 时用来建包（带 2s 缓存）。 */
  const collectAllSchemas = () => {
    if (schemaCacheAll !== null && schemaCacheAt > 0 && Date.now() - schemaCacheAt < SCHEMA_CACHE_MS) return schemaCacheAll
    const seen = new Map()
    const add = (definition) => {
      const schema = schemasFrom(definition)
      if (schema === null || seen.has(schema.name)) return
      seen.set(schema.name, schema)
    }
    try { for (const definition of ctx.tools.getAll()) add(definition) } catch (error) { log('warn', 'tools.getAll() failed', error) }
    try {
      const agents = typeof ctx.get === 'function' ? ctx.get('agents') : undefined
      if (agents !== undefined && agents !== null && typeof agents.list === 'function') {
        for (const agent of agents.list() ?? []) {
          if (agent === undefined || agent === null) continue
          try { for (const definition of ctx.tools.getAll(agent)) add(definition) } catch {}
        }
      }
    } catch (error) { log('warn', 'agent schemas failed', error) }
    schemaCacheAll = seen
    schemaCacheAt = Date.now()
    return seen
  }
  const pendingInfo = () => {
    const pending = pendingRecord()
    if (pending === undefined) return { active: false, hiddenCount: 0, atMs: 0, expiresAtMs: 0, note: '' }
    return {
      active: true,
      hiddenCount: cleanNames(pending.hiddenTools).length,
      atMs: Number(pending.atMs) || 0,
      expiresAtMs: Number(pending.expiresAtMs) || 0,
      note: typeof pending.note === 'string' ? pending.note : '',
    }
  }

  const toolRows = (schemas, hidden) => {
    const tools = []
    for (const [toolName, schema] of schemas) {
      if (reserved.has(toolName)) continue
      const raw = typeof schema.description === 'string' ? schema.description.replace(/\s+/g, ' ').trim() : ''
      tools.push({ name: toolName, group: groupOf(toolName), description: raw, tokens: estimateTokens(schema), hidden: hidden.has(toolName) })
    }
    tools.sort((left, right) => (left.group === right.group ? left.name.localeCompare(right.name) : left.group.localeCompare(right.group)))
    return tools
  }

  const packageEntry = (spec, members, hidden, tokens, auto) => {
    let savedTokens = 0
    let visible = 0
    for (const name of members) {
      if (hidden.has(name)) savedTokens += tokens.get(name) || 0
      else visible += 1
    }
    return {
      id: spec.id, name: spec.name, emoji: spec.emoji, desc: spec.desc || '',
      always: spec.always === true, auto: auto === true,
      tools: members, total: members.length, visible,
      hiddenCount: members.length - visible, savedTokens,
    }
  }

  /** 显式包先吃命中项，剩下的按名字自动归组；零散单工具并入「其他」。 */
  const packageList = (toolNames, hidden, tokens) => {
    const names = Array.from(new Set(toolNames)).sort()
    const assigned = new Set()
    const out = []
    const autoGroups = new Map()
    const leftovers = []
    for (const spec of packageSpecs) {
      const members = []
      for (const name of names) {
        if (assigned.has(name)) continue
        if (spec.match.some((pattern) => matchesPattern(name, pattern))) { members.push(name); assigned.add(name) }
      }
      if (members.length === 0 && spec.always !== true) continue
      out.push(packageEntry(spec, members.sort(), hidden, tokens, false))
    }
    for (const name of names) {
      if (assigned.has(name)) continue
      assigned.add(name)
      const group = autoGroupOf(name)
      if (group === null) { leftovers.push(name); continue }
      if (!autoGroups.has(group.id)) autoGroups.set(group.id, { group, members: [] })
      autoGroups.get(group.id).members.push(name)
    }
    const autoSorted = Array.from(autoGroups.values()).sort((left, right) => left.group.name.localeCompare(right.group.name))
    for (const entry of autoSorted) {
      if (entry.members.length < 2) { for (const name of entry.members) leftovers.push(name); continue }
      out.push(packageEntry({ id: entry.group.id, name: entry.group.name, emoji: entry.group.emoji, desc: '按工具名前缀自动归组' }, entry.members.sort(), hidden, tokens, true))
    }
    if (leftovers.length > 0) {
      out.push(packageEntry({ id: 'other', name: '其他', emoji: '📦', desc: '还没归进任何包的工具（可在 config.packages 里给它们建包）' }, leftovers.sort(), hidden, tokens, false))
    }
    return out
  }

  const describeBody = (resolved, tools) => {
    const tokens = new Map()
    for (const tool of tools) tokens.set(tool.name, tool.tokens)
    const hiddenTools = tools.filter((tool) => tool.hidden).map((tool) => tool.name)
    let savedTokens = 0
    for (const name of hiddenTools) savedTokens += tokens.get(name) || 0
    const hidden = new Set(hiddenTools)
    const toolNames = tools.map((tool) => tool.name)
    return {
      total: tools.length,
      hiddenCount: hiddenTools.length,
      hiddenTools,
      source: resolved.source,
      parentSession: resolved.parentSession || null,
      subagentPolicy,
      essentialTools: ESSENTIAL_TOOLS,
      presets: PRESETS,
      packages: packageList(toolNames, hidden, tokens),
      estimatedSavedTokens: savedTokens,
      pending: pendingInfo(),
      tools,
    }
  }

  const describe = (sessionId) => {
    const resolved = resolveHidden(sessionId)
    const record = sessionRecord(sessionId)
    const body = describeBody(resolved, toolRows(collectSchemas(sessionId), setOf(resolved.names)))
    return {
      sessionId: typeof sessionId === 'string' ? sessionId : '',
      ...body,
      sessionHiddenTools: record === undefined ? null : cleanNames(record.hiddenTools),
      defaultHiddenTools: defaultNames(),
      defaultsUpdatedAt: (state.defaults && state.defaults.updatedAt) || '',
    }
  }

  const pendingView = () => {
    const hidden = setOf(cleanNames((pendingRecord() || {}).hiddenTools || []))
    const body = describeBody({ source: 'pending', names: Array.from(hidden) }, toolRows(collectAllSchemas(), hidden))
    return {
      sessionId: '',
      ...body,
      sessionHiddenTools: null,
      defaultHiddenTools: defaultNames(),
      defaultsUpdatedAt: (state.defaults && state.defaults.updatedAt) || '',
    }
  }
  const setHidden = async (sessionId, names, from) => {
    if (typeof sessionId !== 'string' || sessionId.length === 0) return describe('')
    const clean = cleanNames(names)
    const key = canonicalId(sessionId)
    const sessions = { ...state.sessions }
    if (key !== sessionId) delete sessions[sessionId]
    const previous = sessions[key] && typeof sessions[key] === 'object' ? sessions[key] : {}
    const stamp = new Date().toISOString()
    const next = { ...previous, hiddenTools: clean, updatedAt: stamp, from: typeof from === 'string' ? from : 'user' }
    state = { ...state, version: STATE_VERSION, sessions: pruneSessions({ ...sessions, [key]: next }) }
    await persist()
    invalidateSchemas()
    sweepRestrictions()
    return describe(sessionId)
  }

  const clearSession = async (sessionId) => {
    if (typeof sessionId !== 'string' || sessionId.length === 0) return describe('')
    const key = canonicalId(sessionId)
    const sessions = { ...state.sessions }
    delete sessions[key]
    delete sessions[sessionId]
    state = { ...state, version: STATE_VERSION, sessions }
    await persist()
    invalidateSchemas()
    sweepRestrictions()
    return describe(sessionId)
  }

  const setDefault = async (names) => {
    const clean = cleanNames(names)
    state = {
      ...state, version: STATE_VERSION,
      defaults: { hiddenTools: clean, updatedAtMs: Date.now(), updatedAt: new Date().toISOString() },
    }
    await persist()
    invalidateSchemas()
    sweepRestrictions()
    return describe('')
  }

  const setPending = async (names, note) => {
    const clean = cleanNames(names)
    const now = Date.now()
    state = {
      ...state, version: STATE_VERSION,
      pending: { hiddenTools: clean, atMs: now, expiresAtMs: now + pendingTtlMs, note: typeof note === 'string' ? note.slice(0, 200) : '' },
    }
    pendingConsumed.clear()
    await persist()
    invalidateSchemas()
    sweepRestrictions()
    return pendingView()
  }

  const clearPending = async () => {
    state = { ...state, version: STATE_VERSION, pending: emptyPending() }
    pendingConsumed.clear()
    await persist()
    sweepRestrictions()
    return pendingView()
  }

  const listAgents = () => {
    const out = []
    try {
      const agents = typeof ctx.get === 'function' ? ctx.get('agents') : undefined
      if (agents === undefined || agents === null || typeof agents.list !== 'function') return out
      for (const agent of agents.list() ?? []) {
        if (agent === undefined || agent === null) continue
        const header = headerOfAgent(agent) ?? {}
        const session = agent.session
        const sid = session && typeof session.id === 'string' ? session.id : ''
        const resolved = resolveHidden(sid, agent)
        out.push({
          id: sid,
          createdAt: typeof header.createdAt === 'number' ? header.createdAt : null,
          origin: typeof header.origin === 'string' ? header.origin : null,
          delegationDepth: typeof header.delegationDepth === 'number' ? header.delegationDepth : null,
          parentSession: typeof header.parentSession === 'string' ? header.parentSession : null,
          source: resolved.source,
          hidden: resolved.names.length,
        })
      }
    } catch (error) {
      log('warn', 'agent listing failed', error)
    }
    return out
  }

  const listOfNames = (value) => {
    if (!Array.isArray(value)) return []
    return value.filter((entry) => typeof entry === 'string' && entry.length > 0)
  }

  /** 主 AI 用它决定子代理能看到哪些工具。 */
  const runSubagentAction = async (args) => {
    await ensureLoaded().catch(() => {})
    const safe = args !== null && typeof args === 'object' ? args : {}
    const action = typeof safe.action === 'string' ? safe.action : 'list'
    if (action === 'list') {
      const rows = listAgents()
      const subagents = rows.filter((row) => row.origin === 'subagent' || (typeof row.delegationDepth === 'number' && row.delegationDepth > 0))
      if (subagents.length === 0) return { text: '当前没有子代理会话。', agents: [] }
      const lines = subagents.map((row) => row.id + '  parent=' + String(row.parentSession || '-') + '  hidden=' + String(row.hidden) + '  source=' + String(row.source))
      return { text: '子代理会话：' + String.fromCharCode(10) + lines.join(String.fromCharCode(10)), agents: subagents }
    }
    const target = canonicalId(typeof safe.session === 'string' ? safe.session : '')
    if (target.length === 0) return { text: '需要 session 参数（子代理会话 id）。' }
    if (action === 'reset') {
      await clearSession(target)
      return { text: '已清空 ' + target + ' 的单独设置，回到继承父会话。' }
    }
    if (action === 'get') {
      const resolved = resolveHidden(target)
      const list = resolved.names.join(', ') || '(无)'
      return { text: target + ' 生效隐藏 ' + String(resolved.names.length) + ' 个（来源 ' + resolved.source + '）：' + list }
    }
    const current = new Set(resolveHidden(target).names)
    for (const name of listOfNames(safe.grant)) current.delete(name)
    for (const name of listOfNames(safe.deny)) current.add(name)
    await setHidden(target, Array.from(current), 'parent-ai')
    return { text: '已更新 ' + target + '：隐藏 ' + String(current.size) + ' 个工具。' }
  }
  const installSubagentTool = () => {
    if (typeof ctx.tools.register !== 'function') return
    try {
      ctx.tools.register({
        name: 'subagent_tools',
        description: '决定某个子代理会话能看到哪些工具：list 列出子代理会话；get 查看某会话生效的隐藏集；set 用 grant/deny 增量放开或收回工具；reset 回到继承父会话。隐藏集为空表示全部可见。',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['list', 'get', 'set', 'reset'], description: '默认 list' },
            session: { type: 'string', description: '子代理会话 id；get/set/reset 必填' },
            grant: { type: 'array', items: { type: 'string' }, description: '要放开（恢复可见）的工具名' },
            deny: { type: 'array', items: { type: 'string' }, description: '要收回（隐藏）的工具名' },
          },
        },
        output: { schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }, render: (value) => [{ type: 'text', text: String(value && value.text ? value.text : '') }] },
        timeoutMs: 20000,
        execute: async (args) => runSubagentAction(args),
      })
    } catch (error) { log('warn', 'subagent tool registration failed', error) }
  }

  const jsonResponse = (body, status) => new Response(JSON.stringify(body), {
    status: status || 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })

  const handle = async (request) => {
    try {
      await ensureLoaded()
      const method = String((request && request.method) || 'GET').toUpperCase()
      const rawUrl = String((request && request.url) || '/')
      const parsed = new URL(rawUrl, 'http://localhost')
      if (method === 'GET' || method === 'HEAD') {
        if (parsed.searchParams.get('list') === '1') return jsonResponse({ agents: listAgents() })
        if (parsed.searchParams.get('scope') === 'pending') return jsonResponse(pendingView())
        const session = parsed.searchParams.get('session') || ''
        return jsonResponse(describe(session))
      }
      if (method !== 'POST') return jsonResponse({ error: 'method not allowed' }, 405)
      const body = request && request.json !== undefined ? request.json : undefined
      const payload = body !== null && typeof body === 'object' ? body : {}
      if (payload.action === 'subagent') {
        const step = payload.reset === true ? 'reset' : (Array.isArray(payload.grant) || Array.isArray(payload.deny) ? 'set' : 'list')
        return jsonResponse(await runSubagentAction({ ...payload, action: step }))
      }
      if (payload.target === 'default') {
        if (payload.reset === true) return jsonResponse(await setDefault([]))
        const names = Array.isArray(payload.hidden) ? payload.hidden : []
        return jsonResponse(await setDefault(names))
      }
      if (payload.target === 'pending') {
        if (payload.clear === true) return jsonResponse(await clearPending())
        const names = Array.isArray(payload.hidden) ? payload.hidden : []
        return jsonResponse(await setPending(names, payload.note))
      }
      const session = typeof payload.session === 'string' ? payload.session : ''
      if (payload.reset === true) return jsonResponse(await clearSession(session))
      if (Array.isArray(payload.hidden)) return jsonResponse(await setHidden(session, payload.hidden))
      if (typeof payload.toggle === 'string' && payload.toggle.length > 0) {
        const current = new Set(resolveHidden(session).names)
        if (current.has(payload.toggle)) current.delete(payload.toggle)
        else current.add(payload.toggle)
        return jsonResponse(await setHidden(session, Array.from(current)))
      }
      return jsonResponse({ error: 'bad request' }, 400)
    } catch (error) {
      log('error', 'request failed', error)
      return jsonResponse({ error: 'internal error' }, 500)
    }
  }

  const readRequestBody = (req) => new Promise((resolve) => {
    let raw = ''
    try {
      req.on('data', (chunk) => {
        raw += String(chunk)
        if (raw.length > 1048576) raw = raw.slice(0, 1048576)
      })
      req.on('end', () => resolve(raw))
      req.on('error', () => resolve(raw))
    } catch (error) {
      resolve(raw)
    }
  })

  const sendJson = (res, status, body) => {
    try {
      res.statusCode = status
      res.setHeader('content-type', 'application/json; charset=utf-8')
      res.setHeader('cache-control', 'no-store')
      res.end(JSON.stringify(body))
    } catch (error) {
      log('warn', 'response failed', error)
    }
  }

  const handler = async (req, res) => {
    try {
      const method = String((req && req.method) || 'GET').toUpperCase()
      const rawUrl = String((req && req.url) || '/')
      let text = ''
      if (method !== 'GET' && method !== 'HEAD') text = await readRequestBody(req)
      let json = undefined
      if (text.length > 0) {
        try { json = JSON.parse(text) } catch { json = undefined }
      }
      const response = await handle({
        method, url: rawUrl,
        headers: (req && req.headers) || {},
        text, json,
      })
      const payload = await response.text()
      res.statusCode = response.status
      res.setHeader('content-type', 'application/json; charset=utf-8')
      res.setHeader('cache-control', 'no-store')
      res.end(payload)
    } catch (error) {
      log('error', 'handler failed', error)
      sendJson(res, 500, { error: 'internal error' })
    }
  }

  const mountRoute = () => {
    try {
      ctx.inject(['webServer'], (webCtx) => {
        const server = webCtx.get ? webCtx.get('webServer') : webCtx.webServer
        if (server === undefined || server === null) return
        if (typeof server.register !== 'function') { log('warn', 'webServer has no register'); return }
        try {
          server.register({ kind: 'prefix', path: ROUTE, handler })
        } catch (error) {
          log('warn', 'route registration failed', error)
        }
      })
    } catch (error) {
      log('warn', 'webServer unavailable', error)
    }
  }

  /** agent 一上线就先按当前状态收紧；agent/created 是串行监听，赶在首步之前。 */
  ctx.on('agent/created', (payload) => {
    const agent = payload !== null && typeof payload === 'object' && payload.agent !== undefined ? payload.agent : payload
    void ensureLoaded().then(() => {
      if (agent === null || agent === undefined) { sweepRestrictions(); return }
      const session = agent.session
      const sid = session && typeof session.id === 'string' ? session.id : ''
      applyRestriction(agent, resolveHidden(sid, agent).names)
    }).catch(() => {})
  })

  ctx.on('agent/disposed', (payload) => {
    const agent = payload !== null && typeof payload === 'object' && payload.agent !== undefined ? payload.agent : payload
    if (agent === null || agent === undefined) { sweepRestrictions(); return }
    releaseRestriction(agent)
  })

  ctx.effect(() => () => {
    for (const agent of Array.from(restrictions.keys())) releaseRestriction(agent)
  }, 'session-plugin-picker: release session gates')

  installSubagentTool()
  void ensureLoaded().then(() => { sweepRestrictions() }).catch(() => {})
  mountRoute()
  log('info', 'session plugin picker ready')
}
