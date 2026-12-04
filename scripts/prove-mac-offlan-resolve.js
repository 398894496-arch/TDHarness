#!/usr/bin/env node
// Proof for company-mac-offlan-resolve-v1 (desk/pack/mac/mac-resolve.js and its callers), on this machine:
// a .local site name the system cannot find (as on a Mac away from the office) is answered with the address a
// stand-in for Tailscale's resolver gives (a UDP DNS server here), for http, fetch and dns.promises alike; other
// names are untouched; the answer is kept (one DNS question for many requests); the system lookup wins when it
// answers in time (the office LAN); the tailnet address in vendor/company-tailnet.txt when Tailscale does not
// answer; the login helper's exit code says why it failed (not reached 3, wrong password 4, too many tries 5,
// anything else 6); start.command, tree-restore.sh and mac-mount-company.sh use it. Needs openssl (a test cert).
// company-employee-entry-v1 (the user, 2026-12-03: 「改，走云入口」): with the company's cloud entry in the pack
// (vendor/company-entry.txt), away from the office (the LAN silent, no tunnel, no tailnet) the site is the entry,
// how "entry", within the LAN's wait; at the office the LAN still wins; a company with a tailnet address keeps it; a
// company without the file finds nothing as before. Through the entry the sign-in checks the certificate against the
// entry's CA (vendor/entry-ca.crt) and sends no password to anyone else; the relay trusts that CA beside the company
// root; start.command goes as the operator's app does (no update check, tunnel or share; the desk on the server).
// Ends with MAC_OFFLAN_RESOLVE_PROVE_OK=1.
'use strict';
// company-wg-desk-v1: this Mac's own company tunnel must not answer for the fake server here (mac-resolve.js asks the
// tunnel before Tailscale); point its status at nothing.
process.env.TDH_TUNNEL_DIR = '/nonexistent-tdh-tunnel-for-prove';

const assert = require('assert');
const crypto = require('crypto');
const dgram = require('dgram');
const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const MAC = path.join(ROOT, 'desk', 'pack', 'mac');
const RESOLVE = path.join(MAC, 'mac-resolve.js');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'tdh-offlan-'));
const SITE = 'tdh-proof-' + crypto.randomBytes(4).toString('hex') + '.local';

