# 工具速查（checks）

八个工具都通过 `npx -y` 运行，不需要预先安装；包名都在 `@kjiwoo-enmikseu` 作用域下（`skill-tuner` 是例外，不带作用域）。所有工具都支持 `-f json`（或 `--format json`）与 `--fail-on none`。

计划器给的是**现成命令**，优先照抄。下表用来理解输出、以及在计划器跑不了时手工挑选。

---

## fresh-clone · 干净克隆验收

- 命令：`npx -y @kjiwoo-enmikseu/fresh-clone@latest . --fail-on none`（加 `--run` 才会在临时目录里安装并跑测试）
- 读：git 索引、工作区、`package.json`、被跟踪的 JS/TS 源码。默认不执行项目代码。
- 规则：
  - **FC01 幽灵文件**（错误）：被跟踪代码 import / require / readFile / 脚本调用到的文件在磁盘上有，但不在 git 索引里（被 `.gitignore` 挡住是常见原因）。修：`git add`（被忽略的 `git add -f` 或收窄忽略规则）。
  - **FC02 未跟踪源文件**（警告）：磁盘上有、没被跟踪、也没被忽略的源码文件。修：`git add` 或加进 `.gitignore`。
  - **FC03 import 大小写不一致**（错误）：macOS/Windows 能跑，Linux 上失败。修：按真实文件名改 import。
  - **FC04 断链**（错误）：被跟踪的软链指向没被跟踪的目标、仓库外或绝对路径。
  - **FC05 入口文件没进 git**（错误）：`main`/`module`/`bin`/`exports` 等指向的文件本机有、git 没有。
  - **FC10 安装失败 / FC11 脚本失败 / FC12 环境问题**：只在 `--run` 时出现。FC11 消息里会说明「工作区通过、干净副本失败」（错误）还是「两边都失败」（警告），并给出一句根因（缺哪个文件、缺哪个依赖、缺哪个命令）。
- 读输出：`counts.errors`、`counts.warnings`；`run.install.ok`、`run.scripts[].ok`、`run.scripts[].diagnosis.kind`（`phantom-file`、`undeclared-dependency`、`missing-script`、`missing-command`、`env-file`……）。
- 注意：`--run` 会在临时目录里执行项目自己的安装与测试命令，且需要联网；先征得用户同意。示例/演示/夹具目录（`examples/`、`demo/` 等）不扫描。

## actions-doctor · GitHub Actions 工作流

- 命令：`npx -y @kjiwoo-enmikseu/actions-doctor@latest . --fail-on none`
- 读：`.github/workflows/*.yml|yaml`。零依赖、不联网、不执行工作流。
- 规则（AD01–AD11）：
  - **AD01** `pull_request_target` 里 checkout 了 PR 自己的代码（错误）——fork 改代码就能带着写权限令牌执行；其他 `pull_request_target` 用法是警告。
  - **AD02** action 指向分支（`@main`）是错误；第三方 action 只写标签是警告；40 位 commit SHA 通过；`actions/*` 的标签放行。
  - **AD03** `permissions: write-all`，或整个工作流没写 `permissions:`（警告）。
  - **AD04** `run:` 里直接插 `${{ github.event.pull_request.title }}` 这类外部文本（错误；`${{ inputs.x }}` 是警告）。
  - **AD05** `curl ... | bash` 之类下载完直接交给 shell（警告）。
  - **AD06** 工作流里写死 GitHub / npm / AWS / Slack / Google 令牌、API key、私钥（错误）。
  - **AD07** 响应 PR 的工作流用了 self-hosted runner（错误）。
  - **AD08** 常见 action 的退役大版本（警告）。
  - **AD09** 容器镜像没锁 digest / 用了 `latest`（警告）。
  - **AD10** 用了 `workflow_run` 触发（警告）。
  - **AD11** 密钥放在工作流级 `env:`，每个 step 都看得见（警告）。
- 读输出：`findings[].code`、`file`、`line`、`fix`（已含修法文本，可直接转述）。

## env-doctor · 环境变量

- 命令：`npx -y @kjiwoo-enmikseu/env-doctor@latest . --fail-on none`
- 读：`.env*`、`.gitignore`、git 索引、JS/TS、Python、Go、Ruby、PHP 源码里的环境变量引用。
- 查什么：代码引用了但所有 `.env*` 都没定义的键；`.env` 没被 `.gitignore` 挡住或已经被 git 跟踪；`.env.example` 与代码引用漂移；重复键；空值；示例文件里写着真密钥；引号/空白问题；缺少示例文件。
- 注意：`.env.example` 这类文档文件里出现看似密钥的占位符不算「示例里的真密钥」；代码里读取的键如果由部署平台注入（README 写明）可能是正常告警，转述时说明「若由部署平台注入可忽略」。

## mcpdoctor · MCP 服务器配置

