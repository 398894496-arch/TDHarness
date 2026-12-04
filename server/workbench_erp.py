"""company-workbench-v1: the 工作台's ERPNext side (server/workbench_api.py is the page's).

What lives in ERPNext: the enquiries (Lead), the sales opportunities (Opportunity; each with a Lead of its own as its
party, marked tdh_list=party, so the enquiries list never shows it), the store's things (Item, an Item Group per
category, the picture as the Item's image and a small copy in tdh_thumb) and the showcase (a DocType of this pack's
own, CASE_DOCTYPE, with a table of pictures). What does not: the bookings (订单 and the calendar). Those are the
company's 档期 (server/schedule_api.py), the one store the 今天 page reads too, so there is never a second list of them.

Who writes: the pack's own ERPNext user (SERVICE_USER, outside the people's email domain so the roster sync never
disables it; its key in runtime/workbench-erp.json, admins only). The people's own ERPNext users have no roles for
this yet, and who may see what is TDH's roster (workbench_api.py), so every read and write here is the pack's; the
person who did it is in tdh_by on the document and in runtime/workbench-audit.jsonl. The pack's user, the custom
fields and the DocTypes are made with the roster sync's user (System Manager, runtime/erp-sso.json), by ensure_schema.

Every custom field is tdh_<key>. Labels are the site's (runtime/workbench.json "labels"); without them, the neutral
ones here. Nothing here names a trade: the words are the site's.
"""
from __future__ import annotations

import json
import os
import re
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import erp_sso

SERVICE_USER = "tdh-workbench@tdh-service.local"
SERVICE_ROLES = ["Sales Manager", "Sales User", "Stock Manager", "Stock User", "Item Manager", "Projects Manager", "Projects User"]
KEY_FILE = "workbench-erp.json"
CASE_DOCTYPE = "TDH Case"
CASE_IMAGE_DOCTYPE = "TDH Case Image"
MODULE = "CRM"
_OPEN = urllib.request.build_opener(urllib.request.ProxyHandler({}))

