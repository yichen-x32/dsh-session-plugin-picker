# 发布流程 / Releasing

本项目同时发布到三个地方：GitHub 仓库、npm 包、DSH 插件市场（awesome-dsh-plugin）。

## 0. 一次性准备

- `gh auth status` 显示已登录 `yichen-x32`（需要 `repo`、`workflow` scope）。
- `npm whoami` 显示已登录 npm 账号（包名 `dsh-session-plugin-picker` 归属该账号）。
- 本机 git 由 DSH 自带但不在默认 PATH 上，用前先导出（见文末「本机 git：DSH 自带，需要加 PATH」）。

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
git commit -m "release: v0.4.0"
git tag v0.4.0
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
gh release create v0.4.0 --title "v0.4.0" --notes-file <(printf '%s\n' "- 变更 1" "- 变更 2")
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

### 提交流程（备选：gh api，没有本地 clone 时）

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

## 本机 git：DSH 自带，需要加 PATH

这台机器上的 `git` 由 DSH 的 Bash 环境（winuxcmd）自带，版本 `git version 2.56.0.windows.4.niugit`，
但**不在默认 PATH 上**：直接敲 `git --version` 会报 `git: command not found`，
`gh release create` / `gh pr create` 也会报 `unable to find git executable in PATH`（gh 本身在 `C:/Program Files/GitHub CLI/gh.exe`，是好的）。

先把它找出来（中间的 hash 目录随 DSH 版本变化，不要写死）：

```bash
find ~/.dsh/dsh-ops/shells -maxdepth 8 -iname git.exe
# 例：~/.dsh/dsh-ops/shells/niubash-prepared/<hash>/winuxcmd/usr/bin/git.exe
```

每开一个新 shell 先导出，之后 git / gh 都正常：

```bash
GITDIR=~/.dsh/dsh-ops/shells/niubash-prepared/<hash>/winuxcmd/usr/bin
# 给 git 的 PATH 必须是 Windows 风格（分号分隔、反斜杠）。用 /c/... 或冒号分隔时，
# git 的 ! 型 credential helper 会报 "no shell found on PATH"，push 变成 401。
export PATH='C:\Users\<你>\.dsh\dsh-ops\shells\niubash-prepared\<hash>\winuxcmd\usr\bin;C:\Windows\System32;C:\Program Files\GitHub CLI'
"$GITDIR/git.exe" --version                    # git version 2.56.0.windows.4.niugit
"$GITDIR/git.exe" push origin main             # gh 认证由 credential helper 自动带上
"`C:/Program Files/GitHub CLI/gh.exe`" release view v0.4.0 --json tagName,isDraft
```

（PATH 是 Windows 风格时 bash 里按名字找不到 `git` / `gh`，所以要写绝对路径调用；
`GITDIR` 只是给 bash 定位 exe 用。）

## PR 流程（首选真 git）

本机有 git 时，投稿社区目录就按普通 GitHub 流程走：

```bash
gh repo fork <upstream-owner>/<repo> --clone
cd <repo>
git switch -c add-yichen-x32-session-plugin-picker
# 只改允许手改的文件：Oh-My-DSH → data/curated.json；dsh-plugin-radar → PLUGINS.md
git add -A && git commit -m "catalog: add yichen-x32/dsh-session-plugin-picker (devtools)"
git push -u origin add-yichen-x32-session-plugin-picker
gh pr create --base main --head add-yichen-x32-session-plugin-picker \
  --title "catalog: add yichen-x32/dsh-session-plugin-picker (devtools)" \
  --body-file <pr-body.md>
```

§7 里那套 `gh api` + Contents API（先 `git/refs` 建分支，再 `PUT` 文件，最后 `POST pulls`）
是没有本地 clone、或不便在本地开工作目录时的**备选**，不是默认路线；两条路效果一样，同一次投稿只用一条。

## npm 发布踩过的坑（本机实测）

1. **PowerShell 拦 npm.ps1**：直接敲 `npm ...` 会报 `因为在此系统上禁止运行脚本 …PSSecurityException`。一律用 `D:/Program Files/nodejs/npm.cmd`（或 `cmd /c npm ...`），或当前会话 `Set-ExecutionPolicy -Scope Process Bypass`。
2. **token 赋值必须整体加引号**：`npm.cmd config set "//registry.npmjs.org/:_authToken=npm_xxx" --location=user`。漏引号会把占位符原样写进 `~/.npmrc`，之后报 `Bearer 粘贴你的token is not a legal HTTP header value`。也可用 granular token（勾 publish 权限，或勾 bypass 2FA 免得 EOTP）。
3. **新包首发会出现 `0.0.0-stage`**：对从未发布过的包名做 staged publish 时，npm 先发一个 "Temporary package placeholder for staged publishing"，真实版本要批准后才公开。这不是失败：`npm stage list` 看待批版本、`npm stage approve` 批准；也可以直接 `GET https://registry.npmjs.org/<pkg>/<version>` 核实。需要 npm CLI ≥ 11.15.0 / Node ≥ 22.14.0。
4. **packument 有传播延迟**：刚 publish 完 `npm view <pkg> version` 可能 404 或只返回占位版，等几十秒再查；`npm view <pkg>@<version> dist.tarball` 应指向 registry.npmjs.org。
5. **pnpm 的 24 小时规则**：`dsh plugin add` 走 pnpm，新版本 24h 内默认被挡。写成 `dsh plugin --profile x add <pkg>@<ver>` 后，pnpm 会自动把该版本记进 profile 的 `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude`，不需要额外参数。
6. **`--profile` 必须写在子命令之前**：`dsh plugin --profile publish-check add <pkg>`；写成 `dsh plugin add --profile ...` 会报 `required option --profile <name> not specified`。
7. **不要试图再起一个 web profile 做验证**：`dsh --profile x web --port N` 在本机静默不绑定端口（可能被单实例锁挡住）。验证方式：`dsh --profile x --dump-config` 看插件层是否就位，再把已安装目录里的 index.js/client.js 拷到临时目录、配 `test/smoke.mjs` 进程内跑（本插件 ALL GREEN），或用 `GET /session-plugins/api?scope=pending` 量能力包数量。
