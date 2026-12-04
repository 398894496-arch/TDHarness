"""A stand-in for ERPNext's REST API, enough for the workbench's proofs (scripts/prove-workbench*.py): documents in
memory, Frappe's list filters (=, !=, like, in, is set, >=, <=), naming, Custom Field / DocType records, file upload
and download, generate_keys, get_count. Token auth: a key the test registered, with the roles it was given; a
doctype the roles do not reach answers 403 (as ERPNext does for the roster sync's user on Opportunity).

    erp = FakeErp(); erp.start(); erp.add_key("k1", "s1", "sync@x", {"System Manager"})
    ... erp_origin = erp.url ...; erp.stop()
"""
from __future__ import annotations

import json
import re
import secrets
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# Which roles reach which doctypes (a small copy of ERPNext's: enough to show the sync user is not the pack's).
REACH = {
    "Opportunity": {"Sales Manager", "Sales User"}, "Lead": {"Sales Manager", "Sales User", "System Manager"},
    "Item": {"Item Manager", "Stock Manager", "Stock User", "Sales User", "System Manager"}, "Task": {"Projects User", "Projects Manager"},
    "Customer": {"Sales Manager", "Sales User"}, "Comment": None, "Company": None, "UTM Source": None, "UOM": None, "Item Group": None,
    "Role": None, "User": {"System Manager"}, "Custom Field": {"System Manager"}, "DocType": {"System Manager"}, "File": None,
    "TDH Case": {"System Manager", "Sales Manager", "Sales User"}, "TDH Hotel": {"System Manager", "Sales Manager", "Sales User"},
}
ROLES = ["System Manager", "Sales Manager", "Sales User", "Stock Manager", "Stock User", "Item Manager", "Projects Manager", "Projects User"]