# The custom fields: (key, fieldtype, options, neutral label). Fieldname is "tdh_" + key.
FIELDS = {
    "Lead": [
        ("state", "Data", "", "状态"), ("followers", "Data", "", "跟进人"), ("followers_text", "Data", "", "跟进人（未对上花名册）"),
        ("kind", "Data", "", "类型"), ("last_note", "Small Text", "", "最近跟进情况"), ("next_contact", "Datetime", "", "下次跟进时间"),
        ("last_contact", "Datetime", "", "最近跟进时间"), ("contacts", "Int", "", "跟进次数"), ("visit", "Small Text", "", "访问信息"),
        ("note", "Small Text", "", "备注"), ("added_by", "Data", "", "添加人"), ("added_at", "Datetime", "", "添加日期"),
        ("tables", "Data", "", "桌数"), ("budget", "Data", "", "预算"), ("lost_reason", "Small Text", "", "流失原因"),
        ("lost_at", "Datetime", "", "流失时间"), ("source_note", "Small Text", "", "来源备注"), ("store", "Data", "", "店铺"),
        ("list", "Data", "", "所在列表"), ("opportunity", "Data", "", "生成的机会"), ("order", "Data", "", "生成的订单"),
        ("src", "Data", "", "导入来源"), ("by", "Data", "", "最后改动人"),
        ("batch", "Data", "", "清理批次"), ("prev_state", "Data", "", "清理前状态"),
        # company-workbench-crm-v1 (BIGDAY, 2026-12-04): the WeChat group's name, where the customer went when lost, who wrote last
        ("group_name", "Data", "", "群名"), ("lost_result", "Data", "", "流失结果"), ("last_by", "Data", "", "最近跟进人"),
    ],
    "Opportunity": [
        ("state", "Data", "", "状态"), ("event_date", "Date", "", "日期"), ("slot", "Data", "", "时段"), ("venue", "Data", "", "地点"),
        ("followers", "Data", "", "跟进人"), ("followers_text", "Data", "", "跟进人（未对上花名册）"),
        ("receptionist", "Data", "", "接待人"), ("receptionist_text", "Data", "", "接待人（未对上花名册）"),
        ("next_contact", "Datetime", "", "下次跟进时间"), ("last_contact", "Datetime", "", "最后跟进时间"),
        ("visit_at", "Datetime", "", "计划到店时间"), ("customer", "Data", "", "客户姓名"), ("phone", "Data", "", "联系方式"),
        ("kind", "Data", "", "类型"), ("budget", "Data", "", "预算"), ("category", "Data", "", "分类"), ("tags", "Data", "", "标签"),
        ("contacts", "Int", "", "沟通次数"), ("added_by", "Data", "", "添加人"), ("added_at", "Datetime", "", "添加日期"),
        ("converted_at", "Datetime", "", "生成订单时间"), ("lost_at", "Datetime", "", "流失时间"), ("lost_reason", "Small Text", "", "流失原因"),
        ("store", "Data", "", "店铺"), ("source_note", "Small Text", "", "来源备注"), ("note", "Small Text", "", "备注"),
        ("booking", "Data", "", "生成的订单"), ("src", "Data", "", "导入来源"), ("by", "Data", "", "最后改动人"),
        ("hall", "Data", "", "厅"), ("groom", "Data", "", "称呼一"), ("groom_phone", "Data", "", "电话一"), ("bride", "Data", "", "称呼二"),
        ("bride_phone", "Data", "", "电话二"), ("planner", "Small Text", "", "策划师"), ("tables", "Data", "", "桌数"), ("scene", "Data", "", "场景"),
        ("groom_job", "Data", "", "行业一"), ("bride_job", "Data", "", "行业二"), ("other_contact", "Data", "", "其他联系方式"),
        ("guests_note", "Small Text", "", "来宾说明"),
        ("batch", "Data", "", "清理批次"), ("prev_state", "Data", "", "清理前状态"),
        ("group_name", "Data", "", "群名"), ("lost_result", "Data", "", "流失结果"), ("last_note", "Small Text", "", "最近跟进情况"),
        ("last_by", "Data", "", "最近跟进人"),
    ],
    "Item": [
        ("cat2", "Data", "", "类别2"), ("qty", "Float", "", "数量"), ("price", "Float", "", "单价"), ("use_price", "Float", "", "使用价"),
        ("consumable", "Check", "", "耗材"), ("listed", "Check", "", "上架"), ("store", "Data", "", "店铺"), ("length", "Float", "", "长"),
        ("width", "Float", "", "宽"), ("height", "Float", "", "高"), ("size_unit", "Data", "", "尺寸单位"), ("spec", "Data", "", "规格"),
        ("tags", "Data", "", "标签"), ("pinned", "Check", "", "置顶"), ("path", "Data", "", "分类"), ("color", "Data", "", "颜色"),
        ("thumb", "Data", "", "小图"), ("src", "Data", "", "导入来源"), ("by", "Data", "", "最后改动人"),
    ],
}
# company-workbench-cases-v2: several tags / colours and a long price note do not fit Data (140), so Small Text; a video's
# links and the music are new. ensure_schema brings a DocType made by the first version up to this: the fields it
# lacks are added, Data becomes Small Text; nothing is taken away.
CASE_FIELDS = [
    ("title", "Data", "", "名称", 1), ("kind", "Data", "", "类型", 0), ("hotel", "Data", "", "酒店", 0), ("price", "Currency", "", "价格", 0),
    ("price_note", "Small Text", "", "价格说明", 0), ("description", "Small Text", "", "说明", 0), ("venue_note", "Small Text", "", "场地说明", 0),
    ("tags", "Small Text", "", "标签", 0), ("colors", "Small Text", "", "颜色", 0), ("story", "Text", "", "故事", 0), ("cover", "Attach Image", "", "封面", 0),
    ("cover_thumb", "Small Text", "", "封面小图", 0), ("published", "Date", "", "日期", 0), ("src", "Data", "", "导入来源", 0), ("by", "Data", "", "最后改动人", 0),
    ("video", "Small Text", "", "视频链接", 0), ("music", "Small Text", "", "音乐", 0),
    ("images", "Table", CASE_IMAGE_DOCTYPE, "图片", 0),
]
# A picture's source link (the old system's, up to 180 characters) and the small copy's path do not fit Data (140): Small
# Text, like the image itself (Attach Image is a text column). A DocType made before is widened by ensure_schema.
# width / height (company-workbench-cases-v4): the picture's own size, as it shows (EXIF turn applied), so 案例's detail
# lays the pictures out at their proportions before any of them has loaded.
CASE_IMAGE_FIELDS = [("image", "Attach Image", "", "图片"), ("thumb", "Small Text", "", "小图"), ("caption", "Data", "", "说明"), ("src", "Small Text", "", "导入来源"),
                     ("width", "Int", "", "宽"), ("height", "Int", "", "高")]
