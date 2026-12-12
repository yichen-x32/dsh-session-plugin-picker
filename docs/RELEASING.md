# 发布流程 / Releasing

本项目同时发布到三个地方：GitHub 仓库、npm 包、DSH 插件市场（awesome-dsh-plugin）。

## 0. 一次性准备

- `gh auth status` 显示已登录 `yichen-x32`（需要 `repo`、`workflow` scope）。
- `npm whoami` 显示已登录 npm 账号（包名 `dsh-session-plugin-picker` 归属该账号）。
- 本机没有 git 时，用 `gh` 建仓库 + Node 的 `isomorphic-git` 推送（见文末「没有 git 的机器」）。

## 1. 改版本

编辑 `package.json` 的 `version`（语义化版本），并同步 README 里提到的能力/行为变更。

```bash
cd session-plugin-picker
npm run check          # index.js / client.js 语法
node test/smoke.mjs    # 全部断言应为 ALL GREEN
```

（`npm run check` / `npm test` 若不存在，直接 `node --check index.js && node --check client.js`。）

## 2. 提交并打 tag

```bash
git add -A
git commit -m "release: v0.3.0"
git tag v0.3.0
git push origin main
git push --tags
```

## 3. 发布 npm（先于 GitHub Release）

```bash
npm pack --dry-run     # 确认只打包 index.js client.js cordis.patch.yml README.md LICENSE
npm publish            # publishConfig.access = public
npm view dsh-session-plugin-picker version dist.tarball
```

注意：npm 上 24 小时内新发布的版本，pnpm 会跳过（`minimumReleaseAge`），
所以刚发布后想立刻验证安装，要写死版本：`dsh plugin add dsh-session-plugin-picker@0.3.0`。

## 4. GitHub Release

```bash
gh release create v0.3.0 --title "v0.3.0" --notes-file <(printf '%s\n' "- 变更 1" "- 变更 2")
```

不挂 tarball 附件：安装走 npm，附件只会过期。

## 5. 插件市场（awesome-dsh-plugin）

仓库 `awesome-dsh-plugin/awesome-dsh-plugin`，每个插件一个 `data/plugins/<owner>__<repo>.yml`：

```yaml
url: https://github.com/yichen-x32/dsh-session-plugin-picker
name: yichen-x32/dsh-session-plugin-picker
category: tools
description:
  en: "单行英文描述（含冒号+空格必须整行加引号）"
  zh: 单行中文描述
```

- 文件名必须等于 url 推出的 slug：`yichen-x32__dsh-session-plugin-picker.yml`。
- `category` 必须在白名单里（agi/ui/usage/theme/model/identity/session/tools/wsl/browser/vision/voice/docs/skill/workflow/git/notify/dev/security/remote/market/fun）。
- 只提交这一个文件，不要改任何 README（README 由 `scripts/generate-readme.mjs` 生成）。
- 仓库需创建满 1 天、打 `dsh-plugin` topic；gate 每天自动重跑，先开 PR 等它变绿即可。

## 6. 验证

```bash
dsh plugin add dsh-session-plugin-picker@0.3.0 --profile publish-check
# 新窗口应出现 🧩 工具包；GET /session-plugins/api?session=<id> 的 hiddenCount 正常
dsh plugin remove dsh-session-plugin-picker --profile publish-check
```

## 7. 另外两个目录（社区收录，各自开 PR）

除 awesome-dsh-plugin 之外，本插件也登记在两个社区目录。三者互不依赖，发版后各自更新：

### Oh-My-DSH（like-study1/Oh-My-DSH）

- 唯一允许手改的文件是 `data/curated.json`（`PLUGINS.md`、`data/plugins.json`、`README.md` 都是生成物，改了会被要求回退）。
- 结构：`{"min_stars": 3, "overrides": {"<plugin>": {"repo", "category", "note", "keep"}}}`，key 按字母序。
- `category` 白名单：channel/vision/browser/webui/skin/agent/code/data/devtools/collection/eco。
- star 数低于 `min_stars` 时必须写 `"keep": true`，否则会被自动剔除。
- 当前条目：`dsh-session-plugin-picker` → `devtools`，`keep: true`。

### dsh-plugin-radar（AdamPlatin123/dsh-plugin-radar）

