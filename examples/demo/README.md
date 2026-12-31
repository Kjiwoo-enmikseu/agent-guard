# acme-notes（agent-guard 演示项目）

这个目录故意放了常见事故的种子，用来展示 `agent-guard` 计划器能识别出哪些检查：
`.env.example` 与源码里的 `process.env`、一份 GitHub Actions 工作流、`.mcp.json`、
`.claude/settings.json`、`AGENTS.md` 和一个 `SKILL.md`。

它不会自动变成 git 仓库；`scripts/demo.js` 会把它复制到临时目录、`git init` 后运行计划器。
