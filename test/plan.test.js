import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildPlan, findSkillDirs } from '../skills/agent-guard/scripts/plan.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const planScript = path.resolve(here, '..', 'skills', 'agent-guard', 'scripts', 'plan.mjs');

function tmpDir(prefix = 'agent-guard-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeTree(root, files) {
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
}

function planWith(files, { homeFiles = {}, rootName } = {}) {
  const base = tmpDir();
  const root = rootName ? path.join(base, rootName) : path.join(base, 'project');
  const home = path.join(base, 'home');
  fs.mkdirSync(root, { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  writeTree(root, files);
  writeTree(home, homeFiles);
  return buildPlan(root, { home });
}

const byTool = (plan, tool) => plan.checks.find((c) => c.tool === tool);
const skipped = (plan, tool) => plan.skipped.find((s) => s.tool === tool);

test('empty directory: nothing applies, all eight tools are skipped with a reason', () => {
  const plan = planWith({});
  assert.equal(plan.checks.length, 0);
  assert.equal(plan.skipped.length, 8);
  for (const s of plan.skipped) assert.ok(s.reason.length > 0, s.tool);
  assert.deepEqual(plan.groups, { repo: 0, agent: 0 });
});

test('git repository: fresh-clone applies; Node projects get the --run hint', () => {
  const plain = planWith({ '.git/HEAD': 'ref: refs/heads/main\n' });
  const check = byTool(plain, 'fresh-clone');
  assert.ok(check);
  assert.equal(check.group, 'repo');
  assert.equal(check.command, 'npx -y @kjiwoo-enmikseu/fresh-clone@latest . --fail-on none');
  assert.equal(check.optional, null);
  assert.equal(byTool(plain, 'actions-doctor'), undefined);
  assert.ok(skipped(plain, 'actions-doctor'));

  const node = planWith({
    '.git/HEAD': 'ref: refs/heads/main\n',
    'package.json': '{"name":"x"}',
  });
  assert.match(byTool(node, 'fresh-clone').optional, /--run/);
});

test('workflows: only .yml/.yaml files under .github/workflows count', () => {
  const plan = planWith({
    '.github/workflows/ci.yml': 'name: CI\n',
    '.github/workflows/release.yaml': 'name: Release\n',
    '.github/workflows/notes.txt': 'not a workflow\n',
  });
  const check = byTool(plan, 'actions-doctor');
  assert.ok(check);
  assert.match(check.reason, /2 个工作流/);
  assert.equal(plan.signals.workflows, 2);
});

test('env-doctor: triggered by .env files or by process.env in source', () => {
  const byFile = planWith({ '.env.example': 'API_URL=\n' });
  assert.match(byTool(byFile, 'env-doctor').reason, /\.env\.example/);

  const bySource = planWith({ 'src/config.js': 'export const url = process.env.API_URL;\n' });
  assert.match(byTool(bySource, 'env-doctor').reason, /src\/config\.js/);

  const neither = planWith({ 'src/index.js': 'export const x = 1;\n' });
  assert.equal(byTool(neither, 'env-doctor'), undefined);
  assert.ok(skipped(neither, 'env-doctor'));

  const python = planWith({ 'app/main.py': 'import os\nKEY = os.environ["KEY"]\n' });
  assert.match(byTool(python, 'env-doctor').reason, /app\/main\.py/);

  const inNodeModules = planWith({ 'node_modules/pkg/index.js': 'process.env.X\n' });
  assert.equal(byTool(inNodeModules, 'env-doctor'), undefined);
});

test('mcpdoctor: project config uses the directory, user-level only uses -g', () => {
  const project = planWith({ '.mcp.json': '{"mcpServers":{}}\n' }, { homeFiles: { '.claude.json': '{}' } });
  const check = byTool(project, 'mcpdoctor');
  assert.equal(check.command, 'npx -y @kjiwoo-enmikseu/mcpdoctor@latest . --fail-on none');
  assert.match(check.optional, /-g/);

  const homeOnly = planWith({}, { homeFiles: { '.cursor/mcp.json': '{}' } });
  const homeCheck = byTool(homeOnly, 'mcpdoctor');
  assert.equal(homeCheck.command, 'npx -y @kjiwoo-enmikseu/mcpdoctor@latest -g --fail-on none');
  assert.match(homeCheck.reason, /\.cursor\/mcp\.json/);

  const none = planWith({});
  assert.ok(skipped(none, 'mcpdoctor'));
});

test('mcpdoctor: --no-home ignores user-level configs', () => {
  const base = tmpDir();
  const root = path.join(base, 'project');
  const home = path.join(base, 'home');
  fs.mkdirSync(root, { recursive: true });
  writeTree(home, { '.claude.json': '{}' });
  const plan = buildPlan(root, { home, noHome: true });
  assert.equal(byTool(plan, 'mcpdoctor'), undefined);
});

test('perm-audit: project settings vs home settings', () => {
  const project = planWith({ '.claude/settings.local.json': '{}' });
  const check = byTool(project, 'perm-audit');
  assert.equal(check.command, 'npx -y @kjiwoo-enmikseu/perm-audit@latest . --fail-on none');
  assert.match(check.reason, /settings\.local\.json/);

  const homeOnly = planWith({}, { homeFiles: { '.claude/settings.json': '{}' } });
  const homeCheck = byTool(homeOnly, 'perm-audit');
  assert.equal(homeCheck.command, 'npx -y @kjiwoo-enmikseu/perm-audit@latest . -g --fail-on none');
  assert.match(homeCheck.reason, /~\/\.claude\/settings\.json/);

  const none = planWith({ 'CLAUDE.md': '# hi\n' });
  assert.ok(skipped(none, 'perm-audit'));
});

test('context-budget: instruction files, cursor rules and skills all count', () => {
  const files = planWith({ 'AGENTS.md': '# a\n', 'CLAUDE.md': '# c\n' });
  const check = byTool(files, 'context-budget');
  assert.match(check.reason, /AGENTS\.md、CLAUDE\.md/);
  assert.match(check.optional, /--global/);
  assert.equal(files.signals.instructionFiles, 2);

  const cursor = planWith({ '.cursor/rules/style.mdc': 'rule\n', '.cursor/rules/ignore.txt': 'x\n' });
  assert.match(byTool(cursor, 'context-budget').reason, /\.cursor\/rules\/style\.mdc/);

  const onlySkill = planWith({ 'skills/a/SKILL.md': '# a\n' });
  assert.match(byTool(onlySkill, 'context-budget').reason, /1 个 skill/);
});

test('skills: discovers SKILL.md directories, picks the shared root, ignores node_modules', () => {
  const root = tmpDir();
  writeTree(root, {
    'skills/a/SKILL.md': '# a\n',
    'skills/b/SKILL.md': '# b\n',
    'node_modules/x/SKILL.md': '# x\n',
    'notes/readme.md': '# n\n',
  });
  assert.deepEqual(findSkillDirs(root), ['skills/a', 'skills/b']);

  const plan = planWith({
    'skills/a/SKILL.md': '# a\n',
    'skills/b/SKILL.md': '# b\n',
  });
  const tuner = byTool(plan, 'skill-tuner');
  const cost = byTool(plan, 'skill-cost');
  assert.equal(plan.signals.skills, 2);
  assert.equal(tuner.command, 'npx -y skill-tuner@latest scan skills --fail-on none');
  assert.equal(cost.command, 'npx -y @kjiwoo-enmikseu/skill-cost@latest skills --fail-on none');
  assert.match(cost.optional, /对比.*已安装/);
});

test('skills: a skill at the project root is scanned in place', () => {
  const plan = planWith({ 'SKILL.md': '# mine\n' });
  assert.equal(byTool(plan, 'skill-tuner').command, 'npx -y skill-tuner@latest scan . --fail-on none');
  assert.equal(byTool(plan, 'skill-cost').command, 'npx -y @kjiwoo-enmikseu/skill-cost@latest . --fail-on none');
});

test('skills: installed locations skip self-comparison with --no-installed', () => {
  const project = planWith({ '.claude/skills/one/SKILL.md': '# one\n', '.claude/skills/two/SKILL.md': '# two\n' });
  const cost = byTool(project, 'skill-cost');
  assert.equal(cost.command, 'npx -y @kjiwoo-enmikseu/skill-cost@latest .claude/skills --no-installed --fail-on none');

  // Running the planner on a single installed skill directory itself.
  const base = tmpDir();
  const root = path.join(base, '.claude', 'skills', 'one');
  const home = path.join(base, 'home');
  writeTree(root, { 'SKILL.md': '# one\n' });
  fs.mkdirSync(home, { recursive: true });
  const single = buildPlan(root, { home });
  assert.equal(
    byTool(single, 'skill-cost').command,
    'npx -y @kjiwoo-enmikseu/skill-cost@latest . --no-installed --fail-on none',
  );
});

test('skills: mixed roots fall back to the common ancestor so every skill is covered', () => {
  const plan = planWith({
    'skills/a/SKILL.md': '# a\n',
    'other/b/SKILL.md': '# b\n',
  });
  assert.equal(byTool(plan, 'skill-tuner').command, 'npx -y skill-tuner@latest scan . --fail-on none');
  assert.equal(byTool(plan, 'skill-cost').command, 'npx -y @kjiwoo-enmikseu/skill-cost@latest . --fail-on none');
});

test('findSkillDirs: respects maxDepth', () => {
  const root = tmpDir();
  writeTree(root, { 'a/b/c/d/SKILL.md': '# deep\n' });
  assert.deepEqual(findSkillDirs(root, { maxDepth: 4 }), ['a/b/c/d']);
  assert.deepEqual(findSkillDirs(root, { maxDepth: 2 }), []);
});

test('groups count repo and agent checks separately', () => {
  const plan = planWith({
    '.git/HEAD': 'ref\n',
    '.github/workflows/ci.yml': 'name: CI\n',
    '.claude/settings.json': '{}',
  });
  assert.deepEqual(plan.groups, { repo: 2, agent: 1 });
});

test('CLI: --json prints a parseable plan and exits 0', () => {
  const base = tmpDir();
  const root = path.join(base, 'project');
  writeTree(root, { 'AGENTS.md': '# a\n' });
  const res = spawnSync(process.execPath, [planScript, root, '--json', '--no-home'], { encoding: 'utf8' });
  assert.equal(res.status, 0);
  const plan = JSON.parse(res.stdout);
  assert.equal(plan.root, root);
  assert.equal(plan.checks[0].tool, 'context-budget');
});

test('CLI: terminal output lists checks, commands and skipped tools', () => {
  const base = tmpDir();
  const root = path.join(base, 'project');
  writeTree(root, { '.mcp.json': '{}' });
  const res = spawnSync(process.execPath, [planScript, root, '--no-home'], { encoding: 'utf8' });
  assert.equal(res.status, 0);
  assert.match(res.stdout, /agent-guard/);
  assert.match(res.stdout, /mcpdoctor/);
  assert.match(res.stdout, /npx -y @kjiwoo-enmikseu\/mcpdoctor@latest \. --fail-on none/);
  assert.match(res.stdout, /跳过/);
  assert.match(res.stdout, /fresh-clone/);
});

test('CLI: -h prints usage; bad option and non-directory exit 2', () => {
  const help = spawnSync(process.execPath, [planScript, '-h'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /plan\.mjs \[目录\]/);

  const badOption = spawnSync(process.execPath, [planScript, '--nope'], { encoding: 'utf8' });
  assert.equal(badOption.status, 2);
  assert.match(badOption.stderr, /未知选项/);

  const extra = spawnSync(process.execPath, [planScript, '.', 'other'], { encoding: 'utf8' });
  assert.equal(extra.status, 2);

  const missing = spawnSync(process.execPath, [planScript, path.join(tmpDir(), 'nope')], { encoding: 'utf8' });
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /不是目录/);
});
