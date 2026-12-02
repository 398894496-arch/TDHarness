'use strict';
// Company 8450 image/video door. Win only. Uses the same Grok OAuth as chat; without one,
// images go to the server's GPT route (IMAGE_MODEL, default gpt-image-2). Video stays Grok only.
// Employee clients POST here. Do not put api.x.ai in the zip.

const IMAGE_MODEL = 'grok-imagine-image-2.0';
const VIDEO_MODEL = 'grok-imagine-video-1.5';
const VIDEO_TIMEOUT_MS = 600000;
const POLL_MS = 5000;

function parseBody(buf) {
  try {
    return JSON.parse(Buffer.isBuffer(buf) ? buf.toString('utf8') : String(buf || ''));
  } catch {
    return null;
  }
}

function fail(res, code, msg) {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ error: { message: String(msg || 'media-fail') } }));
}

function extOf(raw) {
  if (!raw || raw.length < 12) return { ext: 'bin', mime: 'application/octet-stream' };
  if (raw[0] === 0x89 && raw[1] === 0x50) return { ext: 'png', mime: 'image/png' };
  if (raw[0] === 0xff && raw[1] === 0xd8) return { ext: 'jpg', mime: 'image/jpeg' };
  if (raw[0] === 0x52 && raw[8] === 0x57) return { ext: 'webp', mime: 'image/webp' };
  const head = raw.subarray(0, 12).toString('ascii');
  if (head.indexOf('ftyp') >= 0) return { ext: 'mp4', mime: 'video/mp4' };
  return { ext: 'bin', mime: 'application/octet-stream' };
}

function errMsg(out, fallback) {
  if (out && out.error && out.error.message) return String(out.error.message);
  return fallback;
}

async function asJson(r) {
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch {}
  return { ok: r.ok, status: r.status, body, text };
}

async function fetchBytes(upFetch, url, bearer) {
  const headers = { accept: '*/*' };
  if (bearer) headers.authorization = 'Bearer ' + bearer;
  const r = await upFetch(url, { headers });
  if (!r.ok) throw new Error('media-fetch-' + r.status);
  return Buffer.from(await r.arrayBuffer());
}

function fileFromB64(b64, index, kindHint) {
  const raw = Buffer.from(String(b64), 'base64');
  const kind = extOf(raw);
  const ext = kind.ext === 'bin' && kindHint ? kindHint : kind.ext;
  const mime = kind.ext === 'bin' && kindHint === 'mp4' ? 'video/mp4' : kind.mime;
  return {
    name: (kindHint === 'mp4' ? 'video-' : 'image-') + (index + 1) + '.' + ext,
    mime,
    b64: raw.toString('base64')
  };
}

// A data: image (png / jpeg / webp) as { mime, raw }; null for anything else.
function dataImage(v) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String((v && v.url) || v || ''));
  return m ? { mime: m[1], raw: Buffer.from(m[2], 'base64') } : null;
}
function blobOf(d) { return new Blob([d.raw], { type: d.mime }); }
function extOfMime(mime) { return mime === 'image/jpeg' ? 'jpg' : mime.slice(6); }

// OpenAI-format size for an aspect ratio. gpt-image models take these three.
function gptSize(ratio) {
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(String(ratio || ''));
  if (!m) return '1024x1024';
  const r = Number(m[1]) / Number(m[2]);
  if (r > 1.2) return '1536x1024';
  if (r < 0.83) return '1024x1536';
  return '1024x1024';
}

// The GPT door: the server's OpenAI route (OPENAI_API_KEY, and OPENAI_BASE_URL when it points at
// another OpenAI-compatible endpoint). Used when no Grok login is bound.
async function handleImagesGpt(res, j, prompt, n, ctx, gpt) {
  const model = gpt.model;
  const base = gpt.base.replace(/\/$/, '');
  const size = gptSize(j.aspect_ratio);
  let r;
  if (j.image) {
    const m = dataImage(j.image);
    if (!m) return fail(res, 400, 'image-missing');
    const fd = new FormData();
    fd.append('model', model);
    fd.append('prompt', prompt);
    fd.append('n', String(n));
    fd.append('size', size);
    // company-region-edit-refs-v1 (BIGDAY, 2026-12-02: 「我希望这个修改工具能加入图片参考说明让AI更容易理解」): the image to
    // change first, then up to three reference pictures (gpt-image takes several input images; the prompt says what
    // each is for); the person's marks as the mask of the first (transparent = to change).
    const refs = (Array.isArray(j.images) ? j.images : []).map(dataImage).filter(Boolean).slice(0, 3);
    const field = refs.length ? 'image[]' : 'image';
    fd.append(field, blobOf(m), 'image.' + extOfMime(m.mime));
    refs.forEach((r, i) => fd.append('image[]', blobOf(r), 'ref-' + (i + 1) + '.' + extOfMime(r.mime)));
    const mk = dataImage(j.mask);
    if (mk && mk.mime === 'image/png') fd.append('mask', blobOf(mk), 'mask.png');
    r = await ctx.upFetch(base + '/images/edits', { method: 'POST', headers: { authorization: 'Bearer ' + gpt.key, accept: 'application/json' }, body: fd });
  } else {
    r = await ctx.upFetch(base + '/images/generations', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + gpt.key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ model, prompt, n, size })
    });
  }
  const out = await asJson(r);
  if (!out.ok) {
    ctx.note('GW_IMG gpt status=' + out.status + ' pid=' + ctx.caller);
    return fail(res, out.status >= 400 && out.status < 600 ? out.status : 502, errMsg(out.body, 'gpt-image-' + out.status));
  }
  const items = (out.body && out.body.data) || [];
  const files = [];
  for (let i = 0; i < items.length; i++) {
    if (items[i].b64_json) files.push(fileFromB64(items[i].b64_json, i));
    else if (items[i].url) {
      const raw = await fetchBytes(ctx.upFetch, items[i].url, '');
      const kind = extOf(raw);
      files.push({ name: 'image-' + (i + 1) + '.' + kind.ext, mime: kind.mime, b64: raw.toString('base64') });
    }
  }
  if (!files.length) return fail(res, 502, 'gpt-image-empty');
  ctx.note('GW_IMG gpt ok pid=' + ctx.caller + ' n=' + files.length);
  res.statusCode = 200;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ files, model }));
}

