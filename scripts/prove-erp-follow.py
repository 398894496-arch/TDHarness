#!/usr/bin/env python3
"""Proof for company-erp-follow-v1: ERPNext's roles follow TDH's roster (server/erp_sso.py, people-api.py).

Against a stand-in ERPNext (its Role and User REST API, in memory):
- runtime/erp-roles.json "exact": a person's desk roles are what TDH's role and department say: a role of another
  department is taken away, roles outside the desk (ERPNext's own, a website's) stay, an admin has every desk role, a
  second round changes nothing;
- a 主管 (role "director") has the department's roles and erp-roles.json "director" ones ("*" for any department);
- a department erp-roles.json does not name gets "default";
- a change of department in TDH changes the roles at the next round;
- without "exact" nothing is taken away (as before);
- the landing page: an admin on ERPNext's home, a department on erp-roles.json "homes" ("*" for any other), a person's
  own home first, the built-in departments' when "homes" says nothing;
- people-api wakes the sync when the roster is saved.
Prints ERP_FOLLOW_PROVE_OK=1.
"""
from __future__ import annotations

import copy
import importlib.util
import json
import sys
import urllib.parse
from pathlib import Path

HERE = Path(__file__).resolve().parent
SERVER = HERE.parent / "server"
FAILS: list[str] = []
DOMAIN = "tdh.test"


def check(ok: bool, what: str) -> None:
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        FAILS.append(what)