- 登记表是 `PLUGINS.md` 的「## 🔌 单插件」表，4 列：插件 / 仓库（markdown 链接）/ 说明 / 运行级。
- 运行级取值：`待测`、`agent`、`✅`、`✅(自报)`；新条目从 `待测` 起步，往表末尾追加一行。
- 未在 `PLUGINS.md` 登记的插件，会被每日 02:00 的 `dsh-plugin` topic 扫描收进 `PLUGINS-ALL.md`（全量轨），但登记轨仍需自己开 PR。

### 提交流程（两个目录通用）

```bash
# fork 已存在；先同步 fork 的 main
gh api -X POST repos/yichen-x32/<repo>/merge-upstream -f branch=main
# Contents API 不会自动建分支，必须先建 ref
BASE=$(gh api repos/yichen-x32/<repo>/git/ref/heads/main --jq .object.sha)
gh api -X POST repos/yichen-x32/<repo>/git/refs -f ref=refs/heads/<branch> -f sha=$BASE
# 再用 Contents API PUT 文件（body 里的 branch 指向新分支），最后建 PR
gh api -X POST repos/<upstream-owner>/<repo>/pulls --input <pr.json>
```

- 验收：`gh pr view <n> --repo <owner>/<repo> --json files,changedFiles` 应为 1 个文件、只有新增行。
- 已知 PR：awesome-dsh-plugin #22566、Oh-My-DSH #56、dsh-plugin-radar #2149。

## 没有 git 的机器

本机未安装 git 时用 Node 的 `isomorphic-git`：

1. `gh repo create yichen-x32/dsh-session-plugin-picker --public`
2. `npm i isomorphic-git@1` 到临时目录，写脚本 `git.init({defaultBranch:'main'})` → `git.add` → `git.commit({author:{name:'yichen-x32',email:'yichen-x32@users.noreply.github.com'}})` → `git.push({force:true, onAuth:()=>({username:'x-access-token',password:token})})`，token 取 `gh auth token`。
3. 必须用 `node --use-system-ca` 运行（本机 TLS 有代理根证书，否则 `UNABLE_TO_VERIFY_LEAF_SIGNATURE`）。


## npm 发布踩过的坑（本机实测）

1. **PowerShell 拦 npm.ps1**：直接敲 `npm ...` 会报 `因为在此系统上禁止运行脚本 …PSSecurityException`。一律用 `D:/Program Files/nodejs/npm.cmd`（或 `cmd /c npm ...`），或当前会话 `Set-ExecutionPolicy -Scope Process Bypass`。
2. **token 赋值必须整体加引号**：`npm.cmd config set "//registry.npmjs.org/:_authToken=npm_xxx" --location=user`。漏引号会把占位符原样写进 `~/.npmrc`，之后报 `Bearer 粘贴你的token is not a legal HTTP header value`。也可用 granular token（勾 publish 权限，或勾 bypass 2FA 免得 EOTP）。
3. **新包首发会出现 `0.0.0-stage`**：对从未发布过的包名做 staged publish 时，npm 先发一个 "Temporary package placeholder for staged publishing"，真实版本要批准后才公开。这不是失败：`npm stage list` 看待批版本、`npm stage approve` 批准；也可以直接 `GET https://registry.npmjs.org/<pkg>/<version>` 核实。需要 npm CLI ≥ 11.15.0 / Node ≥ 22.14.0。
4. **packument 有传播延迟**：刚 publish 完 `npm view <pkg> version` 可能 404 或只返回占位版，等几十秒再查；`npm view <pkg>@<version> dist.tarball` 应指向 registry.npmjs.org。
5. **pnpm 的 24 小时规则**：`dsh plugin add` 走 pnpm，新版本 24h 内默认被挡。写成 `dsh plugin --profile x add <pkg>@<ver>` 后，pnpm 会自动把该版本记进 profile 的 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude`，不需要额外参数。
6. **`--profile` 必须写在子命令之前**：`dsh plugin --profile publish-check add <pkg>`；写成 `dsh plugin add --profile ...` 会报 `required option --profile <name> not specified`。
7. **不要试图再起一个 web profile 做验证**：`dsh --profile x web --port N` 在本机静默不绑定端口（可能被单实例锁挡住）。验证方式：`dsh --profile x --dump-config` 看插件层是否就位，再把已安装目录里的 index.js/client.js 拷到临时目录、配 `test/smoke.mjs` 进程内跑（本插件 ALL GREEN），或用 `GET /session-plugins/api?scope=pending` 量能力包数量。
