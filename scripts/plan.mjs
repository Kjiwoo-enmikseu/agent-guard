#!/usr/bin/env node
/**
 * agent-guard planner.
 *
 * Reads a project directory (and a few user-level config locations) and
 * prints which checks from the toolkit apply, with the exact command for each.
 * Read-only: it never runs the checks, installs packages, or edits files.
 *
 *   node scripts/plan.mjs [path] [--json] [--no-home]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const PKG = {
  freshClone: '@kjiwoo-enmikseu/fresh-clone@latest',
  actionsDoctor: '@kjiwoo-enmikseu/actions-doctor@latest',
  envDoctor: '@kjiwoo-enmikseu/env-doctor@latest',
  mcpdoctor: '@kjiwoo-enmikseu/mcpdoctor@latest',
  permAudit: '@kjiwoo-enmikseu/perm-audit@latest',
  contextBudget: '@kjiwoo-enmikseu/context-budget@latest',
  skillTuner: 'skill-tuner@latest',
  skillCost: '@kjiwoo-enmikseu/skill-cost@latest',
};

const SKIP_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', 'out', 'coverage', '.next', '.nuxt', '.svelte-kit',
  'vendor', '.venv', 'venv', '__pycache__', 'target', '.cache', '.turbo', '.parcel-cache', '.idea', '.vscode',
]);

const SOURCE_EXT = new Set([
  '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts', '.py', '.go', '.rb', '.php',
  '.rs', '.java', '.kt', '.swift', '.cs', '.vue', '.svelte',
]);

const ENV_REF = /\bprocess\.env\b|import\.meta\.env\b|\bos\.environ\b|\bos\.getenv\b|\bos\.Getenv\b|\bENV\[|getenv\s*\(|\$_ENV\b|System\.getenv\b/;

function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function isDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function readDir(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function exists(base, rel) {
  return isFile(path.join(base, rel));
}

function walkFiles(root, { maxDepth = 3, maxFiles = 300, filter }) {
  const out = [];
  const walk = (dir, depth) => {
    if (depth > maxDepth || out.length >= maxFiles) return;
    for (const entry of readDir(dir)) {
      if (out.length >= maxFiles) return;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(full, depth + 1);
      } else if (entry.isFile()) {
        if (!filter || filter(entry.name, full)) out.push(full);
      }
    }
  };
  walk(root, 0);
  return out;
}

/** Find directories (relative to root) that contain a SKILL.md, up to maxDepth. */
export function findSkillDirs(root, { maxDepth = 3 } = {}) {
  const found = [];
  const walk = (dir, depth) => {
    if (depth > maxDepth) return;
    const entries = readDir(dir);
    if (entries.some((e) => e.isFile() && e.name === 'SKILL.md')) {
      const rel = path.relative(root, dir).split(path.sep).join('/');
      found.push(rel || '.');
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), depth + 1);
    }
  };
  walk(root, 0);
  return found.sort();
}