def load():
    spec = importlib.util.spec_from_file_location("erp_sso_follow", SERVER / "erp_sso.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


DESK = ["System Manager", "Sales User", "Sales Manager", "Projects User", "Projects Manager", "Stock User", "Accounts User",
        "Purchase User", "Employee", "Desk User"]


class Erp:
    """ERPNext's Role and User API, as the sync uses it."""

    def __init__(self, users: dict):
        self.users = copy.deepcopy(users)       # email -> {"enabled", "first_name", "roles": set}
        self.puts = 0

    def __call__(self, method: str, path: str, body: dict | None = None):
        u = urllib.parse.urlparse(path)
        if method == "GET" and u.path == "/api/resource/Role":
            rows = [{"name": r, "desk_access": 1, "disabled": 0} for r in DESK]
            rows += [{"name": "Customer", "desk_access": 0, "disabled": 0}, {"name": "Guest", "desk_access": 0, "disabled": 0}]
            return 200, {"data": rows}
        if method == "GET" and u.path == "/api/resource/User":
            return 200, {"data": [{"name": e, "enabled": v["enabled"], "first_name": v["first_name"]} for e, v in self.users.items()]}
        if method == "POST" and u.path == "/api/resource/User":
            self.users[body["email"]] = {"enabled": 1, "first_name": body["first_name"], "roles": {r["role"] for r in body["roles"]}}
            return 200, {}
        if u.path.startswith("/api/resource/User/"):
            email = urllib.parse.unquote(u.path[len("/api/resource/User/"):])
            if email not in self.users:
                return 404, {}
            if method == "GET":
                return 200, {"data": {"roles": [{"role": r} for r in sorted(self.users[email]["roles"])]}}
            if method == "PUT":
                self.puts += 1
                if "roles" in body:
                    self.users[email]["roles"] = {r["role"] for r in body["roles"]}
                for k in ("enabled", "first_name"):
                    if k in body:
                        self.users[email][k] = body[k]
                return 200, {}
        return 404, {}

    def roles(self, login: str) -> set:
        return set(self.users["%s@%s" % (login, DOMAIN)]["roles"])


def main() -> None:
    m = load()
    cfg = {"email_domain": DOMAIN}
    depts = {"d1": "策划", "d2": "设计", "d3": "行政", "d9": "摄影"}
    people = {
        "boss": {"login": "boss", "name": "Boss", "role": "admin", "dept": "d1"},
        "betty": {"login": "betty", "name": "Betty", "role": "employee", "dept": "d1"},
        "daisy": {"login": "daisy", "name": "Daisy", "role": "director", "dept": "d2"},
        "jia": {"login": "jia", "name": "Jia", "role": "employee", "dept": "d3"},
        "new": {"login": "new", "name": "New", "role": "employee", "dept": "d9"},
    }
    users = {
        "boss@" + DOMAIN: {"enabled": 1, "first_name": "Boss", "roles": {"Sales User"}},
        # an old department's role, ERPNext's own Employee, a website role
        "betty@" + DOMAIN: {"enabled": 1, "first_name": "Betty", "roles": {"Accounts User", "Employee", "Customer"}},
        "daisy@" + DOMAIN: {"enabled": 1, "first_name": "Daisy", "roles": set()},
        "jia@" + DOMAIN: {"enabled": 1, "first_name": "Jia", "roles": set()},
    }
    mapping = {
        "exact": True,
        "admin": ["System Manager"],
        "depts": {"策划": ["Sales User", "Projects User"], "设计": ["Projects User", "Stock User"], "行政": ["Accounts User", "Purchase User"]},
        "director": {"设计": ["Projects Manager"], "*": ["Sales Manager"]},
        "default": ["Sales User"],
        "homes": {"策划": "/desk/selling", "*": "/desk/projects"},
    }
    erp = Erp(users)
    out = m.sync(cfg, people, depts, mapping, api=erp)
    every = set(DESK) - {"Employee", "Desk User"}
    check(out.get("ok") and out.get("created") == 1, "one round: ok, the new person made (%s)" % json.dumps(out))
    check(erp.roles("boss") == every | {"Sales User"}, "an admin: every desk role")
    check(erp.roles("betty") == {"Sales User", "Projects User", "Employee", "Customer"},
          "exact: the department's roles; another department's taken away; ERPNext's own and a website role stay: %s" % sorted(erp.roles("betty")))
    check(erp.roles("daisy") == {"Projects User", "Stock User", "Projects Manager"}, "a 主管: the department's and its director roles")
    check(erp.roles("jia") == {"Accounts User", "Purchase User"}, "行政: its roles")
    check(erp.roles("new") == {"Sales User"}, "a department erp-roles.json does not name: default")
    check(out.get("roles_taken") == 1, "one person had a role taken away")
    puts = erp.puts
    out = m.sync(cfg, people, depts, mapping, api=erp)
    check(erp.puts == puts and not out.get("roles_taken") and not out.get("dept_roles"), "a second round changes nothing")

    people["betty"] = dict(people["betty"], dept="d2")
    people["jia"] = dict(people["jia"], role="director")
    m.sync(cfg, people, depts, mapping, api=erp)
    check(erp.roles("betty") == {"Projects User", "Stock User", "Employee", "Customer"}, "moved to 设计: 设计's roles, 策划's gone")
    check(erp.roles("jia") == {"Accounts User", "Purchase User", "Sales Manager"}, "made a 主管: the \"*\" director roles too")
    people["boss"] = dict(people["boss"], role="employee")
    m.sync(cfg, people, depts, mapping, api=erp)
    check(erp.roles("boss") == {"Sales User", "Projects User"}, "an admin made an employee: the admin roles go")

    old = dict(mapping)
    del old["exact"]
    erp2 = Erp(users)
    m.sync(cfg, people, depts, old, api=erp2)
    check("Accounts User" in erp2.roles("betty") and {"Projects User", "Stock User"} <= erp2.roles("betty"),
          "without exact: roles added, none taken away (as before)")

    row = lambda role, login="x": {"login": login, "role": role}
    check(m.home_of(row("admin"), "策划", mapping) == m.HOME, "an admin lands on ERPNext's home")
    check(m.home_of(row("employee"), "策划", mapping) == "/desk/selling", "策划 lands on its workspace")
    check(m.home_of(row("director"), "摄影", mapping) == "/desk/projects", "any other department: homes \"*\"")
    own = dict(mapping, people={"x": {"home": "/desk/stock"}})
    check(m.home_of(row("employee"), "策划", own) == "/desk/stock", "a person's own home first")
    check(m.home_of(row("employee"), "销售", {}) == m.HOME_BY_DEPT["销售"], "no homes: the built-in departments' as before")
    check(m.home_of(row("employee"), "策划", {"homes": {"策划": "javascript:x"}}) == m.HOME, "only a /desk/ page")

    api = (SERVER / "people-api.py").read_text(encoding="utf-8")
    save = api[api.index("def save_roster"):api.index("def save_roster") + 400]
    loop = api[api.index("def erp_sync_loop"):api.index("def erp_sync_loop") + 700]
    check("ERP_WAKE.set()" in save and "ERP_WAKE.wait(every)" in loop and "ERP_WAKE.clear()" in loop,
          "people-api: a saved roster wakes the sync")

    if FAILS:
        print("ERP_FOLLOW_PROVE_FAIL=%d" % len(FAILS))
        sys.exit(1)
    print("ERP_FOLLOW_PROVE_OK=1")


if __name__ == "__main__":
    main()
