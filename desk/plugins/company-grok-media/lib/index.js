import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join, basename, extname } from "node:path";

export const name = "company-grok-media";
export const inject = ["tools", "webServer"];

function doorOf(config) {
  const raw = (config && config.baseURL) || process.env.DEEPSEEK_BASE_URL || "";
  return String(raw).replace(/\/v1\/?$/, "").replace(/\/$/, "");
}

function tokenOf() {
  return process.env.DEEPSEEK_API_KEY || "";
}

function safeStem(s, fallback) {
  const t = String(s || "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return t || fallback;
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
}

function mimeOfPath(p) {
  const e = extname(String(p || "")).toLowerCase();
  if (e === ".png") return "image/png";
  if (e === ".jpg" || e === ".jpeg") return "image/jpeg";
  if (e === ".webp") return "image/webp";
  if (e === ".mp4") return "video/mp4";
  if (e === ".webm") return "video/webm";
  return "application/octet-stream";
}

function imagePayload(path) {
  const abs = String(path || "");
  if (!abs) return null;
  if (!existsSync(abs)) throw new Error("image-missing: " + basename(abs));
  const raw = readFileSync(abs);
  return { url: "data:" + mimeOfPath(abs) + ";base64," + raw.toString("base64") };
}

async function postMedia(door, path, body, timeoutMs) {
  const tok = tokenOf();
  const headers = { "content-type": "application/json", accept: "application/json" };
  if (tok) headers.authorization = "Bearer " + tok;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  let r;
  try {
    r = await fetch(door + path, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: ac.signal
    });
  } finally {
    clearTimeout(t);
  }
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  if (!r.ok) {
    const msg = (json && json.error && json.error.message) || ("company-media " + r.status);
    throw new Error(msg);
  }
  return json || {};
}

function writeFiles(files, stem) {
  const root = join(process.cwd(), "artifacts");
  mkdirSync(root, { recursive: true });
  const paths = [];
  const rows = Array.isArray(files) ? files : [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] || {};
    if (!row.b64) continue;
    const raw = Buffer.from(String(row.b64), "base64");
    const ext = extname(String(row.name || "")) || ".bin";
    const suffix = rows.length === 1 ? ext : "-" + (i + 1) + ext;
    const rel = join("artifacts", stem + suffix);
    writeFileSync(join(process.cwd(), rel), raw);
    paths.push(rel.replace(/\\/g, "/"));
  }
  if (!paths.length) throw new Error("company-media-empty");
  return paths;
}

// 局部修改（标注画布，client.js）。xAI 的改图接口没有蒙版参数：画布在浏览器里把标注区域
// 连同一圈留边裁成标准比例送来，这里转给网关改图，结果交回画布按标注形状贴回原图，
// 标注以外的像素不动。只收 data: 图片，不读也不写工作区以外的路径。
const REGION_MAX_BYTES = 30 * 1024 * 1024;
const REGION_RATIOS = ["1:1", "4:3", "3:4", "3:2", "2:3", "16:9", "9:16", "2:1", "1:2"];

function readJsonBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("too-large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); } catch (e) { reject(new Error("bad-json")); }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

function imageDataUrl(s) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(s || ""));
  return m ? { mime: m[1], b64: m[2] } : null;
}

// company-region-edit-refs-v1 (BIGDAY, 2026-12-02: 「把我涂抹的这个背景做成更立体的婚礼场景」改完几乎看不出变化，「我不知道他是怎么
// 改的 我非常不满意」；「我希望这个修改工具能加入图片参考说明让AI更容易理解」). The old wrapper told the model to keep every
// detail exactly as it was, so it changed almost nothing; the marks and the paste-back already keep the rest. Now the
// marked area is to change visibly, the references say what to follow, and the camera and light stay the photo's.
function refNotes(refs) {
  return refs.map((r, i) => "image " + (i + 2) + " (reference" + (r.note ? ": " + r.note : "") + ")").join("; ");
}
function regionPrompt(text, refs, masked) {
  return "Image 1 is the part of a photo the person marked to change" + (masked ? " (the mask shows the exact area)" : "") + "." +
    (refs.length ? " The other images are references: " + refNotes(refs) + "." : "") +
    "\nChange the marked area as follows: " + text +
    "\nMake the change clearly visible" + (refs.length ? ", following the references for shape, structure, materials and style" : "") +
    ". Match the camera angle, perspective and lighting of the photo so the change blends with what is around it.";
}
const REF_MAX = 3;
function refsOf(body) {
  return (Array.isArray(body.refs) ? body.refs : []).map((r) => ({ img: imageDataUrl(r && r.image), note: String((r && r.note) || "").trim().slice(0, 200) }))
    .filter((r) => r.img).slice(0, REF_MAX);
}