function envRefsInSources(root) {
  const files = walkFiles(root, {
    maxDepth: 3,
    maxFiles: 200,
    filter: (name) => SOURCE_EXT.has(path.extname(name).toLowerCase()),
  });
  for (const file of files) {
    let text = '';
    try {
      const stat = fs.statSync(file);
      if (stat.size > 200 * 1024) continue;
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    if (ENV_REF.test(text)) return path.relative(root, file).split(path.sep).join('/');
  }
  return null;
}

function detectSignals(root, home, { noHome = false } = {}) {
  const names = readDir(root).filter((e) => e.isFile() || e.isSymbolicLink()).map((e) => e.name);

  // --- git / fresh-clone ---
  const hasGit = fs.existsSync(path.join(root, '.git'));
  const hasPackageJson = names.includes('package.json');

  // --- GitHub Actions ---
  const workflows = readDir(path.join(root, '.github', 'workflows'))
    .filter((e) => e.isFile() && /\.ya?ml$/i.test(e.name))
    .map((e) => e.name);

  // --- env ---
  const envFiles = names.filter((n) => /^\.env(\.|$)/.test(n));
  const envRef = envRefsInSources(root);
  const envSignal = envFiles.length > 0 || envRef;

  // --- MCP configs ---
  const mcpProject = ['.mcp.json', '.cursor/mcp.json', '.vscode/mcp.json', '.windsurf/mcp.json', 'cline_mcp_settings.json']
    .filter((rel) => exists(root, rel));
  const mcpHomeFiles = [
    '.claude.json',
    '.cursor/mcp.json',
    '.codeium/windsurf/mcp_config.json',
    '.gemini/settings.json',
    '.config/Claude/claude_desktop_config.json',
    'Library/Application Support/Claude/claude_desktop_config.json',
    'AppData/Roaming/Claude/claude_desktop_config.json',
  ];
  const mcpHome = noHome || !home ? [] : mcpHomeFiles.filter((rel) => exists(home, rel));

  // --- Claude Code permission settings ---
  const permProject = ['.claude/settings.json', '.claude/settings.local.json'].filter((rel) => exists(root, rel));
  const permHome = noHome || !home
    ? []
    : ['.claude/settings.json', '.claude/settings.local.json'].filter((rel) => exists(home, rel));

  // --- always-on instruction files ---
  const instructionFiles = [
    'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '.cursorrules', '.windsurfrules', '.clinerules',
    '.github/copilot-instructions.md',
  ].filter((rel) => exists(root, rel));
  const cursorRules = isDir(path.join(root, '.cursor', 'rules'))
    ? readDir(path.join(root, '.cursor', 'rules')).filter((e) => e.isFile() && /\.mdc$/i.test(e.name)).map((e) => `.cursor/rules/${e.name}`)
    : [];

  // --- skills ---
  const skillDirs = findSkillDirs(root);
  const rootIsInstalled = /(?:^|[\\/])\.(?:claude|agents|codex|opencode)[\\/]skills(?:[\\/]|$)/.test(root);
  const installedSkillLocation = skillDirs.length > 0
    && (rootIsInstalled || skillDirs.every((d) => /^(\.claude|\.agents|\.codex|\.opencode)\/skills(\/|$)/.test(d)));
  const skillRoot = pickSkillRoot(skillDirs);

  return {
    hasGit,
    hasPackageJson,
    workflows,
    envFiles,
    envRef,
    envSignal,
    mcpProject,
    mcpHome,
    permProject,
    permHome,
    instructionFiles,
    cursorRules,
    skillDirs,
    installedSkillLocation,
    skillRoot,
  };
}

function pickSkillRoot(skillDirs) {
  if (skillDirs.length === 0) return null;
  const parts = skillDirs.map((d) => (d === '.' ? [] : d.split('/')));
  const first = parts[0];
  let common = first.length;
  for (const p of parts.slice(1)) {
    let i = 0;
    while (i < common && i < p.length && p[i] === first[i]) i += 1;
    common = i;
  }
  return common === 0 ? '.' : first.slice(0, common).join('/');
}

export function buildPlan(target, { home = os.homedir(), noHome = false } = {}) {
  const root = path.resolve(target);
  const s = detectSignals(root, home, { noHome });
  const checks = [];
  const skipped = [];

  const add = (check) => checks.push(check);
  const skip = (tool, reason) => skipped.push({ tool, reason });

  // 1. fresh-clone
  if (s.hasGit) {
    add({
      id: 'fresh-clone',
      tool: 'fresh-clone',
      group: 'repo',
      title: '干净克隆验收',
      reason: s.hasPackageJson ? 'git 仓库，且是 Node 项目' : 'git 仓库',
      command: `npx -y ${PKG.freshClone} . --fail-on none`,
      optional: s.hasPackageJson ? `加 --run 可以只把 git 跟踪的文件复制到临时目录，真跑安装和测试（需要联网）` : null,
    });
  } else {
    skip('fresh-clone', '不是 git 仓库');
  }

  // 2. actions-doctor
  if (s.workflows.length > 0) {
    add({
      id: 'actions-doctor',
      tool: 'actions-doctor',
      group: 'repo',
      title: 'GitHub Actions 工作流体检',
      reason: `.github/workflows 下有 ${s.workflows.length} 个工作流`,
      command: `npx -y ${PKG.actionsDoctor} . --fail-on none`,
    });
  } else {
    skip('actions-doctor', '没有 .github/workflows/*.yml');
  }

  // 3. env-doctor
  if (s.envSignal) {
    const bits = [];
    if (s.envFiles.length) bits.push(`环境文件 ${s.envFiles.slice(0, 3).join('、')}`);
    if (s.envRef) bits.push(`源码里读取环境变量（${s.envRef}）`);
    add({
      id: 'env-doctor',
      tool: 'env-doctor',
      group: 'repo',
      title: '环境变量体检',
      reason: bits.join('，'),
      command: `npx -y ${PKG.envDoctor} . --fail-on none`,
    });
  } else {
    skip('env-doctor', '没有 .env 文件，源码里也没读到环境变量');
  }

  // 4. mcpdoctor
  if (s.mcpProject.length > 0) {
    add({
      id: 'mcpdoctor',
      tool: 'mcpdoctor',
      group: 'agent',
      title: 'MCP 服务器配置体检',
      reason: `项目里有 ${s.mcpProject.join('、')}`,
      command: `npx -y ${PKG.mcpdoctor} . --fail-on none`,
      optional: s.mcpHome.length > 0 ? '加 -g 把用户级 MCP 配置一起查' : '加 -g 可同时检查用户级 MCP 配置',
    });
  } else if (s.mcpHome.length > 0) {
    add({
      id: 'mcpdoctor',
      tool: 'mcpdoctor',
      group: 'agent',
      title: 'MCP 服务器配置体检',
      reason: `用户级配置：${s.mcpHome.slice(0, 3).join('、')}`,
      command: `npx -y ${PKG.mcpdoctor} -g --fail-on none`,
    });
  } else {
    skip('mcpdoctor', '项目与家目录里都没找到 MCP 配置');
  }

  // 5. perm-audit
  if (s.permProject.length > 0) {
    add({
      id: 'perm-audit',
      tool: 'perm-audit',
      group: 'agent',
      title: 'AI 助手权限体检',
      reason: `项目里有 ${s.permProject.join('、')}`,
      command: `npx -y ${PKG.permAudit} . --fail-on none`,
      optional: s.permHome.length > 0 ? '加 -g 把 ~/.claude/settings.json 一起查' : null,
    });
  } else if (s.permHome.length > 0) {
    add({
      id: 'perm-audit',
      tool: 'perm-audit',
      group: 'agent',
      title: 'AI 助手权限体检',
      reason: `用户级配置：~/${s.permHome[0]}`,
      command: `npx -y ${PKG.permAudit} . -g --fail-on none`,
    });
  } else {
    skip('perm-audit', '没有 .claude/settings.json 或 settings.local.json');
  }

  // 6. context-budget
  const alwaysOnBits = [...s.instructionFiles, ...s.cursorRules];
  if (alwaysOnBits.length > 0 || s.skillDirs.length > 0) {
    const bits = [];
    if (alwaysOnBits.length) bits.push(`常驻说明文件 ${alwaysOnBits.slice(0, 4).join('、')}`);
    if (s.skillDirs.length) bits.push(`${s.skillDirs.length} 个 skill`);
    add({
      id: 'context-budget',
      tool: 'context-budget',
      group: 'agent',
      title: '每轮固定上下文开销',
      reason: bits.join(' + '),
      command: `npx -y ${PKG.contextBudget} . --fail-on none`,
      optional: '加 --global 把用户级说明文件和已安装技能的元信息也算进去',
    });
  } else {
    skip('context-budget', '没有 AGENTS.md / CLAUDE.md / Cursor 规则 / 技能');
  }

  // 7 & 8. skill-tuner and skill-cost
  if (s.skillDirs.length > 0) {
    const target = s.skillRoot;
    add({
      id: 'skill-tuner',
      tool: 'skill-tuner',
      group: 'agent',
      title: '技能目录体检',
      reason: `${s.skillDirs.length} 个 SKILL.md（${target}）`,
      command: `npx -y ${PKG.skillTuner} scan ${target} --fail-on none`,
    });
    const costArgs = s.installedSkillLocation ? `${target} --no-installed` : target;
    add({
      id: 'skill-cost',
      tool: 'skill-cost',
      group: 'agent',
      title: '技能上下文成本与触发冲突',
      reason: `${s.skillDirs.length} 个 SKILL.md（${target}）`,
      command: `npx -y ${PKG.skillCost} ${costArgs} --fail-on none`,
      optional: s.installedSkillLocation ? '这些技能已经在安装位置，所以只算成本与内部重叠；要对比别的目录用 --installed' : '会自动对比项目与家目录里已安装的技能',
    });
  } else {
    skip('skill-tuner', '没有 SKILL.md');
    skip('skill-cost', '没有 SKILL.md');
  }

  return {
    root,
    groups: { repo: checks.filter((c) => c.group === 'repo').length, agent: checks.filter((c) => c.group === 'agent').length },
    checks,
    skipped,
    signals: {
      workflows: s.workflows.length,
      envFiles: s.envFiles.length,
      skills: s.skillDirs.length,
      instructionFiles: alwaysOnBits.length,
    },
  };
}

function renderTerminal(plan) {
  const lines = [];
  const count = `${plan.checks.length} 项检查，${plan.skipped.length} 项跳过`;
  lines.push(`agent-guard  ·  ${count}`);
  lines.push(`目标  ${plan.root}`);
  const groups = [
    ['repo', '仓库'],
    ['agent', 'AI 助手配置'],
  ];
  let index = 0;
  for (const [key, label] of groups) {
    const list = plan.checks.filter((c) => c.group === key);
    if (list.length === 0) continue;
    lines.push('');
    lines.push(label);
    for (const c of list) {
      index += 1;
      lines.push(`  ${index}. ${c.tool.padEnd(14)} ${c.reason}`);
      lines.push(`     命令  ${c.command}`);
      if (c.optional) lines.push(`     可选  ${c.optional}`);
    }
  }
  if (plan.checks.length === 0) {
    lines.push('');
    lines.push('没有发现需要检查的配置。如果这是一个刚开始的空目录，这是正常的。');
  }
  if (plan.skipped.length > 0) {
    lines.push('');
    lines.push('跳过');
    for (const s of plan.skipped) lines.push(`  ${s.tool.padEnd(14)} ${s.reason}`);
  }
  return lines.join('\n');
}

function parseArgs(argv) {
  const out = { target: null, json: false, noHome: false };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === '--json') out.json = true;
    else if (argv[i] === '--no-home') out.noHome = true;
    else if (argv[i] === '-h' || argv[i] === '--help') out.help = true;
    else if (argv[i].startsWith('-')) out.error = `未知选项: ${argv[i]}`;
    else if (out.target === null) out.target = argv[i];
    else out.error = `多余的参数: ${argv[i]}`;
  }
  if (out.target === null) out.target = '.';
  return out;
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    process.stdout.write(`agent-guard 计划器\n\n用法\n  node scripts/plan.mjs [目录] [--json] [--no-home]\n\n只读：列出当前项目适用哪些体检命令，不运行、不安装、不修改任何文件。\n`);
    return 0;
  }
  if (args.error) {
    process.stderr.write(`${args.error}\n`);
    return 2;
  }
  const root = path.resolve(args.target);
  if (!isDir(root)) {
    process.stderr.write(`不是目录: ${args.target}\n`);
    return 2;
  }
  const plan = buildPlan(root, { noHome: args.noHome });
  if (args.json) process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
  else process.stdout.write(`${renderTerminal(plan)}\n`);
  return 0;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) process.exitCode = main();
