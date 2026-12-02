"""company-phone-bind-v1: a QR code as SVG, in plain Python (no package to install on the server).

Byte mode only, error correction M by default, the smallest version that holds the text, the mask with the lowest
penalty (ISO/IEC 18004). The phone's 「扫码绑定」 reads what the download page and the desk show from here. The tables
and the steps follow Project Nayuki's QR Code generator (MIT); scripts/prove-phone-bind.py decodes what this makes.

    matrix(text, ecl="M") -> list of rows of bools (True = dark), no quiet zone
    svg(text, ecl="M", border=4) -> str
"""
from __future__ import annotations

ECL = {"L": 0, "M": 1, "Q": 2, "H": 3}
FORMAT_BITS = {"L": 1, "M": 0, "Q": 3, "H": 2}

# Index 0 is unused (versions run 1..40).
ECC_CODEWORDS_PER_BLOCK = (
    (-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30,
     30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30),
    (-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28,
     28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28),
    (-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30,
     30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30),
    (-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30,
     30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30),
)
NUM_ERROR_CORRECTION_BLOCKS = (
    (-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18,
     19, 19, 20, 21, 22, 24, 25),
    (-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31,
     33, 35, 37, 38, 40, 43, 45, 47, 49),
    (-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40,
     43, 45, 48, 51, 53, 56, 59, 62, 65, 68),
    (-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48,
     51, 54, 57, 60, 63, 66, 70, 74, 77, 81),
)

