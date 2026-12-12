#!/usr/bin/env node
// Prove switching the model is gateway.env alone (company-site-default-v1):
//   - the site default is on offer (first) even when the admin's GPT list leaves it out;
//   - a call naming `site-default` reaches the vendor as DEFAULT_MODEL, with DEFAULT_EFFORT when the
//     caller set no effort (chat completions and responses), and the caller's own effort is kept;
//   - editing gateway.env counts at the next call: no restart, no 10-minute wait;
//   - a call naming a real model is passed on untouched;
//   - deep search (OpenAI's web_search tool) still gets a GPT model where the site default is another vendor's.
// Fake GPT vendor on loopback only. TDH_PROVE_GW points it at another gateway file (to see the old one
// fail). Ends with GW_SITE_DEFAULT_PROVE_OK=1.
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const GW = process.env.TDH_PROVE_GW || path.join(__dirname, '..', 'server', 'gw-lite.js');
const fail = (w) => { console.error('GW_SITE_DEFAULT_PROVE_FAIL ' + w); process.exit(1); };
const LEVELS = ['low', 'medium', 'high'];

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tdh-site-default-'));
  const seen = []; // what the vendor got from the calls below (not the gateway's own probes)
  const vendor = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: req.url.indexOf('/ds/') === 0 ? [{ id: 'deepseek-x' }] : [{ id: 'gpt-old' }, { id: 'gpt-new' }] }));
      let j = {};
      try { j = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { /* empty */ }
      if (j.user === 'prove') { seen.push({ url: req.url, body: j }); return res.end(JSON.stringify({ id: 'x', choices: [{ message: { role: 'assistant', content: 'ok' } }] })); }
      if (j.reasoning_effort && LEVELS.indexOf(j.reasoning_effort) < 0) {
        res.statusCode = 400;
        return res.end(JSON.stringify({ error: { message: 'Unsupported value: valid levels: low, medium, high', type: 'invalid_request_error' } }));
      }
      res.end(JSON.stringify({ id: 'p', choices: [{ message: { role: 'assistant', content: 'hi' } }] }));
    });
  });
  await new Promise((r) => vendor.listen(0, '127.0.0.1', r));
  const envPath = path.join(root, 'gateway.env');
  const writeEnv = (model, effort) => fs.writeFileSync(envPath, [
    'OPENAI_API_KEY=stand-in-key-0123456789',
    'OPENAI_BASE_URL=http://127.0.0.1:' + vendor.address().port + '/v1',
    'DEEPSEEK_API_KEY=stand-in-key-9876543210',
    'DEEPSEEK_BASE_URL=http://127.0.0.1:' + vendor.address().port + '/ds/v1',
    'DEFAULT_MODEL=' + model,
    'DEFAULT_EFFORT=' + effort, ''
  ].join('\n'));
  writeEnv('gpt-new', 'high');
  fs.writeFileSync(path.join(root, 'gw-tokens.json'), JSON.stringify({ tokens: [] }));
  fs.writeFileSync(path.join(root, 'roster.json'), JSON.stringify({ people: [] }));
  fs.mkdirSync(path.join(root, 'runtime'), { recursive: true });
  // The admin offered only the old model (Settings > 模型), before the new one came out.
  fs.writeFileSync(path.join(root, 'runtime', 'model-offer.json'), JSON.stringify({ gpt: [{ id: 'gpt-old', efforts: LEVELS }] }));
  const probe = http.createServer(() => {});
  await new Promise((r) => probe.listen(0, '127.0.0.1', r));
  const port = probe.address().port;
  await new Promise((r) => probe.close(r));
  const gw = spawn(process.execPath, [GW], {
    env: Object.assign({}, process.env, {
      TDH_ROOT: root, TDH_GW_TOKENS: path.join(root, 'gw-tokens.json'), TDH_ROSTER: path.join(root, 'roster.json'),
      TDH_USAGE_DIR: path.join(root, 'usage'), TDH_GW_ENV: envPath, TDH_CHANNELS: path.join(root, 'channels.json'),
      TDH_XAI_OAUTH: path.join(root, 'none.json'), TDH_GROK_FAST: path.join(root, 'fast.json'), TDH_GW_PORT: String(port),
      TDH_GW_SERVICE_TOKEN_FILE: path.join(root, 'gw-service.token'), TDH_COMPANY_CA: path.join(root, 'ca.crt'),
      TDH_GW_LEGACY: path.join(root, 'legacy.json'), CLIPROXY_AUTH_DIR: path.join(root, 'no-auths')
    }),
    stdio: ['ignore', 'pipe', 'inherit']
  });
  process.on('exit', () => { try { gw.kill(); } catch {} });
  await new Promise((resolve, reject) => {
    gw.stdout.on('data', (c) => { if (String(c).indexOf('LISTEN=') >= 0) resolve(); });
    gw.on('exit', (code) => reject(new Error('gateway-exited-' + code)));
  });
  const svc = fs.readFileSync(path.join(root, 'gw-service.token'), 'utf8').trim();
  const call = (method, p, obj) => new Promise((resolve, reject) => {
    const b = obj ? Buffer.from(JSON.stringify(obj)) : null;
    const h = { authorization: 'Bearer ' + svc };
    if (b) { h['content-type'] = 'application/json'; h['content-length'] = b.length; }
    const req = http.request({ hostname: '127.0.0.1', port, path: p, method, headers: h }, (r) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => resolve({ status: r.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end(b || undefined);
  });
  const list = async () => JSON.parse((await call('GET', '/v1/company-models')).text);
  let last = '';
  const ask = async (p, extra) => {
    const before = seen.length;
    const r = await call('POST', p, Object.assign({ user: 'prove' }, extra));
    if (r.status !== 200) fail(p + ' answered ' + r.status + ' ' + r.text.slice(0, 200));
    if (seen.length !== before + 1) fail('the vendor did not get ' + p);
    last = seen[seen.length - 1].url;
    return seen[seen.length - 1].body;
  };

  // The first list starts the probes; wait until the new model's levels are known.
  let j = null;
  for (let i = 0; i < 50; i++) {
    j = await list();
    const m = (j.models || []).find((x) => x.id === 'gpt-new');
    if (m && m.efforts && m.efforts.length) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const ids = (j.models || []).map((m) => m.id);
  if (ids[0] !== 'gpt-new') fail('the site default should be on offer, first, though the admin list leaves it out: ' + ids.join(','));
  if (ids.indexOf('gpt-old') < 0) fail('the admin\'s own pick must stay: ' + ids.join(','));
  if (!j.default || j.default.model !== 'gpt-new' || j.default.effort !== 'high') fail('default should be gpt-new / high: ' + JSON.stringify(j.default));

  let b = await ask('/v1/chat/completions', { model: 'site-default', messages: [{ role: 'user', content: 'ping' }] });
  if (b.model !== 'gpt-new' || b.reasoning_effort !== 'high') fail('site-default chat should reach the vendor as gpt-new / high: ' + JSON.stringify(b));
  b = await ask('/v1/chat/completions', { model: 'site-default', reasoning_effort: 'low', messages: [{ role: 'user', content: 'ping' }] });
  if (b.model !== 'gpt-new' || b.reasoning_effort !== 'low') fail('the caller\'s own effort must be kept: ' + JSON.stringify(b));
  b = await ask('/v1/responses', { model: 'site-default', input: 'ping' });
  if (b.model !== 'gpt-new' || !b.reasoning || b.reasoning.effort !== 'high' || 'reasoning_effort' in b) fail('site-default responses should carry reasoning.effort: ' + JSON.stringify(b));
  b = await ask('/v1/responses', { model: 'site-default', input: 'ping', reasoning: { effort: 'low' } });
  if (b.model !== 'gpt-new' || b.reasoning.effort !== 'low') fail('responses: the caller\'s effort must be kept: ' + JSON.stringify(b));
  b = await ask('/v1/chat/completions', { model: 'gpt-old', messages: [{ role: 'user', content: 'ping' }] });
  if (b.model !== 'gpt-old' || 'reasoning_effort' in b) fail('a named model must pass untouched: ' + JSON.stringify(b));

  // One line in gateway.env, no restart: the next call goes to the other model.
  writeEnv('gpt-old', 'medium');
  j = await list();
  if (!j.default || j.default.model !== 'gpt-old' || j.default.effort !== 'medium') fail('an edited gateway.env should count at once: ' + JSON.stringify(j.default));
  b = await ask('/v1/chat/completions', { model: 'site-default', messages: [{ role: 'user', content: 'ping' }] });
  if (b.model !== 'gpt-old' || b.reasoning_effort !== 'medium') fail('site-default should follow the edit at once: ' + JSON.stringify(b));

  // A site whose default is another vendor's model: plain calls go there, deep search stays on GPT.
  writeEnv('deepseek-x', 'high');
  b = await ask('/v1/chat/completions', { model: 'site-default', messages: [{ role: 'user', content: 'ping' }] });
  if (b.model !== 'deepseek-x' || last.indexOf('/ds/') !== 0) fail('site-default should go to the DeepSeek default: ' + last + ' ' + JSON.stringify(b));
  b = await ask('/v1/responses', { model: 'site-default', input: 'ping', tools: [{ type: 'web_search' }] });
  if (b.model !== 'gpt-old' || b.reasoning.effort !== 'high' || last.indexOf('/ds/') === 0) fail('web_search should stay on a GPT model: ' + last + ' ' + JSON.stringify(b));

  gw.kill(); vendor.close();
  console.log('GW_SITE_DEFAULT_PROVE_OK=1');
})().catch((e) => fail(String(e && e.message || e)));