// The site's own chat model (the gateway's default), for writing the change out before it is drawn.
async function chatModel(door) {
  const tok = tokenOf();
  try {
    const r = await fetch(door + "/company-models", { headers: tok ? { authorization: "Bearer " + tok } : {}, signal: AbortSignal.timeout(15000) });
    const j = await r.json();
    return (j && j.default && j.default.model) || "";
  } catch { return ""; }
}
const PLAN_SYSTEM = "同事要改一张图里涂出来的一块区域。第一张图是那块区域（连一圈周围），其后是参考图。把同事的话写成具体、画得出来的修改说明。" +
  "只输出 JSON：{\"zh\":\"给同事看的中文，2 到 4 句：这块要变成什么样（形状和结构、材质、颜色、层次和纵深、和周围怎么衔接），参考图参考它的什么\",\"en\":\"the same as one precise English instruction for an image model\"}。" +
  "不要加同事没要求的大改动；看不清的地方按照片原有的风格补。";
async function askPlan(door, model, content) {
  const tok = tokenOf();
  const r = await fetch(door + "/v1/chat/completions", {
    method: "POST",
    headers: Object.assign({ "content-type": "application/json" }, tok ? { authorization: "Bearer " + tok } : {}),
    body: JSON.stringify({ model, temperature: 0.3, messages: [{ role: "system", content: PLAN_SYSTEM }, { role: "user", content }] }),
    signal: AbortSignal.timeout(90000)
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error((j && j.error && j.error.message) || ("plan " + r.status));
  const text = String((j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "");
  const m = /\{[\s\S]*\}/.exec(text);
  const o = m ? JSON.parse(m[0]) : null;
  if (!o || !String(o.zh || "").trim()) throw new Error("plan-empty");
  return { zh: String(o.zh).trim().slice(0, 1200), en: String(o.en || o.zh).trim().slice(0, 2000) };
}
// 先理解：the person sees what the change will be before it is drawn, and can rewrite it.
async function regionPlan(door, body) {
  const text = String(body.prompt || "").trim();
  if (!text) return { status: 400, body: { ok: false, error: "请写上要改成什么" } };
  if (text.length > 2000) return { status: 400, body: { ok: false, error: "说明太长了（2000 字以内）" } };
  const img = imageDataUrl(body.image);
  const refs = refsOf(body);
  const model = await chatModel(door);
  if (!model) return { status: 200, body: { ok: true, zh: text, en: text, plain: true } };
  const words = "同事的话：" + text + (refs.length ? "\n" + refs.map((r, i) => "参考图 " + (i + 1) + "：" + (r.note || "（没写参考什么）")).join("\n") : "");
  const pics = [img].concat(refs.map((r) => r.img)).filter(Boolean).map((p) => ({ type: "image_url", image_url: { url: "data:" + p.mime + ";base64," + p.b64 } }));
  try {
    return { status: 200, body: Object.assign({ ok: true }, await askPlan(door, model, [{ type: "text", text: words }].concat(pics))) };
  } catch (e) {
    // A model that does not take pictures here: the words alone.
    try { return { status: 200, body: Object.assign({ ok: true, textOnly: true }, await askPlan(door, model, words)) }; } catch (e2) {
      return { status: 200, body: { ok: true, zh: text, en: text, plain: true, why: String((e2 && e2.message) || e2).slice(0, 200) } };
    }
  }
}

async function regionEdit(door, body) {
  const text = String(body.prompt || "").trim();
  if (!text) return { status: 400, body: { ok: false, error: "请写上要改成什么" } };
  if (text.length > 2000) return { status: 400, body: { ok: false, error: "说明太长了（2000 字以内）" } };
  const img = imageDataUrl(body.image);
  if (!img) return { status: 400, body: { ok: false, error: "image-missing" } };
  const refs = refsOf(body);
  const mask = imageDataUrl(body.mask);
  const masked = !!(mask && mask.mime === "image/png");
  const payload = {
    prompt: regionPrompt(text, refs, masked),
    n: 1,
    resolution: body.resolution === "2k" ? "2k" : "1k",
    image: { url: "data:" + img.mime + ";base64," + img.b64 }
  };
  if (refs.length) payload.images = refs.map((r) => "data:" + r.img.mime + ";base64," + r.img.b64);
  if (masked) payload.mask = "data:image/png;base64," + mask.b64;
  if (REGION_RATIOS.indexOf(body.aspect_ratio) >= 0) payload.aspect_ratio = body.aspect_ratio;
  const out = await postMedia(door, "/images", payload, 170000);
  const f = Array.isArray(out.files) ? out.files[0] : null;
  if (!f || !f.b64) return { status: 502, body: { ok: false, error: "company-media-empty" } };
  return { status: 200, body: { ok: true, mime: f.mime || "image/png", b64: f.b64 } };
}

function regionSave(body) {
  const img = imageDataUrl(body.image);
  if (!img || img.mime !== "image/png") return { status: 400, body: { ok: false, error: "image-missing" } };
  // 名字只留字母数字和 - _：不带点、不带路径符号，文件只会落在 artifacts/ 里。
  const stem = String(body.name || "").replace(/\.(png|jpe?g|webp)$/i, "").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "image";
  const rel = join("artifacts", stem + "-edit-" + stamp() + ".png");
  const abs = join(process.cwd(), rel);
  mkdirSync(join(process.cwd(), "artifacts"), { recursive: true });
  writeFileSync(abs, Buffer.from(img.b64, "base64"));
  return { status: 200, body: { ok: true, path: abs } };
}

function registerRegionRoutes(ctx, door) {
  const web = typeof ctx.get === "function" ? ctx.get("webServer") : null;
  if (web == null || typeof web.register !== "function") return;
  const route = (path, run) => ctx.effect(() => web.register({
    kind: "exact",
    path,
    handler: async (req, res) => {
      if (String(req.method || "").toUpperCase() !== "POST") return sendJson(res, 405, { ok: false, error: "method" });
      let body;
      try { body = await readJsonBody(req, REGION_MAX_BYTES); } catch (e) {
        return sendJson(res, e && e.message === "too-large" ? 413 : 400, { ok: false, error: (e && e.message) || "bad-json" });
      }
      try {
        const out = await run(body || {});
        sendJson(res, out.status, out.body);
      } catch (e) {
        sendJson(res, 502, { ok: false, error: String((e && e.message) || e).slice(0, 300) });
      }
    }
  }));
  route("/company/media/region-edit", (body) => regionEdit(door, body));
  route("/company/media/region-plan", (body) => regionPlan(door, body));
  route("/company/media/region-save", async (body) => regionSave(body));
}

function apply(ctx, config) {
  const door = doorOf(config);
  registerRegionRoutes(ctx, door);
  ctx.tools.register({
    name: "generate_image",
    description: "Generate an image through the company image door (the server picks the model). Writes PNG/JPEG under artifacts/ and returns those workspace-relative paths. Optional image_path edits an existing workspace image. Do not call a vendor yourself.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        prompt: { type: "string", description: "Scene, subject, style, and any in-image text." },
        name: { type: "string", description: "Filename stem. ASCII only. Default image." },
        n: { type: "integer", description: "Variants of this prompt, 1-4. Default 1." },
        resolution: { type: "string", enum: ["1k", "2k"], description: "Default 1k. 2k takes longer." },
        aspect_ratio: { type: "string", description: "Optional, e.g. 1:1 or 16:9." },
        image_path: { type: "string", description: "Workspace image to edit. Omit for text-to-image." }
      },
      required: ["prompt"]
    },
    timeoutMs: 180000,
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          paths: { type: "array", items: { type: "string" } },
          model: { type: "string" }
        },
        required: ["paths"]
      },
      render(_args, value) {
        return [{ type: "text", text: (value.paths || []).join("\n") }];
      }
    },
    async execute(args) {
      const body = {
        prompt: String(args.prompt || ""),
        n: args.n,
        resolution: args.resolution,
        aspect_ratio: args.aspect_ratio
      };
      if (args.image_path) body.image = imagePayload(args.image_path);
      const out = await postMedia(door, "/images", body, 170000);
      return {
        paths: writeFiles(out.files, safeStem(args.name, "image") + "-" + stamp()),
        model: out.model || "grok-imagine-image-2.0"
      };
    }
  });
}

export { apply };