WIDER = {("Data", "Small Text"), ("Data", "Text"), ("Small Text", "Text")}  # changes ERPNext allows and that lose nothing
# company-workbench-hotels-v1 (BIGDAY, 2026-12-04: 「酒店的话其实我想展示的是这个酒店的样貌 尺寸 … 能坐多少桌 … 实拍的场景
# 然后每个厅」): a hotel of its own, not a showcase: its looks (photos without a hall), its halls (size, height, how many
# tables) and each hall's own photos. (key, fieldtype, options, label, required)
HOTEL_DOCTYPE = "TDH Hotel"
HOTEL_HALL_DOCTYPE = "TDH Hotel Hall"
HOTEL_PHOTO_DOCTYPE = "TDH Hotel Photo"
HOTEL_FIELDS = [
    ("title", "Data", "", "酒店名称", 1), ("area", "Data", "", "区域", 0), ("address", "Small Text", "", "地址", 0),
    ("coop", "Data", "", "合作情况", 0), ("kinds", "Small Text", "", "场地类型", 0), ("contact", "Data", "", "对接人", 0),
    ("contact_phone", "Data", "", "对接电话", 0), ("price_note", "Small Text", "", "场地费用", 0), ("note", "Text", "", "说明", 0),
    ("cover", "Attach Image", "", "外观主图", 0), ("cover_thumb", "Small Text", "", "主图小图", 0), ("src", "Data", "", "导入来源", 0),
    ("by", "Data", "", "最后改动人", 0), ("halls_text", "Small Text", "", "宴会厅一览", 0), ("tables_max", "Int", "", "最多桌数", 0),
    ("halls", "Table", HOTEL_HALL_DOCTYPE, "宴会厅", 0), ("photos", "Table", HOTEL_PHOTO_DOCTYPE, "照片", 0),
]
HOTEL_HALL_FIELDS = [("hall", "Data", "", "厅名"), ("length", "Float", "", "长（米）"), ("width", "Float", "", "宽（米）"),
                     ("height", "Float", "", "层高（米）"), ("area", "Float", "", "面积（平方米）"), ("tables_min", "Int", "", "最少桌数"),
                     ("tables_max", "Int", "", "最多桌数"), ("shape", "Data", "", "柱子 / 形状"), ("note", "Small Text", "", "说明")]
HOTEL_PHOTO_FIELDS = [("hall", "Data", "", "厅名（空：酒店外观）"), ("image", "Attach Image", "", "照片"), ("thumb", "Small Text", "", "小图"),
                      ("width", "Int", "", "宽"), ("height", "Int", "", "高"), ("caption", "Data", "", "说明")]
NAME_RE = re.compile(r"^[^/\\\x00-\x1f]{1,140}$")


# ---------- talking to ERPNext ----------

def _save(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, path)


