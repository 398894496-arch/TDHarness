'use strict';

// Company knowledge search. Listens on loopback only; the LAN reaches it
// through the login site at /company/knowledge (Caddy strips that prefix).
//
// Every search needs the gateway token a person got at login (Authorization:
// Bearer dsh_... or X-Company-Gw-Token). The token must be live in
// gw-tokens.json and belong to an active person on the roster, so revoking a
// token or disabling a person cuts search off at once. Name headers such as
// X-Auth-Request-User are ignored: anyone can type a name into a header.
//
// What a person can find is decided by where a file sits, then narrowed by its
// frontmatter; frontmatter never widens it. visibility: self = the owner, the
// director of the owner's department and admins; dept = that department; boss =
// admins; company = no narrowing. By folder:
//   everyone   company/_handbook/_company     documents for the whole company
//              company/_shared/_memory        company memory (admins and directors write it)
//              brain/30-lessons, 00-company   corrections, company facts
//              their own personal _memory and their own daily pages (11-l1, 10-logs)
//   department company/_handbook/<dept> of a department kept apart (runtime/kb-zones.json, below),
//              brain/20-l2/<dept>
//   everyone   company/_handbook/<dept> of every other department: the shared knowledge base
//   director   + the daily pages and inbox of their department
//   admin      every handbook, every daily page and lesson, the boss inbox
// Raw conversations (brain/10-l0) never come up in a search; they are read one
// file at a time by path (evidence), by their owner, the director of that
// department, or an admin. brain/90-system is never served.
//
// Ranking, passages and office files: kb-index.js.

require('./crash-log.js').install('knowledge-search');   // company-crash-log-v1
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const { createIndex } = require('./kb-index');

const ROOT = process.env.TDH_ROOT || 'D:\\dsh';
const BRAIN = process.env.TDH_BRAIN || path.join(ROOT, 'brain');
const COMPANY = process.env.TDH_COMPANY || path.join(ROOT, 'company');
const PORT = Number(process.env.TDH_KNOW_PORT || 4182);
const TOKENS = process.env.TDH_GW_TOKENS || path.join(ROOT, 'runtime', 'gw-tokens.json');
const ROSTER = process.env.TDH_ROSTER || path.join(ROOT, 'runtime', 'roster.json');
const LOG = process.env.TDH_KNOW_LOG || path.join(ROOT, 'logs', 'knowledge-search.log');
const LIMIT = 24;
// Text already pulled out of PDFs, so a restart does not read them again. Safe to delete.
const CACHE = process.env.TDH_KB_CACHE || path.join(ROOT, 'runtime', 'kb-cache');

// OCR for scanned PDFs and pictures, and old Office files (.doc .xls .ppt .wps .et .dps):
// on once server\install-ocr.ps1 has set up its venv and written runtime\ocr.json (it does
// so only after reading a test image correctly). Both run from that venv.
function venvTool(envExe, envArgs, script) {
  if (process.env[envExe]) return { exe: process.env[envExe], args: JSON.parse(process.env[envArgs] || '[]') };
  const j = readJson(path.join(ROOT, 'runtime', 'ocr.json'));
  if (j && j.python && fs.existsSync(j.python)) return { exe: j.python, args: ['-I', path.join(__dirname, script)] };
  return null;
}

const index = createIndex({
  skipDir: (name) => name.charAt(0) === '.' || name === 'node_modules' || name === '90-system',
  cacheDir: CACHE,
  ocr: venvTool('TDH_OCR_EXE', 'TDH_OCR_ARGS', 'ocr.py'),
  legacy: venvTool('TDH_LEGACY_EXE', 'TDH_LEGACY_ARGS', 'legacy-office.py'),
});

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { return null; }
}

function tokenOf(req) {
  const h = String(req.headers.authorization || '').trim();
  if (/^bearer\s+/i.test(h)) return h.replace(/^bearer\s+/i, '').trim();
  return String(req.headers['x-company-gw-token'] || '').trim();
}

// The person behind a live token, or null when there is none.
function personOf(token) {
  if (!token || token.indexOf('dsh_') !== 0) return null;
  const store = readJson(TOKENS);
  const rows = store && Array.isArray(store.tokens) ? store.tokens : [];
  const hit = rows.find((r) => r && !r.revoked_at && String(r.token || '') === token);
  if (!hit || !hit.pid) return null;
  const roster = readJson(ROSTER);
  const people = roster && Array.isArray(roster.people) ? roster.people : [];
  const who = people.find((p) => p && String(p.pid || '') === String(hit.pid));
  if (!who || !who.login || (who.status || 'active') !== 'active') return null;
  const login = String(who.login);
  const role = ['admin', 'director'].indexOf(String(who.role || '')) >= 0 ? String(who.role) : 'employee';
  const dept = String(who.dept || '');
  // The brain files admins (and anyone without a department) under "boss" (homes-from-share.js).
  const bdept = role === 'admin' || !dept || dept === '*' || dept === 'company' ? 'boss' : dept;
  // company-own-memory-v1: the person's own folder on the share (the roster's `personal`), where their memory is.
  const home = String(who.personal || who.workspace || '');
  return { login, role, dept, bdept, home };
}

function audit(login, route, hits) {
  try {
    fs.mkdirSync(path.dirname(LOG), { recursive: true });
    fs.appendFileSync(LOG, JSON.stringify({ t: new Date().toISOString(), login, route, hits }) + '\n');
  } catch (e) { /* the search still answers */ }
}

const safe = (s) => String(s || '').replace(/[^A-Za-z0-9._-]/g, '');
const B = (...p) => path.join(BRAIN, ...p);
const C = (...p) => path.join(COMPANY, ...p);

