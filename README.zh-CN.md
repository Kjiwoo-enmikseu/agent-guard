# agent-guard

一个给 AI 助手用的体检入口：交付之前，先把会绊倒人的地方找出来。

Agent Skill 本身很轻——一份 `SKILL.md`、一个只读计划器、三份参考文档。它不替代任何检查工具，而是解决「现在这个项目该跑哪几项」：看一眼目录结构，列出适用的检查、每条现成的命令、以及其余项为什么跳过。背后是同一套思路下的八个体检工具，彼此独立、都能单独跑。

```sh
npx skills add Kjiwoo-enmikseu/agent-guard
```

或者把整个目录复制到 `.claude/skills/agent-guard/`。不安装也能直接用计划器：

```sh
node skills/agent-guard/scripts/plan.mjs /path/to/project
```

## 看一个例子

`examples/demo` 是一个故意埋了常见问题的小项目（`.env.example`、一份工作流、`.mcp.json`、`.claude/settings.json`、`AGENTS.md`、一个 `SKILL.md`）。把它复制到临时目录、`git init` 之后：

```
agent-guard  ·  8 项检查，0 项跳过
目标  examples/demo

仓库
  1. fresh-clone    git 仓库，且是 Node 项目
     命令  npx -y @kjiwoo-enmikseu/fresh-clone@latest . --fail-on none
     可选  加 --run 可以只把 git 跟踪的文件复制到临时目录，真跑安装和测试（需要联网）
  2. actions-doctor .github/workflows 下有 1 个工作流
     命令  npx -y @kjiwoo-enmikseu/actions-doctor@latest . --fail-on none
  3. env-doctor     环境文件 .env.example，源码里读取环境变量（src/index.js）
     命令  npx -y @kjiwoo-enmikseu/env-doctor@latest . --fail-on none

AI 助手配置
  4. mcpdoctor      项目里有 .mcp.json
     命令  npx -y @kjiwoo-enmikseu/mcpdoctor@latest . --fail-on none
     可选  加 -g 可同时检查用户级 MCP 配置
  5. perm-audit     项目里有 .claude/settings.json
     命令  npx -y @kjiwoo-enmikseu/perm-audit@latest . --fail-on none
  6. context-budget 常驻说明文件 AGENTS.md + 1 个 skill
     命令  npx -y @kjiwoo-enmikseu/context-budget@latest . --fail-on none
     可选  加 --global 把用户级说明文件和已安装技能的元信息也算进去
  7. skill-tuner    1 个 SKILL.md（skills）
     命令  npx -y skill-tuner@latest scan skills --fail-on none
  8. skill-cost     1 个 SKILL.md（skills）
     命令  npx -y @kjiwoo-enmikseu/skill-cost@latest skills --fail-on none
     可选  会自动对比项目与家目录里已安装的技能
```