async function handleImages(res, body, ctx) {
  const j = parseBody(body) || {};
  const prompt = String(j.prompt || '').trim();
  if (!prompt) return fail(res, 400, 'prompt-required');
  const n = Math.min(4, Math.max(1, Number(j.n) || 1));
  const gpt = ctx.gptImage ? ctx.gptImage() : null;
  if (gpt && !(ctx.hasGrok && ctx.hasGrok())) return handleImagesGpt(res, j, prompt, n, ctx, gpt);
  const resolution = j.resolution === '2k' ? '2k' : '1k';
  const payload = {
    model: IMAGE_MODEL,
    prompt,
    n,
    resolution,
    response_format: 'b64_json'
  };
  if (typeof j.aspect_ratio === 'string' && j.aspect_ratio) payload.aspect_ratio = j.aspect_ratio;
  if (j.image) payload.image = j.image;
  const endpoint = j.image ? '/v1/images/edits' : '/v1/images/generations';
  const tok = await ctx.grokBearer();
  const r = await ctx.upFetch(ctx.grokUp() + endpoint, {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + tok,
      'content-type': 'application/json',
      accept: 'application/json'
    },
    body: JSON.stringify(payload)
  });
  const out = await asJson(r);
  if (!out.ok) {
    ctx.note('GW_IMG status=' + out.status + ' pid=' + ctx.caller);
    return fail(res, out.status >= 400 && out.status < 600 ? out.status : 502, errMsg(out.body, 'imagine-' + out.status));
  }
  const items = (out.body && out.body.data) || [];
  const files = [];
  for (let i = 0; i < items.length; i++) {
    if (items[i].b64_json) {
      files.push(fileFromB64(items[i].b64_json, i));
      continue;
    }
    if (items[i].url) {
      const raw = await fetchBytes(ctx.upFetch, items[i].url, tok);
      const kind = extOf(raw);
      files.push({
        name: 'image-' + (i + 1) + '.' + kind.ext,
        mime: kind.mime,
        b64: raw.toString('base64')
      });
    }
  }
  if (!files.length) return fail(res, 502, 'imagine-empty');
  ctx.note('GW_IMG ok pid=' + ctx.caller + ' n=' + files.length);
  res.statusCode = 200;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ files, model: IMAGE_MODEL }));
}

async function handleVideos(res, body, ctx) {
  const j = parseBody(body) || {};
  const prompt = String(j.prompt || '').trim();
  if (!prompt) return fail(res, 400, 'prompt-required');
  const duration = Math.min(15, Math.max(1, Number(j.duration) || 6));
  const payload = {
    model: VIDEO_MODEL,
    prompt,
    duration
  };
  if (j.image) payload.image = typeof j.image === 'string' ? { url: j.image } : j.image;
  if (typeof j.aspect_ratio === 'string' && j.aspect_ratio) payload.aspect_ratio = j.aspect_ratio;
  const tok = await ctx.grokBearer();
  const base = ctx.grokUp();
  const started = await asJson(await ctx.upFetch(base + '/v1/videos/generations', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + tok,
      'content-type': 'application/json',
      accept: 'application/json'
    },
    body: JSON.stringify(payload)
  }));
  if (!started.ok) {
    ctx.note('GW_VID start=' + started.status + ' pid=' + ctx.caller);
    return fail(res, started.status >= 400 && started.status < 600 ? started.status : 502, errMsg(started.body, 'video-start-' + started.status));
  }
  const rid = started.body && (started.body.request_id || started.body.id);
  if (!rid) return fail(res, 502, 'video-no-request-id');
  let last = started.body;
  const deadline = Date.now() + VIDEO_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const status = String(last.status || '').toLowerCase();
    if (status === 'done' || status === 'completed' || (last.video && last.video.url)) break;
    if (status === 'failed' || status === 'expired') return fail(res, 502, 'video-' + status);
    await new Promise((ok) => setTimeout(ok, POLL_MS));
    const polled = await asJson(await ctx.upFetch(base + '/v1/videos/' + encodeURIComponent(rid), {
      headers: { authorization: 'Bearer ' + tok, accept: 'application/json' }
    }));
    if (!polled.ok) return fail(res, 502, 'video-poll-' + polled.status);
    last = polled.body || {};
  }
  const videoUrl = last.video && last.video.url;
  if (!videoUrl) return fail(res, 504, 'video-timeout');
  const raw = await fetchBytes(ctx.upFetch, videoUrl, tok);
  const kind = extOf(raw);
  const ext = kind.ext === 'bin' ? 'mp4' : kind.ext;
  const mime = kind.ext === 'bin' ? 'video/mp4' : kind.mime;
  ctx.note('GW_VID ok pid=' + ctx.caller + ' bytes=' + raw.length);
  res.statusCode = 200;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({
    files: [{ name: 'video-1.' + ext, mime, b64: raw.toString('base64') }],
    model: VIDEO_MODEL,
    request_id: String(rid)
  }));
}

module.exports = { handleImages, handleVideos, gptSize };