// A stand-in for Tailscale's resolver: A records for SITE -> 127.0.0.1, NXDOMAIN otherwise; counts questions.
let questions = 0;
function dnsServer() {
  const s = dgram.createSocket('udp4');
  s.on('message', (q, rinfo) => {
    questions += 1;
    let i = 12;
    const labels = [];
    while (q[i]) { labels.push(q.slice(i + 1, i + 1 + q[i]).toString()); i += q[i] + 1; }
    const qEnd = i + 5;
    const qtype = q.readUInt16BE(i + 1);
    const hit = labels.join('.').toLowerCase() === SITE && qtype === 1;
    const head = Buffer.alloc(12);
    q.copy(head, 0, 0, 2);
    head.writeUInt16BE(hit ? 0x8180 : 0x8183, 2);
    head.writeUInt16BE(1, 4);
    head.writeUInt16BE(hit ? 1 : 0, 6);
    const parts = [head, q.slice(12, qEnd)];
    if (hit) parts.push(Buffer.from([0xc0, 0x0c, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 127, 0, 0, 1]));
    s.send(Buffer.concat(parts), rinfo.port, rinfo.address);
  });
  return new Promise((resolve) => s.bind(0, '127.0.0.1', () => resolve(s)));
}
function closedUdpPort() {
  return new Promise((resolve) => { const s = dgram.createSocket('udp4'); s.bind(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
}
function run(cmd, args, env, input) {
  return new Promise((resolve) => {
    const e = Object.assign({}, process.env, env);
    for (const k of Object.keys(e)) if (e[k] === null) delete e[k]; // null: not set at all
    const c = spawn(cmd, args, { env: e, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { err += d; });
    c.on('exit', (rc) => resolve({ rc, out, err }));
    c.stdin.end(input || '');
  });
}

(async () => {
  const dnsS = await dnsServer();
  const DNS = '127.0.0.1:' + dnsS.address().port;
  const closed = '127.0.0.1:' + (await closedUdpPort());
  const web = http.createServer((q, r) => r.end('desk-ok')).listen(0, '127.0.0.1');
  await new Promise((r) => web.on('listening', r));
  const WEB = web.address().port;
  const STATE = path.join(T, 'site-addr.json');
  // company-entry-only-v1: away from the office the site is the company's cloud entry (127.0.0.1 here), never Tailscale.
  const base = { TDH_RESOLVE_SITE: SITE, TDH_ENTRY_IP: '127.0.0.1', TDH_TS_DNS: DNS, TDH_TS_IP: '100.64.0.9', TDH_RESOLVE_LAN_MS: '300', TDH_RESOLVE_STATE: STATE, NODE_OPTIONS: '--require "' + RESOLVE + '"' };
  try {
    // 1. Preloaded: the site name reaches the server through the "entry" for http, fetch and the promise APIs.
    const child = `
      const dns = require('dns'), http = require('http'), util = require('util');
      const url = 'http://${SITE}:${WEB}/';
      const get = () => new Promise((res, rej) => http.get(url, (r) => { let b = ''; r.on('data', (d) => b += d); r.on('end', () => res(b)); }).on('error', rej));
      (async () => {
        const out = {};
        out.http = await get();
        out.http2 = await get();
        out.fetch = await (await fetch(url)).text();
        out.promises = await dns.promises.lookup('${SITE}');
        out.promisify = await util.promisify(dns.lookup)('${SITE}', { all: true });
        out.other = (await dns.promises.lookup('localhost')).address;
        console.log(JSON.stringify(out));
      })().catch((e) => { console.log(JSON.stringify({ err: e.code || e.message })); });`;
    const a = await run(process.execPath, ['-e', child], base);
    const o = JSON.parse(a.out.trim().split('\n').pop() || '{}');
    assert.strictEqual(o.http, 'desk-ok', 'http reaches the server: ' + a.out + a.err);
    assert.strictEqual(o.http2, 'desk-ok');
    assert.strictEqual(o.fetch, 'desk-ok', 'fetch reaches the server: ' + a.out);
    assert.deepStrictEqual(o.promises, { address: '127.0.0.1', family: 4 }, 'dns.promises.lookup');
    assert.deepStrictEqual(o.promisify, [{ address: '127.0.0.1', family: 4 }], 'util.promisify(dns.lookup) keeps its shape');
    assert.ok(/^(127\.0\.0\.1|::1)$/.test(o.other), 'other names are untouched: ' + o.other);
    assert.strictEqual(questions, 0, 'no Tailscale resolver asked at all (a stand-in answers here and is never used): ' + questions);
    const shared = JSON.parse(fs.readFileSync(STATE, 'utf8'));
    assert.ok(shared.addr === '127.0.0.1' && shared.how === 'entry' && shared.site === SITE, 'the answer is shared with the next node: ' + JSON.stringify(shared));
    const t0 = Date.now();
    const again = await run(process.execPath, ['-e', child], base);
    assert.ok(/desk-ok/.test(again.out) && questions === 0 && Date.now() - t0 < 4000, 'a node started right after takes it from there, no lookup, no wait: ' + (Date.now() - t0) + 'ms ' + again.out);
    fs.rmSync(STATE);

    // 2. The CLI the shell scripts use.
    const t1 = Date.now();
    const how = await run(process.execPath, [RESOLVE, '--how'], Object.assign({}, base, { NODE_OPTIONS: '' }));
    assert.strictEqual(how.out.trim(), '127.0.0.1 entry', '--how: ' + how.out + how.err);
    assert.ok(Date.now() - t1 < 4000, '--how exits at once, not after the system lookup: ' + (Date.now() - t1) + 'ms');
    fs.rmSync(STATE);
    const vdir = path.join(T, 'pack');
    fs.mkdirSync(path.join(vdir, 'vendor'), { recursive: true });
    fs.copyFileSync(RESOLVE, path.join(vdir, 'mac-resolve.js'));
    fs.writeFileSync(path.join(vdir, 'vendor', 'company-tailnet.txt'), 'ip=100.64.0.9\nnode=tdharness\n');
    const tn = await run(process.execPath, [path.join(vdir, 'mac-resolve.js'), '--tailnet'], Object.assign({}, base, { NODE_OPTIONS: '', TDH_RESOLVE_STATE: path.join(T, 'tn.json') }));
    assert.ok(!/100\.64\.0\.9/.test(tn.out), 'no tailnet address is ever given, even with a leftover vendor/company-tailnet.txt: ' + tn.out);

    // 3. Which answer wins (find, with a stand-in for the system lookup).
    process.env.TDH_RESOLVE_SITE = SITE;
    process.env.TDH_TS_DNS = DNS;
    process.env.TDH_ENTRY_IP = '127.0.0.1';
    process.env.TDH_RESOLVE_LAN_MS = '300';
    const R = require(RESOLVE);
    const find = (lookup) => new Promise((res) => R.find(lookup, (addr, h) => res(addr + ' ' + h)));
    const lan = (ms, addr) => (h, o, cb) => setTimeout(() => (addr ? cb(null, addr, 4) : cb(Object.assign(new Error('nf'), { code: 'ENOTFOUND' }))), ms);
    assert.strictEqual(await find(lan(50, '192.168.1.80')), '192.168.1.80 lan', 'the office LAN answers in time: LAN');
    assert.strictEqual(await find(lan(1200, '192.168.1.80')), '127.0.0.1 entry', 'the system lookup hangs (multicast DNS away from the office): the entry');
    assert.strictEqual(await find(lan(10, '')), '127.0.0.1 entry', 'the system lookup fails: the entry');

    // 4. The login helper says why.
    const key = path.join(T, 'k.pem');
    const crt = path.join(T, 'c.pem');
    const ossl = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', crt, '-days', '1', '-subj', '/CN=' + SITE], { encoding: 'utf8' });
    assert.strictEqual(ossl.status, 0, 'openssl: ' + ossl.stderr);
    const login = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(crt) }, (q, r) => {
      let b = '';
      q.on('data', (d) => { b += d; });
      q.on('end', () => {
        const u = (JSON.parse(b || '{}').username || '');
        const send = (code, obj) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(obj)); };
        if (u === 'ok') send(200, { ok: true, gw_token: 'tok-test', login: 'ok' });
        else if (u === 'many') send(429, { ok: false, error: 'too-many-attempts' });
        else if (u === 'odd') send(502, { ok: false });
        else send(401, { ok: false, error: 'bad-login' });
      });
    }).listen(0, '127.0.0.1');
    await new Promise((r) => login.on('listening', r));
    const LP = login.address().port;
    const tok = path.join(T, 'rc8', 'gw.token');
    const tryLogin = (user, extra) => run(process.execPath, [path.join(MAC, 'mac-company-login.js')], Object.assign({}, base, {
      HOME: T, LOGIN_USER: user, LOGIN_PASS: 'pw', LOGIN_URL: 'https://' + SITE + ':' + LP + '/company/login', TOKFILE: tok,
    }, extra || {}));
    const ok = await tryLogin('ok');
    assert.strictEqual(ok.rc, 0, 'login through the "entry": ' + ok.out + ok.err);
    assert.strictEqual(fs.readFileSync(tok, 'utf8').trim(), 'tok-test');
    assert.strictEqual((await tryLogin('bad')).rc, 4, 'wrong password: 4');
    assert.strictEqual((await tryLogin('many')).rc, 5, 'too many tries: 5');
    assert.strictEqual((await tryLogin('odd')).rc, 6, 'the server answered something else: 6');
    fs.rmSync(STATE, { force: true });
    const nowhere = await tryLogin('ok', { TDH_ENTRY_IP: '', TDH_RESOLVE_STATE: path.join(T, 'none.json') });
    assert.strictEqual(nowhere.rc, 3, 'the name not found at all: 3 (not "wrong password"): ' + nowhere.err);
    const refused = await tryLogin('ok', { LOGIN_URL: 'https://' + SITE + ':1/company/login' });
    assert.strictEqual(refused.rc, 3, 'no connection: 3: ' + refused.err);
    login.close();

    // 4b. company-employee-entry-v1: which answer wins with the company's cloud entry in the pack (find, in a node of
    // its own: TDH_TS_DNS and the entry are read when the module loads).
    const findIn = (env, ms, addr) => run(process.execPath, ['-e', `
      const R = require(${JSON.stringify(RESOLVE)});
      const t = Date.now();
      R.find((h, o, cb) => setTimeout(() => (${JSON.stringify(addr)} ? cb(null, ${JSON.stringify(addr)}, 4) : cb(Object.assign(new Error('nf'), { code: 'ENOTFOUND' }))), ${ms}),
        (a, h) => { console.log(JSON.stringify([a, h, Date.now() - t])); process.exit(0); });`],
      Object.assign({}, base, { NODE_OPTIONS: '', TDH_TS_DNS: closed, TDH_TS_IP: '' }, env));
    const got = async (env, ms, addr) => JSON.parse((await findIn(env, ms, addr)).out.trim().split('\n').pop() || '[]');
    const away = await got({ TDH_ENTRY_IP: '203.0.113.7' }, 8000, '');
    assert.deepStrictEqual(away.slice(0, 2), ['203.0.113.7', 'entry'], 'away from the office, no tailnet: the cloud entry: ' + away);
    assert.ok(Number(away[2]) < 2500, 'within the LAN wait, not after the system lookup gives up: ' + away[2] + 'ms');
    assert.deepStrictEqual((await got({ TDH_ENTRY_IP: '203.0.113.7' }, 50, '192.168.1.80')).slice(0, 2), ['192.168.1.80', 'lan'],
      'at the office the LAN still wins over the entry');
    assert.deepStrictEqual((await got({ TDH_ENTRY_IP: '203.0.113.7', TDH_TS_IP: '100.64.0.9', TDH_TS_DNS: DNS }, 10, '')).slice(0, 2), ['203.0.113.7', 'entry'],
      'company-entry-only-v1: a tailnet address or a Tailscale resolver is never used: the entry');
    assert.deepStrictEqual((await got({ TDH_ENTRY_IP: '' }, 400, '')).slice(0, 2), ['', ''],
      'a company without an entry: nothing found, as before');
    assert.deepStrictEqual((await got({ TDH_ENTRY_IP: '203.0.113.7' }, 30, '198.18.0.5')).slice(0, 2), ['203.0.113.7', 'entry'],
      'a proxy in TUN mode answering with a fake-ip (198.18.x) is no answer: the entry');
    // the pack's own file, through the CLI start.command asks
    fs.writeFileSync(path.join(vdir, 'vendor', 'company-entry.txt'), 'ip=203.0.113.8\n');
    fs.rmSync(path.join(vdir, 'vendor', 'company-tailnet.txt'));
    const viaFile = await run(process.execPath, [path.join(vdir, 'mac-resolve.js'), '--how'],
      Object.assign({}, base, { NODE_OPTIONS: '', TDH_ENTRY_IP: null, TDH_TS_DNS: closed, TDH_TS_IP: '', TDH_RESOLVE_STATE: path.join(T, 'entry.json'), TDH_RESOLVE_SITE: 'tdh-proof-none-' + crypto.randomBytes(3).toString('hex') + '.local' }));
    assert.strictEqual(viaFile.out.trim(), '203.0.113.8 entry', 'vendor/company-entry.txt read by --how: ' + viaFile.out + viaFile.err);

    // 4c. Through the entry the sign-in checks the certificate: the entry's CA (a test CA here) and the site's name.
    const caKey = path.join(T, 'ca.key');
    const caCrt = path.join(T, 'ca.crt');
    const lKey = path.join(T, 'l.key');
    const lCsr = path.join(T, 'l.csr');
    const lCrt = path.join(T, 'l.crt');
    const ext = path.join(T, 'l.ext');
    fs.writeFileSync(ext, 'subjectAltName=DNS:' + SITE + '\n');
    for (const a of [['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', caKey, '-out', caCrt, '-days', '1', '-subj', '/CN=proof entry CA'],
      ['req', '-newkey', 'rsa:2048', '-nodes', '-keyout', lKey, '-out', lCsr, '-subj', '/CN=' + SITE],
      ['x509', '-req', '-in', lCsr, '-CA', caCrt, '-CAkey', caKey, '-CAcreateserial', '-out', lCrt, '-days', '1', '-extfile', ext]]) {
      const o2 = spawnSync('openssl', a, { encoding: 'utf8' });
      assert.strictEqual(o2.status, 0, 'openssl ' + a[0] + ': ' + o2.stderr);
    }
    let gotPassword = 0;
    const entrySrv = https.createServer({ key: fs.readFileSync(lKey), cert: fs.readFileSync(lCrt) }, (q, r2) => {
      let b = '';
      q.on('data', (d) => { b += d; });
      q.on('end', () => { gotPassword += /"password"/.test(b) ? 1 : 0; r2.writeHead(200, { 'content-type': 'application/json' }); r2.end(JSON.stringify({ ok: true, gw_token: 'tok-entry', login: 'ok' })); });
    }).listen(0, '127.0.0.1');
    await new Promise((r2) => entrySrv.on('listening', r2));
    const EP = entrySrv.address().port;
    const viaEntry = (extra) => run(process.execPath, [path.join(MAC, 'mac-company-login.js')], Object.assign({}, base, {
      HOME: T, LOGIN_USER: 'ok', LOGIN_PASS: 'pw', LOGIN_URL: 'https://' + SITE + ':' + EP + '/company/login', TOKFILE: tok,
      TDH_TS_DNS: closed, TDH_TS_IP: '', TDH_ENTRY_IP: '127.0.0.1', TDH_RESOLVE_STATE: path.join(T, 'entry2.json'),
    }, extra));
    const good = await viaEntry({ TDH_ENTRY_CA: caCrt });
    assert.strictEqual(good.rc, 0, 'through the entry, its certificate checked against its CA: signed in: ' + good.out + good.err);
    assert.strictEqual(fs.readFileSync(tok, 'utf8').trim(), 'tok-entry');
    const before = gotPassword;
    const wrong = await viaEntry({ TDH_ENTRY_CA: crt, TDH_RESOLVE_STATE: path.join(T, 'entry3.json') });
    assert.ok(wrong.rc === 6 && /入口的证书对不上/.test(wrong.out) && gotPassword === before, 'a certificate not of that CA: no password sent, and it says so: ' + wrong.rc + ' ' + wrong.out);
    entrySrv.close();
    // the pack's own vendor/entry-ca.crt is the check without the variable (the login helper and the relay)
    const lh = fs.readFileSync(path.join(MAC, 'mac-company-login.js'), 'utf8');
    assert.ok(/path\.join\(__dirname, "vendor", "entry-ca\.crt"\)/.test(lh) && /process\.env\.TDH_ENTRY_CA \|\| ""\)\.trim\(\) \|\| \(fs\.existsSync\(VENDOR_ENTRY_CA\)/.test(lh),
      'the login helper takes vendor/entry-ca.crt when the variable is not set');
    const relay = fs.readFileSync(path.join(ROOT, 'desk', 'pack', 'common', 'desk-hub-relay.js'), 'utf8');
    assert.ok(/VENDOR_ENTRY_CA = path\.join\(__dirname, "vendor", "entry-ca\.crt"\)/.test(relay) && /\[CA_FILE, ENTRY_CA, VENDOR_ENTRY_CA\]/.test(relay),
      'the relay trusts the pack\'s entry CA beside the company root');

    // 5. The shell side.
    const sc = fs.readFileSync(path.join(MAC, 'start.command'), 'utf8');
    assert.ok(sc.indexOf('export NODE_OPTIONS="--require') > 0 && sc.indexOf('export NODE_OPTIONS="--require') < sc.indexOf('pack-update-check.js'), 'start.command preloads it before the update check');
    // company-login-sms-v1: login_why says it, for a password and a text code alike.
    assert.ok(/3\) LOGIN_WHY="\$UNREACHED_WHY"/.test(sc) && /UNREACHED_WHY="连不上公司服务器/.test(sc) && /login_why "账号或密码不对/.test(sc) && /5\) LOGIN_WHY="\$\{LOGIN_HINT:-登录失败次数太多/.test(sc), 'start.command says why');
    assert.ok(!/display dialog "账号或密码不对，再试一次。"/.test(sc), 'no more fixed "wrong password" after every failure');
    // company-employee-entry-v1: start.command asks where the server is when the pack has an entry, and through it
    // goes as the operator's app does; the words when it is not reached no longer point at Tailscale there.
    assert.ok(/SITE_HOW="\$\(NODE_OPTIONS= "\$NODEBIN" "\$ROOT\/mac-resolve\.js" --how/.test(sc) && sc.indexOf('SITE_HOW=') < sc.indexOf('pack-update-check.js')
      && /export TDH_UPDATE_CHECK=0 TDH_TUNNEL=0 TDH_SHARE=0 TDH_SERVER_DESK=1/.test(sc) && /export TDH_ENTRY_CA="\$ROOT\/vendor\/entry-ca\.crt"/.test(sc),
      'start.command: SITE_HOW before the update check; through the entry: no update check, tunnel or share, the desk on the server, its CA');
    assert.ok(/3\) LOGIN_WHY="\$UNREACHED_WHY"/.test(sc) && /本地网络和公司入口都没连上/.test(sc), 'start.command: no Tailscale in the words when the pack has an entry');
    const lp = fs.readFileSync(path.join(MAC, 'mac-login-page.js'), 'utf8');
    assert.ok(/company-entry\.txt"\)\)\s*\? "连不上公司服务器（本地网络和公司入口都没连上）/.test(lp), 'the login page says the same');
    const tr = fs.readFileSync(path.join(MAC, 'tree-restore.sh'), 'utf8');
    assert.ok(/curl --resolve "\{\{TDH_HOST\}\}:8443:\$SITE_ADDR"/.test(tr) && (tr.match(/mac-resolve\.js/g) || []).length >= 4, 'tree-restore.sh: curl gets the address, and the file is updated');
    const mm = fs.readFileSync(path.join(MAC, 'mac-mount-company.sh'), 'utf8');
    assert.ok(!/--tailnet/.test(mm) && !/on_company_ts/.test(mm) && /mac-resolve\.js" --how/.test(mm) && !/\*'\{\{TDH_HOST\}\}'\*/.test(mm), 'mac-mount-company.sh: no tailnet; the LAN, asked once');
    // company-entry-only-v1: no word of Tailscale anywhere a person reads it.
    for (const [f, t] of [['start.command', sc], ['mac-login-page.js', lp]]) {
      const said = t.split('\n').filter((l) => !/^\s*(#|\/\/)/.test(l) && /Tailscale/i.test(l));
      assert.deepStrictEqual(said, [], f + ': Tailscale in what a person reads');
    }
    for (const f of [path.join(ROOT, 'server', 'download.html'), path.join(ROOT, 'desk', 'pack', 'win', 'NOTICE.txt')]) {
      assert.ok(!/Tailscale/i.test(fs.readFileSync(f, 'utf8')), path.basename(f) + ': no Tailscale');
    }
    for (const f of ['start.command', 'tree-restore.sh', 'mac-mount-company.sh']) {
      assert.strictEqual(spawnSync('bash', ['-n', path.join(MAC, f)]).status, 0, f + ' parses');
    }
    console.log('MAC_OFFLAN_RESOLVE_PROVE_OK=1');
  } catch (e) {
    console.error('MAC_OFFLAN_RESOLVE_PROVE_FAIL ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
  } finally {
    dnsS.close();
    web.close();
    fs.rmSync(T, { recursive: true, force: true });
    setTimeout(() => process.exit(process.exitCode || 0), 50);
  }
})();
