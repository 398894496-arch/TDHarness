#!/usr/bin/env node
// Proof for company-krouter-semantic-v1 (server/krouter-extras.js; the user, 2026-12-01: 「要装新的功能」「默认启用」).
// - KRouter's extras (semantic recall, passage reranking) are on once their Python and the embedding model are under
//   <runtime>/krouter-extras, with nothing to set; not there, or TDH_KROUTER_EXTRAS=0: as before.
// - The knowledge search then runs KRouter with that Python, tells it where the models are and waits longer for a
//   lookup; the nightly does the same and adds KRouter's own `embed` step: every memory on the company disk (the shared
//   one, a department's, a group's, each person's), whether or not it had a conversation that day.
// - The vendored KRouter loads with no extra package and says both are off when nothing is installed.
// Ends with KROUTER_SEMANTIC_PROVE_OK=1.
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const { extras } = require(path.join(ROOT, 'server', 'krouter-extras.js'));
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'tdh-krsem-'));
const put = (rel) => { const f = path.join(T, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x'); return f; };

try {
  delete process.env.TDH_KROUTER_EXTRAS;
  delete process.env.TDH_KROUTER_EXTRAS_DIR;
  // 1. Nothing installed: off.
  assert.strictEqual(extras(T), null);
  // The Python alone, or the model alone: still off.
  const py = put(path.join('krouter-extras', 'venv', 'Scripts', 'python.exe'));
  assert.strictEqual(extras(T), null);
  put(path.join('krouter-extras', 'models', 'semantic', 'onnx', 'model.onnx'));
  // 2. Both there: on, with nothing to set.
  const ex = extras(T);
  assert.ok(ex && ex.python === py);
  assert.deepStrictEqual(ex.env, {
    KROUTER_EXTRAS_VENV: path.join(T, 'krouter-extras', 'venv'),
    KROUTER_SEMANTIC_MODEL: path.join(T, 'krouter-extras', 'models', 'semantic'),
    KROUTER_RERANK_MODEL: path.join(T, 'krouter-extras', 'models', 'rerank'),
  });
  // A venv made on a Mac or Linux box has bin/python.
  fs.rmSync(path.join(T, 'krouter-extras', 'venv', 'Scripts'), { recursive: true });
  assert.strictEqual(extras(T), null);
  const py2 = put(path.join('krouter-extras', 'venv', 'bin', 'python'));
  assert.strictEqual(extras(T).python, py2);
  // 3. The switch.
  process.env.TDH_KROUTER_EXTRAS = '0';
  assert.strictEqual(extras(T), null);
  delete process.env.TDH_KROUTER_EXTRAS;

  // 4. The wiring.
  const ks = fs.readFileSync(path.join(ROOT, 'server', 'knowledge-search.js'), 'utf8');
  assert.ok(ks.includes("const ex = krExtras(path.join(ROOT, 'runtime'));\n  if (ex) return ex.python;"), 'the search runs KRouter with the extras Python');
  assert.ok(ks.includes("...((krExtras(path.join(ROOT, 'runtime')) || {}).env || {}), KROUTER_CACHE_DIR: KR_CACHE"), 'and tells it where the models are');
  assert.ok(ks.includes("(krExtras(path.join(ROOT, 'runtime')) ? 20000 : 6000)"), 'and waits longer');
  // The first question of a new process loads the models: it gets a minute, and the service asks it itself at start.
  assert.ok(ks.includes("const limit = ms || (cold && krExtras(path.join(ROOT, 'runtime')) ? 60000 : krMs());") && ks.includes('resolve(null); }, limit);'));
  assert.ok(/LISTEN=127\.0\.0\.1:' \+ PORT \+ '\\n'\);\n  krWarm\(\);/.test(ks) && ks.includes("banks: [{ name: 'company', dir }] }, 90000);"));
  const nt = fs.readFileSync(path.join(ROOT, 'server', 'krouter-nightly.js'), 'utf8');
  assert.ok(nt.includes("require('./krouter-extras').extras(RUNTIME)") && nt.includes('EXTRAS ? EXTRAS.python :'));
  assert.ok(nt.includes('if (EXTRAS) Object.assign(env, EXTRAS.env);'));
  assert.ok(nt.includes("+ (EXTRAS ? ',embed' : '')") && nt.includes("['semantic.py', 'nightly', '--vault', bank]"));
  // Every memory, not only the ones with a conversation that day (the user: 「以后自动完成」).
  assert.ok(nt.includes('for (const bank of memoryBanks(roster)) {') && nt.includes("path.join(COMPANY, '_handbook', d.name, '_memory')") && nt.includes("path.join(home, '_memory')"));

  // 5. The vendored KRouter loads with the standard library alone; nothing installed: both off, lookups as before.
  const scripts = path.join(ROOT, 'server', 'vendor', 'krouter', 'scripts');
  assert.ok(['semantic.py', 'rerank.py'].every((f) => fs.existsSync(path.join(scripts, f))));
  const r = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', '-S', '-c',
    'import sys; sys.path.insert(0, sys.argv[1])\nimport recall_index, recollect, session_hook, semantic, rerank\nprint("SEM=%s RR=%s" % (semantic.available(), rerank.available()))', scripts],
  { encoding: 'utf8', env: Object.assign({}, process.env, { KROUTER_SEMANTIC_MODEL: path.join(T, 'none'), KROUTER_RERANK_MODEL: path.join(T, 'none') }) });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(/SEM=False RR=False/.test(r.stdout), r.stdout);
  console.log('KROUTER_SEMANTIC_PROVE_OK=1');
} finally {
  fs.rmSync(T, { recursive: true, force: true });
}
