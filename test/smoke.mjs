import { readFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, name, inject } from '../index.js'

const stateFile = join(mkdtempSync(join(tmpdir(), 'dsp-')), 'state.json')
const toolNames = ['video_index', 'run_code', 'web_search', 'meta_search']
let route = null
const headers = new Map()
const registered = []
const createdListeners = []
const liveAgents = []
const agentCache = new Map()
const restrictionOf = new Map()
const tools = {
  getAll() { return toolNames.map((n) => ({ name: n, description: 'desc of ' + n, parameters: { type: 'object' } })) },
  register(def) { registered.push(def); return () => {} },
}
/** 0.3 的会话级屏蔽：agent.ctx.tools.restrict({ deny }) 返回撤销句柄。 */
const makeAgent = (sid) => {
  const header = headers.get(sid) || { id: sid, createdAt: 1000 }
  const agent = { session: { id: sid, header } }
  const record = { deny: new Set(), disposeCount: 0 }
  agent.ctx = {
    tools: {
      restrict(filter) {
        record.deny = new Set(Array.isArray(filter.deny) ? filter.deny : [])
        restrictionOf.set(agent, record)
        return () => { record.disposeCount += 1; record.deny = new Set(); restrictionOf.delete(agent) }
      },
    },
  }
  return agent
}
const agentFor = (sid) => {
  if (agentCache.has(sid)) return agentCache.get(sid)
  const agent = makeAgent(sid)
  agentCache.set(sid, agent)
  liveAgents.push(agent)
  for (const listener of createdListeners) listener({ agent, source: 'user' })
  return agent
}
const ctx = {
  tools,
  on(event, listener) { if (event === 'agent/created') createdListeners.push(listener) },
  inject(deps, cb) {
    cb({ get: (k) => (k === 'webServer' ? { register(def) { route = def; return () => {} } } : undefined) })
  },
  get(k) {
    if (k === 'agents') {
      return {
        get(sid) { return agentFor(sid) },
        list() { return liveAgents.slice() },
      }
    }
    if (k === 'logger') return { info() {}, warn(...args) { console.log('WARN', ...args) } }
    return undefined
  },
  effect(fn) { fn() },
}

apply(ctx, { stateFile, reserved: ['run_code'] })
const fail = []
const expect = (label, actual, wanted) => {
  const got = String(actual)
  const want = String(wanted)
  const ok = got === want
  if (!ok) fail.push(label + ' got=' + got + ' want=' + want)
  console.log((ok ? 'ok   ' : 'FAIL ') + label + ' :: ' + got)
}

console.log('name/inject:', name, JSON.stringify(inject))
const viewOf = async (sid) => {
  const agent = agentFor(sid)
  await new Promise((r) => setTimeout(r, 0))
  const record = restrictionOf.get(agent)
  const deny = record === undefined ? new Set() : record.deny
  return toolNames.filter((n) => !deny.has(n)).join(',')
}
const call = async (payload, method = 'POST') => {
  const body = method === 'POST' ? JSON.stringify(payload) : ''
  const req = {
    method,
    url: '/session-plugins/api' + (method === 'GET' ? '?session=' + encodeURIComponent(payload.session || '') : ''),
    headers: { 'content-type': 'application/json' },
    on(event, listener) {
      if (event === 'end') {
        queueMicrotask(() => {
          try { if (body.length > 0) req.on.data?.(Buffer.from(body, 'utf8')) } catch {}
          try { req.on.end?.() } catch {}
        })
      }
      req.on[event] = listener
      return req
    },
  }
  let text = ''
  const res = {
    statusCode: 0,
    setHeader() {},
    writeHead(code2) { res.statusCode = code2; return res },
    write(chunk) { text += String(chunk); return true },
    end(chunk) { if (chunk !== undefined) text += String(chunk); return res },
  }
  await route.handler(req, res)
  return JSON.parse(text)
}