def _load(path: Path) -> dict:
    try:
        d = json.loads(Path(path).read_text(encoding="utf-8-sig"))
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


class Erp:
    """ERPNext's REST API as one user (key, secret), this machine only."""

    def __init__(self, cfg: dict, key: str, secret: str, timeout: float = 60):
        self.cfg = dict(cfg, api_key=key, api_secret=secret)
        self.timeout = timeout

    def call(self, method: str, path: str, body: dict | None = None) -> tuple[int, dict]:
        return erp_sso.erp_api(self.cfg, method, path, body, timeout=self.timeout)

    def raw(self, method: str, path: str, data: bytes | None = None, ctype: str = "") -> tuple[int, str, bytes]:
        req = urllib.request.Request(self.cfg["erp_origin"].rstrip("/") + path, method=method, data=data)
        req.add_header("Authorization", "token %s:%s" % (self.cfg.get("api_key") or "", self.cfg.get("api_secret") or ""))
        req.add_header("Host", urllib.parse.urlparse(self.cfg["base"]).netloc)
        if ctype:
            req.add_header("Content-Type", ctype)
        try:
            with _OPEN.open(req, timeout=self.timeout) as r:
                return r.status, r.headers.get("Content-Type") or "", r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.headers.get("Content-Type") or "", e.read()

    # -- documents --
    def all(self, doctype: str, fields: list, filters=None, order_by: str = "") -> list:
        rows, start = [], 0
        while True:
            q = {"fields": json.dumps(fields), "limit_page_length": 500, "limit_start": start}
            if filters:
                q["filters"] = json.dumps(filters, ensure_ascii=False)
            if order_by:
                q["order_by"] = order_by
            st, j = self.call("GET", "/api/resource/%s?%s" % (urllib.parse.quote(doctype), urllib.parse.urlencode(q)))
            if st != 200:
                raise ErpError(st, j, "list " + doctype)
            got = j.get("data") or []
            rows.extend(got)
            if len(got) < 500:
                return rows
            start += 500

    def get(self, doctype: str, name: str) -> dict | None:
        st, j = self.call("GET", "/api/resource/%s/%s" % (urllib.parse.quote(doctype), urllib.parse.quote(name, safe="")))
        if st == 404:
            return None
        if st != 200:
            raise ErpError(st, j, "get " + doctype)
        return j.get("data") or {}

    def insert(self, doctype: str, doc: dict) -> dict:
        st, j = self.call("POST", "/api/resource/%s" % urllib.parse.quote(doctype), doc)
        if st not in (200, 201):
            raise ErpError(st, j, "insert " + doctype)
        return j.get("data") or {}

    def update(self, doctype: str, name: str, changes: dict) -> dict:
        st, j = self.call("PUT", "/api/resource/%s/%s" % (urllib.parse.quote(doctype), urllib.parse.quote(name, safe="")), changes)
        if st != 200:
            raise ErpError(st, j, "update " + doctype)
        return j.get("data") or {}

    def delete(self, doctype: str, name: str) -> None:
        st, j = self.call("DELETE", "/api/resource/%s/%s" % (urllib.parse.quote(doctype), urllib.parse.quote(name, safe="")))
        if st not in (200, 202, 404):
            raise ErpError(st, j, "delete " + doctype)

    def count(self, doctype: str, filters=None) -> int:
        q = {"doctype": doctype}
        if filters:
            q["filters"] = json.dumps(filters, ensure_ascii=False)
        st, j = self.call("GET", "/api/method/frappe.client.get_count?" + urllib.parse.urlencode(q))
        if st != 200:
            raise ErpError(st, j, "count " + doctype)
        return int(j.get("message") or 0)

    def upload(self, doctype: str, name: str, filename: str, data: bytes, fieldname: str = "", private: bool = True) -> str:
        """A file attached to a document; its file_url."""
        boundary = "----tdh" + secrets.token_hex(12)
        parts = []
        for k, v in (("doctype", doctype), ("docname", name), ("is_private", "1" if private else "0"), ("fieldname", fieldname)):
            if v:
                parts.append(("--%s\r\nContent-Disposition: form-data; name=\"%s\"\r\n\r\n%s\r\n" % (boundary, k, v)).encode("utf-8"))
        safe = re.sub(r'[\\/:*?"<>|\x00-\x1f]', "_", filename)[-120:] or "file.jpg"
        parts.append(("--%s\r\nContent-Disposition: form-data; name=\"file\"; filename=\"%s\"\r\nContent-Type: application/octet-stream\r\n\r\n"
                      % (boundary, safe)).encode("utf-8") + data + b"\r\n")
        parts.append(("--%s--\r\n" % boundary).encode("utf-8"))
        st, ct, body = self.raw("POST", "/api/method/upload_file", b"".join(parts), "multipart/form-data; boundary=" + boundary)
        try:
            j = json.loads(body.decode("utf-8", "replace") or "{}")
        except ValueError:
            j = {}
        url = ((j.get("message") or {}) if isinstance(j.get("message"), dict) else {}).get("file_url")
        if st != 200 or not url:
            raise ErpError(st, j, "upload " + doctype)
        return str(url)

    def file(self, url: str) -> tuple[int, str, bytes]:
        """A file's bytes by its file_url (/files/... or /private/files/...)."""
        if not re.match(r"^/(private/)?files/[^?#]{1,300}$", str(url or "")):
            return 404, "", b""
        return self.raw("GET", urllib.parse.quote(url, safe="/"))


