# 场景步骤（recipes）

先跑计划器拿命令，再按场景挑顺序与汇报重点。计划器：

```sh
node <本技能目录>/scripts/plan.mjs <项目目录>
```

---

## A. 接手一个项目 / 交付前通用体检

适用：用户说「帮我看看这个项目」「接手了别人的仓库」「上线前过一遍」。

1. 跑计划器里「仓库」组的全部命令：`fresh-clone` → `actions-doctor` → `env-doctor`。
2. 如果有 AI 配置，再跑「AI 助手配置」组。
3. 汇报顺序：
   - 别人克隆后跑不起来的（FC01/FC03/FC04/FC05）
   - 工作流会泄密钥或提权的（AD01/AD04/AD06/AD07）
   - 环境变量缺失或泄进 git
   - 其余警告合并成几行
4. 这个场景默认**不跑** `fresh-clone --run`：它要联网装依赖、跑测试，耗时且执行项目代码。除非用户说「顺便看看测试能不能过」，再单独征求同意。

## B. 准备发布 / 合并 PR 前

适用：「准备发版了」「帮我看看这个 PR 能不能合」。

1. 关注四个地方：
   - `fresh-clone`（静态）：新加的文件有没有忘 `git add`、入口有没有提交
   - `actions-doctor`：这次有没有改 `.github/workflows`
   - `env-doctor`：新加的变量有没有写进 `.env.example`
   - 权限：`perm-audit` / `mcpdoctor` 只在这次改到了相关配置时才跑
2. 在 CI 里复现同样的把关（写进汇报的建议里）：
   ```yaml
   - run: npx -y @kjiwoo-enmikseu/fresh-clone@latest . --fail-on error
   - run: npx -y @kjiwoo-enmikseu/actions-doctor@latest . --fail-on error
   - run: npx -y @kjiwoo-enmikseu/env-doctor@latest . --fail-on error
   ```
3. 只报「错误」和「这次改动引入的警告」；历史遗留警告压缩成一句。

## C. CI 挂了 / 部署失败

适用：「为什么 CI 挂了」「deploy 挂了」「别人拉下来跑不起来」。

1. 先问一句：是**本地能跑、CI 不能**，还是**两边都挂**？（用户没贴日志时）
2. 本地能跑、CI 不能 → 优先 `fresh-clone` 的静态结果（大小写 import、幽灵文件），再考虑平台差异（Node 版本、环境变量）。想直接复现：
   `npx -y @kjiwoo-enmikseu/fresh-clone@latest . --run --fail-on none`（先说明会在临时目录执行安装与测试、需要联网）。
3. 两边都挂 / 日志里有环境问题 → `env-doctor`：引用了没定义的变量、`.env` 没被忽略导致进程读到了错误的值。
4. CI 在工作流本身出错 → `actions-doctor`：action 退役版本、缺 `permissions:`、`npx` 没锁版本。
5. 输出里如果出现「Cannot find module / ENOENT / Missing script / command not found」，直接对照 `fresh-clone --run` 的 `diagnosis.kind` 解释。

## D. MCP 服务器连不上

适用：「MCP 起不来」「Claude Desktop 里工具是灰的」「Cursor 里 MCP 一直转圈」。

1. 先确定配置在哪：项目里的 `.mcp.json` / `.cursor/mcp.json` / `.vscode/mcp.json`，还是用户级的 `~/.claude.json`、`~/.cursor/mcp.json`、`claude_desktop_config.json`、`cline_mcp_settings.json`。
2. 跑 `mcpdoctor`（项目配置用 `.`，只有用户级配置用 `-g`；两处都有可加 `-g`）。
3. 按这个顺序读结果（前几类通常是直接原因）：
   - 配置文件不是合法 JSON（MCP001 一带）→ 改 JSON，注意尾逗号和注释
   - 顶层键写错（应写在 `mcpServers` 里）
   - `command` 找不到、脚本路径不存在 → 装包或改绝对路径
   - `${VAR}` 没定义 → 在启动环境里设置，或写进配置
   - Windows 上 `npx` 起不来 → 用 `cmd /c npx ...`
   - 明文密钥 / 明文 HTTP / 过期 SSE → 必须先处理或标为风险
4. 修完让用户重启客户端再试；工具没法替你验证连接是否成功（它只读配置）。

## E. 体检 AI 助手配置（权限、上下文、技能）

适用：「检查一下我的 Claude/Cursor 配置」「AI 助手权限是不是给太大了」「为什么每轮都这么慢/贵」。

1. `perm-audit`（项目 settings；要看用户级加 `-g`）：先报 `Bash(*)`、`bypassPermissions`、能读 `.env` 与 `~/.ssh`、`settings.local.json` 没被忽略；其余按「稍后看」。
2. `context-budget`：报每轮常驻文件与 token 估算；提醒重复指令（CT01）和包管理器冲突（CT02/CT03）。
3. `context-budget --global` 或 `context-budget --skills`：把用户级说明文件与已装技能元信息算进来。
4. 有技能目录时 `skill-tuner scan <目录>`：描述冲突、过长描述、正文行数。
5. 汇报时把 token 说成「每轮要先付的开销」，给出占比最大的前两三个文件或技能。

## F. 评估一个技能仓库值不值 / 装之前

适用：「这个技能仓库怎么样」「装这几个会不会太多」「和已装的冲突吗」。

1. 不安装，直接算成本：
   ```sh
   npx -y @kjiwoo-enmikseu/skill-cost@latest add <owner/repo> --fail-on none
   ```
   如果用户只想要其中几个，先看列表再带 `--skill <name>` 重跑。
2. 对比已装技能：`skill-cost` 默认会读项目与家目录的 `.claude/skills` 等；如果用户的项目里没有、但技能装在别处，用 `--installed <目录>` 指定。
3. 再看目录质量：把仓库克隆到临时目录（或本地已有），跑 `npx -y skill-tuner@latest scan <目录> --fail-on none`。
4. 汇报：
   - 全装或所选几个的「每轮常驻 token」与「正文 token」；和已装的总量对比
   - 重名（错误）与重叠 ≥ 0.45 的对象及共享词；0.45 边缘的注明「词面相似，看过共享词再判断」
   - 正文特别大（> 4,000 token）或描述超 1,024 字符的技能
   - 一句结论：建议装哪几个、不建议装哪个；**不替用户执行安装**

## G. 刚装完技能 / 改完配置之后

1. 重跑刚才有发现的那几条命令，确认对应发现消失。
2. 如果装了技能：`context-budget --skills`（每轮总开销变了多少）+ `skill-tuner scan --global`（新技能与旧的有没有冲突）。
3. 汇报「改了什么 → 哪条发现消失 / 还剩几条」，不要重复贴整个报告。