// --- 1. 会话级开关（原有行为） ---
expect('S1 before', await viewOf('S1'), 'video_index,run_code,web_search,meta_search')
const toggled = await call({ session: 'S1', toggle: 'video_index' })
expect('S1 hiddenCount', toggled.hiddenCount, 1)
expect('S1 hiddenTools', JSON.stringify(toggled.hiddenTools), '["video_index"]')
expect('S1 after', await viewOf('S1'), 'run_code,web_search,meta_search')
expect('S1 gate installed', restrictionOf.get(agentCache.get('S1')) !== undefined, true)
expect('S2 untouched', await viewOf('S2'), 'video_index,run_code,web_search,meta_search')
const allOff = await call({ session: 'S1', hidden: toggled.tools.map((t) => t.name) })
expect('reserved kept', JSON.stringify(allOff.tools.filter((t) => !t.hidden).map((t) => t.name)), '[]')
expect('S1 all hidden view', await viewOf('S1'), 'run_code,meta_search')
expect('GET total', (await call({ session: 'S1' }, 'GET')).total, 2)
expect('S1 restored', (await call({ session: 'S1', hidden: [] })).hiddenCount, 0)
expect('S1 restored view', await viewOf('S1'), 'video_index,run_code,web_search,meta_search')

// --- 2. 新会话默认：只对设置之后创建的顶层会话生效 ---
const now = Date.now()
headers.set('OLD', { id: 'OLD', createdAt: now - 60_000 })
headers.set('NEW', { id: 'NEW', createdAt: now + 60_000, delegationDepth: 0 })
headers.set('SUB', { id: 'SUB', createdAt: now + 60_000, delegationDepth: 1, origin: 'subagent', parentSession: 'NEW' })
await new Promise((r) => setTimeout(r, 5))
const def = await call({ target: 'default', hidden: ['web_search', 'video_index'] })
expect('default hiddenCount', def.defaultHiddenTools.length, 2)
expect('default page total', def.total, 2)
expect('NEW follows default', await viewOf('NEW'), 'run_code,meta_search')
expect('OLD unaffected', await viewOf('OLD'), 'video_index,run_code,web_search,meta_search')
expect('SUB inherits parent', await viewOf('SUB'), 'run_code,meta_search')
const newDesc = await call({ session: 'NEW' }, 'GET')
expect('NEW source', newDesc.source, 'default')
expect('NEW explicit flag', newDesc.sessionHiddenTools === null, true)

// 显式覆盖后可以恢复跟随默认
await call({ session: 'NEW', hidden: [] })
expect('NEW explicit all-visible view', await viewOf('NEW'), 'video_index,run_code,web_search,meta_search')
expect('NEW source after override', (await call({ session: 'NEW' }, 'GET')).source, 'session')
const back = await call({ session: 'NEW', reset: true })
expect('NEW reset source', back.source, 'default')
expect('NEW reset view', await viewOf('NEW'), 'run_code,meta_search')

// --- 3. 能力包分组 ---
const packed = await call({ session: 'S1' }, 'GET')
const packOf = (id) => packed.packages.find((p) => p.id === id)
expect('packages present', packed.packages.length > 0, true)
expect('core pack always', packOf('core').always, true)
expect('core pack lists nothing reserved', JSON.stringify(packOf('core').tools), '[]')
expect('video pack tools', JSON.stringify(packOf('video').tools), '["video_index"]')
expect('search pack tools', JSON.stringify(packOf('search').tools), '["web_search"]')
expect('pack hidden counts', packOf('video').hiddenCount + '/' + packOf('search').hiddenCount, '0/0')
await call({ session: 'S1', hidden: ['video_index'] })
const packed2 = await call({ session: 'S1' }, 'GET')
expect('pack hidden after toggle', packed2.packages.find((p) => p.id === 'video').hiddenCount, 1)
expect('pack visible after toggle', packed2.packages.find((p) => p.id === 'search').hiddenCount, 0)
await call({ session: 'S1', hidden: [] })