MASKS = (
    lambda x, y: (x + y) % 2,
    lambda x, y: y % 2,
    lambda x, y: x % 3,
    lambda x, y: (x + y) % 3,
    lambda x, y: (x // 3 + y // 2) % 2,
    lambda x, y: x * y % 2 + x * y % 3,
    lambda x, y: (x * y % 2 + x * y % 3) % 2,
    lambda x, y: ((x + y) % 2 + x * y % 3) % 2,
)


def _bit(x: int, i: int) -> bool:
    return (x >> i) & 1 != 0


def raw_data_modules(ver: int) -> int:
    n = (16 * ver + 128) * ver + 64
    if ver >= 2:
        align = ver // 7 + 2
        n -= (25 * align - 10) * align - 55
        if ver >= 7:
            n -= 36
    return n


def data_codewords(ver: int, ecl: int) -> int:
    return raw_data_modules(ver) // 8 - ECC_CODEWORDS_PER_BLOCK[ecl][ver] * NUM_ERROR_CORRECTION_BLOCKS[ecl][ver]


# ---- Reed-Solomon over GF(2^8), polynomial 0x11D ------------------------------------------------------------------

def _mul(x: int, y: int) -> int:
    z = 0
    for i in reversed(range(8)):
        z = (z << 1) ^ ((z >> 7) * 0x11D)
        z ^= ((y >> i) & 1) * x
    return z


def _divisor(degree: int) -> list:
    out = [0] * (degree - 1) + [1]
    root = 1
    for _ in range(degree):
        for j in range(degree):
            out[j] = _mul(out[j], root)
            if j + 1 < degree:
                out[j] ^= out[j + 1]
        root = _mul(root, 0x02)
    return out


def _remainder(data: list, divisor: list) -> list:
    out = [0] * len(divisor)
    for b in data:
        factor = b ^ out.pop(0)
        out.append(0)
        for i, coef in enumerate(divisor):
            out[i] ^= _mul(coef, factor)
    return out


def _with_ecc(data: list, ver: int, ecl: int) -> list:
    blocks_n = NUM_ERROR_CORRECTION_BLOCKS[ecl][ver]
    ecc_len = ECC_CODEWORDS_PER_BLOCK[ecl][ver]
    raw = raw_data_modules(ver) // 8
    short_n = blocks_n - raw % blocks_n
    short_len = raw // blocks_n
    div = _divisor(ecc_len)
    blocks = []
    k = 0
    for i in range(blocks_n):
        dat = data[k:k + short_len - ecc_len + (0 if i < short_n else 1)]
        k += len(dat)
        ecc = _remainder(dat, div)
        if i < short_n:
            dat = dat + [0]
        blocks.append(dat + ecc)
    out = []
    for i in range(len(blocks[0])):
        for j, blk in enumerate(blocks):
            if i != short_len - ecc_len or j >= short_n:
                out.append(blk[i])
    return out


# ---- the symbol ---------------------------------------------------------------------------------------------------

class _Symbol:
    def __init__(self, ver: int, ecl_name: str, codewords: list):
        self.ver = ver
        self.ecl_name = ecl_name
        self.size = ver * 4 + 17
        n = self.size
        self.mod = [[False] * n for _ in range(n)]
        self.fn = [[False] * n for _ in range(n)]
        self._function_patterns()
        self._codewords(codewords)
        best, best_score = 0, None
        for m in range(8):
            self._mask(m)
            self._format(m)
            s = self._penalty()
            if best_score is None or s < best_score:
                best, best_score = m, s
            self._mask(m)  # undo (XOR)
        self._mask(best)
        self._format(best)

    def _set(self, x: int, y: int, dark: bool) -> None:
        self.mod[y][x] = dark
        self.fn[y][x] = True

    def _function_patterns(self) -> None:
        n = self.size
        for i in range(n):
            self._set(6, i, i % 2 == 0)
            self._set(i, 6, i % 2 == 0)
        for (x, y) in ((3, 3), (n - 4, 3), (3, n - 4)):
            for dy in range(-4, 5):
                for dx in range(-4, 5):
                    xx, yy = x + dx, y + dy
                    if 0 <= xx < n and 0 <= yy < n:
                        self._set(xx, yy, max(abs(dx), abs(dy)) not in (2, 4))
        pos = self._align_positions()
        last = len(pos) - 1
        for i, a in enumerate(pos):
            for j, b in enumerate(pos):
                if (i, j) in ((0, 0), (0, last), (last, 0)):
                    continue
                for dy in range(-2, 3):
                    for dx in range(-2, 3):
                        self._set(a + dx, b + dy, max(abs(dx), abs(dy)) != 1)
        self._format(0)
        self._version()

    def _align_positions(self) -> list:
        if self.ver == 1:
            return []
        align = self.ver // 7 + 2
        step = (self.ver * 8 + align * 3 + 5) // (align * 4 - 4) * 2
        out = [self.size - 7 - i * step for i in range(align - 1)] + [6]
        return list(reversed(out))

    def _format(self, mask: int) -> None:
        data = FORMAT_BITS[self.ecl_name] << 3 | mask
        rem = data
        for _ in range(10):
            rem = (rem << 1) ^ ((rem >> 9) * 0x537)
        bits = (data << 10 | rem) ^ 0x5412
        n = self.size
        for i in range(0, 6):
            self._set(8, i, _bit(bits, i))
        self._set(8, 7, _bit(bits, 6))
        self._set(8, 8, _bit(bits, 7))
        self._set(7, 8, _bit(bits, 8))
        for i in range(9, 15):
            self._set(14 - i, 8, _bit(bits, i))
        for i in range(0, 8):
            self._set(n - 1 - i, 8, _bit(bits, i))
        for i in range(8, 15):
            self._set(8, n - 15 + i, _bit(bits, i))
        self._set(8, n - 8, True)

    def _version(self) -> None:
        if self.ver < 7:
            return
        rem = self.ver
        for _ in range(12):
            rem = (rem << 1) ^ ((rem >> 11) * 0x1F25)
        bits = self.ver << 12 | rem
        n = self.size
        for i in range(18):
            b = _bit(bits, i)
            a, c = n - 11 + i % 3, i // 3
            self._set(a, c, b)
            self._set(c, a, b)

    def _codewords(self, data: list) -> None:
        n = self.size
        i = 0
        for right in range(n - 1, 0, -2):
            if right <= 6:
                right -= 1
            for vert in range(n):
                for j in range(2):
                    x = right - j
                    upward = (right + 1) & 2 == 0
                    y = (n - 1 - vert) if upward else vert
                    if not self.fn[y][x] and i < len(data) * 8:
                        self.mod[y][x] = _bit(data[i >> 3], 7 - (i & 7))
                        i += 1

    def _mask(self, m: int) -> None:
        f = MASKS[m]
        for y in range(self.size):
            row, fn = self.mod[y], self.fn[y]
            for x in range(self.size):
                if not fn[x] and f(x, y) == 0:
                    row[x] = not row[x]

    # Penalty (N1 3, N2 3, N3 40, N4 10).
    def _add_history(self, run: int, hist: list) -> None:
        if hist[0] == 0:
            run += self.size
        hist.insert(0, run)
        hist.pop()

    def _count_patterns(self, hist: list) -> int:
        n = hist[1]
        core = n > 0 and hist[2] == hist[4] == hist[5] == n and hist[3] == n * 3
        return (1 if core and hist[0] >= n * 4 and hist[6] >= n else 0) + \
               (1 if core and hist[6] >= n * 4 and hist[0] >= n else 0)

    def _terminate(self, color: bool, run: int, hist: list) -> int:
        if color:
            self._add_history(run, hist)
            run = 0
        run += self.size
        self._add_history(run, hist)
        return self._count_patterns(hist)

    def _line_penalty(self, line: list) -> int:
        score = 0
        color, run, hist = False, 0, [0] * 7
        for v in line:
            if v == color:
                run += 1
                if run == 5:
                    score += 3
                elif run > 5:
                    score += 1
            else:
                self._add_history(run, hist)
                if not color:
                    score += self._count_patterns(hist) * 40
                color, run = v, 1
        return score + self._terminate(color, run, hist) * 40

    def _penalty(self) -> int:
        n, m = self.size, self.mod
        score = 0
        for y in range(n):
            score += self._line_penalty(m[y])
        for x in range(n):
            score += self._line_penalty([m[y][x] for y in range(n)])
        for y in range(n - 1):
            for x in range(n - 1):
                c = m[y][x]
                if c == m[y][x + 1] == m[y + 1][x] == m[y + 1][x + 1]:
                    score += 3
        dark = sum(1 for row in m for v in row if v)
        total = n * n
        k = (abs(dark * 20 - total * 10) + total - 1) // total - 1
        return score + k * 10


def matrix(text: str, ecl: str = "M", version: int = 0) -> list:
    """The modules (rows of bools, True dark) of `text` as UTF-8 bytes. `version` 0 = the smallest that holds it."""
    if ecl not in ECL:
        raise ValueError("ecl")
    e = ECL[ecl]
    data = text.encode("utf-8")
    vers = [version] if version else list(range(1, 41))
    for ver in vers:
        cap = data_codewords(ver, e) * 8
        need = 4 + (8 if ver <= 9 else 16) + len(data) * 8
        if need <= cap:
            break
    else:
        raise ValueError("too-long")
    bits: list = []

    def put(v: int, n: int) -> None:
        for i in reversed(range(n)):
            bits.append((v >> i) & 1)

    put(0b0100, 4)
    put(len(data), 8 if ver <= 9 else 16)
    for b in data:
        put(b, 8)
    put(0, min(4, cap - len(bits)))
    put(0, (8 - len(bits) % 8) % 8)
    pad = 0xEC
    while len(bits) < cap:
        put(pad, 8)
        pad ^= 0xEC ^ 0x11
    words = [int("".join(str(b) for b in bits[i:i + 8]), 2) for i in range(0, len(bits), 8)]
    return _Symbol(ver, ecl, _with_ecc(words, ver, e)).mod


def svg(text: str, ecl: str = "M", border: int = 4) -> str:
    m = matrix(text, ecl)
    n = len(m) + border * 2
    parts = []
    for y, row in enumerate(m):
        for x, dark in enumerate(row):
            if dark:
                parts.append("M%d,%dh1v1h-1z" % (x + border, y + border))
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" shape-rendering="crispEdges">'
            '<rect width="%d" height="%d" fill="#fff"/><path d="%s" fill="#000"/></svg>') % (n, n, n, n, "".join(parts))