class FakeErp:
    def __init__(self):
        self.docs: dict = {}            # doctype -> {name: doc}
        self.files: dict = {}           # file_url -> bytes
        self.keys: dict = {}            # "key:secret" -> {user, roles}
        self.calls: list = []
        self.seq = 0
        self.mu = threading.RLock()
        self.fail_status_on_insert: dict = {}   # doctype -> set of statuses ERPNext would refuse
        for r in ROLES:
            self.put("Role", {"name": r})
        self.put("Company", {"name": "示例公司"})
        self.put("Item Group", {"name": "All Item Groups", "is_group": 1})
        self.put("UOM", {"name": "Nos"})

    # ---- server ----
    def start(self):
        fake = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                fake.serve(self, "GET")

            def do_POST(self):
                fake.serve(self, "POST")

            def do_PUT(self):
                fake.serve(self, "PUT")

            def do_DELETE(self):
                fake.serve(self, "DELETE")
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.url = "http://127.0.0.1:%d" % self.httpd.server_address[1]
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        return self

    def stop(self):
        self.httpd.shutdown()

    def add_key(self, key, secret, user, roles):
        self.keys["%s:%s" % (key, secret)] = {"user": user, "roles": set(roles)}

    # ---- documents ----
    def put(self, dt, doc):
        with self.mu:
            self.docs.setdefault(dt, {})[doc["name"]] = doc
        return doc

    def all(self, dt):
        with self.mu:
            return list(self.docs.get(dt, {}).values())

    def name_for(self, dt, doc):
        self.seq += 1
        if dt == "Item":
            return doc.get("item_code")
        if dt == "Lead":
            return "CRM-LEAD-2026-%05d" % self.seq
        if dt == "Opportunity":
            return "CRM-OPP-2026-%05d" % self.seq
        if dt == "Custom Field":
            return "%s-%s" % (doc.get("dt"), doc.get("fieldname"))
        if dt == "Item Group":
            return doc.get("item_group_name") or doc.get("name")
        if dt == "UOM":
            return doc.get("uom_name") or doc.get("name")
        if dt == "User":
            return doc.get("email")
        return doc.get("name") or secrets.token_hex(5)

    def fields_of(self, dt: str) -> dict:
        """fieldname -> (fieldtype, options, label) from a DocType made here and the Custom Fields on dt."""
        out = {f["fieldname"]: (f.get("fieldtype"), f.get("options"), f.get("label") or f["fieldname"])
               for f in (self.docs.get("DocType", {}).get(dt) or {}).get("fields") or []}
        for cf in self.docs.get("Custom Field", {}).values():
            if cf.get("dt") == dt:
                out[cf["fieldname"]] = (cf.get("fieldtype"), cf.get("options"), cf.get("label") or cf["fieldname"])
        return out

    def too_long(self, dt: str, doc: dict, row: int = 0) -> str:
        """ERPNext's own refusal: a Data field holds 140 characters at most (a varchar(140) column), its tables' rows too."""
        if dt in ("DocType", "Custom Field") or not isinstance(doc, dict):
            return ""
        fields = self.fields_of(dt)
        for k, v in doc.items():
            ft, opt, label = fields.get(k, (None, None, k))
            if ft == "Data" and v is not None and len(str(v)) > 140:
                return "%s%s：“%s”（%s…）的值太长，最多 140 个字符" % (dt, "，第%d行" % row if row else "", label, str(v)[:60])
            if ft == "Table" and isinstance(v, list):
                for i, child in enumerate(v):
                    bad = self.too_long(opt, child, i + 1)
                    if bad:
                        return bad
        return ""

    def name_rows(self, dt: str, doc: dict) -> None:
        """Frappe names a table's rows (the row's `name`, kept when the row comes back in a save) and numbers them."""
        fields = self.fields_of(dt)
        for k, v in doc.items():
            if (fields.get(k) or (None,))[0] == "Table" and isinstance(v, list):
                for i, child in enumerate(v):
                    if isinstance(child, dict):
                        child.setdefault("name", secrets.token_hex(5))
                        child["idx"] = i + 1

    # ---- the API ----
    def serve(self, h, method):
        u = urllib.parse.urlparse(h.path)
        q = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        n = int(h.headers.get("Content-Length") or 0)
        raw = h.rfile.read(n) if n else b""
        auth = h.headers.get("Authorization") or ""
        who = self.keys.get(auth[6:]) if auth.startswith("token ") else None
        self.calls.append((method, u.path, (who or {}).get("user")))
        if who is None:
            return self.send(h, 401, {"exc_type": "AuthenticationError"})
        try:
            st, body = self.route(method, u.path, q, raw, h.headers.get("Content-Type") or "", who)
        except KeyError as e:
            st, body = 417, {"exception": "missing %s" % e}
        if isinstance(body, bytes):
            h.send_response(st)
            h.send_header("Content-Type", "image/jpeg")
            h.send_header("Content-Length", str(len(body)))
            h.end_headers()
            h.wfile.write(body)
            return None
        return self.send(h, st, body)

    def send(self, h, st, body):
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        h.send_response(st)
        h.send_header("Content-Type", "application/json")
        h.send_header("Content-Length", str(len(data)))
        h.end_headers()
        h.wfile.write(data)

    def may(self, who, dt):
        need = REACH.get(dt, {"System Manager"})
        return need is None or bool(need & who["roles"])

    def route(self, method, path, q, raw, ctype, who):
        if path.startswith("/files/") or path.startswith("/private/files/"):
            url = urllib.parse.unquote(path)
            return (200, self.files[url]) if url in self.files else (404, {"exc_type": "DoesNotExistError"})
        if path == "/api/method/upload_file":
            return self.upload(raw, ctype, who)
        if path == "/api/method/frappe.client.get_count":
            dt = q["doctype"]
            if not self.may(who, dt):
                return 403, {"exc_type": "PermissionError"}
            return 200, {"message": len(self.filter(self.all(dt), json.loads(q.get("filters") or "[]")))}
        if path == "/api/method/frappe.core.doctype.user.user.generate_keys":
            if "System Manager" not in who["roles"]:
                return 403, {"exc_type": "PermissionError"}
            user = json.loads(raw or b"{}").get("user")
            u = self.docs.get("User", {}).get(user)
            if not u:
                return 404, {}
            u["api_key"] = u.get("api_key") or secrets.token_hex(6)
            sec = secrets.token_hex(8)
            self.add_key(u["api_key"], sec, user, {r["role"] for r in u.get("roles") or []})
            return 200, {"message": {"api_key": u["api_key"], "api_secret": sec}}
        m = re.match(r"^/api/resource/([^/]+)(?:/(.+))?$", path)
        if not m:
            return 404, {}
        dt = urllib.parse.unquote(m.group(1))
        name = urllib.parse.unquote(m.group(2)) if m.group(2) else None
        if not self.may(who, dt):
            return 403, {"exc_type": "PermissionError", "_server_messages": json.dumps([json.dumps({"message": "没有权限：%s" % dt})])}
        with self.mu:
            if method == "GET" and name is None:
                rows = self.filter(self.all(dt), json.loads(q.get("filters") or "[]"))
                ob = q.get("order_by") or ""
                if ob:
                    f, _, d = ob.partition(" ")
                    rows.sort(key=lambda r: str(r.get(f) or ""), reverse=d.strip() == "desc")
                start = int(q.get("limit_start") or 0)
                lim = int(q.get("limit_page_length") or 20)
                rows = rows[start:start + lim] if lim else rows[start:]
                fields = json.loads(q.get("fields") or '["name"]')
                return 200, {"data": [r if fields == ["*"] else {f: r.get(f) for f in fields} for r in rows]}
            if method == "GET":
                d = self.docs.get(dt, {}).get(name)
                return (200, {"data": d}) if d else (404, {"exc_type": "DoesNotExistError"})
            if method in ("POST", "PUT"):
                long = self.too_long(dt, json.loads(raw or b"{}"))
                if long:
                    return 417, {"exc_type": "CharacterLengthExceededError", "_server_messages": json.dumps([json.dumps({"message": long})])}
            if method == "POST":
                doc = json.loads(raw or b"{}")
                self.name_rows(dt, doc)
                if doc.get("status") in self.fail_status_on_insert.get(dt, set()):
                    return 417, {"_server_messages": json.dumps([json.dumps({"message": "不能直接设成 %s" % doc["status"]})])}
                if dt == "Opportunity" and (not doc.get("opportunity_from") or not doc.get("party_name") or not doc.get("company")):
                    return 417, {"_server_messages": json.dumps([json.dumps({"message": "缺必填"})])}
                if dt == "Item" and (not doc.get("item_code") or not doc.get("item_group") or not doc.get("stock_uom")):
                    return 417, {"_server_messages": json.dumps([json.dumps({"message": "缺必填"})])}
                if dt == "Item" and doc.get("item_group") not in self.docs.get("Item Group", {}):
                    return 417, {"_server_messages": json.dumps([json.dumps({"message": "没有这个物料组"})])}
                nm = self.name_for(dt, doc)
                if nm in self.docs.get(dt, {}):
                    return 409, {"exc_type": "DuplicateEntryError"}
                doc["name"] = nm
                doc.setdefault("creation", "2026-12-03 10:%02d:%02d" % (self.seq // 60 % 60, self.seq % 60))
                doc["modified"] = doc["creation"]
                doc["owner"] = who["user"]
                return 200, {"data": self.put(dt, doc)}
            if method == "PUT":
                d = self.docs.get(dt, {}).get(name)
                if not d:
                    return 404, {}
                ch = json.loads(raw or b"{}")
                self.name_rows(dt, ch)
                d.update(ch)
                return 200, {"data": d}
            if method == "DELETE":
                self.docs.get(dt, {}).pop(name, None)
                return 202, {"message": "ok"}
        return 405, {}

    def filter(self, rows, filters):
        out = []
        for r in rows:
            ok = True
            for f in filters or []:
                field, op, val = f[0], f[1], f[2] if len(f) > 2 else None
                got = r.get(field)
                s = "" if got is None else str(got)
                if op == "=":
                    ok = s == str(val)
                elif op == "!=":
                    ok = s != str(val)
                elif op == "like":
                    pat = "^" + re.escape(str(val)).replace("%", ".*") + "$"
                    ok = re.match(pat, s) is not None
                elif op == "in":
                    ok = s in [str(x) for x in val]
                elif op == "is":
                    ok = bool(s) if val == "set" else not s
                elif op == ">=":
                    ok = s >= str(val)
                elif op == "<=":
                    ok = s <= str(val)
                if not ok:
                    break
            if ok:
                out.append(r)
        return out

    def upload(self, raw, ctype, who):
        m = re.search(r"boundary=(.+)$", ctype)
        if not m:
            return 400, {}
        parts = raw.split(b"--" + m.group(1).encode())
        form, data, fname = {}, b"", ""
        for p in parts:
            head, _, body = p.partition(b"\r\n\r\n")
            nm = re.search(rb'name="([^"]+)"', head)
            if not nm:
                continue
            body = body[:-2] if body.endswith(b"\r\n") else body
            fn = re.search(rb'filename="([^"]*)"', head)
            if fn:
                fname, data = fn.group(1).decode("utf-8"), body
            else:
                form[nm.group(1).decode()] = body.decode("utf-8")
        if not self.may(who, form.get("doctype", "File")):
            return 403, {}
        url = ("/private/files/" if form.get("is_private") == "1" else "/files/") + fname
        self.files[url] = data
        self.put("File", {"name": secrets.token_hex(5), "file_url": url, "attached_to_doctype": form.get("doctype"),
                          "attached_to_name": form.get("docname"), "attached_to_field": form.get("fieldname")})
        return 200, {"message": {"file_url": url}}
