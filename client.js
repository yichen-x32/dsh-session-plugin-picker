/**
 * dsh-session-plugin-picker —— 浏览器半部（能力包视图）。
 *
 * 两个入口共用一套「能力包」面板：
 *  - 输入框下方 dock 的「插件」按钮：只管当前会话（勾掉即刻从该会话的模型视野里消失）。
 *  - 新会话空白页右下角的浮层：写一份「下一个新会话」的一次性预设，会话一创建就固化下来。
 *
 * 面板按能力包（生图 / 视频理解 / 联网检索 / …）成组展示，展开能看到包内具体工具，
 * 单个工具仍可单独勾选；顶部有「生图会话 / 纯聊天 / 查资料」这类一键预设。
 */
window.__ModuleLoader__.load({
  id: 'dsh-session-plugin-picker',
  factory(require) {
    const React = require('react')
    if (React === null || typeof React !== 'object' || typeof React.createElement !== 'function') {
      return { inject: [], apply: function () {} }
    }
    const h = React.createElement
    const ROUTE = '/session-plugins/api'
    const STYLE_ID = 'dsp-style-v4'
    const BORDER = 'var(--dsw-alias-border-l2, rgba(127,127,127,.25))'
    const BORDER_STRONG = 'var(--dsw-alias-border-l3, rgba(127,127,127,.45))'
    const LAYER = 'var(--dsw-alias-bg-layer-1, #ffffff)'
    const LAYER_2 = 'var(--dsw-alias-bg-layer-2, #f5f5f7)'
    const HOVER = 'var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.1))'
    const LABEL = 'var(--dsw-alias-label-primary, #1a1a1a)'
    const LABEL_2 = 'var(--dsw-alias-label-secondary, #666666)'
    const LABEL_3 = 'var(--dsw-alias-label-tertiary, #8a8a8a)'
    const ACCENT = 'var(--dsw-alias-state-business-primary, #3b82f6)'
    const MONO = 'var(--dsw-font-markdown-code-block-font-family, ui-monospace, SFMono-Regular, Menlo, monospace)'

    const CSS = [
      '.dsp-wrap{position:relative;display:inline-flex;align-items:center;margin:0;line-height:1}',
      '.dsp-btn{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 7px;margin:0;border-radius:8px;border:1px solid transparent;background:transparent;color:' + LABEL_2 + ';font:inherit;font-size:12px;line-height:1;cursor:pointer;transition:background .12s ease,color .12s ease}',
      '.dsp-btn:hover{background:' + HOVER + ';color:' + LABEL + '}',
      '.dsp-btn[data-open="true"]{color:' + ACCENT + '}',
      '.dsp-btn[disabled]{opacity:.45;cursor:default}',
      '.dsp-badge{min-width:15px;height:15px;padding:0 4px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;font-size:9.5px;line-height:1;background:rgba(59,130,246,.18);color:' + ACCENT + '}',
      '.dsp-hero .dsp-btn{height:28px;padding:0 10px;border-radius:999px;border-color:' + BORDER + ';background:' + LAYER + '}',
      '.dsp-hero .dsp-btn:hover{border-color:' + BORDER_STRONG + '}',
      '.dsp-panel{position:absolute;bottom:calc(100% + 8px);left:0;z-index:60;width:min(440px,90vw);max-height:min(560px,68vh);display:flex;flex-direction:column;border-radius:12px;border:1px solid ' + BORDER + ';background:' + LAYER + ';color:' + LABEL + ';box-shadow:0 14px 38px rgba(0,0,0,.22);overflow:hidden}',
      '.dsp-panel-fixed{position:fixed;bottom:172px;right:24px;left:auto;z-index:70;width:min(460px,92vw);max-height:min(600px,70vh)}',
      '.dsp-head{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid ' + BORDER + '}',
      '.dsp-title{font-size:13px;font-weight:600}',
      '.dsp-sub{font-size:11px;line-height:15px;color:' + LABEL_3 + '}',
      '.dsp-tools{display:flex;gap:6px;padding:8px 12px;border-bottom:1px solid ' + BORDER + ';align-items:center}',
      '.dsp-input{flex:1;min-width:0;height:26px;padding:0 8px;border-radius:8px;border:1px solid ' + BORDER + ';background:' + LAYER_2 + ';color:' + LABEL + ';font-size:12px;outline:none}',
      '.dsp-input:focus{border-color:' + ACCENT + '}',
      '.dsp-link{border:0;background:transparent;color:' + LABEL_2 + ';font-size:11px;cursor:pointer;padding:2px 4px;border-radius:6px;white-space:nowrap}',
      '.dsp-link:hover{background:' + HOVER + ';color:' + LABEL + '}',
      '.dsp-link[disabled]{opacity:.45;cursor:default}',
      '.dsp-link[data-on="true"]{color:' + ACCENT + '}',
      '.dsp-note{padding:7px 12px 0;font-size:11px;line-height:15px;color:' + LABEL_3 + '}',
      '.dsp-list{flex:1;overflow:auto;padding:6px 0}',
      '.dsp-presets{display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px 2px}',
      '.dsp-chip{height:22px;padding:0 9px;border-radius:999px;border:1px solid ' + BORDER + ';background:' + LAYER_2 + ';color:' + LABEL_2 + ';font-size:11px;line-height:20px;cursor:pointer}',
      '.dsp-chip:hover{border-color:' + ACCENT + ';color:' + ACCENT + '}',
      '.dsp-pack{padding:5px 0 2px}',
      '.dsp-pk-head{display:flex;gap:8px;align-items:flex-start;padding:4px 12px;cursor:pointer}',
      '.dsp-pk-head:hover{background:' + HOVER + '}',
      '.dsp-pk-head[data-hidden="all"] .dsp-pk-name{color:' + LABEL_3 + ';text-decoration:line-through}',
      '.dsp-pk-name{font-size:12px;font-weight:600;line-height:17px;color:' + LABEL + '}',
      '.dsp-pk-desc{font-size:11px;line-height:15px;color:' + LABEL_3 + ';margin-top:1px}',
      '.dsp-pk-count{font-size:10.5px;color:' + LABEL_3 + ';line-height:17px;white-space:nowrap}',
      '.dsp-pk-tools{padding:2px 12px 6px 34px;display:flex;flex-direction:column;gap:2px}',
      '.dsp-row{display:flex;gap:8px;align-items:flex-start;padding:3px 4px;cursor:pointer;border-radius:6px}',
      '.dsp-row:hover{background:' + HOVER + '}',
      '.dsp-row[data-hidden="true"] .dsp-name{color:' + LABEL_3 + ';text-decoration:line-through}',
      '.dsp-name{font-family:' + MONO + ';font-size:11px;color:' + LABEL + ';line-height:15px;word-break:break-all}',
      '.dsp-desc{font-size:10.5px;line-height:14px;color:' + LABEL_3 + ';margin-top:1px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
      '.dsp-foot{display:flex;align-items:center;gap:8px;padding:8px 12px;border-top:1px solid ' + BORDER + ';font-size:11px;color:' + LABEL_2 + '}',
      '.dsp-err{padding:8px 12px;font-size:11px;color:#d14343;background:rgba(209,67,67,.08)}',
      '.dsp-empty{padding:18px 12px;text-align:center;font-size:11px;color:' + LABEL_3 + '}',
      '.dsp-hero{position:fixed;right:24px;bottom:150px;z-index:55;display:flex;flex-direction:column;align-items:flex-end;pointer-events:none}',
      '.dsp-hero>*{pointer-events:auto}',
    ].join('\n')

    function ensureStyle() {
      if (typeof document === 'undefined') return
      if (document.getElementById(STYLE_ID) !== null) return
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = CSS
      document.head.appendChild(style)
    }

    async function requestJson(url, init) {
      const response = await fetch(url, init)
      let body = null
      try { body = await response.json() } catch (error) { body = null }
      if (!response.ok) {
        const message = body && typeof body.error === 'string' ? body.error : 'HTTP ' + response.status
        throw new Error(message)
      }
      return body
    }

    function loadSession(sessionId) {
      return requestJson(ROUTE + '?session=' + encodeURIComponent(sessionId), { headers: { accept: 'application/json' } })
    }

    function loadPending() {
      return requestJson(ROUTE + '?scope=pending', { headers: { accept: 'application/json' } })
    }

    function postState(payload) {
      return requestJson(ROUTE, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
    }

    function namesOf(list) {
      const set = new Set()
      if (Array.isArray(list)) for (const entry of list) if (typeof entry === 'string') set.add(entry)
      return set
    }

    function packsOf(data) {
      return data && Array.isArray(data.packages) ? data.packages : []
    }

    function toolsOfPack(pack) {
      return pack && Array.isArray(pack.tools) ? pack.tools : []
    }

    const PRESETS = [
      { label: '生图会话', keep: ['core', 'image'], hint: '只留生图与核心' },
      { label: '纯聊天', keep: ['core'], hint: '只留核心对话' },
      { label: '查资料', keep: ['core', 'search'], hint: '核心 + 联网检索' },
      { label: '全开', keep: null, hint: '不做任何隐藏' },
    ]

    function ToolRow(props) {
      const tool = props.tool
      const hidden = props.hidden
      const busy = props.busy
      return h('label', {
        className: 'dsp-row',
        'data-hidden': hidden ? 'true' : 'false',
        title: tool.description || tool.name,
      }, [
        h('input', {
          key: 'cb',
          type: 'checkbox',
          checked: !hidden,
          disabled: busy,
          onChange: function () { props.onToggle(tool.name) },
          style: { marginTop: '2px', accentColor: ACCENT, cursor: 'pointer' },
        }),
        h('div', { key: 'body', style: { minWidth: 0, flex: 1 } }, [
          h('div', { key: 'n', className: 'dsp-name' }, tool.name),
          tool.description ? h('div', { key: 'd', className: 'dsp-desc', title: tool.description }, tool.description) : null,
        ]),
      ])
    }

    function PackBlock(props) {
      const pack = props.pack
      const hiddenSet = props.hiddenSet
      const members = toolsOfPack(pack)
      const hiddenCount = members.filter(function (name) { return hiddenSet.has(name) }).length
      const allHidden = members.length > 0 && hiddenCount === members.length
      const someHidden = hiddenCount > 0 && !allHidden
      const expanded = props.expanded
      const boxRef = React.useRef(null)
      React.useEffect(function () {
        if (boxRef.current !== null) boxRef.current.indeterminate = someHidden
      }, [someHidden, hiddenSet])
      const toolMap = props.toolMap
      return h('div', { className: 'dsp-pack' }, [
        h('div', {
          key: 'head',
          className: 'dsp-pk-head',
          'data-hidden': allHidden ? 'all' : 'none',
          onClick: function () { props.onExpand(pack.id) },
          title: expanded ? '收起包内工具' : '展开看包内工具',
        }, [
          h('input', {
            key: 'cb',
            ref: boxRef,
            type: 'checkbox',
            checked: members.length > 0 && hiddenCount === 0,
            disabled: props.busy || pack.always === true || members.length === 0,
            onChange: function () { props.onTogglePack(pack) },
            onClick: function (event) { event.stopPropagation() },
            style: { marginTop: '2px', accentColor: ACCENT, cursor: 'pointer' },
          }),
          h('div', { key: 'body', style: { flex: 1, minWidth: 0 } }, [
            h('div', { key: 'n', className: 'dsp-pk-name' }, String(pack.emoji || '📦') + ' ' + String(pack.name || pack.id)),
            pack.desc ? h('div', { key: 'd', className: 'dsp-pk-desc' }, pack.desc) : null,
          ]),
          h('div', { key: 'c', className: 'dsp-pk-count' }, members.length === 0 ? '0 个' : String(members.length - hiddenCount) + '/' + String(members.length)),
        ]),
        expanded && members.length > 0
          ? h('div', { key: 'tools', className: 'dsp-pk-tools' }, members.map(function (name) {
              const tool = toolMap.get(name) || { name: name, description: '' }
              return h(ToolRow, {
                key: name,
                tool: tool,
                hidden: hiddenSet.has(name),
                busy: props.busy || pack.always === true,
                onToggle: props.onToggleTool,
              })
            }))
          : null,
        expanded && members.length === 0
          ? h('div', { key: 'empty', className: 'dsp-pk-tools' }, h('div', { className: 'dsp-sub' }, '这个能力包目前没有已安装的工具。'))
          : null,
      ])
    }

    function Panel(props) {
      const mode = props.mode === 'pending' ? 'pending' : 'session'
      const sessionId = typeof props.sessionId === 'string' ? props.sessionId : ''
      const onChanged = typeof props.onChanged === 'function' ? props.onChanged : function () {}
      const [data, setData] = React.useState(null)
      const [error, setError] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [query, setQuery] = React.useState('')
      const [onlyHidden, setOnlyHidden] = React.useState(false)
      const [expanded, setExpanded] = React.useState(null)

      const load = React.useCallback(function () {
        if (mode === 'session' && sessionId.length === 0) return Promise.resolve()
        setBusy(true)
        const pendingLoad = mode === 'pending' ? loadPending() : loadSession(sessionId)
        return pendingLoad.then(function (next) {
          setData(next)
          setError('')
          onChanged()
        }).catch(function (problem) {
          setError(String(problem && problem.message ? problem.message : problem))
        }).finally(function () { setBusy(false) })
      }, [mode, sessionId, onChanged])

      React.useEffect(function () {
        ensureStyle()
        load()
      }, [load])

      const save = React.useCallback(function (payload) {
        setBusy(true)
        postState(payload).then(function (next) {
          if (next && Array.isArray(next.tools)) setData(next)
          setError('')
          onChanged()
        }).catch(function (problem) {
          setError(String(problem && problem.message ? problem.message : problem))
        }).finally(function () { setBusy(false) })
      }, [onChanged])

      const tools = data && Array.isArray(data.tools) ? data.tools : []
      const toolMap = new Map()
      for (const tool of tools) toolMap.set(tool.name, tool)
      const hiddenSet = namesOf(data && data.hiddenTools)
      const packs = packsOf(data)
      const allNames = tools.map(function (tool) { return tool.name })

      const persist = React.useCallback(function (names) {
        const hidden = allNames.filter(function (name) { return names.has(name) })
        if (mode === 'pending') save({ target: 'pending', hidden: hidden })
        else save({ session: sessionId, hidden: hidden })
      }, [allNames, mode, save, sessionId])

      const toggleTool = React.useCallback(function (name) {
        const next = new Set(hiddenSet)
        if (next.has(name)) next.delete(name)
        else next.add(name)
        persist(next)
      }, [hiddenSet, persist])

      const togglePack = React.useCallback(function (pack) {
        const members = toolsOfPack(pack)
        if (members.length === 0) return
        const hiddenHere = members.filter(function (name) { return hiddenSet.has(name) }).length
        const next = new Set(hiddenSet)
        const showAll = hiddenHere === members.length
        for (const name of members) {
          if (showAll) next.delete(name)
          else next.add(name)
        }
        persist(next)
      }, [hiddenSet, persist])

      const applyPreset = React.useCallback(function (preset) {
        if (preset.keep === null) {
          persist(new Set())
          return
        }
        const keep = new Set(preset.keep)
        const next = new Set()
        for (const pack of packs) {
          if (keep.has(pack.id) || pack.always === true) continue
          for (const name of toolsOfPack(pack)) next.add(name)
        }
        persist(next)
      }, [packs, persist])

      const needle = query.trim().toLowerCase()
      const shownPacks = onlyHidden
        ? packs.filter(function (pack) { return pack.hiddenCount > 0 })
        : packs
      const visiblePacks = needle.length === 0 ? shownPacks : shownPacks.filter(function (pack) {
        if (String(pack.name || '').toLowerCase().indexOf(needle) >= 0) return true
        if (String(pack.desc || '').toLowerCase().indexOf(needle) >= 0) return true
        return toolsOfPack(pack).some(function (name) { return name.toLowerCase().indexOf(needle) >= 0 })
      })
      const packIds = visiblePacks.map(function (pack) { return pack.id })
      const openId = expanded !== null ? expanded : (needle.length > 0 && packIds.length > 0 ? packIds[0] : null)

      const hiddenCount = hiddenSet.size
      const total = tools.length
      const title = mode === 'pending' ? '下一个新会话的工具' : '本会话的工具包'
      const sub = total === 0
        ? '读取中…'
        : (hiddenCount === 0 ? '全部可见 · ' + String(total) + ' 个工具' : String(hiddenCount) + ' 个已隐藏 · ' + String(total - hiddenCount) + '/' + String(total) + ' 可见')

      const note = mode === 'pending'
        ? '这里设置的只作用于「下一个新建的顶层会话」，它创建时就固化下来，第一个请求就只有这些工具；子代理和已存在的会话不受影响。'
        : (data && data.source === 'default'
          ? '这个会话还没单独设置，当前跟随「新会话默认」；在这里改动会为它单独生效。'
          : (data && data.source === 'pending'
            ? '已套用你为这个会话预设的工具集，从现在起它单独固定下来。'
            : '只影响这一个会话；取消勾选的工具模型立刻看不到。'))

      const parentNote = mode === 'session' && data && data.source === 'parent' && typeof data.parentSession === 'string'
        ? '这是子代理会话，当前继承父会话的工具集；在这里改动会为它单独生效。'
        : ''
      const pendingNote = mode === 'session' && data && data.pending && data.pending.active === true
        ? '已为下一个新会话预设隐藏 ' + String(data.pending.hiddenCount) + ' 个工具。'
        : ''

      const presetRow = h('div', { key: 'presets', className: 'dsp-presets' }, PRESETS.map(function (preset) {
        return h('button', {
          key: preset.label,
          type: 'button',
          className: 'dsp-chip',
          disabled: busy,
          title: preset.hint,
          onClick: function () { applyPreset(preset) },
        }, preset.label)
      }))

      return h('div', { className: props.fixed ? 'dsp-panel dsp-panel-fixed' : 'dsp-panel', role: 'dialog', 'aria-label': title }, [
        h('div', { key: 'head', className: 'dsp-head' }, [
          h('div', { key: 't', style: { flex: 1, minWidth: 0 } }, [
            h('div', { key: 'a', className: 'dsp-title' }, title),
            h('div', { key: 'b', className: 'dsp-sub' }, sub),
          ]),
          h('button', { key: 'x', className: 'dsp-link', onClick: function () { props.onClose() }, title: '关闭' }, '关闭'),
        ]),
        h('div', { key: 'tools', className: 'dsp-tools' }, [
          h('input', {
            key: 'q',
            className: 'dsp-input',
            placeholder: '搜能力包或工具名',
            value: query,
            onChange: function (event) { setQuery(event.target.value) },
          }),
          h('button', { key: 'all', className: 'dsp-link', disabled: busy, onClick: function () { persist(new Set()) }, title: '全部可见' }, '全开'),
          h('button', { key: 'none', className: 'dsp-link', disabled: busy, onClick: function () { persist(namesOf(allNames)) }, title: '除核心工具外全部隐藏' }, '全关'),
          h('button', {
            key: 'hidden',
            className: 'dsp-link',
            'data-on': onlyHidden ? 'true' : 'false',
            title: '只看已经隐藏的包',
            onClick: function () { setOnlyHidden(!onlyHidden) },
          }, onlyHidden ? '只看已隐藏 ✓' : '只看已隐藏'),
        ]),
        presetRow,
        h('div', { key: 'note', className: 'dsp-note' }, [note, parentNote, pendingNote].filter(function (part) { return part.length > 0 }).join(' ')),
        error.length > 0 ? h('div', { key: 'err', className: 'dsp-err' }, error) : null,
        mode === 'session' && data && Array.isArray(data.sessionHiddenTools)
          ? h('div', { key: 'reset', className: 'dsp-note' }, [
              h('span', { key: 't' }, '这个会话已有单独设置。'),
              h('button', { key: 'b', className: 'dsp-link', onClick: function () { save({ session: sessionId, reset: true }) } }, '恢复跟随默认'),
            ])
          : null,
        h('div', { key: 'list', className: 'dsp-list' }, visiblePacks.length === 0
          ? h('div', { className: 'dsp-empty' }, busy ? '读取中…' : '没有匹配的能力包')
          : visiblePacks.map(function (pack) {
              return h(PackBlock, {
                key: pack.id,
                pack: pack,
                hiddenSet: hiddenSet,
                toolMap: toolMap,
                busy: busy,
                expanded: openId === pack.id,
                onExpand: function (id) { setExpanded(openId === id ? null : id) },
                onTogglePack: togglePack,
                onToggleTool: toggleTool,
              })
            })),
        h('div', { key: 'foot', className: 'dsp-foot' }, [
          h('span', { key: 'saved', style: { whiteSpace: 'nowrap', color: LABEL_3 } }, data && data.estimatedSavedTokens > 0 ? '约省 ' + String(data.estimatedSavedTokens) + ' token' : '未省 token'),
          h('span', { key: 'hint', style: { flex: 1 } }, mode === 'pending'
            ? '设好之后直接开新会话即可，预设只生效一次。'
            : '想少读上下文时，先在新会话页设好工具，再开始对话。'),
        ]),
      ])
    }

    function Picker(props) {
      const sessionId = props && typeof props.sessionId === 'string' ? props.sessionId : ''
      const [open, setOpen] = React.useState(false)
      const [hiddenCount, setHiddenCount] = React.useState(0)
      const wrapRef = React.useRef(null)

      React.useEffect(function () { ensureStyle() }, [])

      const refresh = React.useCallback(function () {
        if (sessionId.length === 0) return
        loadSession(sessionId).then(function (next) {
          setHiddenCount(typeof next.hiddenCount === 'number' ? next.hiddenCount : 0)
        }).catch(function () {})
      }, [sessionId])

      React.useEffect(function () { refresh() }, [refresh])

      React.useEffect(function () {
        if (!open) return undefined
        function onPointerDown(event) {
          const wrap = wrapRef.current
          if (wrap !== null && event.target instanceof Node && !wrap.contains(event.target)) setOpen(false)
        }
        function onKeyDown(event) {
          if (event.key === 'Escape') setOpen(false)
        }
        document.addEventListener('mousedown', onPointerDown)
        document.addEventListener('keydown', onKeyDown)
        return function () {
          document.removeEventListener('mousedown', onPointerDown)
          document.removeEventListener('keydown', onKeyDown)
        }
      }, [open])

      return h('div', { className: 'dsp-wrap', ref: wrapRef }, [
        h('button', {
          key: 'btn',
          type: 'button',
          className: 'dsp-btn',
          disabled: sessionId.length === 0,
          'data-open': open ? 'true' : 'false',
          title: '这个会话里，模型能看到哪些能力包 / 工具',
          onClick: function () { setOpen(!open) },
        }, [
          h('span', { key: 'icon', 'aria-hidden': 'true' }, '🧩'),
          h('span', { key: 'label' }, '工具包'),
          hiddenCount > 0 ? h('span', { key: 'badge', className: 'dsp-badge' }, String(hiddenCount)) : null,
        ]),
        open
          ? h(Panel, {
              key: 'panel',
              mode: 'session',
              sessionId: sessionId,
              onClose: function () { setOpen(false) },
              onChanged: refresh,
            })
          : null,
      ])
    }

    /** 设置页里的全局入口：不用开会话也能改「下一个新会话」的工具集。 */
    function SettingsItem() {
      const [open, setOpen] = React.useState(false)
      const [info, setInfo] = React.useState(null)
      React.useEffect(function () { ensureStyle() }, [])
      const refresh = React.useCallback(function () {
        loadPending().then(function (next) { setInfo(next) }).catch(function () {})
      }, [])
      React.useEffect(function () { refresh() }, [refresh])
      const active = info && info.pending && info.pending.active === true
      const count = info && info.pending && typeof info.pending.hiddenCount === 'number' ? info.pending.hiddenCount : 0
      let host = null
      if (open) {
        const panel = h(Panel, { mode: 'pending', fixed: true, onClose: function () { setOpen(false) }, onChanged: refresh })
        try {
          const reactDom = require('react-dom')
          host = typeof document !== 'undefined' && reactDom && typeof reactDom.createPortal === 'function'
            ? reactDom.createPortal(panel, document.body)
            : panel
        } catch (error) {
          host = panel
        }
      }
      return h(React.Fragment, null, [
        h('div', { key: 'row', style: { display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 0', borderBottom: '1px solid ' + BORDER } }, [
          h('div', { key: 'text', style: { flex: 1, minWidth: 0 } }, [
            h('div', { key: 't', style: { fontSize: '13px', fontWeight: 600, color: LABEL } }, '新会话默认工具'),
            h('div', { key: 'd', style: { fontSize: '11.5px', lineHeight: '16px', color: LABEL_3, marginTop: '2px' } },
              active ? '下一个新会话将隐藏 ' + String(count) + ' 个工具（一次性生效）。' : '下一个新会话暂时使用全部工具。'),
          ]),
          h('button', { key: 'b', type: 'button', className: 'dsp-btn', onClick: function () { setOpen(true) } }, '设置'),
        ]),
        host,
      ])
    }

    // hero 区域会随页面状态反复重建，组件内 state 活不过一次重建；打开状态放到模块级。
    let heroOpenState = false
    const heroListeners = new Set()
    function setHeroOpenGlobal(value) {
      heroOpenState = value === true
      for (const listener of heroListeners) {
        try { listener() } catch (error) { /* ignore */ }
      }
    }
    function useHeroOpen() {
      const [open, setOpen] = React.useState(heroOpenState)
      React.useEffect(function () {
        const listener = function () { setOpen(heroOpenState) }
        heroListeners.add(listener)
        listener()
        return function () { heroListeners.delete(listener) }
      }, [])
      return [open, setHeroOpenGlobal]
    }

    /**
     * 把「新会话工具」按钮贴到输入框左下角，尽量和「完全权限」等控件站成同一排；
     * hero 页没有可追加的列表槽，所以只能量输入框的位置自己摆，找不到就退回右下角。
     */
    function useComposerAnchor(enabled) {
      const [pos, setPos] = React.useState(null)
      React.useEffect(function () {
        if (!enabled || typeof document === 'undefined') return undefined
        function measure() {
          try {
            const area = document.querySelector('textarea')
            if (area === null) { setPos(null); return }
            const rect = area.getBoundingClientRect()
            if (!(rect.width > 120) || !(rect.bottom > 0)) { setPos(null); return }
            setPos({ left: Math.round(rect.left + 10), top: Math.round(rect.bottom + 8) })
          } catch (error) {
            setPos(null)
          }
        }
        measure()
        const timer = setInterval(measure, 700)
        window.addEventListener('resize', measure)
        return function () {
          clearInterval(timer)
          window.removeEventListener('resize', measure)
        }
      }, [enabled])
      return pos
    }

    /** 新会话空白页的浮层：给「下一个新会话」预设工具集。 */
    function HeroLauncher() {
      const [open, setOpen] = useHeroOpen()
      const [info, setInfo] = React.useState(null)
      const anchor = useComposerAnchor(!open)

      React.useEffect(function () { ensureStyle() }, [])

      const refresh = React.useCallback(function () {
        loadPending().then(function (next) { setInfo(next) }).catch(function () {})
      }, [])

      React.useEffect(function () { refresh() }, [refresh])

      const hiddenCount = info && info.pending && typeof info.pending.hiddenCount === 'number' ? info.pending.hiddenCount : 0
      const active = info && info.pending && info.pending.active === true

      let portalHost = null
      if (open) {
        const panel = h(Panel, {
          key: 'panel',
          mode: 'pending',
          fixed: true,
          onClose: function () { setOpen(false) },
          onChanged: refresh,
        })
        try {
          const reactDom = require('react-dom')
          if (reactDom !== null && typeof reactDom === 'object' && typeof reactDom.createPortal === 'function' && typeof document !== 'undefined') {
            portalHost = reactDom.createPortal(panel, document.body)
          } else {
            portalHost = panel
          }
        } catch (error) {
          portalHost = panel
        }
      }

      const anchorStyle = anchor === null ? null : { left: String(anchor.left) + 'px', top: String(anchor.top) + 'px', right: 'auto', bottom: 'auto' }
      return h('div', { className: 'dsp-hero', style: anchorStyle }, [
        h('button', {
          key: 'btn',
          type: 'button',
          className: 'dsp-btn',
          'data-open': open ? 'true' : 'false',
          title: '给下一个新会话预先选好工具，开新会话时就不用先读全量工具说明',
          onClick: function () { setHeroOpenGlobal(!open) },
        }, [
          h('span', { key: 'icon', 'aria-hidden': 'true' }, '🧩'),
          h('span', { key: 'label' }, active ? '新会话已预设' : '新会话工具'),
          hiddenCount > 0 ? h('span', { key: 'badge', className: 'dsp-badge' }, String(hiddenCount)) : null,
        ]),
        portalHost,
      ])
    }

    /** hero.frame 是 HOC 槽：必须原样渲染 children，只在空白页追加浮层。 */
    function HeroFrame(props) {
      const children = props ? props.children : null
      const hero = props ? props.hero === true : false
      return h(React.Fragment, null, children, hero ? h(HeroLauncher, { key: 'launcher' }) : null)
    }

    return {
      inject: ['slots'],
      apply: function (ctx) {
        ensureStyle()
        // 和「完全权限 / 计划模式」同一排：挂在输入框左侧的 list 槽。
        ctx.slots.inject('conversation.input.left', function () {
          return ctx.slots.register({
            name: 'conversation.input.left',
            id: 'session-plugin-picker',
            order: 40,
            inject: function (sessionId) { return { sessionId: typeof sessionId === 'string' ? sessionId : '' } },
          }, Picker)
        })
        ctx.slots.inject('settings.general.item', function () {
          return ctx.slots.register({ name: 'settings.general.item', id: 'session-plugin-picker', order: 30 }, SettingsItem)
        })
        ctx.slots.inject('conversation.hero.frame', function () {
          return ctx.slots.register({ name: 'conversation.hero.frame', id: 'session-plugin-picker.hero', order: 60 }, HeroFrame)
        })
      },
    }
  },
})
