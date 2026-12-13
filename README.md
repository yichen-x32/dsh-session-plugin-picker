# dsh-session-plugin-picker

Per-conversation capability picker for the [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness):
each session decides which tools its model can see, grouped into capability packs, without touching
the global profile. A 🧩 button sits next to the permission control in the composer (and on the
new-session page), offering per-session on/off switches, presets (image / chat / research), plus
subagent tool inheritance controlled by the main agent through the `subagent_tools` tool.

安装 / Install:

```bash
dsh plugin add dsh-session-plugin-picker
```

Or from source:

```bash
git clone https://github.com/yichen-x32/dsh-session-plugin-picker.git
dsh plugin add link "$(pwd)/dsh-session-plugin-picker"
```

---

给 **单一会话** 决定「模型能看到哪些工具」的面板 —— DeepSeek Harness 插件。

两个入口，一套面板：

- **会话内**：输入框左侧那一排（和「完全权限 / 计划模式」并排）多一个 🧩「工具包」按钮，只影响当前会话；
- **新会话空白页**：同样的按钮贴在输入框左下角，给「下一个新会话」定一份一次性预设，创建会话时固化；
- **设置 → 通用**还有一行「新会话默认工具」，不用打开任何会话也能改。

取消勾选即把该工具从这个会话的模型视野里移除，勾回来立刻恢复。不重启、不改 profile、不影响其它会话。

## 它怎么做到

DSH 里插件是 profile 级装载的，没有「按会话挂载整包插件」的接口。本插件做的是会话级的**能力开关**：
在 `agent/created` 时取该会话的 Agent，用它的 scoped 上下文 `agent.ctx.tools.restrict({ deny })`
把勾掉的工具从模型视野里过滤掉；状态一变就重算并对所有活动会话重新 restrict（集合不变则跳过），
会话销毁时撤销句柄。面板只是这份过滤规则的可视化与持久化。勾掉的工具，模型在该会话里看不到定义、
也调不动——因为过滤发生在工具注册表层，而不是渲染层。

> 需要 DSH `>= 0.3.0-rc.1`。0.3 起 `ctx.tools.resolve()` 被注册表的 `restrict()` 取代，
> 旧版插件（`0.3.0` 及以前）在 0.3.x 上不会生效，请升级到 `0.4.0`。

解析顺序：

```
显式会话记录 > 父会话继承（子代理） > 一次性预设 > 新会话默认 > 全部可见
```

- **一次性预设**：只对 `createdAt >= 预设时间`、且未过期（默认 30 分钟，`pendingTtlMs`）的**新顶层会话**生效；命中一次就固化成该会话的显式记录并清空，不会污染第二个会话。
- **新会话默认**：对之后新建的顶层会话长期生效。
- **子代理**：默认继承父会话的隐藏集合（父会话藏了 `write`，子代理也拿不到），避免「父会话受限、子代理绕过」。要单独放行/收回，用下面的 `subagent_tools`。

## 能力包（把一堆工具讲成人话）

工具按能力包分组，每组有人话说明、可展开看包内具体工具，勾选框是三态（全显 / 全隐 / 部分）：

| 包 | 内容 |
| --- | --- |
| 核心对话 | `run_code` / `meta_search` / `meta_invoke` / `subagent_tools`，**始终可见、关不掉** |
| 生图 | 生成、批量生成、编辑图片、拆图层、取灵感 |
| 视频理解 | 抽帧、找台词、读弹幕、视频索引 |
| 联网检索 | 网页搜索、多引擎合并、抓正文、天气 |
| GitHub | 搜仓库 / 代码 / issue，读仓库与配额 |
| 文件与代码 | 读写文件、grep/glob、跑 shell、切换工作目录 |
| 文档办公 | Office 文档 / PDF |
| 桌面操控 | 截屏、点击、键盘、窗口控制 |
| 学习通 | 课程、刷课、章节测验与作业 |
| 上下文与记忆 | 压缩 / 恢复上下文、缓存检索 |
| 多智能体 | 子代理、消息、团队任务、提问 |
| 其他 | 没被任何包命中的工具 |

**新装的工具会自动归类**：显式包没吃到的工具，按名字自动成组 ——
`mcp__<server>__x` 归成「MCP · server」，`<prefix>_x` 归成 `<prefix>`（`ops`/`office`/`chaoxing` 等有中文别名），
只有零散一个工具的前缀并入「其他」。所以装了新插件、接了新 MCP，不用改配置也能看懂它属于哪一类。