// <brain>/<layer>/<any dept>/<login>: a person's own pages stay theirs when they change department.
function ownDirs(layer, login) {
  let depts = [];
  try { depts = fs.readdirSync(B(layer), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (e) { return []; }
  return depts.map((d) => B(layer, d, login));
}

// company-own-memory-v1: a person's own memory is the _memory in their own folder (the roster's `personal`, where
// KRouter's nightly writes their session excerpts), an admin's too. Before, every admin got _office/_memory, the
// seed admin's (tdh's) own folder: a second admin (小潘, 2026-11-20) was handed tdh's session excerpts by
// prior_work, and never found his own. Without a folder in the roster: the old rule.
function personalMemory(person) {
  const home = person.home ? path.resolve(person.home) : '';
  if (home && under(COMPANY, home) && home.toLowerCase() !== path.resolve(COMPANY).toLowerCase()) return path.join(home, '_memory');
  return person.role === 'admin' ? C('_office', '_memory') : C('content', 'emp-' + safe(person.login), '_memory');
}

// company-kb-zones-v1: the company knowledge base is one shared base, except the departments
// listed in runtime/kb-zones.json { "private": ["<dept id>", ...] } (行政财务), whose handbook only
// that department and admins open. No file: a department whose name has 财务 in it is kept apart.
// secure-folders.ps1 reads the same file, so the share's folder rights agree with the search.
const ZONES = process.env.TDH_KB_ZONES || path.join(ROOT, 'runtime', 'kb-zones.json');
function privateDepts() {
  const z = readJson(ZONES);
  if (z && Array.isArray(z.private)) return new Set(z.private.map((d) => safe(d)).filter(Boolean));
  const roster = readJson(ROSTER);
  const depts = roster && Array.isArray(roster.depts) ? roster.depts : [];
  return new Set(depts.filter((d) => d && /财务/.test(String(d.name || ''))).map((d) => safe(d.id)).filter(Boolean));
}
function handbookDepts() {
  let names = [];
  // A department folder; _company, the zones some departments share (_<name>) and anything else starting with _ are not.
  try { names = fs.readdirSync(C('_handbook'), { withFileTypes: true }).filter((d) => d.isDirectory() && d.name.charAt(0) !== '_').map((d) => d.name); } catch (e) { return []; }
  return names;
}
// company-kb-groups-v1: a zone some departments share, listed in kb-zones.json
// { "groups": [{ "dir": "_sales-finance", "depts": ["<销售>", "<行政财务>"] }] } (2026-11-20: customers, floor
// prices and costs are for sales and finance only). Only those departments and admins open _handbook/<dir>.
// secure-folders.ps1 reads the same list.
function kbGroups() {
  const z = readJson(ZONES);
  const gs = z && Array.isArray(z.groups) ? z.groups : [];
  return gs.map((g) => ({ dir: String((g && g.dir) || ''), depts: new Set(((g && Array.isArray(g.depts)) ? g.depts : []).map((d) => safe(d)).filter(Boolean)) }))
    .filter((g) => /^_[A-Za-z0-9._-]+$/.test(g.dir) && g.dir !== '_company' && g.depts.size);
}

function roots(person) {
  const out = [
    C('_handbook', '_company'),
    C('_shared', '_memory'),
    B('30-lessons'),
    B('00-company'),
    personalMemory(person),
  ].concat(ownDirs('11-l1', person.login), ownDirs('10-logs', person.login));
  if (person.role === 'admin') {
    return out.concat([C('_handbook'), B('20-l2'), B('11-l1'), B('10-logs'), B('_inbox')]);
  }
  const d = safe(person.dept);
  const bd = safe(person.bdept);
  const apart = privateDepts();
  for (const h of handbookDepts()) if (!apart.has(h) && h !== d) out.push(C('_handbook', h));
  if (d) out.push(C('_handbook', d));
  for (const g of kbGroups()) if (d && g.depts.has(d)) out.push(C('_handbook', g.dir));
  for (const f of peopleFolders()) if (f.readers.indexOf(person.login) >= 0) out.push(f.dir);
  if (bd) out.push(B('20-l2', bd));
  if (person.role === 'director' && bd) out.push(B('11-l1', bd), B('10-logs', bd), B('_inbox', 'director', bd));
  return out;
}

function under(root, full) {
  const a = path.resolve(root).toLowerCase();
  const b = path.resolve(full).toLowerCase();
  return b === a || b.indexOf(a.endsWith(path.sep) ? a : a + path.sep) === 0;
}

// Frontmatter can only narrow what the folder already allows.
function fmAllows(person, fm) {
  const vis = String((fm && fm.visibility) || '').trim();
  if (person.role === 'admin' || !vis || vis === 'company') return true;
  if (fm.owner && String(fm.owner) === person.login) return true;
  const sameDept = [person.dept, person.bdept].indexOf(String(fm.dept || '')) >= 0;
  // self: the owner, the director of the owner's department, admins.
  if (vis === 'self') return person.role === 'director' && sameDept;
  if (vis === 'boss') return false;
  if (vis === 'dept') return sameDept;
  return true;
}

// Raw conversations and daily pages, one file by path: owner, their director, admin.
function evidenceAllows(person, full) {
  if (!under(BRAIN, full) || under(B('90-system'), full)) return false;
  const rel = path.relative(BRAIN, full).split(path.sep);
  if (rel[0] !== '10-l0' && rel[0] !== '11-l1' && rel[0] !== '10-logs') {
    return roots(person).some((r) => under(r, full));
  }
  if (person.role === 'admin') return true;
  if (rel[2] === person.login) return true;
  return person.role === 'director' && rel[1] === person.bdept;
}

function relName(full) {
  if (under(COMPANY, full)) return 'company/' + path.relative(COMPANY, full).split(path.sep).join('/');
  return path.relative(BRAIN, full).split(path.sep).join('/');
}

function layerOf(full) {
  const r = relName(full);
  if (/^10-l0\//.test(r)) return 'evidence';
  if (/^company\/_handbook\//.test(r)) return 'handbook';
  if (/\/_memory\//.test(r)) return 'memory';
  if (/^(11-l1|10-logs)\//.test(r)) return 'daily';
  if (/^(20-l2|30-lessons|00-company)\//.test(r)) return 'lesson';
  if (/^_inbox\//.test(r)) return 'inbox';
  return 'lookup';
}

// A hit in a PDF, deck or workbook says which page or sheet: line numbers of extracted text
// mean nothing to the person who opens the file.
function hit(h) {
  const doc = h.section && !/\.(md|txt)$/i.test(h.full);
  // The page heading is in the passage too; once it is in front, drop the copy.
  let text = h.text;
  if (doc) {
    const head = text.match(/^#{1,6} /);
    if (head && text.slice(head[0].length).startsWith(h.section)) text = text.slice(head[0].length + h.section.length).trim();
    text = '〔' + h.section + '〕 ' + text;
  }
  return { layer: layerOf(h.full), path: relName(h.full), line: h.line, text, title: h.title };
}

function resolveNamed(named) {
  let p = String(named || '').trim().replace(/\\/g, '/');
  if (!p) return '';
  if (/^[A-Za-z]:\//.test(p) || p.charAt(0) === '/') {
    const abs = path.resolve(p);
    return under(BRAIN, abs) || under(COMPANY, abs) ? abs : '';
  }
  p = p.replace(/^\/+/, '');
  if (p.indexOf('company/') === 0) return path.resolve(COMPANY, p.slice('company/'.length));
  return path.resolve(BRAIN, p);
}

// company-krouter-memory-v1: the memory layer (this person's own memory and the company memory) is
// also asked of KRouter (server/krouter-recall.py, pinned in server/vendor/krouter), one bank per
// folder, so its ranking and refusal never draw on a page the person cannot open. What KRouter is
// sure of goes first; the handbook search below still answers everything and stands in when
// KRouter is not there. Off with TDH_KROUTER=0.
const KR_ON = process.env.TDH_KROUTER !== '0';
const KR_SCRIPT = path.join(__dirname, 'krouter-recall.py');
const KR_CACHE = process.env.TDH_KROUTER_CACHE || path.join(ROOT, 'runtime', 'krouter-cache');
// company-krouter-semantic-v1: with KRouter's extras installed (krouter-extras.js) a lookup also embeds what changed
// (2 s at most) and reranks (10 s at most, the first one loads the models), so it gets longer before it is given up.
const { extras: krExtras } = require('./krouter-extras');
const krMs = () => Number(process.env.TDH_KROUTER_MS || (krExtras(path.join(ROOT, 'runtime')) ? 20000 : 6000));
function krPython() {
  if (process.env.TDH_KROUTER_PYTHON) return process.env.TDH_KROUTER_PYTHON;
  const ex = krExtras(path.join(ROOT, 'runtime'));
  if (ex) return ex.python;
  if (process.platform === 'win32') {
    const p = 'C:\\Program Files\\Python312\\python.exe';
    return fs.existsSync(p) ? p : 'python';
  }
  return 'python3';
}
let kr = null;       // { child, buf, waiting: [resolve] }
let krChain = Promise.resolve();
let krVersion = '';
function krStart() {
  if (kr || !KR_ON || !fs.existsSync(KR_SCRIPT)) return kr;
  let child;
  try {
    child = spawn(krPython(), ['-u', KR_SCRIPT], {
      env: { ...process.env, ...((krExtras(path.join(ROOT, 'runtime')) || {}).env || {}), KROUTER_CACHE_DIR: KR_CACHE, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    });
  } catch (e) { return null; }
  const me = { child, buf: '', waiting: [] };
  child.stdout.on('data', (c) => {
    me.buf += c.toString('utf8');
    let i;
    while ((i = me.buf.indexOf('\n')) >= 0) {
      const line = me.buf.slice(0, i);
      me.buf = me.buf.slice(i + 1);
      const w = me.waiting.shift();
      if (w) { let j = null; try { j = JSON.parse(line); } catch (e) { j = null; } w(j); }
    }
  });
  const gone = () => { if (kr === me) kr = null; for (const w of me.waiting.splice(0)) w(null); };
  child.on('exit', gone);
  child.on('error', gone);
  kr = me;
  return kr;
}
// One question at a time on the one process; a slow or dead one is replaced.
// company-krouter-semantic-v1: with the extras the first question a new process answers loads the two models (about
// ten seconds on the 2026-12 server, more while the machine is busy), so that one is given a minute; krWarm asks it at
// start, of the company memory, so that it is not a person's message that waits.
function krAsk(req, ms) {
  const run = () => new Promise((resolve) => {
    const cold = !kr;
    const k = krStart();
    if (!k) return resolve(null);
    const limit = ms || (cold && krExtras(path.join(ROOT, 'runtime')) ? 60000 : krMs());
    const t = setTimeout(() => { try { k.child.kill(); } catch (e) { /* gone */ } resolve(null); }, limit);
    k.waiting.push((j) => { clearTimeout(t); resolve(j); });
    try { k.child.stdin.write(JSON.stringify(req) + '\n'); } catch (e) { clearTimeout(t); resolve(null); }
  });
  const p = krChain.then(run, run);
  krChain = p.then(() => null, () => null);
  return p;
}
function krWarm() {
  if (!KR_ON || !krExtras(path.join(ROOT, 'runtime'))) return;
  const dir = C('_shared', '_memory');
  if (fs.existsSync(dir)) krAsk({ query: '经验 方法 规则', limit: 1, banks: [{ name: 'company', dir }] }, 90000);
}
// company-memory-shared-v1: memory is not split into personal and team any more. What anyone asks to
// remember goes into the company memory (_shared/_memory) that everyone searches; a department kept
// apart (行政财务, privateDepts()) keeps its own (_handbook/<dept>/_memory), which only it reads.
// Pages written to a personal _memory before this stay findable by their owner.
function memoryHome(person) {
  const dept = safe(person.dept || '');
  if (dept && privateDepts().has(dept)) return { zone: 'dept', dir: C('_handbook', dept, '_memory') };
  return { zone: 'shared', dir: C('_shared', '_memory') };
}
// company-kb-groups-v1: a zone some departments share keeps its own memory too (customers, floor prices, costs that
// sales or finance asked to remember), _handbook/<group dir>/_memory: only those departments and admins read it.
function groupsOf(person) {
  const d = safe(person.dept || '');
  return kbGroups().filter((g) => person.role === 'admin' || (d && g.depts.has(d)));
}
function memoryBanks(person) {
  const home = memoryHome(person);
  const banks = [{ name: 'company', dir: C('_shared', '_memory') }];
  if (home.zone === 'dept') banks.push({ name: 'dept', dir: home.dir });
  for (const g of groupsOf(person)) banks.push({ name: 'group', dir: C('_handbook', g.dir, '_memory') });
  banks.push({ name: 'personal', dir: personalMemory(person) });
  return banks;
}

const MEM_LAYERS = new Set(['01-projects', '02-methods', '03-evidence', '04-reviews', '05-logs', '90-system']);
const MEM_MAX = 256 * 1024;
function memorySlug(name) {
  return String(name || '').trim().toLowerCase().replace(/\.md$/, '').replace(/[^a-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80);
}
// The server writes (it reaches every bank; a desk's own share account may not, and smbfs refuses the
// kernel's hard-link writes). Replace is atomic (temp + rename); append adds to the end.
function memoryWrite(person, body) {
  const layer = String(body.layer || '');
  if (!MEM_LAYERS.has(layer)) return { ok: false, status: 'bad-layer' };
  const slug = memorySlug(body.name);
  if (!slug) return { ok: false, status: 'bad-name' };
  let content = String(body.content || '').replace(/^\uFEFF/, '');
  if (!content.trim()) return { ok: false, status: 'empty' };
  if (Buffer.byteLength(content, 'utf8') > MEM_MAX) return { ok: false, status: 'too-large' };
  const mode = body.mode === 'append' ? 'append' : 'replace';
  let home = memoryHome(person);
  // zone=customers: customers, floor prices, costs go to the zone sales and finance share, not the company memory.
  if (body.zone === 'customers') {
    const g = groupsOf(person)[0];
    if (!g) return { ok: false, status: 'not-in-zone', hint: '客户信息、底价和成本只有销售和行政财务能记；你不在这两个部门。' };
    home = { zone: 'group:' + g.dir, dir: C('_handbook', g.dir, '_memory') };
  }
  const file = path.join(home.dir, layer, slug + '.md');
  if (!under(home.dir, file)) return { ok: false, status: 'bad-name' };
  const day = new Date().toISOString().slice(0, 10);
  if (mode === 'replace' && !/^---\s*\n/.test(content)) {
    const title = String(body.title || slug).replace(/[\r\n]+/g, ' ').slice(0, 120);
    content = ['---', 'title: ' + title, 'status: active', 'confidence: confirmed', 'source_ref: desk:' + person.login,
      'author: ' + person.login, 'verified_at: ' + day, '---', '', '# ' + title, '', content].join('\n');
  }
  if (mode === 'append') content = '\n<!-- ' + day + ' ' + person.login + ' -->\n' + content;
  if (!content.endsWith('\n')) content += '\n';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (mode === 'append') {
    fs.appendFileSync(file, content, 'utf8');
  } else {
    const tmp = file + '.' + process.pid + '.' + Date.now() + '.tmp';
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, file);
  }
  return { ok: true, status: 'written', zone: home.zone, path: relName(file), mode, bytes: Buffer.byteLength(content, 'utf8') };
}
// How many of a bank's hits to take, by how sure KRouter is. A small bank (a new person's memory)
// often says "none" with the right page first; one strong match of the question's words lets that
// first page through.
function krTake(bank) {
  const c = String(bank.confidence || 'none');
  if (c === 'high' || c === 'medium') return 3;
  if (c === 'low') return 2;
  return Number(bank.strong) >= 1 ? 1 : 0;
}
function krSystemPage(rel) {
  return /^(90-system|90 系统文件)\//.test(String(rel || '').replace(/\\/g, '/'));
}
async function krouterHits(person, query) {
  if (!KR_ON || !query) return [];
  const banks = memoryBanks(person).filter((b) => fs.existsSync(b.dir));
  if (!banks.length) return [];
  const got = await krAsk({ query, limit: 6, banks });
  if (!got || !got.ok || !Array.isArray(got.banks)) return [];
  const out = [];
  for (const b of got.banks) {
    const dir = (banks.find((x) => x.name === b.name) || {}).dir;
    if (!dir) continue;
    // company-kb-no-system-pages-v1 (the user, 2026-12-01: 「过滤掉」): a memory's own upkeep pages (90-system: the
    // standing index, the nightly report, the alias drafts) hold every topic's words and came back as answers (「好的」
    // gave three of them). They are KRouter's working files, not what anyone asked to remember: left out before the
    // count, so the page that does answer is not pushed out by them.
    for (const h of (b.hits || []).filter((x) => !krSystemPage(x && x.rel)).slice(0, krTake(b))) {
      const full = path.resolve(dir, String(h.rel || ''));
      if (!under(dir, full) || !fs.existsSync(full)) continue;
      const doc = index.docs([full])[0];
      if (doc && !fmAllows(person, doc.doc.fm)) continue;
      if (String(h.status || '') === 'superseded') continue;
      // KRouter picks the page; the passage shown is the one in it that answers the question
      // (its own `how` line is the page's first rule, which may be about something else).
      // A passage that is only the page's heading says nothing; then the page's first rule is shown.
      const passage = index.search([full], [query], { limit: 1, perFile: 1 })[0];
      const shown = passage ? hit(passage) : null;
      if (shown && !/^#{1,6} [^\n]*$/.test(String(shown.text || '').trim())) out.push(Object.assign(shown, { via: 'krouter' }));
      else out.push({ layer: 'memory', path: relName(full), line: Number(h.line) || 1, text: String(h.how || (shown && shown.text) || ''), title: path.basename(full, path.extname(full)), via: 'krouter' });
    }
  }
  return out;
}

async function search(person, body) {
  const route = String(body.route || 'search');
  const query = String(body.query || '').trim();
  const who = { account: person.login, role: person.role, dept: person.dept };
  if (route === 'status') {
    if (!krVersion && KR_ON) { const p = await krAsk({ ping: true }); krVersion = (p && p.version) || ''; }
    return { ok: true, status: 'ok', ...who, layer: 'lookup', hits: [], index: index.stats(), krouter: krVersion ? { version: krVersion, banks: memoryBanks(person).map((b) => b.name) } : null };
  }
  // company-krouter-hooks-v1: KRouter's own session-start and per-message hooks, run here for a desk
  // (the desk has no Python). The banks are the ones this person opens: the company memory, their kept-apart
  // department's, and their own.
  if (route === 'hook') {
    if (!KR_ON) return { ok: true, status: 'off', ...who, layer: 'hook', hits: [], text: '' };
    const which = body.hook === 'start' ? 'start' : 'prompt';
    const banks = memoryBanks(person).filter((b) => fs.existsSync(b.dir));
    const got = await krAsk({ hook: which, text: String(body.text || body.query || ''), session: String(body.session || ''), banks });
    const text = got && got.ok ? String(got.text || '') : '';
    return { ok: true, status: text ? 'ok' : 'none', ...who, layer: 'hook', hits: [], text };
  }
  const named = String(body.path || body.evidence_path || '').trim();
  if (body.evidence && !named) return { ok: false, status: 'evidence-need-path', ...who, hits: [] };
  if (named) {
    const full = resolveNamed(named);
    const doc = full && fs.existsSync(full) ? index.docs([full])[0] : null;
    if (!doc || !evidenceAllows(person, full) || !fmAllows(person, doc.doc.fm)) {
      return { ok: true, status: 'not-found', ...who, evidence: true, layer: 'evidence', hits: [] };
    }
    let found = query ? index.search([full], [query], { limit: 6, perFile: 6 }) : [];
    if (!found.length) found = index.preview(full, 6);
    return { ok: true, status: found.length ? 'ok' : 'not-found', ...who, evidence: true, layer: 'evidence', hits: found.map(hit) };
  }
  if (!query) return { ok: false, status: 'bad-request', ...who, hits: [] };
  // The company's synonyms, and the department's own (同义词.txt in its handbook).
  const syn = index.synonyms([C('_handbook', '_company')].concat(person.dept && person.role !== 'admin' ? [C('_handbook', safe(person.dept))] : []));
  const found = index.search(roots(person), [query], { limit: LIMIT, perFile: 3, allow: (full, fm) => fmAllows(person, fm), synonyms: syn });
  const mem = await krouterHits(person, query);
  const hits = mem.concat(found.map(hit)).slice(0, LIMIT + mem.length);
  return { ok: true, status: hits.length ? 'ok' : 'not-found', ...who, layer: 'lookup', hits };
}

// company-kb-save-v1: an agent saves a file into the company knowledge base for the person it works for. The
// server writes it (a desk's own share account may not reach the folder, and the desk's sandbox writes only inside
// its workspace), into one of a zone's category folders, by that zone's rule:
//   company    _handbook/_company: everyone (2026-11-20: 所有员工都能放)
//   customers  the zone the person's department shares (kb-zones.json groups: customers, floor prices, costs)
//   private    the person's own department kept apart (行政财务); an admin, when there is only one such department
// Never over an existing file unless overwrite=true; the old one is kept in runtime/kb-history first. Never a 说明.md.
// company-kb-nolimit-v1 (the user, 2026-11-21: "知识库工具 取消文件大小上限 无论再大 都读写并按需收录"): no size limit; a
// file comes streamed to disk (/v1/kb-upload), never held whole; archives, drawings and the rest of the company's kinds too.
const KB_EXT = new Set(['.md', '.txt', '.csv', '.doc', '.docx', '.xls', '.xlsx', '.xlsm', '.ppt', '.pptx', '.pdf', '.png', '.jpg', '.jpeg', '.gif',
  '.webp', '.bmp', '.tif', '.tiff', '.heic', '.wps', '.et', '.dps', '.ofd', '.zip', '.rar', '.7z', '.tar', '.gz', '.dwg', '.dxf', '.step', '.stp',
  '.igs', '.iges', '.stl', '.sldprt', '.sldasm', '.slddrw', '.json', '.xml', '.html', '.mp4', '.mov', '.mp3', '.m4a', '.wav']);
const KB_HISTORY = process.env.TDH_KB_HISTORY || path.join(ROOT, 'runtime', 'kb-history');
// company-kb-people-v1 (the user, 2026-11-27: 「任何人上传资料 设置A B C 可查看 就仅给这几人权限 否则由AI判断放在私密知识库
// 还是共享知识库」): a file for named people. Each set of readers has a folder of its own, _handbook/_people/p-<hash>, with
// readers.json { readers: [logins], by, at }; the one who puts it there is always a reader, admins read every zone (the
// company's rule). Only those people find it in the search, and the folder itself is opened to their own accounts only
// (set here when made; secure-folders.ps1 keeps it so).
const PEOPLE_DIR = () => C('_handbook', '_people');
function peopleFolders() {
  let names = [];
  try { names = fs.readdirSync(PEOPLE_DIR(), { withFileTypes: true }).filter((d) => d.isDirectory() && /^p-[0-9a-f]{10}$/.test(d.name)).map((d) => d.name); } catch (e) { return []; }
  const out = [];
  for (const n of names) {
    const j = readJson(path.join(PEOPLE_DIR(), n, 'readers.json'));
    const readers = j && Array.isArray(j.readers) ? j.readers.map((x) => String(x)).filter(Boolean) : [];
    if (readers.length) out.push({ id: n, dir: path.join(PEOPLE_DIR(), n), readers });
  }
  return out;
}
function rosterPeople() {
  const roster = readJson(ROSTER);
  return (roster && Array.isArray(roster.people) ? roster.people : []).filter((p) => p && p.login && (p.status || 'active') === 'active');
}
// Names or logins as the person said them -> logins; the ones no one in the roster answers to, apart.
function resolveReaders(list) {
  const people = rosterPeople();
  const found = [];
  const unknown = [];
  for (const raw of list) {
    const w = String(raw || '').trim().replace(/^@/, '');
    if (!w) continue;
    let p = people.find((x) => x.login === w || String(x.name || '') === w);
    if (!p) {
      const part = people.filter((x) => String(x.name || '').indexOf(w) >= 0 || (w.length >= 2 && w.indexOf(String(x.name || '-')) >= 0));
      if (part.length === 1) p = part[0];
    }
    if (p) { if (found.indexOf(p.login) < 0) found.push(p.login); } else unknown.push(w);
  }
  return { found, unknown, everyone: people.map((x) => String(x.name || x.login)) };
}
function peopleId(logins) {
  return 'p-' + require('crypto').createHash('sha256').update([...logins].sort().join('\n')).digest('hex').slice(0, 10);
}
// The folder opened to these people's own accounts (smb-<login>) and the administrators only — the same rule
// secure-folders.ps1 writes. On a computer without them (a proof), nothing to do.
function lockPeopleFolder(dir, logins) {
  if (process.platform !== 'win32') return true;
  const admins = rosterPeople().filter((p) => p.role === 'admin').map((p) => p.login);
  const who = [...new Set(logins.concat(admins))].map((l) => 'smb-' + l).join(',');
  const ps = [
    '$sec = New-Object Security.AccessControl.DirectorySecurity',
    '$sec.SetAccessRuleProtection($true, $false)',
    "$inh = [Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'",
    "function Add($sid, $r) { $sec.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule((New-Object Security.Principal.SecurityIdentifier $sid), [Security.AccessControl.FileSystemRights]$r, $inh, 'None', 'Allow'))) }",
    "Add 'S-1-5-18' 'FullControl'",
    "Add 'S-1-5-32-544' 'FullControl'",
    "foreach ($n in $env:TDH_WHO.Split(',')) { if (-not $n) { continue }; try { $sid = (New-Object Security.Principal.NTAccount $n).Translate([Security.Principal.SecurityIdentifier]).Value; Add $sid 'Modify' } catch { } }",
    '(Get-Item -LiteralPath $env:TDH_DIR -Force).SetAccessControl($sec)',
  ].join('; ');
  const r = require('child_process').spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
    { env: Object.assign({}, process.env, { TDH_DIR: dir, TDH_WHO: who }), windowsHide: true, timeout: 60000 });
  return r.status === 0;
}
function peopleZone(person, readersIn) {
  const r = resolveReaders(readersIn);
  if (r.unknown.length) return { error: { ok: false, status: 'unknown-readers', unknown: r.unknown, everyone: r.everyone,
    hint: '这些人在公司名单里找不到：' + r.unknown.join('、') + '。请用户确认是名单里的谁（公司名单：' + r.everyone.join('、') + '）。' } };
  const logins = [...new Set(r.found.concat([person.login]))];
  const id = peopleId(logins);
  const dir = path.join(PEOPLE_DIR(), id);
  if (!fs.existsSync(path.join(dir, 'readers.json'))) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'readers.json'), JSON.stringify({ readers: logins, by: person.login, at: new Date().toISOString() }, null, 2));
    if (!lockPeopleFolder(dir, logins)) return { error: { ok: false, status: 'lock-failed', hint: '没能把文件夹只开给这几个人，文件没放进去。请稍后再试或联系管理员。' } };
  }
  return { zone: 'people:' + id, dir, readers: logins };
}

// company-kb-dropin-v1 (the user, 2026-11-27: 「我说过 所有人都有权利上传知识库！」): everyone may PUT a file into any zone;
// who READS a zone stays as it was. Someone outside a zone drops a new file in (dropIn): never over an existing one,
// and afterwards neither they nor their AI see it — only the zone's people and admins do.
function kbZone(person, zone) {
  if (zone === 'company') return { zone: 'company', dir: C('_handbook', '_company') };
  if (zone === 'customers') {
    const g = groupsOf(person)[0];
    if (g) return { zone: 'group:' + g.dir, dir: C('_handbook', g.dir) };
    const all = kbGroups();
    return all.length === 1 ? { zone: 'group:' + all[0].dir, dir: C('_handbook', all[0].dir), dropIn: true } : null;
  }
  if (zone === 'private') {
    const apart = privateDepts();
    const d = safe(person.dept || '');
    if (d && apart.has(d)) return { zone: 'dept:' + d, dir: C('_handbook', d) };
    if (apart.size === 1) { const only = [...apart][0]; return { zone: 'dept:' + only, dir: C('_handbook', only), dropIn: person.role !== 'admin' }; }
  }
  return null;
}
// company-kb-audience-v1 (2026-11-21: 郭迎's agent would not save two invoice files to 行政财务's zone because it could
// not tell that only 田总、小潘、郭迎 would see them; they are exactly that department): who reads a zone, by name.
// Admins read every zone (the company's rule); they are listed apart.
function kbAudience(zone) {
  const roster = readJson(ROSTER);
  const people = (roster && Array.isArray(roster.people) ? roster.people : []).filter((p) => p && (p.status || 'active') === 'active');
  const name = (p) => String(p.name || p.login || '');
  const admins = people.filter((p) => p.role === 'admin').map(name);
  let readers;
  if (zone === 'company') readers = ['全公司'];
  else if (zone.startsWith('group:')) {
    const g = kbGroups().find((x) => 'group:' + x.dir === zone);
    readers = people.filter((p) => g && g.depts.has(safe(p.dept || ''))).map(name);
  } else if (zone.startsWith('dept:')) {
    const d = zone.slice(5);
    readers = people.filter((p) => safe(p.dept || '') === d).map(name);
  } else if (zone.startsWith('people:')) {
    const f = peopleFolders().find((x) => 'people:' + x.id === zone);
    readers = people.filter((p) => f && f.readers.indexOf(p.login) >= 0).map(name);
  } else readers = [];
  const note = zone === 'company' ? '全公司都能看、能改。' : '能看到的人：' + (readers.join('、') || '（本区没有成员）') + '；管理员（' + admins.join('、') + '）能看所有区，这是公司规定。' +
    // 2026-11-21: 郭迎's agent would not file customs papers for 郭迎、田总、小潘 only, unsure who else's AI could read them.
    '知识库搜索和 AI 也按这个范围：只有这些人搜得到、只有他们的 TDH（AI）读得到，别人的 AI 搜不到。要求「只给这几个人（AI 也只给他们用）」而这几个人正是本区成员时，就放这个区。';
  return { readers, admins, note };
}
function kbFolders(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !/^[_.]/.test(d.name)).map((d) => d.name).sort(); } catch (e) { return []; }
}
function kbName(raw) {
  const n = String(raw || '').normalize('NFC').trim();
  if (!n || n.length > 120 || /[\\/:*?"<>|\u0000-\u001f]/.test(n) || /^[.\s]|[.\s]$/.test(n) || n === '说明.md') return '';
  return KB_EXT.has(path.extname(n).toLowerCase()) ? n : '';
}
// Where a save goes, or why not: { z, audience, into, file, name } or { error: <the answer> }.
function kbTarget(person, body) {
  const named = Array.isArray(body.readers) ? body.readers.filter((x) => String(x || '').trim()) : [];
  if (named.length) {
    const pz = peopleZone(person, named);
    if (pz.error) return { error: pz.error };
    const audience = kbAudience(pz.zone);
    audience.note = '只有这些人能看：' + audience.readers.join('、') + '；管理员能看所有区，这是公司规定。他们的 AI 也只有他们自己的能搜到，别人的搜不到、文件夹也打不开。';
    const name = kbName(body.name);
    if (!name) return { error: { ok: false, status: 'bad-name', hint: '文件名不能带路径或特殊字符，要有扩展名：' + [...KB_EXT].join(' ') } };
    const file = path.join(pz.dir, name);
    if (!under(pz.dir, file) || path.dirname(file) !== pz.dir) return { error: { ok: false, status: 'bad-name' } };
    if (fs.existsSync(file) && body.overwrite !== true) return { error: { ok: false, status: 'exists', zone: pz.zone, path: relName(file), audience, hint: audience.note } };
    return { z: { zone: pz.zone, dir: pz.dir }, audience, into: pz.dir, file, name };
  }
  const z = kbZone(person, String(body.zone || ''));
  if (!z) return { error: { ok: false, status: 'not-in-zone', hint: '没找到这个区：公司还没设好客户区或私密区，请管理员先设好分区。' } };
  const folders = kbFolders(z.dir);
  const folder = String(body.folder || '').trim();
  const audience = kbAudience(z.zone);
  if (z.dropIn) audience.note = '你不在这个区，但可以把文件放进来：放进去以后你自己和你的 AI 都看不到它，只有下面这些人能看。' + audience.note;
  if (folders.indexOf(folder) < 0) return { error: { ok: false, status: 'bad-folder', zone: z.zone, folders, audience, hint: audience.note } };
  const name = kbName(body.name);
  if (!name) return { error: { ok: false, status: 'bad-name', hint: '文件名不能带路径或特殊字符，要有扩展名：' + [...KB_EXT].join(' ') } };
  const into = path.join(z.dir, folder);
  const file = path.join(into, name);
  if (!under(into, file) || path.dirname(file) !== into) return { error: { ok: false, status: 'bad-name' } };
  // Someone outside the zone never replaces a file there (they cannot see what they would replace).
  if (fs.existsSync(file) && z.dropIn) return { error: { ok: false, status: 'exists', zone: z.zone, hint: '这个区里已经有同名文件，你不在这个区不能替换它，换个文件名再放（比如加上日期或你的名字）。' } };
  if (fs.existsSync(file) && body.overwrite !== true) return { error: { ok: false, status: 'exists', zone: z.zone, path: relName(file), audience, hint: audience.note } };
  return { z, audience, into, file, name };
}
// The old one kept (runtime/kb-history) before a file is replaced.
function kbKeepOld(person, file) {
  if (!fs.existsSync(file)) return false;
  const stamp = new Date(Date.now() + 8 * 3600e3).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const keep = path.join(KB_HISTORY, stamp + '-' + safe(person.login), path.relative(COMPANY, file));
  fs.mkdirSync(path.dirname(keep), { recursive: true });
  fs.copyFileSync(file, keep);
  return true;
}
// A file streamed in (POST /v1/kb-upload?zone=&folder=&name=&overwrite=1, the body the file itself): to disk as it comes.
function kbUpload(person, q, req) {
  return new Promise((resolve) => {
    let readers = [];
    try { readers = JSON.parse(q.get('readers') || '[]'); } catch (e) { readers = []; }
    const t = kbTarget(person, { zone: q.get('zone'), folder: q.get('folder'), name: q.get('name'), overwrite: q.get('overwrite') === '1', readers: Array.isArray(readers) ? readers : [] });
    if (t.error) { req.resume(); resolve(t.error); return; }
    const tmp = t.file + '.' + process.pid + '.' + Date.now() + '.uploading';
    const out = fs.createWriteStream(tmp);
    let bytes = 0;
    let failed = false;
    const fail = (why) => {
      if (failed) return;
      failed = true;
      try { out.destroy(); } catch (e) { /* closed */ }
      try { fs.unlinkSync(tmp); } catch (e) { /* not there */ }
      resolve({ ok: false, status: why });
    };
    req.on('data', (c) => { bytes += c.length; });
    req.on('aborted', () => fail('upload-cut'));
    req.on('error', () => fail('upload-cut'));
    out.on('error', () => fail('write-failed'));
    out.on('finish', () => {
      if (failed) return;
      const want = Number(req.headers['content-length'] || 0);
      if (!bytes || (want && bytes !== want)) { fail(bytes ? 'upload-cut' : 'empty'); return; }
      try {
        const replaced = kbKeepOld(person, t.file);
        fs.renameSync(tmp, t.file);
        resolve({ ok: true, status: 'written', zone: t.z.zone, path: relName(t.file), bytes, replaced, audience: t.audience, hint: t.audience.note });
      } catch (e) { fail('write-failed'); }
    });
    req.pipe(out);
  });
}
function kbWrite(person, body) {
  const t = kbTarget(person, body);
  if (t.error) return t.error;
  const { z, audience, into, file, name } = t;
  let buf = null;
  if (typeof body.data === 'string' && body.data) buf = Buffer.from(body.data, 'base64');
  else if (typeof body.content === 'string' && body.content.trim()) {
    if (!/\.(md|txt|csv)$/i.test(name)) return { ok: false, status: 'bad-name', hint: '写文字内容时文件名用 .md、.txt 或 .csv。' };
    buf = Buffer.from(body.content.replace(/^﻿/, ''), 'utf8');
  }
  if (!buf || !buf.length) return { ok: false, status: 'empty' };
  const replaced = kbKeepOld(person, file);
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, file);
  return { ok: true, status: 'written', zone: z.zone, path: relName(file), bytes: buf.length, replaced, audience, hint: audience.note };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const json = (code, obj) => {
    const raw = JSON.stringify(obj);
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
    res.end(raw + '\n');
  };
  if (req.method === 'GET' && url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('ok\n');
    return;
  }
  if (req.method === 'POST' && url.pathname === '/v1/memory-write') {
    const person = personOf(tokenOf(req));
    if (!person) {
      json(401, { ok: false, status: 'login-required' });
      return;
    }
    let body = {};
    try { body = JSON.parse((await readBody(req)) || '{}'); } catch (e) {
      json(400, { ok: false, status: 'bad-request' });
      return;
    }
    let out;
    try { out = memoryWrite(person, body || {}); } catch (e) {
      out = { ok: false, status: 'write-failed', error: String(e && e.code || e && e.message || e).slice(0, 80) };
    }
    audit(person.login, url.pathname, out.ok ? 1 : 0);
    json(out.ok ? 200 : 400, { ...out, login: person.login });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/v1/kb-upload') {
    const person = personOf(tokenOf(req));
    if (!person) {
      req.resume();
      json(401, { ok: false, status: 'login-required' });
      return;
    }
    let out;
    try { out = await kbUpload(person, url.searchParams, req); } catch (e) {
      out = { ok: false, status: 'write-failed', error: String(e && e.code || e && e.message || e).slice(0, 80) };
    }
    audit(person.login, url.pathname, out.ok ? 1 : 0);
    json(out.ok ? 200 : 400, { ...out, login: person.login });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/v1/kb-write') {
    const person = personOf(tokenOf(req));
    if (!person) {
      json(401, { ok: false, status: 'login-required' });
      return;
    }
    let body = {};
    try { body = JSON.parse((await readBody(req)) || '{}'); } catch (e) {
      json(400, { ok: false, status: 'bad-request' });
      return;
    }
    let out;
    try { out = kbWrite(person, body || {}); } catch (e) {
      out = { ok: false, status: 'write-failed', error: String(e && e.code || e && e.message || e).slice(0, 80) };
    }
    audit(person.login, url.pathname, out.ok ? 1 : 0);
    json(out.ok ? 200 : 400, { ...out, login: person.login });
    return;
  }
  if (req.method === 'POST' && (url.pathname === '/v1/search' || url.pathname === '/v1/prior-work')) {
    const person = personOf(tokenOf(req));
    if (!person) {
      audit('', url.pathname, -1);
      json(401, { ok: false, status: 'login-required', hits: [] });
      return;
    }
    let body = {};
    try { body = JSON.parse((await readBody(req)) || '{}'); } catch (e) {
      json(400, { ok: false, status: 'bad-request', hits: [] });
      return;
    }
    let out;
    try { out = await search(person, body || {}); } catch (e) {
      out = { ok: false, status: 'search-failed', hits: [] };
    }
    audit(person.login, url.pathname, out.hits.length);
    json(200, { ...out, login: person.login });
    return;
  }
  json(404, { status: 'not-found' });
});

server.listen(PORT, '127.0.0.1', () => {
  process.stdout.write('LISTEN=127.0.0.1:' + PORT + '\n');
  krWarm();
  // Read everything once in the background so the first question is not the slow one.
  setTimeout(() => { try { index.docs([BRAIN, C('_handbook'), C('_shared', '_memory'), C('_office', '_memory')]); } catch (e) { /* lazily then */ } }, 50);
});
