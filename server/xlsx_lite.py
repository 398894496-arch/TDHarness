"""A small .xlsx reader and writer on the standard library alone (company-workbench-hotels-v2).

The server's Python has no openpyxl, and a sheet someone fills in (Excel, WPS, Numbers, all saving .xlsx) is only a zip
of XML: the workbook names the sheets, each sheet has its rows of cells, text is mostly in one shared list.

  read(data)  -> [(sheet name, [[cell text, ...], ...]), ...]   every cell as text ("" when empty; 30, 8.5 as "30", "8.5")
  write(sheets) -> bytes                                        sheets: [{"name", "rows", "widths"?, "header"?, "lists"?,
                                                                 "wrap"?}]; "lists" {column index: [choices]} is a
                                                                 drop-down on that column (rows 2..1000)

The reader refuses what is not an .xlsx (an old .xls, a renamed file) with XlsxError, and a zip that would unpack to
more than READ_MAX.
"""
from __future__ import annotations

import io
import re
import zipfile
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape

M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
PR = "{http://schemas.openxmlformats.org/package/2006/relationships}"
READ_MAX = 40 * 1024 * 1024
CELL = re.compile(r"^([A-Z]+)(\d+)$")


class XlsxError(ValueError):
    pass


def col_index(letters: str) -> int:
    n = 0
    for ch in letters:
        n = n * 26 + (ord(ch) - 64)
    return n - 1


def col_letters(i: int) -> str:
    s = ""
    i += 1
    while i:
        i, rem = divmod(i - 1, 26)
        s = chr(65 + rem) + s
    return s


def _text(el) -> str:
    """The text of a shared or inline string: its own <t>, or its runs' (rich text); the phonetic guides (rPh) left out."""
    if el is None:
        return ""
    parts = [el.findtext(M + "t") or ""]
    parts += [r.findtext(M + "t") or "" for r in el.findall(M + "r")]
    return "".join(parts)


def _num(v: str) -> str:
    try:
        f = float(v)
    except ValueError:
        return v
    if f.is_integer() and abs(f) < 1e15:
        return str(int(f))
    return format(f, ".10g")


def read(data: bytes) -> list:
    if not data or data[:4] != b"PK\x03\x04":
        raise XlsxError("不是 .xlsx 文件（旧的 .xls 请在 Excel / WPS 里另存为 .xlsx）。")
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
        if sum(i.file_size for i in z.infolist()) > READ_MAX or len(z.infolist()) > 2000:
            raise XlsxError("这个表太大了。")
        names = set(z.namelist())
        if "xl/workbook.xml" not in names:
            raise XlsxError("不是 .xlsx 文件（里面没有工作簿）。")
        shared = []
        if "xl/sharedStrings.xml" in names:
            for si in ET.fromstring(z.read("xl/sharedStrings.xml")).iter(M + "si"):
                shared.append(_text(si))
        targets = {}
        if "xl/_rels/workbook.xml.rels" in names:
            for rel in ET.fromstring(z.read("xl/_rels/workbook.xml.rels")).iter(PR + "Relationship"):
                t = rel.get("Target") or ""
                targets[rel.get("Id")] = t.lstrip("/") if t.startswith("/") else "xl/" + t
        out = []
        sheets = ET.fromstring(z.read("xl/workbook.xml")).find(M + "sheets")
        for n, sh in enumerate(sheets if sheets is not None else []):
            path = targets.get(sh.get(R + "id")) or "xl/worksheets/sheet%d.xml" % (n + 1)
            if path not in names:
                continue
            rows: list = []
            for row in ET.fromstring(z.read(path)).iter(M + "row"):
                at = int(row.get("r") or (len(rows) + 1)) - 1
                if at < 0 or at >= 20000:      # a row number far out (or made up) is not padded up to
                    continue
                cells: list = []
                nxt = 0
                for c in row.iter(M + "c"):
                    m = CELL.match(c.get("r") or "")
                    ci = col_index(m.group(1)) if m else nxt
                    nxt = ci + 1
                    t = c.get("t") or "n"
                    v = c.find(M + "v")
                    if t == "s":
                        try:
                            val = shared[int(v.text)] if v is not None and v.text else ""
                        except (ValueError, IndexError):
                            val = ""
                    elif t == "inlineStr":
                        val = _text(c.find(M + "is"))
                    elif t == "b":
                        val = "是" if v is not None and v.text == "1" else "否"
                    elif t == "e":
                        val = ""
                    else:
                        val = (v.text or "") if v is not None else ""
                        if t == "n" and val:
                            val = _num(val)
                    if ci >= 200:              # nor a column far out
                        continue
                    while len(cells) < ci:
                        cells.append("")
                    cells.append(val.strip() if isinstance(val, str) else str(val))
                while len(rows) < at:
                    rows.append([])
                rows.append(cells)
            out.append((sh.get("name") or "Sheet%d" % (n + 1), rows))
        return out
    except XlsxError:
        raise
    except (zipfile.BadZipFile, ET.ParseError, KeyError, ValueError) as exc:
        raise XlsxError("这个表读不出来（%s）：请用 Excel / WPS 重新另存为 .xlsx。" % type(exc).__name__) from None


