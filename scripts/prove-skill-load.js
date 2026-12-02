// company-skill-industry-v1 + company-desk-hub-skills-v1 (BIGDAY, 2026-12-03): the agent made a 设计意向 of its own because
// it never read the industry skill: the skill tool answered "skill-retired" for every skill but the video ones, the
// persona said "Do not call the skill tool", and a server desk's catalog held none of the pack's skills at all.
// This checks: company-* stay retired, an industry skill loads, the persona says to load it, and the hub builds a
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
  assert.ok(/skill-retired/.test(c.content), "company-* stay retired (they are in the handbook)");
  assert.ok(/wedding-design-intent/.test(c.content), "the retired answer says other skills do load");
  assert.deepStrictEqual(loaded, ["wedding-design-intent", "hyperframes"]);

  for (const os of ["win", "mac"]) {
    const ov = fs.readFileSync(path.join(root, "desk/pack", os, "home/profiles/web/overlay.yml"), "utf8");
    assert.ok(!/Do not call the skill tool\./.test(ov), os + ": persona no longer forbids every skill");
    assert.ok(/load it with the skill tool before starting and follow it exactly/.test(ov), os + ": persona says to load the skill the task is for");
  }

  const hub = fs.readFileSync(path.join(root, "server/desk_hub.js"), "utf8");
  assert.ok(/const skills = deskSkills\(base\);/.test(hub), "hub: a server desk's catalog is the built cache");
  assert.ok(/t = t\.replace\(\/__DESK_SKILLS__\/g, String\(skills\)/.test(hub), "hub: the overlay points at that cache");
  assert.ok(hub.includes('path.join(base, "profile", ".dsh-company-rc8", "skills")'), "hub: the cache is where the session's skill row reads (<home>/.dsh-company-rc8/skills)");
  const layout = fs.readFileSync(path.join(root, "patches/lib/preset-patch-layout.js"), "utf8");
  assert.ok(/homedir\(\), '\.dsh-company-rc8', 'skills'/.test(layout), "the session preset still reads <home>/.dsh-company-rc8/skills");
  console.log("SKILL_LOAD_PROVE_OK=1");
})().catch((e) => { console.error(e); process.exit(1); });