class ErpError(Exception):
    def __init__(self, status: int, body: dict, what: str):
        self.status = status
        self.why = why(body or {})
        super().__init__("%s: %s %s" % (what, status, self.why))


def why(j: dict) -> str:
    msg = ""
    try:
        sm = json.loads(j.get("_server_messages") or "[]")
        msg = " / ".join(json.loads(x).get("message", "") if isinstance(x, str) else str(x) for x in sm)
    except (ValueError, TypeError, AttributeError):
        msg = ""
    if not msg:
        msg = str(j.get("exception") or j.get("exc_type") or "")
    return re.sub(r"<[^>]+>", "", msg)[:300]


def site_cfg(runtime: Path) -> dict:
    return erp_sso.load_config(Path(runtime))


def setup_erp(runtime: Path) -> Erp | None:
    """As the roster sync's user (System Manager): for ensure_schema and the pack's own user."""
    cfg = site_cfg(runtime)
    if not cfg or not cfg.get("api_key") or not cfg.get("api_secret"):
        return None
    return Erp(cfg, cfg["api_key"], cfg["api_secret"])


_SERVICE: dict = {}


def service_erp(runtime: Path) -> Erp | None:
    """As the pack's own user (one per site and key, so workbench_api's cache holds across requests); None until
    ensure_service_user made its key."""
    cfg = site_cfg(runtime)
    k = _load(Path(runtime) / KEY_FILE)
    if not cfg or not k.get("key") or not k.get("secret"):
        return None
    memo = (cfg["erp_origin"], cfg["base"], k["key"], k["secret"])
    if memo not in _SERVICE:
        _SERVICE.clear()
        _SERVICE[memo] = Erp(cfg, k["key"], k["secret"])
    return _SERVICE[memo]


