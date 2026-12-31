#!/usr/bin/env node
/**
 * Copies examples/demo to a temp directory, makes it a git repository (so
 * fresh-clone applies), runs the planner on it and prints the result.
 * The temp copy is removed afterwards.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const source = path.join(repo, 'examples', 'demo');
const planScript = path.join(repo, 'skills', 'agent-guard', 'scripts', 'plan.mjs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-guard-demo-'));
try {
  fs.cpSync(source, tmp, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: tmp, stdio: 'ignore' });

  console.log('$ node skills/agent-guard/scripts/plan.mjs <examples/demo> --no-home');
  console.log('');
  const result = spawnSync(process.execPath, [planScript, tmp, '--no-home'], {
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
  });
  process.stdout.write(result.stdout || '');
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) process.exitCode = result.status ?? 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