// --- 4. pending：一次性预设只作用于此后创建的顶层会话 ---
headers.set('PSUB', { id: 'PSUB', createdAt: Date.now() + 120_000, delegationDepth: 1, origin: 'subagent' })
headers.set('POLD', { id: 'POLD', createdAt: Date.now() - 120_000, delegationDepth: 0 })
headers.set('PNEW', { id: 'PNEW', createdAt: Date.now() + 120_000, delegationDepth: 0 })
headers.set('PNEW2', { id: 'PNEW2', createdAt: Date.now() + 120_000, delegationDepth: 0 })
const pendingSet = await call({ target: 'pending', hidden: ['web_search'], note: '生图会话' })
expect('pending active', pendingSet.pending.active, true)
expect('pending hiddenCount', pendingSet.pending.hiddenCount, 1)
expect('pending note', pendingSet.pending.note, '生图会话')
expect('pending packs countable', pendingSet.total, 2)
expect('PSUB unaffected', await viewOf('PSUB'), 'video_index,run_code,web_search,meta_search')
expect('POLD unaffected', await viewOf('POLD'), 'video_index,run_code,web_search,meta_search')
expect('PNEW consumes pending', await viewOf('PNEW'), 'video_index,run_code,meta_search')
expect('pending cleared', (await call({ session: '' }, 'GET')).pending.active, false)
const pnewDesc = await call({ session: 'PNEW' }, 'GET')
expect('PNEW source after consume', pnewDesc.source, 'session')
expect('PNEW explicit record', JSON.stringify(pnewDesc.sessionHiddenTools), '["web_search"]')
expect('PNEW2 falls back to default', await viewOf('PNEW2'), 'run_code,meta_search')
await new Promise((r) => setTimeout(r, 30))
const leftoverState = JSON.parse(readFileSync(stateFile, 'utf8'))
expect('consumed record origin', leftoverState.sessions.PNEW.from, 'pending')

// --- 5. 子代理：默认继承父会话，主 AI 可以单独授权/收回 ---
await call({ session: 'NEW', hidden: ['web_search'] })
expect('SUB inherits explicit parent', await viewOf('SUB'), 'video_index,run_code,meta_search')
const subDesc = await call({ session: 'SUB' }, 'GET')
expect('SUB source', subDesc.source, 'parent')
expect('SUB parentSession', subDesc.parentSession, 'NEW')
const granted = await call({ action: 'subagent', session: 'SUB', grant: ['web_search'] })
expect('SUB grant reply', String(granted.text).includes('SUB'), true)
expect('SUB after grant', await viewOf('SUB'), 'video_index,run_code,web_search,meta_search')
const denied = await call({ action: 'subagent', session: 'SUB', deny: ['video_index'] })
expect('SUB after deny', await viewOf('SUB'), 'run_code,web_search,meta_search')
await new Promise((r) => setTimeout(r, 30))
const subState = JSON.parse(readFileSync(stateFile, 'utf8'))
expect('SUB record origin', subState.sessions.SUB.from, 'parent-ai')
await call({ action: 'subagent', session: 'SUB', reset: true })
expect('SUB reset to inherit', await viewOf('SUB'), 'video_index,run_code,meta_search')
await call({ session: 'NEW', hidden: [] })

// --- 6. 自动归类：新装的同前缀工具自己成包 ---
toolNames.push('alpha_one', 'alpha_two', 'solo_tool')
const autoPacked = await call({ session: 'S1' }, 'GET')
const alpha = autoPacked.packages.find((p) => p.id === 'auto:alpha')
expect('auto package created', alpha !== undefined, true)
expect('auto package flagged', alpha.auto, true)
expect('auto package tools', JSON.stringify(alpha.tools), '["alpha_one","alpha_two"]')
const other = autoPacked.packages.find((p) => p.id === 'other')
expect('singleton falls into other', JSON.stringify(other.tools), '["solo_tool"]')
expect('token estimate positive', autoPacked.estimatedSavedTokens >= 0, true)
expect('tool tokens counted', autoPacked.tools.every((t) => t.tokens > 0), true)

// clear：显式清掉 pending
await call({ target: 'pending', hidden: ['web_search'] })
const cleared = await call({ target: 'pending', clear: true })
expect('pending cleared by api', cleared.pending.active, false)

const saved = JSON.parse(readFileSync(stateFile, 'utf8'))
expect('state version', saved.version, 4)
expect('state defaults persisted', JSON.stringify(saved.defaults.hiddenTools), '["web_search","video_index"]')
expect('state defaults timestamp', saved.defaults.updatedAtMs > 0, true)
console.log(fail.length === 0 ? 'ALL GREEN' : 'FAILURES: ' + fail.join(' | '))
process.exitCode = fail.length === 0 ? 0 : 1