def ensure_service_user(runtime: Path, setup: Erp) -> dict:
    """The pack's ERPNext user, with the roles it needs (those ERPNext has), and its key in runtime. What it did."""
    roles = [r.get("name") for r in setup.all("Role", ["name"])]
    want = [r for r in SERVICE_ROLES if r in roles]
    out = {"user": SERVICE_USER, "roles": want}
    u = setup.get("User", SERVICE_USER)
    if u is None:
        setup.insert("User", {"email": SERVICE_USER, "first_name": "TDH 工作台", "enabled": 1, "send_welcome_email": 0,
                              "user_type": "System User", "roles": [{"role": r} for r in want]})
        out["created"] = True
    else:
        have = {r.get("role") for r in u.get("roles") or []}
        if not set(want) <= have or not int(u.get("enabled") or 0):
            setup.update("User", SERVICE_USER, {"enabled": 1, "roles": [{"role": r} for r in sorted(have | set(want))]})
            out["roles_set"] = True
    store = Path(runtime) / KEY_FILE
    if not _load(store).get("secret"):
        st, j = setup.call("POST", "/api/method/frappe.core.doctype.user.user.generate_keys", {"user": SERVICE_USER})
        m = (j or {}).get("message") or {}
        if st != 200 or not m.get("api_secret"):
            raise ErpError(st, j, "keys")
        key = m.get("api_key") or ((setup.get("User", SERVICE_USER) or {}).get("api_key"))
        _save(store, {"key": key, "secret": m["api_secret"], "user": SERVICE_USER, "at": int(time.time())})
        out["key_made"] = True
    return out


def _label(labels: dict, prefix: str, key: str, default: str) -> str:
    return str(labels.get(prefix + "." + key) or default)


def ensure_schema(setup: Erp, labels: dict | None = None) -> dict:
    """The custom fields, the showcase DocTypes, the store's root item group. A second run changes nothing. Counts."""
    labels = labels or {}
    out = {"fields_made": 0, "fields_kept": 0, "doctypes_made": 0}
    have = {r["name"] for r in setup.all("Custom Field", ["name"], [["fieldname", "like", "tdh_%"]])}
    prefix = {"Lead": "lead", "Opportunity": "opp", "Item": "item"}
    for dt, fields in FIELDS.items():
        after = None
        brk = "tdh_section"
        if "%s-%s" % (dt, brk) not in have:
            setup.insert("Custom Field", {"dt": dt, "fieldname": brk, "fieldtype": "Section Break", "label": "TDH", "collapsible": 1})
            out["fields_made"] += 1
        after = brk
        for key, ftype, options, neutral in fields:
            fname = "tdh_" + key
            if "%s-%s" % (dt, fname) in have:
                out["fields_kept"] += 1
            else:
                doc = {"dt": dt, "fieldname": fname, "fieldtype": ftype, "label": _label(labels, prefix[dt], key, neutral),
                       "insert_after": after, "no_copy": 1 if key in ("src", "booking", "opportunity", "order", "batch", "prev_state") else 0}
                if options:
                    doc["options"] = options
                if key in ("src",):
                    doc["read_only"] = 1
                setup.insert("Custom Field", doc)
                out["fields_made"] += 1
            after = fname
    perms = [{"role": "System Manager", "read": 1, "write": 1, "create": 1, "delete": 1},
             {"role": "Sales Manager", "read": 1, "write": 1, "create": 1, "delete": 1},
             {"role": "Sales User", "read": 1}]
    img_fields = [{"fieldname": k, "fieldtype": t, "label": n, "in_list_view": 1 if k in ("image", "caption") else 0} for k, t, _o, n in CASE_IMAGE_FIELDS]
    old = setup.get("DocType", CASE_IMAGE_DOCTYPE)
    if old is None:
        setup.insert("DocType", {"name": CASE_IMAGE_DOCTYPE, "module": MODULE, "custom": 1, "istable": 1, "editable_grid": 1, "fields": img_fields})
        out["doctypes_made"] += 1
    else:
        _bring_up(setup, CASE_IMAGE_DOCTYPE, old, img_fields, out)
    fields = []
    for k, t, o, n, reqd in CASE_FIELDS:
        f = {"fieldname": k, "fieldtype": t, "label": _label(labels, "case", k, n), "reqd": reqd,
             "in_list_view": 1 if k in ("title", "kind", "hotel") else 0}
        if o:
            f["options"] = o
        fields.append(f)
    old = setup.get("DocType", CASE_DOCTYPE)
    if old is None:
        setup.insert("DocType", {"name": CASE_DOCTYPE, "module": MODULE, "custom": 1, "autoname": "hash", "title_field": "title",
                                 "show_title_field_in_link": 1, "image_field": "cover", "fields": fields, "permissions": perms})
        out["doctypes_made"] += 1
    else:
        _bring_up(setup, CASE_DOCTYPE, old, fields, out)
    # company-workbench-hotels-v1: the hotel, its halls and its photos (the same way: made once, brought up after)
    for name, spec in ((HOTEL_HALL_DOCTYPE, HOTEL_HALL_FIELDS), (HOTEL_PHOTO_DOCTYPE, HOTEL_PHOTO_FIELDS)):
        sub = [{"fieldname": k, "fieldtype": t, "label": n, "in_list_view": 1 if k in ("hall", "tables_max", "image") else 0} for k, t, _o, n in spec]
        old = setup.get("DocType", name)
        if old is None:
            setup.insert("DocType", {"name": name, "module": MODULE, "custom": 1, "istable": 1, "editable_grid": 1, "fields": sub})
            out["doctypes_made"] += 1
        else:
            _bring_up(setup, name, old, sub, out)
    hfields = []
    for k, t, o, n, reqd in HOTEL_FIELDS:
        f = {"fieldname": k, "fieldtype": t, "label": _label(labels, "hotel", k, n), "reqd": reqd, "in_list_view": 1 if k in ("title", "area", "coop") else 0}
        if o:
            f["options"] = o
        hfields.append(f)
    old = setup.get("DocType", HOTEL_DOCTYPE)
    if old is None:
        setup.insert("DocType", {"name": HOTEL_DOCTYPE, "module": MODULE, "custom": 1, "autoname": "hash", "title_field": "title",
                                 "show_title_field_in_link": 1, "image_field": "cover", "fields": hfields, "permissions": perms})
        out["doctypes_made"] += 1
    else:
        _bring_up(setup, HOTEL_DOCTYPE, old, hfields, out)
    return out