# ---------- writing ----------

STYLES = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="3"><font><sz val="11"/><name val="等线"/></font><font><b/><sz val="11"/><name val="等线"/></font><font><sz val="11"/><color rgb="FF8A8A8A"/><name val="等线"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFF3F8"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>"""


def write(sheets: list) -> bytes:
    """Each sheet: {"name", "rows": [[str|int|float|None]], "widths": [chars], "header": True (first row bold, frozen),
    "lists": {col: [choices]}, "wrap": True (every cell wraps), "grey": [row indexes shown grey]}."""
    strings: list = []
    index: dict = {}

    def sid(s: str) -> int:
        if s not in index:
            index[s] = len(strings)
            strings.append(s)
        return index[s]

    files = {}
    for n, sh in enumerate(sheets):
        rows = sh.get("rows") or []
        header = sh.get("header", True)
        grey = set(sh.get("grey") or [])
        xml = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
               '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">']
        xml.append('<sheetViews><sheetView workbookViewId="0"%s>%s</sheetView></sheetViews>' % (
            ' tabSelected="1"' if n == 0 else "",
            '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' if header and rows else ""))
        if sh.get("widths"):
            xml.append("<cols>" + "".join('<col min="%d" max="%d" width="%s" customWidth="1"/>' % (i + 1, i + 1, w)
                                          for i, w in enumerate(sh["widths"])) + "</cols>")
        xml.append("<sheetData>")
        for ri, row in enumerate(rows):
            style = 1 if header and ri == 0 else 3 if ri in grey else 2 if sh.get("wrap") else 0
            cells = []
            for ci, v in enumerate(row):
                if v is None or v == "":
                    continue
                ref = col_letters(ci) + str(ri + 1)
                st = ' s="%d"' % style if style else ""
                if isinstance(v, bool):
                    v = "是" if v else "否"
                if isinstance(v, (int, float)):
                    cells.append('<c r="%s"%s><v>%s</v></c>' % (ref, st, _num(repr(v))))
                else:
                    cells.append('<c r="%s"%s t="s"><v>%d</v></c>' % (ref, st, sid(str(v))))
            xml.append('<row r="%d">%s</row>' % (ri + 1, "".join(cells)))
        xml.append("</sheetData>")
        lists = sh.get("lists") or {}
        if lists:
            xml.append('<dataValidations count="%d">' % len(lists))
            for ci, choices in sorted(lists.items()):
                f = ",".join(str(c).replace('"', "") for c in choices)[:250]
                col = col_letters(ci)
                xml.append('<dataValidation type="list" allowBlank="1" showErrorMessage="0" sqref="%s2:%s1000"><formula1>"%s"</formula1></dataValidation>'
                           % (col, col, escape(f)))
            xml.append("</dataValidations>")
        xml.append('<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>')
        files["xl/worksheets/sheet%d.xml" % (n + 1)] = "".join(xml)
    files["xl/sharedStrings.xml"] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                                     '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="%d" uniqueCount="%d">%s</sst>'
                                     % (len(strings), len(strings), "".join('<si><t xml:space="preserve">%s</t></si>' % escape(s) for s in strings)))
    files["xl/styles.xml"] = STYLES
    files["xl/workbook.xml"] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                                '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                                'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>%s</sheets></workbook>'
                                % "".join('<sheet name="%s" sheetId="%d" r:id="rId%d"/>' % (escape(str(sh["name"])[:31]), i + 1, i + 1)
                                          for i, sh in enumerate(sheets)))
    files["xl/_rels/workbook.xml.rels"] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                                           '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">%s'
                                           '<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
                                           '<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>'
                                           '</Relationships>'
                                           % ("".join('<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" '
                                                      'Target="worksheets/sheet%d.xml"/>' % (i + 1, i + 1) for i in range(len(sheets))),
                                              len(sheets) + 1, len(sheets) + 2))
    files["_rels/.rels"] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
                            '</Relationships>')
    files["[Content_Types].xml"] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                                    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                                    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                                    '<Default Extension="xml" ContentType="application/xml"/>'
                                    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                                    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
                                    '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
                                    + "".join('<Override PartName="/xl/worksheets/sheet%d.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                                              % (i + 1) for i in range(len(sheets)))
                                    + "</Types>")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name in ("[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/sharedStrings.xml"):
            z.writestr(name, files[name])
        for i in range(len(sheets)):
            z.writestr("xl/worksheets/sheet%d.xml" % (i + 1), files["xl/worksheets/sheet%d.xml" % (i + 1)])
    return buf.getvalue()