完整页面见[样例计划](https://kjiwoo-enmikseu.github.io/agent-guard/sample-plan.html)。复现：`npm run demo`。

在一个什么都不缺的普通仓库里，输出会短得多：只列出适用的几项，其余在「跳过」里各带一句理由。空目录则是 0 项检查、8 项跳过。

## 八项检查

| 工具 | 什么时候出现 | 查什么 |
| --- | --- | --- |
| `fresh-clone` | 是 git 仓库 | 本机有、git 没有的文件；import 大小写；断链；入口文件；`--run` 时在干净副本里跑安装与测试 |
| `actions-doctor` | `.github/workflows/*.yml` | `pull_request_target`、脚本注入、没锁版本的 action、过大的令牌权限、写死的密钥 |
| `env-doctor` | 有 `.env*` 或源码读取环境变量 | 引用了却没定义、`.env` 没被忽略或已被跟踪、示例文件漂移、示例里的真密钥 |
| `mcpdoctor` | MCP 配置（项目或用户级） | 非法 JSON、命令找不到、`${VAR}` 没值、明文密钥、过期 SSE、没锁版本的 npx、同名覆盖 |
| `perm-audit` | `.claude/settings*.json` | 通配符 Bash、危险命令白名单、写全盘、能读 `.env` / `~/.ssh`、跳过确认、仓库自带钩子 |
| `context-budget` | AGENTS.md / CLAUDE.md / Cursor 规则 / 技能 | 每轮固定付掉的 token；重复指令；多个包管理器并存 |
| `skill-tuner` | 有 `SKILL.md` | 描述冲突、常驻预算、元数据规范、死链 |
| `skill-cost` | 有 `SKILL.md`，或想装某个技能仓库 | 每轮常驻 token、正文 token、附带文件体积、与已装技能的触发重叠 |

计划器怎么判断每项适不适用：

| 信号 | 触发的检查 |
| --- | --- |
| `.git` 存在 | `fresh-clone`（有 `package.json` 时提示可加 `--run`） |
| `.github/workflows/*.yml` 或 `*.yaml` ≥ 1 | `actions-doctor` |
| `.env*` 文件，或源码（3 层内、≤ 200 个文件、≤ 200 KB）里出现 `process.env` / `os.environ` 等读取 | `env-doctor` |
| `.mcp.json`、`.cursor/mcp.json`、`.vscode/mcp.json`、`.windsurf/mcp.json`、`cline_mcp_settings.json`；家目录的 `.claude.json`、`.cursor/mcp.json`、`.gemini/settings.json` 等 | `mcpdoctor`（只有用户级配置时用 `-g`） |
| `.claude/settings.json` 或 `settings.local.json`（项目或家目录） | `perm-audit`（只有用户级时用 `-g`） |
| `AGENTS.md`、`CLAUDE.md`、`GEMINI.md`、`.cursorrules`、`.windsurfrules`、`.clinerules`、`.github/copilot-instructions.md`、`.cursor/rules/*.mdc` 或任意 `SKILL.md` | `context-budget` |
| 任意 `SKILL.md` | `skill-tuner` 与 `skill-cost`；技能全部位于 `.claude/skills` 等安装位置时给 `skill-cost` 加 `--no-installed` |

计划器默认连家目录一起看，`--no-home` 只看项目；`--json` 输出给程序读的结构化结果。

```json
{
  "root": "/path/to/project",
  "groups": { "repo": 3, "agent": 5 },
  "checks": [
    { "id": "fresh-clone", "tool": "fresh-clone", "group": "repo", "title": "干净克隆验收", "reason": "git 仓库，且是 Node 项目", "command": "npx -y @kjiwoo-enmikseu/fresh-clone@latest . --fail-on none", "optional": "..." }
  ],
  "skipped": [{ "tool": "mcpdoctor", "reason": "项目与家目录里都没找到 MCP 配置" }],
  "signals": { "workflows": 1, "envFiles": 1, "skills": 1, "instructionFiles": 2 }
}
```

## 助手拿到计划之后

`SKILL.md` 规定四步：拿计划 → 逐条跑（每条都带 `--fail-on none`，不会被第一条错误打断）→ 把发现分成「必须先处理 / 可以稍后看 / 没查成」→ 按模板汇报，再问用户要不要修。

- 每条问题说清**位置、后果、修法**，用日常语言；规则编号放在括号里。
- 一次最多展开最严重的 1–3 条，其余合并成一句。
- 用户只问「为什么 CI 挂了」时，只展开和 CI 相关的那几项。
- 需要改文件时先列出改哪几处、等用户同意；**永远不提交、不推送**，也不把读到的密钥值写进对话。

工具适配的口径（哪些现象可能是误报、该怎么说）在 [triage 文档](https://kjiwoo-enmikseu.github.io/agent-guard/triage.html)；按场景的步骤在 [recipes 文档](https://kjiwoo-enmikseu.github.io/agent-guard/recipes.html)；八个工具的规则编号与 JSON 字段在 [checks 文档](https://kjiwoo-enmikseu.github.io/agent-guard/checks.html)。

## 安全边界

- 体检工具本身只读本地文件；除了 `npx` 下载包，默认不联网。只有 `fresh-clone --run` 会在临时目录里执行项目自己的安装和测试，跑之前会先说明。
- 单个命令超过 2 分钟没结果就跳过并如实说明；没跑成就归到「没查成」，不算通过。
- 这不是依赖漏洞扫描，也不替代密钥扫描器或代码审查；它覆盖的是上表这些本地能看到的模式。

## 仓库结构

```
skills/agent-guard/          技能包本身，`skills add` 只安装这个目录
  SKILL.md                   助手读的入口：何时用、四步流程、汇报模板、能改/不能改
  scripts/plan.mjs           只读计划器：判断哪些检查适用，输出命令
  references/checks.md       八个工具：规则编号、参数、JSON 字段、退出码
  references/triage.md       分级口径、常见误报、怎么和用户确认
  references/recipes.md      按场景的步骤（接手 / 发布前 / CI 挂了 / MCP 连不上 / 评估技能）
scripts/demo.js              在 examples/demo 上跑一遍计划器
scripts/build-docs.js        生成 docs/sample-plan.html
examples/demo/               演示项目
test/                        node:test，针对计划器
docs/                        静态页面（GitHub Pages）
```
## 开发

```sh
npm test        # 17 个测试
npm run demo    # 看计划器在 examples/demo 上的输出
node scripts/build-docs.js
```

零依赖，Node ≥ 18.17。MIT 许可。
