# agent-guard

A pre-delivery checkup entry point for AI coding agents. It does not replace any checker; it answers "which checks apply to this project right now". A read-only planner looks at the directory layout and prints the applicable tools, a ready-to-run command for each, and the reason every other tool was skipped. Behind it are eight independent checkers built on the same idea.

```sh
npx skills add Kjiwoo-enmikseu/agent-guard
```

Or copy the whole directory to `.claude/skills/agent-guard/`. You can also use the planner without installing anything:

```sh
node skills/agent-guard/scripts/plan.mjs /path/to/project
```

## An example

`examples/demo` is a small project with the usual landmines planted on purpose (`.env.example`, a workflow, `.mcp.json`, `.claude/settings.json`, `AGENTS.md`, one `SKILL.md`). Copied to a temp directory and `git init`'d:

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

Rendered page: [sample plan](https://kjiwoo-enmikseu.github.io/agent-guard/sample-plan.html). Reproduce with `npm run demo`.

On an ordinary repo with none of these files the output is much shorter: a few applicable checks, the rest listed under skipped with one reason each. An empty directory is 0 checks and 8 skipped.

## The eight checks

| Tool | Applies when | What it looks for |
| --- | --- | --- |
| `fresh-clone` | the directory is a git repository | files present locally but missing from git; import case mismatches; broken symlinks; untracked entry points; with `--run`, installs and tests a clean copy |
| `actions-doctor` | `.github/workflows/*.yml` | `pull_request_target`, script injection, unpinned actions, excessive token permissions, hardcoded secrets |
| `env-doctor` | `.env*` files, or source code reads env vars | referenced but undefined keys, `.env` not ignored or already tracked, example drift, real secrets in examples |
| `mcpdoctor` | MCP config files (project or user level) | invalid JSON, missing commands, unresolved `${VAR}`, plaintext secrets, deprecated SSE, unpinned npx, duplicate server names |
| `perm-audit` | `.claude/settings*.json` | wildcard Bash, dangerous allowlist entries, writes to the whole disk, reads of `.env` / `~/.ssh`, skipped prompts, repo-provided hooks |
| `context-budget` | AGENTS.md / CLAUDE.md / Cursor rules / skills | tokens paid every turn; duplicated instructions; multiple package managers |
| `skill-tuner` | any `SKILL.md` | description collisions, always-on budget, metadata rules, dead links |
| `skill-cost` | any `SKILL.md`, or a skill repo you are about to install | always-on tokens, body tokens, resource size, trigger overlap with installed skills |

How the planner decides:

| Signal | Checks it enables |
| --- | --- |
| `.git` exists | `fresh-clone` (hints at `--run` when `package.json` exists) |
| at least one `.github/workflows/*.yml` or `*.yaml` | `actions-doctor` |
| `.env*` files, or `process.env` / `os.environ` and friends in source (within 3 levels, ≤ 200 files, ≤ 200 KB) | `env-doctor` |
| `.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json`, `.windsurf/mcp.json`, `cline_mcp_settings.json`; home-level `.claude.json`, `.cursor/mcp.json`, `.gemini/settings.json`, etc. | `mcpdoctor` (`-g` when only user-level config exists) |
| `.claude/settings.json` or `settings.local.json` (project or home) | `perm-audit` (`-g` when only user-level exists) |
| `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.cursorrules`, `.windsurfrules`, `.clinerules`, `.github/copilot-instructions.md`, `.cursor/rules/*.mdc`, or any `SKILL.md` | `context-budget` |
| any `SKILL.md` | `skill-tuner` and `skill-cost`; adds `--no-installed` to `skill-cost` when every skill already lives in an install location such as `.claude/skills` |

The planner looks at the home directory too by default; `--no-home` restricts it to the project, `--json` prints the structured plan.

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

## What the agent does with the plan

`SKILL.md` defines four steps: get the plan → run each command (all carry `--fail-on none`, so the first error does not abort the rest) → classify findings into must-fix-now / look-later / not-checked → report using the template and ask before changing anything.

- Every finding states **where, what breaks, how to fix** in plain language; rule IDs go in parentheses.
- At most the top 1–3 findings are expanded; the rest are folded into one line.
- When the user only asks "why is CI red", only CI-related findings are expanded.
- Editing requires listing the exact changes and getting consent first; the agent **never commits or pushes**, and never prints secret values it reads.

Calibration for false positives lives in the [triage doc](https://kjiwoo-enmikseu.github.io/agent-guard/triage.html), scenario recipes in [recipes](https://kjiwoo-enmikseu.github.io/agent-guard/recipes.html), rule IDs and JSON fields for all eight tools in [checks](https://kjiwoo-enmikseu.github.io/agent-guard/checks.html).

## Boundaries

- The checkers are read-only on local files and offline except for `npx` downloads. Only `fresh-clone --run` executes the project's own install and test commands inside a temp directory, and the skill announces that before running it.
- Commands that take longer than two minutes are skipped and reported as not run; not run never counts as passed.
- This is not a dependency vulnerability scan and does not replace secret scanners or code review; it covers the local patterns listed above.

## Layout

```
skills/agent-guard/          the skill package installed by `skills add`
  SKILL.md                   the entry point the agent reads
  scripts/plan.mjs           read-only planner: applicable checks + commands
  references/checks.md       the eight tools: rule IDs, flags, JSON fields, exit codes
  references/triage.md       severity, false positives, how to confirm with the user
  references/recipes.md      scenario playbooks
scripts/demo.js              runs the planner on examples/demo
scripts/build-docs.js        regenerates docs/sample-plan.html
examples/demo/               demo project
test/                        node:test for the planner
docs/                        static pages (GitHub Pages)
```
## Development

```sh
npm test        # 17 tests
npm run demo    # planner output on examples/demo
node scripts/build-docs.js
```

Zero dependencies, Node ≥ 18.17. MIT licensed.

---

Part of the [Kjiwoo-enmikseu agent toolchain](https://kjiwoo-enmikseu.github.io/) — flagship tools: **[agent-guard](https://github.com/Kjiwoo-enmikseu/agent-guard)** (pre-delivery checkup entry) and **[skill-tuner](https://github.com/Kjiwoo-enmikseu/skill-tuner)** (skill catalog audit). MIT.