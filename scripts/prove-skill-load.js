// company-skill-industry-v1 + company-desk-hub-skills-v1 (BIGDAY, 2026-12-03): the agent made a 设计意向 of its own because
// it never read the industry skill: the skill tool answered "skill-retired" for every skill but the video ones, the
// persona said "Do not call the skill tool", and a server desk's catalog held none of the pack's skills at all.
// This checks: the handbook's own company-* stay retired, a function pack's and an industry skill load, the persona says to load it, and the hub builds a
// server desk's catalog from the pack's skills with the site's laid over them (the hub's own selftest runs that part).
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

const root = path.resolve(__dirname, "..");

(async () => {
  const shell = await import(pathToFileURL(path.join(root, "desk/plugins/company-shell/lib/index.js")).href);
  const loaded = [];
  const reg = new Map();
  const tools = {
    register(def) { reg.set(def.name, def); return () => {}; },
    get(n) { return reg.get(n); },
  };
  shell.wrapSkillOnce(tools);
  tools.register({ name: "skill", async execute(args) { loaded.push(args.name); return { name: args.name, content: "BODY:" + args.name }; } });
  const skill = tools.get("skill");

  const w = await skill.execute({ name: "wedding-design-intent" });
  assert.strictEqual(w.content, "BODY:wedding-design-intent", "an industry skill loads its own body");
  const v = await skill.execute({ name: "hyperframes" });
  assert.strictEqual(v.content, "BODY:hyperframes", "video skills still load");
  const c = await skill.execute({ name: "company-web" });
  assert.ok(/skill-retired/.test(c.content), "the handbook's own skills stay retired");
  assert.ok(/wedding-design-intent/.test(c.content), "the retired answer says other skills do load");
  assert.deepStrictEqual(loaded, ["wedding-design-intent", "hyperframes"]);
  // company-skill-pack-load-v1: a function pack's skill is named company-* too and is the only place its routes are
  // written; it loads. Retired are the nine the handbook covers, by name, and each of them is in the pack.
  const skillsDir = path.join(root, "desk/pack/common/skills");
  for (const n of ["company-workbench", "company-schedule", "company-mail", "company-map", "company-showroom", "company-meet",
    "company-erpnext", "company-chat-history", "material-library", "wedding-flow"]) {
    const r = await skill.execute({ name: n });
    assert.strictEqual(r.content, "BODY:" + n, n + " loads");
  }
  assert.strictEqual(shell.HANDBOOK_SKILLS.size, 9, "nine handbook skills");
  for (const n of shell.HANDBOOK_SKILLS) {
    assert.ok(fs.existsSync(path.join(skillsDir, n, "SKILL.md")), n + " is a skill of the pack");
    assert.ok(/skill-retired/.test((await skill.execute({ name: n })).content), n + " stays retired");
  }
  // every skill the pack ships that is not a handbook one loads, and says in its description when to use it (the
  // catalog shows the model the description only)
  for (const n of fs.readdirSync(skillsDir)) {
    if (!fs.existsSync(path.join(skillsDir, n, "SKILL.md"))) continue;
    assert.strictEqual(shell.isLoadableSkill(n), !shell.HANDBOOK_SKILLS.has(n), n);
  }

  for (const os of ["win", "mac"]) {
    const ov = fs.readFileSync(path.join(root, "desk/pack", os, "home/profiles/web/overlay.yml"), "utf8");
    assert.ok(!/Do not call the skill tool\./.test(ov), os + ": persona no longer forbids every skill");
    assert.ok(/load it with the skill tool before starting and follow it exactly/.test(ov), os + ": persona says to load the skill the task is for");
    assert.ok(!/company-\* are in the handbook/.test(ov) && /company-workbench, company-schedule, company-mail, company-map/.test(ov), os + ": persona names the function packs' skills as ones to load");
  }

  const hub = fs.readFileSync(path.join(root, "server/desk_hub.js"), "utf8");
  assert.ok(/const skills = deskSkills\(base\);/.test(hub), "hub: a server desk's catalog is the built cache");
  assert.ok(/t = t\.replace\(\/__DESK_SKILLS__\/g, String\(skills\)/.test(hub), "hub: the overlay points at that cache");
  assert.ok(hub.includes('path.join(base, "profile", ".dsh-company-rc8", "skills")'), "hub: the cache is where the session's skill row reads (<home>/.dsh-company-rc8/skills)");
  const layout = fs.readFileSync(path.join(root, "patches/lib/preset-patch-layout.js"), "utf8");
  assert.ok(/homedir\(\), '\.dsh-company-rc8', 'skills'/.test(layout), "the session preset still reads <home>/.dsh-company-rc8/skills");
  console.log("SKILL_LOAD_PROVE_OK=1");
})().catch((e) => { console.error(e); process.exit(1); });