- 命令：项目配置 → `npx -y @kjiwoo-enmikseu/mcpdoctor@latest . --fail-on none`；用户级 → 加 `-g`（或 `npx -y @kjiwoo-enmikseu/mcpdoctor -g --fail-on none`）。
- 读：项目的 `.mcp.json`、`.cursor/mcp.json`、`.vscode/mcp.json`；用户的 `~/.claude.json`、`~/.cursor/mcp.json`、`~/.codeium/windsurf/mcp_config.json`、`~/.gemini/settings.json`、Claude Desktop 的 `claude_desktop_config.json`、Cline 的 `cline_mcp_settings.json`。
- 规则（MCP001–MCP015）：非法 JSON、顶层键写错（`mcpServers` 写成别的）、缺 `command`、路径不存在、`${VAR}` 没定义、明文密钥、已废弃的 SSE、`npx` 没锁版本、同名服务器覆盖、Windows 缺 `cmd /c`、明文 HTTP、URL 写法错等。
- 常见排障顺序：先看 **MCP001 / 顶层键 / 命令路径 / `${VAR}`** 这几类错误，它们通常就是「服务器起不来」的直接原因；密钥类（MCP008 附近）单独标为必须先处理。
- 读输出：`findings[].code`、`server`（服务器名）、`fix`。

## perm-audit · AI 助手权限

- 命令：项目 → `npx -y @kjiwoo-enmikseu/perm-audit@latest . --fail-on none`；要连用户级一起看加 `-g`。
- 读：`.claude/settings.json`、`.claude/settings.local.json`、`~/.claude/settings.json`（`-g` 时）。
- 规则（PA01–PA15）：通配符 `Bash(*)`、`rm`/`sudo`/`curl` 等破坏性命令进白名单、写整个磁盘或家目录、能读 `.env` / `~/.ssh`、`bypassPermissions`、`mcp__*` 全放行、WebFetch 无域名限制、缺 `deny` 规则、`settings.local.json` 没被忽略、仓库自带 shell hooks、未知工具名等。
- 注意：`deny` / `ask` 列表只做语法校验，不报风险；MCP 规则按 `mcp__server` 与 `mcp__server__tool` 区分。
- 汇报：权限项涉及用户习惯，**只列建议让用户选，不自动改 settings**。

## context-budget · 每轮固定上下文开销

- 命令：`npx -y @kjiwoo-enmikseu/context-budget@latest . --fail-on none`
- 读：项目根部的 `AGENTS.md`、`CLAUDE.md`、`GEMINI.md`、`.cursorrules`、`.windsurfrules`、`.clinerules`、`.github/copilot-instructions.md`；`.cursor/rules/*.mdc`（`alwaysApply: true` 才算常驻）；子目录里的同名文件算条件加载；`--global` 时加上用户级说明文件与已安装技能的元信息；`--skills` 只加技能元信息。
- 规则（CT01–CT06）：重复指令、多个包管理器并存（如 AGENTS.md 说 pnpm、CLAUDE.md 说 npm）、空泛/过长段落等。
- 读输出：每个文件一个 token 估算与行数；`INFO`/`WARN` 分开。注意 token 是估算（拉丁约 4 字符 / token，CJK 约 1 字 / token）。

## skill-tuner · 技能目录

- 命令：`npx -y skill-tuner@latest scan <技能目录> --fail-on none`；用户级已装技能用 `scan --global`。
- 读：目录下所有 `SKILL.md`（子目录里的也算）。
- 查什么：描述之间的路由冲突（collision matrix）、常驻 token 预算、描述长度（规范上限 1024 字符）、正文行数（建议 < 500 行）、死链、`SKILL.md` 里写死的个人路径、未被引用的 references 等。
- 与 skill-cost 的分工：skill-tuner 管「目录整体质量与路由」，skill-cost 管「装之前这一组技能要花多少 token、和已装的重叠多少」。两者都适用时都跑，汇报时合并说。

## skill-cost · 装之前的成本与重叠

- 命令：本地技能目录 → `npx -y @kjiwoo-enmikseu/skill-cost@latest <技能目录> --fail-on none`；如果传的就是已安装的位置（`.claude/skills` 等），加 `--no-installed` 避免自己跟自己撞名；GitHub 仓库 → `npx -y @kjiwoo-enmikseu/skill-cost@latest add <owner/repo> --fail-on none`（只下 tarball，不安装）。
- 读：每个 `SKILL.md` 的 frontmatter 与同目录文件大小；已安装技能从项目的 `.claude/skills`、`.agents/skills`、`.codex/skills`、`.opencode/skills`、`.github/skills` 与家目录对应位置读取。
- 规则（SC01–SC07）：重名（错误）、触发词重叠 ≥ 0.45（警告，0.20 以上列在重叠表里）、缺 description（错误）/ 缺 name（警告）、超 `--budget`（错误）、正文 > 4,000 token（警告）、名字与目录不一致（警告）、description > 1,024 字符（警告）。
- 读输出：`totals.alwaysOnBefore / alwaysOnSelected / alwaysOnAfter / bodyTokens / resourceBytes`；`selected[].alwaysOn / bodyTokens / resources / closest`；`overlaps[]`；`findings[]`。
- 汇报：把「常驻」说成「每轮对话都要先付的 token」，把「正文」说成「触发时整篇加载的 token」。用户问「装这个值不值」时，用 `--skill` 只算他打算装的那几个，并对比已装集合。

---

## 退出码与输出

- 所有工具：`0` 正常，`1` 达到 `--fail-on` 级别（默认 error），`2` 用法错误或不是目标目录。
- 用 `--fail-on none` 时永远退出 0，发现全在输出里。
- `-f json` 的顶层都有 `tool`、`version`、`counts: {errors, warnings}`、`findings: [{code, severity, rule, message, fix, ...}]`；个别工具（context-budget、skill-tuner）字段名以各自 README 为准。
- 命令跑不起来（`npx` 无网络、node 版本过低、超时）时：记下命令和最后两行报错，归入「没跑成」，不要猜结果。
