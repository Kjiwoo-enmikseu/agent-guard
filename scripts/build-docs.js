#!/usr/bin/env node
/**
 * Generates docs/sample-plan.html from the planner's output on examples/demo.
 *   node scripts/build-docs.js
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const planScript = path.join(repo, 'skills', 'agent-guard', 'scripts', 'plan.mjs');
const source = path.join(repo, 'examples', 'demo');

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-guard-docs-'));
let output;
try {
  fs.cpSync(source, tmp, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: tmp, stdio: 'ignore' });
  const res = spawnSync(process.execPath, [planScript, tmp, '--no-home'], { encoding: 'utf8' });
  if (res.status !== 0) throw new Error(res.stderr || `planner exited ${res.status}`);
  output = res.stdout.split(tmp).join('examples/demo').trimEnd();
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>样例计划 · agent-guard</title>
<style>
  :root { --ink:#1a1a1a; --muted:#6a6a6a; --rule:#dcd7ce; --paper:#fbf9f4; --accent:#0d6e6e; }
  body { margin:0; background:var(--paper); color:var(--ink); line-height:1.65;
    font-family: ui-sans-serif, -apple-system, "Segoe UI", "PingFang SC", "Noto Sans CJK SC", sans-serif; }
  main { max-width:48rem; margin:0 auto; padding:4rem 1.5rem 5rem; }
  h1 { font-family: ui-serif, "Songti SC", Georgia, serif; font-size:1.9rem; font-weight:600; margin:0 0 .6rem; }
  p { font-size:.96rem; margin:0 0 1.2rem; }
  a { color:var(--accent); text-decoration:none; border-bottom:1px solid rgba(13,110,110,.35); }
  pre { background:#f3efe6; border-left:2px solid var(--rule); padding:1.1rem 1.2rem; overflow-x:auto; font-size:.82rem; line-height:1.55; }
  code { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
  .muted { color:var(--muted); font-size:.92rem; }
</style>
</head>
<body>
<main>
<a class="muted" href="./">← agent-guard</a>
<h1>样例计划：examples/demo</h1>
<p>把一个故意埋了常见问题的示例项目复制到临时目录、<code>git init</code> 之后运行计划器。它只读目录结构，不执行任何检查，八条适用工具就被挑出来，每条都带可以直接复制运行的命令和跳过其他工具的理由。</p>
<pre><code>${escapeHtml(output)}</code></pre>
<p class="muted">复现：<code>npm run demo</code>。示例项目的文件在 <code>examples/demo/</code>。</p>
</main>
</body>
</html>
`;

fs.writeFileSync(path.join(repo, 'docs', 'sample-plan.html'), html);
console.log('wrote docs/sample-plan.html');