### 预设

`生图会话` = 核心 + 生图，`纯聊天` = 只留核心，`查资料` = 核心 + 联网检索，`全开` = 不做隐藏。
预设只决定隐藏集合；`ask_user_question` / `todo_write` / 文件读写等「必留工具」不会被预设顺手砍掉，
避免出现「生成了图却没法保存」这种尴尬。

## 给子代理派工具（主 AI 用）

插件注册了一个 `subagent_tools` 工具：

```
action: list            列出子代理会话、父会话、当前生效来源
action: get    session  看某个子会话生效的隐藏集合从哪来
action: set    session  用 grant / deny 增量放开或收回工具
action: reset  session  清掉单独设置，回到继承父会话
```

主 AI 可以先 `deny: ["write", "ops_bash"]` 给一个只读子代理，或者 `grant: ["generate_image"]` 给一个生图子代理，
不影响父会话和其它兄弟会话。这就是「子代理的工具由主 AI 决定」的落点。

## 配置

见 `cordis.patch.yml`：

```yaml
config:
  stateFile: <默认 ~/.dsh/session-plugin-picker/state.json>
  reserved: [run_code]        # 永不显示开关的工具
  pendingTtlMs: 1800000       # 一次性预设有效期
  subagentPolicy: inherit     # inherit（默认）| all（子代理不受限）
  packages: [...]             # 整体覆盖能力包定义，match 支持 * 前缀
```

## HTTP 接口

浏览器半部与宿主半部通过 `/session-plugins/api` 通信：

| 请求 | 作用 |
| --- | --- |
| `GET ?session=<id>` | 该会话的生效集合、能力包、压缩量估算、预设 |
| `GET ?scope=pending` | 没有会话时也能列包（空白新会话页用） |
| `GET ?list=1` | 所有在线会话及其生效来源 |
| `POST { session, hidden }` | 直接写该会话的隐藏集合 |
| `POST { session, toggle }` | 翻转单个工具 |
| `POST { session, reset: true }` | 删掉该会话的单独设置 |
| `POST { target: "default", hidden }` | 改新会话默认 |
| `POST { target: "pending", hidden / clear }` | 写 / 清一次性预设 |
| `POST { action: "subagent", session, grant / deny / reset }` | 主 AI 派工具 |

## 状态文件

`~/.dsh/session-plugin-picker/state.json`，v4：

```json
{ "version": 4,
  "defaults": { "hiddenTools": [], "updatedAtMs": 0, "updatedAt": "" },
  "sessions": { "<id>": { "hiddenTools": [], "updatedAt": "", "from": "user|pending|parent-ai" } },
  "pending": { "hiddenTools": [], "atMs": 0, "expiresAtMs": 0, "note": "" } }
```

写入是原子的（先写 `.tmp` 再 `rename`），并且串行排队；`sessions` 超过 500 条时按更新时间淘汰最旧的。
旧版 v2 / v3 状态会被自动读成 v4。

## 安装

```bash
cd ~/.dsh/profiles/desktop
pnpm add file:C:/path/to/session-plugin-picker
```

然后在 profile 的 `cordis.patch.yml` 里按本仓库的 `cordis.patch.yml` 插入一行，重启应用。

## 发布与收录

| 渠道 | 入口 |
| --- | --- |
| npm | `dsh-session-plugin-picker` |
| DSH 插件市场 | [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)（收录 PR #22566） |
| Oh-My-DSH | [like-study1/Oh-My-DSH](https://github.com/like-study1/Oh-My-DSH)（收录 PR #56，`data/curated.json` / devtools） |
| dsh-plugin-radar | [AdamPlatin123/dsh-plugin-radar](https://github.com/AdamPlatin123/dsh-plugin-radar)（登记 PR #2149，`PLUGINS.md` 单插件表） |

各目录的提交规范与发版顺序见 [`docs/RELEASING.md`](docs/RELEASING.md)。

DSH 版本升级后怎么跟着改、`engines.dsh` 怎么钉、测试怎么跑，见
[`docs/COMPAT.md`](docs/COMPAT.md)。

## 已知限制

- 空白新会话页其实带一个草稿 `sessionId`，所以按钮直接挂在 `conversation.input.left`，与「工作区修改 / AI 控制电脑」同排；`conversation.hero.frame` 的浮层只是兜底（槽位被别的插件占满时用它贴着输入框走）。
- 工具描述很长时面板只显示两行，悬停可看全文。
- 面板文案目前只有中文。
