# 让本地插件跟上 DSH 版本更新

DSH 目前按 `0.x` 发布，`rc` 之间也会有破坏性改动（例如 `0.3.0-rc.1` 把 `ctx.tools.resolve()`
换成注册表的 `tools.restrict({ allow \| deny })`，`ctx.tools.schemas()` 直接消失）。
插件的「适应版本更新」不是一次性任务，而是一套可重复的动作。下面按性价比排序。

## 1. 在 package.json 里声明 `engines.dsh`（唯一的自动护栏）

```json
"engines": { "dsh": ">=0.3.0-rc.1 <0.4.0-0", "node": ">=20" }
```

- DSH 装载插件前会校验这条范围，不满足就**不激活**并给出 incompatible-version 提示，
  而不是让插件在半坏的 API 上运行、报一堆看不懂的错。
- 用**闭区间上界**（`<0.4.0-0`）。写 `>=0.2.0` 等于承诺「未来所有版本都兼容」，
  而这正是升级后插件静默失效的根源。
- 升级 DSH 后先改这行，再改代码：先让宿主明确告诉你「这里需要人管」。
- 语义化版本上的做法：宿主 API 破坏 → 插件主版本 +1（本项目 `0.3.0` → `0.4.0`），
  这样旧 DSH 用户不会被 pnpm 自动拉到一个跑不起来的新版。

## 2. 别猜 API —— 读装在你机器上的那份实现

DSH 的实现就在安装目录里，永远以它为准，不要凭记忆或旧文档写：

```powershell
$env:DSH_INSTALL_DIR      # …\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh
$env:DSH_NODE_EXECUTABLE  # 桌面版：…\DeepSeek Harness.exe（配 ELECTRON_RUN_AS_NODE=1 当 node 用）
```

- 源码在 `node_modules/@deepseek-ai/dsh-*/src/`，`lib/` 是编译产物；`src` 更好读。
- 找接口先 `grep` 方法名，再看它的 JSDoc（DSH 的注释里常直接写明「什么情况下会抛错」）。
  本次迁移就是靠 `dsh-tools/src/index.ts` 的 `restrict()` 注释确认：上下文必须 scoped、
  空过滤器会抛 `restrict({}) is a no-op`、`run_code` 不许出现在名单里。
- 也可以直接让会话里的 AI 读：`dsh-doc` 技能就是干这个的（查功能/配置/插件/API/Cordis），
  升级后排查用 `dsh-upgrade-plugin` 技能。

## 3. 把「宿主契约」和「业务逻辑」分开，并给契约留退路

本次改造的分层方式，值得照抄：

- 一层薄适配器只跟宿主讲话（`agent/created` 事件、`agent.ctx.tools.restrict`、
  `ctx.tools.getAll`）；业务逻辑（会话记录、pending 预设、能力包分组）完全不碰宿主 API，
  所以换 API 时只改适配器。
- 适配器对可选能力做**特性探测 + 降级**：`agent.ctx.tools.restrict` 不存在就打一条 warn 跳过，
  不让整个插件崩掉；`agent/disposed` 之类的事件监听失败不影响主流程。
- 能力缺失要**可见**（日志/面板提示），不要静默失效——静默失效是升级后最难查的 bug。

## 4. 用假宿主跑单元测试，用真宿主跑冒烟

`test/smoke.mjs` 就是「假宿主」：手写一个 mock `tools`（只有 `getAll/register`，每个 agent
带 `ctx.tools.restrict({ deny })` 记录），把状态机、pending、子代理继承、自动分组全跑一遍。
**改宿主 API 时先改 mock，再改实现**，测试全绿说明契约理解自洽。

它跑起来不需要真宿主：

```powershell
$env:ELECTRON_RUN_AS_NODE=1
& $env:DSH_NODE_EXECUTABLE test/smoke.mjs   # 期望最后一行 ALL GREEN
```

真宿主验证仍然要做一次（mock 证明不了 `restrict` 真的能挡住模型）：

1. `dsh plugin add link <本地目录>`，重启桌面端；
2. 会话里关掉一个工具，让模型自述它能看见哪些工具，确认被关掉的确实不在；
3. 子代理再问一遍，确认继承生效。

## 5. 升级 DSH 后的固定流程

1. `dsh --version` 看现在跑的是哪版；
2. 该插件是否还在加载？`~/.dsh/profiles/<profile>/` 下看 profile 的装载日志，
   或直接看设置里的插件列表有没有报 incompatible / 加载失败；
3. 读新版的 `src/` 找到被替换的接口（`grep` 旧方法名，通常会看到删除或改名）；
4. 改 `engines.dsh` → 改适配器 → 改 mock → 跑 `test/smoke.mjs` → 真宿主冒烟；
5. 需要兼容**两个** DSH 大版本时，用特性探测做双分支，而不是发两个包：
   ```js
   const restrict = agent?.ctx?.tools?.restrict?.bind(agent.ctx.tools)
   if (restrict) restrict({ deny: names })
   else legacyResolveGate?.({ hidden: names })   // 旧宿主走旧路
   ```
   分支只在**确实还有用户在旧版**时才保留，否则删干净更省事。

## 6. 生态工具（不用自己造轮子）

- `dsh plugin add` / `dsh plugin --profile <p> list`：装了什么、装在哪；
- `dsh-market`：社区插件源，同版本冲突、兼容性问题常有人已经踩过；
- 技能 `dsh-doc`（查当前安装版的事实）、`dsh-upgrade-plugin`（升级后插件失效的排查与重启用）、
  `dsh-plugin-release`（发版）。

## 本次迁移记录（0.3.0 → 0.4.0）

| 旧（< 0.3.0） | 新（>= 0.3.0-rc.1） |
| --- | --- |
| `ctx.tools.resolve(context)` 包一层过滤 | `agent.ctx.tools.restrict({ deny })`（返回精确 disposer） |
| `ctx.tools.schemas()` 列工具 | `ctx.tools.getAll(scope?)` 返回 ToolDefinition（`{name,description,parameters,…}`） |
| 无稳定时机拿到会话 | `ctx.on('agent/created')` / `ctx.on('agent/disposed')` |
| 只在被调用时懒解析 | 状态一变就对所有活动 agent 重算并重新 restrict（集合不变则跳过） |

两个坑：

- 全量重扫时**不要顺手消费** pending 预设（解析时传 `consume = false`），否则「下一个新会话」
  会被任意一个符合条件的活动会话吃掉；
- `restrict()` 挂在 `agent.ctx` 上，用根 `ctx.tools` 调用会抛
  `tools.restrict() requires a scoped context (agent.ctx)`。