def _bring_up(setup: Erp, doctype: str, doc: dict, want: list, out: dict) -> None:
    """A DocType made by an earlier version: add the fields it lacks (before its table of pictures, if any) and widen the
    ones now Small Text; its other fields, their order and the records stay as they are. One save, only when needed."""
    rows = [dict(r) for r in (doc.get("fields") or [])]
    by = {r.get("fieldname"): r for r in rows}
    changed = []
    for f in want:
        cur = by.get(f["fieldname"])
        if cur is None:
            at = next((i for i, r in enumerate(rows) if r.get("fieldtype") == "Table"), len(rows))
            rows.insert(at, dict(f))
            changed.append("+" + f["fieldname"])
        elif cur.get("fieldtype") != f["fieldtype"] and (cur.get("fieldtype"), f["fieldtype"]) in WIDER:
            cur["fieldtype"] = f["fieldtype"]
            changed.append(f["fieldname"] + ":" + f["fieldtype"])
    if not changed:
        return
    for i, r in enumerate(rows):
        r["idx"] = i + 1
    setup.update("DocType", doctype, {"fields": rows})
    out.setdefault("doctypes_changed", {})[doctype] = changed


def ensure_names(setup: Erp, doctype: str, names, extra=None) -> int:
    """Records of a simple doctype by name (UTM Source, UOM, Item Group under extra's parent). How many were made."""
    want = [n for n in dict.fromkeys(str(x).strip() for x in names) if n and NAME_RE.match(n)]
    if not want:
        return 0
    have = {r["name"] for r in setup.all(doctype, ["name"])}
    made = 0
    for n in want:
        if n in have:
            continue
        doc = {"Item Group": {"item_group_name": n}, "UOM": {"uom_name": n, "must_be_whole_number": 0},
               "UTM Source": {"name": n, "source_name": n}}.get(doctype, {"name": n})
        if extra:
            doc.update(extra)
        setup.insert(doctype, doc)
        made += 1
    return made
