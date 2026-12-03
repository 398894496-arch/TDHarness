"""company-workbench-v1: setting up the 工作台's ERPNext side, and bringing a company's records over from the system it
used before (its exported tables, as runtime/workbench.json "import" maps their columns).

  python workbench_import.py setup  --runtime D:\\dsh\\runtime
      the pack's ERPNext user and key, its custom fields and DocTypes, the store's root item group (workbench_erp.py)
  python workbench_import.py run    --runtime D:\\dsh\\runtime --source <folder> [--only lead,opp,item,order,schedule,case]
                                    [--company D:\\dsh\\company] [--as <admin login>] [--dry] [--limit N]
      enquiries -> Lead, opportunities -> Opportunity (each with a Lead of its own as party), the store's things ->
      Item (+ the picture and its small copy), past orders -> the company's bookings (schedule_api's store: done, or
      archived when they were lost; no folders), a bookings table (CSV) -> schedule_api's own import, the showcase
      (a table, one case a row, its pictures as files or links) -> TDH Case with its table of pictures
  python workbench_import.py check  --runtime ... --source ...      what is there against the tables (counts)
  python workbench_import.py undo   --runtime ... --only lead,opp,item,order,case [--yes]   remove what an import made

Run again, it adds what is missing and fills fields still empty; it never changes a value someone set since (every
record it makes carries tdh_src / src "<source>:<its id there>", which is how it knows). Names of people are matched to
the roster by name or login (case aside); runtime/workbench-aliases.json ({"their name": "login"}) for the rest; a
name not matched is kept as text (followers_text, or the booking's ext) and listed. Bookings already in the store
win: a past order with the same day and names is left out. Prints a line per kind and IMPORT_OK=1.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import re
import sys
import time
import urllib.request
from datetime import date, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import schedule_api  # noqa: E402
import workbench_api as wa  # noqa: E402
import workbench_erp as we  # noqa: E402

ITEM_GROUP_ALL = "All Item Groups"


def read_csv(path: Path) -> list:
    with open(path, encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def roster(runtime: Path) -> dict:
    try:
        data = json.loads((Path(runtime) / "roster.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return {}
    return {p["login"]: p for p in data.get("people") or [] if isinstance(p, dict) and p.get("login")}


class Names:
    """Their names -> logins (roster name or login, then the aliases file)."""

    def __init__(self, runtime: Path, people: dict):
        self.by = {}
        for k, v in people.items():
            if (v.get("status") or "active") != "active":
                continue
            self.by[str(k).lower()] = k
            if str(v.get("name") or "").strip():
                self.by[str(v["name"]).strip().lower()] = k
        try:
            al = json.loads((Path(runtime) / "workbench-aliases.json").read_text(encoding="utf-8-sig"))
            for a, login in (al.items() if isinstance(al, dict) else []):
                if login in people:
                    self.by[str(a).strip().lower()] = login
        except (OSError, ValueError):
            pass
        self.unknown: dict = {}

    def split(self, text: str) -> tuple:
        logins, rest = [], []
        for nm in re.split(r"[/、,，;；]+", str(text or "")):
            nm = nm.strip()
            if not nm:
                continue
            login = self.by.get(nm.lower())
            if login:
                if login not in logins:
                    logins.append(login)
            else:
                rest.append(nm)
                self.unknown[nm] = self.unknown.get(nm, 0) + 1
        return logins, rest


def dt(v: str) -> str | None:
    d = wa._as_dt(v)
    return d.strftime("%Y-%m-%d %H:%M:%S") if d else None


def day_slot(v: str) -> tuple:
    s = str(v or "").strip()
    m = re.match(r"^(\d{4}-\d{2}-\d{2})\s*(?:[（(]([^）)]*)[）)])?", s)
    return (m.group(1), (m.group(2) or "").strip()) if m else ("", "")


def num(v) -> float:
    try:
        return float(str(v).strip() or 0)
    except ValueError:
        return 0.0


def phone_ok(v: str) -> bool:
    return bool(re.fullmatch(r"[0-9 +\-()]{5,30}", str(v or "").strip()))


def part(name: str) -> str:
    """A category's name as ERPNext keeps it and our paths split it: "/" would be a level (and a URL's)."""
    return str(name or "").strip().replace("/", "／")


def mapped(row: dict, columns: dict) -> dict:
    return {key: str(row.get(col) or "").strip() for col, key in columns.items() if col in row}


# ---------- setup ----------

def ensure_names_any(erps: list, doctype: str, names, extra=None) -> int:
    """we.ensure_names with the first of these users ERPNext lets make them (the pack's own user has the item, stock and
    sales roles; the roster sync's user may not reach Item Group, BIGDAY 2026-12-03)."""
    last = None
    for e in [x for x in erps if x is not None]:
        try:
            return we.ensure_names(e, doctype, names, extra)
        except we.ErpError as exc:
            if exc.status != 403:
                raise
            last = exc
    if last:
        raise last
    return 0


def do_setup(runtime: Path) -> dict:
    cfg = wa.load_config(runtime)
    setup = we.setup_erp(runtime)
    if setup is None:
        raise SystemExit("ERPNext is not set up here (runtime/erp-sso.json)")
    out = {"schema": we.ensure_schema(setup, cfg.get("labels") or {})}
    out["user"] = we.ensure_service_user(runtime, setup)
    svc = we.service_erp(runtime)
    root = str(cfg.get("item_root") or "")
    if root:
        out["item_root"] = ensure_names_any([svc, setup], "Item Group", [root], {"parent_item_group": ITEM_GROUP_ALL, "is_group": 1})
    out["sources"] = ensure_names_any([svc, setup], "UTM Source", cfg.get("sources") or [])
    return out


# ---------- the ERPNext kinds ----------

class Run:
    def __init__(self, args):
        self.runtime = Path(args.runtime)
        self.source = Path(args.source) if args.source else None
        self.dry = bool(getattr(args, "dry", False))
        self.limit = int(getattr(args, "limit", 0) or 0)
        self.cfg = wa.load_config(self.runtime)
        if not self.cfg:
            raise SystemExit("no runtime/workbench.json")
        self.imp = self.cfg.get("import") or {}
        self.tag = str(self.imp.get("source") or "import")
        self.people = roster(self.runtime)
        self.names = Names(self.runtime, self.people)
        self.erp = None
        self.report: dict = {}

    def need_erp(self):
        if self.erp is None:
            self.erp = we.service_erp(self.runtime)
            if self.erp is None:
                raise SystemExit("run setup first (no runtime/%s)" % we.KEY_FILE)
            self.setup = we.setup_erp(self.runtime)
        return self.erp

    def existing(self, doctype: str, extra: list) -> dict:
        got = self.need_erp().all(doctype, ["name", "tdh_src"] + extra, [["tdh_src", "like", self.tag + ":%"]])
        return {r["tdh_src"]: r for r in got}

    def company(self) -> str:
        return self.cfg.get("company") or self.need_erp().all("Company", ["name"])[0]["name"]

    def upsert(self, doctype: str, src: str, doc: dict, have: dict, rep: dict) -> str:
        """Make it, or fill what is still empty on it. Its name."""
        old = have.get(src)
        if old is None:
            if self.dry:
                rep["made"] += 1
                return "(dry)"
            got = self.erp.insert(doctype, dict(doc, tdh_src=src))
            rep["made"] += 1
            have[src] = dict(got, tdh_src=src)
            return got["name"]
        fill = {k: v for k, v in doc.items() if k.startswith("tdh_") and v not in (None, "", 0) and old.get(k) in (None, "", 0)}
        if fill and not self.dry:
            self.erp.update(doctype, old["name"], fill)
            rep["filled"] += 1
        else:
            rep["kept"] += 1
        return old["name"]

    def people_fields(self, text: str, key: str) -> dict:
        logins, rest = self.names.split(text)
        return {"tdh_" + key: ",".join(logins), "tdh_" + key + "_text": "/".join(rest)}

    def leads(self):
        m = self.imp.get("lead") or {}
        rows = read_csv(self.source / m["file"])
        if self.limit:
            rows = rows[:self.limit]
        rep = {"source": len(rows), "made": 0, "filled": 0, "kept": 0, "failed": 0}
        self.need_erp()
        ensure_names_any([self.erp, self.setup], "UTM Source", {r.get("来源", "") for r in rows} | set(self.cfg.get("sources") or []))
        have = self.existing("Lead", ["tdh_" + k for k in wa.CUSTOM["lead"]])
        for raw in rows:
            v = mapped(raw, m["columns"])
            src = "%s:%s" % (self.tag, raw.get(m["id"]))
            state = v.get("state") or ""
            doc = {"first_name": v.get("customer") or v.get("phone") or "—", "utm_source": v.get("source") or None,
                   "status": wa._erp_status(self.cfg, "lead", state), "tdh_state": state, "tdh_kind": v.get("kind"),
                   "tdh_last_note": v.get("last_note"), "tdh_next_contact": dt(v.get("next_contact")), "tdh_visit": v.get("visit"),
                   "tdh_note": v.get("note"), "tdh_added_at": dt(v.get("added_at")), "tdh_tables": v.get("tables"),
                   "tdh_budget": v.get("budget"), "tdh_lost_reason": v.get("lost_reason"), "tdh_lost_at": dt(v.get("lost_at")),
                   "tdh_source_note": v.get("source_note"), "tdh_last_contact": dt(v.get("last_contact")),
                   "tdh_contacts": int(num(v.get("contacts"))), "tdh_store": v.get("store"), "tdh_list": "lead"}
            if phone_ok(v.get("phone")):
                doc["mobile_no"] = v["phone"].strip()
            elif v.get("phone"):
                doc["tdh_note"] = ("%s（联系方式：%s）" % (doc.get("tdh_note") or "", v["phone"])).strip()
            doc.update(self.people_fields(v.get("followers"), "followers"))
            by, rest = self.names.split(v.get("added_by"))
            doc["tdh_added_by"] = by[0] if by else "/".join(rest)
            try:
                try:
                    self.upsert("Lead", src, doc, have, rep)
                except we.ErpError as exc:
                    # ERPNext makes a Contact named after the lead; names of only an emoji collide there (the database
                    # takes different emoji as the same letter, BIGDAY 2026-12-03): once more with the phone's last digits.
                    if not re.search(r"已经存在|already exists|Duplicate", exc.why or ""):
                        raise
                    tail = re.sub(r"\D", "", v.get("phone") or "")[-4:]
                    doc["first_name"] = "%s（%s）" % (doc["first_name"], tail or "客资")
                    self.upsert("Lead", src, doc, have, rep)
                    rep["renamed"] = rep.get("renamed", 0) + 1
            except we.ErpError as exc:
                rep["failed"] += 1
                rep.setdefault("why", []).append("%s %s" % (src[-8:], exc.why[:120]))
        rep["erp_count"] = None if self.dry else self.erp.count("Lead", [["tdh_list", "=", "lead"]])
        self.report["lead"] = rep

    def opps(self):
        m = self.imp.get("opp") or {}
        rows = read_csv(self.source / m["file"])
        if self.limit:
            rows = rows[:self.limit]
        rep = {"source": len(rows), "made": 0, "filled": 0, "kept": 0, "failed": 0, "party_made": 0}
        self.need_erp()
        ensure_names_any([self.erp, self.setup], "UTM Source", {r.get("来源", "") for r in rows})
        have = self.existing("Opportunity", ["tdh_" + k for k in wa.CUSTOM["opp"]])
        parties = self.existing("Lead", ["tdh_list"])
        company = self.company()
        for raw in rows:
            v = mapped(raw, m["columns"])
            src = "%s:%s" % (self.tag, raw.get(m["id"]))
            day, slot = day_slot(v.get("event_date"))
            state = v.get("state") or ""
            added = dt(v.get("added_at"))
            try:
                prep = {"made": 0, "filled": 0, "kept": 0}
                party = self.upsert("Lead", src + "#party", {"first_name": v.get("customer") or v.get("title") or "—", "tdh_list": "party",
                                                             "tdh_added_at": added, "status": "Opportunity"}, parties, prep)
                rep["party_made"] += prep["made"]
                doc = {"opportunity_from": "Lead", "party_name": party, "company": company, "opportunity_type": "Sales",
                       "transaction_date": (added or datetime.now().strftime("%Y-%m-%d"))[:10], "title": v.get("title") or None,
                       "utm_source": v.get("source") or None, "status": wa._erp_status(self.cfg, "opp", state), "tdh_state": state,
                       "tdh_event_date": day or None, "tdh_slot": slot, "tdh_venue": v.get("venue"),
                       "tdh_next_contact": dt(v.get("next_contact")), "tdh_last_contact": dt(v.get("last_contact")),
                       "tdh_customer": v.get("customer"), "tdh_phone": v.get("phone") if phone_ok(v.get("phone")) else "",
                       "tdh_kind": v.get("kind"), "tdh_budget": re.sub(r"\s*[（(]预算[）)]\s*$", "", v.get("budget") or ""),
                       "tdh_category": v.get("category"), "tdh_tags": v.get("tags"), "tdh_contacts": int(num(v.get("contacts"))),
                       "tdh_added_at": added, "tdh_converted_at": dt(v.get("converted_at")), "tdh_lost_at": dt(v.get("lost_at")),
                       "tdh_lost_reason": v.get("lost_reason"), "tdh_store": v.get("store"), "tdh_source_note": v.get("source_note")}
                doc.update(self.people_fields(v.get("followers"), "followers"))
                doc.update(self.people_fields(v.get("receptionist"), "receptionist"))
                by, rest = self.names.split(v.get("added_by"))
                doc["tdh_added_by"] = by[0] if by else "/".join(rest)
                if self.dry:
                    rep["made" if src not in have else "kept"] += 1
                    continue
                try:
                    self.upsert("Opportunity", src, doc, have, rep)
                except we.ErpError as exc:
                    if doc["status"] in ("Lost", "Converted"):            # ERPNext's own rules on those: keep ours in tdh_state
                        doc["status"] = "Open"
                        self.upsert("Opportunity", src, doc, have, rep)
                    else:
                        raise exc
            except we.ErpError as exc:
                rep["failed"] += 1
                rep.setdefault("why", []).append("%s %s" % (src[-8:], exc.why[:120]))
        rep["erp_count"] = None if self.dry else self.erp.count("Opportunity", [["tdh_src", "like", self.tag + ":%"]])
        self.report["opp"] = rep

    def items(self):
        m = self.imp.get("item") or {}
        rows = read_csv(self.source / m["file"])
        if self.limit:
            rows = rows[:self.limit]
        rep = {"source": len(rows), "made": 0, "filled": 0, "kept": 0, "failed": 0, "photos": 0, "photos_missing": 0, "thumbs": 0}
        self.need_erp()
        root = str(self.cfg.get("item_root") or ITEM_GROUP_ALL)
        paths = self.tree_paths(m)
        if not self.dry:
            ensure_names_any([self.erp, self.setup], "Item Group", [root], {"parent_item_group": ITEM_GROUP_ALL, "is_group": 1})
            ensure_names_any([self.erp, self.setup], "Item Group", {part(r.get("类别1", "")) for r in rows}, {"parent_item_group": root})
            ensure_names_any([self.erp, self.setup], "UOM", {r.get("单位", "") for r in rows})
        have = self.existing("Item", ["tdh_" + k for k in wa.CUSTOM["item"]] + ["image"])
        yes = set(m.get("yes") or ["是"])
        colors = list(self.cfg.get("item_colors") or [])
        photos = self.source / m["photos"] if m.get("photos") else None
        thumbs = self.source / m["thumbs"] if m.get("thumbs") else None
        for raw in rows:
            v = mapped(raw, m["columns"])
            src = "%s:%s" % (self.tag, raw.get(m["id"]))
            group = part(v.get("group")) or root
            color = next((part(c) for c in colors if part(c) in (group, part(v.get("cat2")))), "")
            doc = {"item_code": v.get("name") or src.split(":", 1)[1], "item_name": (v.get("item_name") or "—")[:140],
                   "item_group": group if group else root, "stock_uom": v.get("unit") or "Nos", "is_stock_item": 1,
                   "description": v.get("note") or None, "tdh_cat2": v.get("cat2"), "tdh_qty": num(v.get("qty")),
                   "tdh_price": num(v.get("price")), "tdh_use_price": num(v.get("use_price")),
                   "tdh_consumable": 1 if v.get("consumable") in yes else 0, "tdh_listed": 1 if v.get("listed") in yes else 0,
                   "tdh_store": v.get("store"), "tdh_length": num(v.get("length")), "tdh_width": num(v.get("width")),
                   "tdh_height": num(v.get("height")), "tdh_size_unit": v.get("size_unit"), "tdh_spec": v.get("spec"),
                   "tdh_tags": v.get("tags"), "tdh_pinned": 1 if v.get("pinned") in yes else 0,
                   "tdh_path": paths.get(group, group), "tdh_color": color}
            try:
                name = self.upsert("Item", src, doc, have, rep)
                if self.dry or not photos:
                    continue
                cur = have.get(src) or {}
                fn = str(raw.get(m.get("photo_column") or "") or "").strip()
                pf = photos / fn if fn else None
                if not pf or not pf.is_file():
                    rep["photos_missing"] += 1
                    continue
                ch = {}
                if not cur.get("image"):
                    ch["image"] = self.erp.upload("Item", name, fn, pf.read_bytes(), "image")
                    rep["photos"] += 1
                tf = thumbs / (Path(fn).stem + ".jpg") if thumbs else None
                if not cur.get("tdh_thumb") and tf and tf.is_file():
                    ch["tdh_thumb"] = self.erp.upload("Item", name, "t-" + tf.name, tf.read_bytes())
                    rep["thumbs"] += 1
                if ch:
                    self.erp.update("Item", name, ch)
                    cur.update(ch)
            except we.ErpError as exc:
                rep["failed"] += 1
                rep.setdefault("why", []).append("%s %s" % (src[-8:], exc.why[:120]))
        rep["erp_count"] = None if self.dry else self.erp.count("Item", [["tdh_src", "like", self.tag + ":%"]])
        if not self.dry:
            rep["erp_with_image"] = self.erp.count("Item", [["tdh_src", "like", self.tag + ":%"], ["image", "is", "set"]])
        self.report["item"] = rep

    def tree_paths(self, m: dict) -> dict:
        """A category's path in the old system's tree ("<branch>/<group>/<leaf>"); the first one found wins."""
        if not m.get("tree"):
            return {}
        try:
            caps = json.loads((self.source / m["tree"]).read_text(encoding="utf-8")).get("caps") or []
        except (OSError, ValueError):
            return {}
        out: dict = {}
        for c in caps:
            if not str(c.get("u") or "").endswith("GoodsKind/List"):
                continue
            r = c.get("r")
            r = json.loads(r) if isinstance(r, str) else r
            data = (r or {}).get("data") or []
            first = data[:1]                                   # the first tree: where the things are kept

            def walk(nodes, trail):
                for n in nodes or []:
                    nm = part(n.get("name"))
                    here = trail + [nm] if nm else trail
                    if nm and nm not in out:
                        out[nm] = "/".join(here[1:]) if len(here) > 1 else nm
                    walk(n.get("children"), here)
            walk(first, [])
            break
        return out

    # ---------- the showcase (company-workbench-cases-v2) ----------
    # import.case: {"file": table (.csv, or .json: a list of objects), "id": its id column, "columns": {column: key},
    # "images": the column listing a case's pictures (files under "photos", or http(s) links; | ; or new lines between
    # them), "cover": a column naming the cover (else the first picture), "photos": the pictures' folder (a folder per
    # case named by its id also works when the images column is empty), "thumbs": small copies (<name>.jpg) if the export
    # has them, at the picture's path with .jpg; otherwise made here when Pillow is installed, or none (the grid then shows
    # the picture itself)}.
    # Run again: the cases it made are found by src; empty fields are filled, nothing set since is changed; a picture
    # already there (same src: its file name or link) is not sent again, new ones are added after the others.

    MULTI = re.compile(r"[,，、;；|\n]+")

    def case_doc(self, v: dict, cid: str) -> dict:
        def many(s):
            return ",".join(dict.fromkeys(x.strip() for x in self.MULTI.split(str(s or "")) if x.strip()))
        doc = {"title": (v.get("title") or cid)[:140], "kind": (v.get("kind") or "")[:140], "hotel": (v.get("hotel") or "")[:140],
               "tags": many(v.get("tags")), "colors": many(v.get("colors")), "price_note": v.get("price_note") or "",
               "description": v.get("description") or "", "venue_note": v.get("venue_note") or "", "story": v.get("story") or "",
               "music": v.get("music") or "",
               "video": "\n".join(dict.fromkeys(u for u in re.split(r"[\s,，;；|]+", str(v.get("video") or "")) if re.match(r"^https?://", u, re.I)))}
        price = str(v.get("price") or "").replace(",", "").replace("￥", "").replace("¥", "").strip()
        if re.fullmatch(r"\d+(\.\d+)?", price):
            doc["price"] = float(price)
        elif price:                                   # "5-8万", "面议": kept as words
            doc["price_note"] = price + ("；" + doc["price_note"] if doc["price_note"] else "")
        m = re.search(r"(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})", str(v.get("published") or ""))
        if m:
            doc["published"] = "%s-%02d-%02d" % (m.group(1), int(m.group(2)), int(m.group(3)))
        return {k: x for k, x in doc.items() if x not in (None, "")}

    def picture(self, ref: str, photos: Path) -> tuple:
        """(bytes, file name) of a picture named in the table, or (None, why)."""
        if re.match(r"^https?://", ref, re.I):
            try:
                req = urllib.request.Request(ref, headers={"User-Agent": "tdh-import"})
                with urllib.request.urlopen(req, timeout=40) as res:
                    data = res.read(40 * 1024 * 1024 + 1)
            except Exception as exc:  # noqa: BLE001 - any failure is a missing picture, counted and named
                return None, "link: %s" % str(exc)[:80]
            name = re.sub(r"[?#].*$", "", ref).rstrip("/").rsplit("/", 1)[-1] or "picture.jpg"
        else:
            base = self.source.resolve()
            p = (photos / ref).resolve()
            if not p.is_file():
                p = (self.source / ref).resolve()
            if base not in p.parents or not p.is_file():
                return None, "no file %s" % ref[-60:]
            data, name = p.read_bytes(), p.name
        if len(data) > 40 * 1024 * 1024:
            return None, "too big %s" % name[-60:]
        if not (data[:3] == b"\xff\xd8\xff" or data[:8] == b"\x89PNG\r\n\x1a\n" or data[8:12] == b"WEBP" or data[:4] in (b"GIF8",)):
            return None, "not a picture %s" % name[-60:]
        return data, name

    @staticmethod
    def small_copy(data: bytes) -> bytes | None:
        try:
            from PIL import Image, ImageOps  # optional: not on every server
        except ImportError:
            return None
        try:
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
            im.thumbnail((640, 640))
            out = io.BytesIO()
            im.convert("RGB").save(out, "JPEG", quality=82)
            return out.getvalue()
        except Exception:  # noqa: BLE001 - a picture Pillow cannot read just has no small copy
            return None

    def case_refs(self, raw: dict, m: dict, cid: str, photos: Path) -> list:
        col = m.get("images")
        text = str(raw.get(col) or "").strip() if col else ""
        if text.startswith("["):
            try:
                refs = [str(x).strip() for x in json.loads(text)]
            except ValueError:
                refs = []
        else:
            refs = [x.strip() for x in re.split(r"[|;；\n]+", text)]
        refs = [x for x in refs if x]
        if not refs and photos and (photos / cid).is_dir():
            refs = [str(Path(cid) / p.name) for p in sorted((photos / cid).iterdir()) if p.is_file() and not p.name.startswith(".")]
        cover = str(raw.get(m.get("cover") or "") or "").strip()
        if cover and cover not in refs:
            refs.insert(0, cover)
        return list(dict.fromkeys(refs))

    def cases(self):
        m = self.imp.get("case") or {}
        if not m.get("file"):
            self.report["case"] = {"skipped": "no import.case in the site's config"}
            return
        f = self.source / m["file"]
        if not f.is_file():
            self.report["case"] = {"skipped": "no %s" % m["file"]}
            return
        if f.suffix.lower() == ".json":
            data = json.loads(f.read_text(encoding="utf-8-sig"))
            rows = [{k: (json.dumps(x, ensure_ascii=False) if isinstance(x, list) else x) for k, x in r.items()} for r in (data if isinstance(data, list) else data.get("rows") or [])]
        else:
            rows = read_csv(f)
        if self.limit:
            rows = rows[:self.limit]
        rep = {"source": len(rows), "made": 0, "filled": 0, "kept": 0, "failed": 0, "no_id": 0,
               "pictures": 0, "pictures_kept": 0, "pictures_missing": 0, "small": 0}
        self.need_erp()
        keys = ["title", "kind", "hotel", "price", "price_note", "description", "venue_note", "tags", "colors", "story", "video", "music", "published"]
        have = {r["src"]: r for r in self.erp.all(we.CASE_DOCTYPE, ["name", "src", "cover", "cover_thumb"] + keys, [["src", "like", self.tag + ":%"]])}
        photos = self.source / m["photos"] if m.get("photos") else self.source
        thumbs = self.source / m["thumbs"] if m.get("thumbs") else None
        n = 0
        for raw in rows:
            cid = str(raw.get(m.get("id") or "") or "").strip()
            if not cid:
                rep["no_id"] += 1
                continue
            src = "%s:%s" % (self.tag, cid)
            doc = self.case_doc(mapped(raw, m.get("columns") or {}), cid)
            refs = self.case_refs(raw, m, cid, photos)
            try:
                old = have.get(src)
                if old is None:
                    rep["made"] += 1
                    if self.dry:
                        rep["pictures"] += len(refs)
                        continue
                    old = self.erp.insert(we.CASE_DOCTYPE, dict(doc, src=src))
                    have[src] = old
                else:
                    fill = {k: x for k, x in doc.items() if old.get(k) in (None, "", 0)}
                    if fill and not self.dry:
                        self.erp.update(we.CASE_DOCTYPE, old["name"], fill)
                    rep["filled" if fill else "kept"] += 1
                    if self.dry:
                        continue
                self.case_pictures(old["name"], refs, photos, thumbs, rep)
            except we.ErpError as exc:
                rep["failed"] += 1
                rep.setdefault("why", []).append("%s %s" % (cid[-12:], exc.why[:120]))
            n += 1
            if n % 20 == 0:
                print("CASE_PROGRESS %d/%d pictures=%d" % (n, len(rows), rep["pictures"]), file=sys.stderr, flush=True)
        rep["erp_count"] = None if self.dry else self.erp.count(we.CASE_DOCTYPE, [["src", "like", self.tag + ":%"]])
        self.report["case"] = rep

    def case_pictures(self, name: str, refs: list, photos: Path, thumbs: Path | None, rep: dict) -> None:
        doc = self.erp.get(we.CASE_DOCTYPE, name) or {}
        rows = list(doc.get("images") or [])
        done = {r.get("src") for r in rows if r.get("src")}
        cover = {"cover": doc.get("cover"), "cover_thumb": doc.get("cover_thumb")}
        new = []

        def flush():
            if not new:
                return
            ch = {"images": rows + new}
            first = (rows + new)[0]
            if not cover["cover"]:
                ch["cover"] = cover["cover"] = first.get("image")
                ch["cover_thumb"] = cover["cover_thumb"] = first.get("thumb") or ""
            got = self.erp.update(we.CASE_DOCTYPE, name, ch)
            rows[:] = list(got.get("images") or (rows + new))
            new.clear()

        for ref in refs:
            if ref in done:
                rep["pictures_kept"] += 1
                continue
            data, fname = self.picture(ref, photos)
            if data is None:
                rep["pictures_missing"] += 1
                rep.setdefault("missing", [])
                if len(rep["missing"]) < 20:
                    rep["missing"].append(fname)
                continue
            url = self.erp.upload(we.CASE_DOCTYPE, name, fname, data)
            small = None
            rel = Path(fname) if re.match(r"^https?://", ref, re.I) else Path(ref)
            tf = thumbs / rel.with_suffix(".jpg") if thumbs else None
            if tf and tf.is_file():
                small = tf.read_bytes()
            else:
                small = self.small_copy(data)
            turl = self.erp.upload(we.CASE_DOCTYPE, name, "t-" + Path(fname).stem + ".jpg", small) if small else ""
            rep["small"] += 1 if turl else 0
            new.append({"image": url, "thumb": turl, "src": ref})
            done.add(ref)
            rep["pictures"] += 1
            if len(new) >= 10:
                flush()
        flush()

    # ---------- the bookings ----------

    def scfg(self) -> dict:
        sc = schedule_api.load_config(self.runtime)
        if not sc:
            raise SystemExit("the bookings are off here (no runtime/schedule.json)")
        return sc

    def admin_row(self, login: str = "") -> dict:
        admins = [k for k, v in self.people.items() if v.get("role") == "admin" and (v.get("status") or "active") == "active"]
        who = login or (admins[0] if admins else "")
        if who not in self.people or self.people[who].get("role") != "admin":
            raise SystemExit("--as must be an admin on the roster")
        return dict(self.people[who], login=who)

    def schedule_csv(self, company: str, as_login: str):
        sc = self.scfg()
        f = self.source / str(self.imp.get("schedule_csv") or "")
        if not f.is_file():
            self.report["schedule"] = {"skipped": "no %s" % f.name}
            return
        status, body, ctx = schedule_api.handle("import", {"csv": f.read_text(encoding="utf-8-sig"), "dry": self.dry},
                                                self.admin_row(as_login), self.people, self.runtime, company or None)
        rows = sum(1 for _ in csv.reader(f.read_text(encoding="utf-8-sig").splitlines())) - 1
        self.report["schedule"] = {"rows": rows, "status": status, "new": body.get("new"), "existing": body.get("existing"),
                                   "bad": len(body.get("bad") or []), "assigned": body.get("assigned"),
                                   "people_unknown": body.get("people_unknown"), "no_name": body.get("no_name"),
                                   "folders_changed": bool(ctx.get("folders_changed"))}
        del sc

    def orders(self, as_login: str):
        sc = self.scfg()
        m = self.imp.get("order") or {}
        rows = read_csv(self.source / m["file"])
        if self.limit:
            rows = rows[:self.limit]
        today = date.today()
        roles = {r["id"] for r in sc["roles"]}
        posts = {k: v for k, v in (m.get("posts") or {}).items() if v in roles}
        last = len(sc["stages"]) - 1
        si = schedule_api._signs_at(sc)
        rep = {"source": len(rows), "made": 0, "kept": 0, "same_day_and_names": 0, "no_date": 0, "lost": 0, "team": 0, "future": 0,
               "linked_opps": 0}
        who = self.admin_row(as_login)["login"]
        opp_by_src = {}
        if not self.dry and we.service_erp(self.runtime) is not None:
            self.need_erp()
            opp_by_src = {r["tdh_src"]: r for r in self.erp.all("Opportunity", ["name", "tdh_src", "tdh_booking"], [["tdh_src", "like", self.tag + ":%"]])}
        new = []
        links = []
        with schedule_api._MU:
            data = schedule_api.load(self.runtime)
            by_src = {b.get("src"): b for b in data["bookings"] if b.get("src")}
            # Bookings that were there before (the table's, people's own) win over a past order on the same day with the
            # same names; two orders of the old system's own are both kept (their ids differ).
            have = {(b.get("date"), schedule_api.title_of(sc, b)) for b in data["bookings"] if not str(b.get("src") or "").startswith(self.tag + ":")}
            for raw in rows:
                v = mapped(raw, m["columns"])
                src = "%s:%s" % (self.tag, raw.get(m["id"]))
                if src in by_src:
                    rep["kept"] += 1
                    links.append((src, by_src[src]["id"]))
                    continue
                day, slot = day_slot(v.get("date"))
                if not day:
                    rep["no_date"] += 1
                    continue
                fields = {}
                t0, t1 = (sc["title"] + ["", ""])[:2]
                names = [x.strip() for x in re.split(r"[&＆]", v.get("customer") or "") if x.strip()]
                if v.get("bride") or v.get("groom"):
                    if t0 == "bride" or t1 == "groom":
                        fields.update({"bride": v.get("bride"), "groom": v.get("groom")})
                    else:
                        fields.update({t0: v.get("bride") or v.get("groom")})
                elif names:
                    for i, k in enumerate(sc["title"][:len(names)]):
                        fields[k] = names[i]
                where = str(sc.get("where") or "")
                if where:
                    fields[where] = v.get("venue")
                phones = " / ".join("%s %s" % (lbl, v[k]) for k, lbl in (m.get("phone_labels") or {}).items() if v.get(k))
                keys = {f["key"] for f in sc["fields"]}
                if phones and "phone" in keys:
                    fields["phone"] = phones
                if v.get("tables") and "guests" in keys:
                    fields["guests"] = v["tables"]
                fields = {k: str(x)[:schedule_api.FIELD_MAX] for k, x in fields.items() if k in keys and x}
                b = {"id": "b-" + schedule_api.secrets.token_hex(4), "date": day, "fields": fields, "status": "signed",
                     "stage": sc["stages"][0]["id"], "done": {}, "team": [], "created_at": datetime.now().isoformat(timespec="seconds"),
                     "created_by": who, "imported": True, "src": src}
                if (day, schedule_api.title_of(sc, b)) in have and fields:
                    rep["same_day_and_names"] += 1
                    continue
                team, rest = [], []
                for part in re.split(r"[；;]", v.get("posts") or ""):
                    if ":" not in part and "：" not in part:
                        continue
                    post, nms = re.split(r"[:：]", part, maxsplit=1)
                    logins, unk = self.names.split(nms)
                    role = posts.get(post.strip())
                    for lg in logins:
                        if role and not any(x["login"] == lg and x["role"] == role for x in team):
                            team.append({"login": lg, "role": role})
                    rest.extend("%s:%s" % (post.strip(), n) for n in unk)
                b["team"] = sorted(team, key=lambda x: [r["id"] for r in sc["roles"]].index(x["role"]))[:schedule_api.TEAM_MAX]
                rep["team"] += bool(b["team"])
                target = last if day < today.isoformat() else min(si + 1, last) if si >= 0 else 0
                if day >= today.isoformat():
                    rep["future"] += 1
                schedule_api._move(sc, b, target, "")
                b["done"] = {k: None for k in b["done"]}
                b["status"] = "signed"
                if v.get("service") and v.get("service") == m.get("lost_service"):
                    b["archived"] = True
                    b["archive_reason"] = v.get("lost_reason") or ""
                    rep["lost"] += 1
                ext = {k: v.get(k) for k in ("tags", "kind", "budget", "source", "source_note", "legacy_status", "service", "owner", "posts",
                                             "added_by", "store", "city", "planner_note", "hall", "talks", "signed_at") if v.get(k)}
                ext["slot"] = slot
                for k in ("added_at", "last_follow", "next_follow", "converted_at", "lost_at"):
                    if v.get(k):
                        ext[k] = v[k]
                opp = opp_by_src.get(src)
                if opp:
                    ext["opportunity"] = opp["name"]
                    rep["linked_opps"] += 1
                b["ext"] = {k: x for k, x in ext.items() if x}
                schedule_api._touch(b, who)
                new.append(b)
                links.append((src, b["id"]))
            rep["made"] = len(new)
            if not self.dry and new:
                data["bookings"].extend(new)
                schedule_api.save(self.runtime, data)
                schedule_api.audit(self.runtime, who, "-", "import", "从旧系统导入 %d 场已办过的订单（%d 场流失的已归档；没建文件夹）"
                                   % (len(new), rep["lost"]))
        if not self.dry:
            for src, bid in links:
                o = opp_by_src.get(src)
                if o and not o.get("tdh_booking"):
                    self.erp.update("Opportunity", o["name"], {"tdh_booking": bid})
        rep["store_total"] = len(schedule_api.load(self.runtime)["bookings"])
        rep["store_from_import"] = sum(1 for b in schedule_api.load(self.runtime)["bookings"] if str(b.get("src") or "").startswith(self.tag + ":"))
        self.report["order"] = rep

    def undo(self, kinds: list, yes: bool) -> dict:
        out = {}
        if "order" in kinds:
            with schedule_api._MU:
                data = schedule_api.load(self.runtime)
                gone = [b for b in data["bookings"] if str(b.get("src") or "").startswith(self.tag + ":") and not b.get("folder")]
                out["order"] = len(gone)
                if yes and gone:
                    data["bookings"] = [b for b in data["bookings"] if b not in gone]
                    schedule_api.save(self.runtime, data)
        for kind, dt_ in (("opp", "Opportunity"), ("lead", "Lead"), ("item", "Item"), ("case", we.CASE_DOCTYPE)):
            if kind not in kinds:
                continue
            self.need_erp()
            key = "src" if kind == "case" else "tdh_src"
            names = [r["name"] for r in self.erp.all(dt_, ["name"], [[key, "like", self.tag + ":%"]])]
            out[kind] = len(names)
            if yes:
                for n in names:
                    self.erp.delete(dt_, n)
        return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["setup", "run", "check", "undo"])
    ap.add_argument("--runtime", default=r"D:\dsh\runtime")
    ap.add_argument("--source", default="")
    ap.add_argument("--company", default="")
    ap.add_argument("--as", dest="as_login", default="")
    ap.add_argument("--only", default="lead,opp,item,schedule,order,case")
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--yes", action="store_true")
    a = ap.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if a.what == "setup":
        print(json.dumps(do_setup(Path(a.runtime)), ensure_ascii=False))
        print("SETUP_OK=1")
        return 0
    r = Run(a)
    only = [x.strip() for x in a.only.split(",") if x.strip()]
    if a.what == "undo":
        print(json.dumps(r.undo(only, a.yes), ensure_ascii=False))
        print("UNDO_OK=1" if a.yes else "UNDO_DRY=1 (add --yes)")
        return 0
    if a.what == "check":
        r.dry = True
    t0 = time.time()
    if "lead" in only:
        r.leads()
    if "opp" in only:
        r.opps()
    if "item" in only:
        r.items()
    if "schedule" in only:
        r.schedule_csv(a.company, a.as_login)
    if "order" in only:
        r.orders(a.as_login)
    if "case" in only:
        r.cases()
    for k, v in r.report.items():
        print(k.upper(), json.dumps(v, ensure_ascii=False))
    if r.names.unknown:
        print("NAMES_NOT_ON_ROSTER", json.dumps(sorted(r.names.unknown.items(), key=lambda x: -x[1]), ensure_ascii=False))
    print("SECONDS=%d" % (time.time() - t0))
    print("IMPORT_OK=1" if not any(v.get("failed") for v in r.report.values() if isinstance(v, dict)) else "IMPORT_PARTIAL=1")
    return 0


if __name__ == "__main__":
    sys.exit(main())
