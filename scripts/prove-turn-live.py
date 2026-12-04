#!/usr/bin/env python3
"""Live check of a site's TURN server as Tinode hands it out (company-turn-v1; BIGDAY, 2026-12-04: calls could not get
through from outside the office). Run on the company server, after tinode-setup.py --turn-refresh:

    python prove-turn-live.py --conf D:/dsh/tinode/tinode.conf

Reads the TURN entry of tinode.conf's webrtc block (urls, username, credential: what every chat page gets) and, for
each turn: url over UDP or TCP, asks that server for a relay the way a browser does (Allocate; the 401 with realm and
nonce; Allocate again with the long-term credential and MESSAGE-INTEGRITY), then gives it back (Refresh, lifetime 0).
A relay granted means the port is open from here, the credential is the one coturn's use-auth-secret takes, and coturn
hands out relay ports. The credential is never printed. Prints TURN_LIVE_OK=1, or TURN_LIVE_FAIL <url> <why>.
"""
from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import os
import re
import socket
import struct
import sys
import zlib

COOKIE = 0x2112A442


def attr(t: int, v: bytes) -> bytes:
    return struct.pack("!HH", t, len(v)) + v + b"\0" * ((4 - len(v) % 4) % 4)


def message(kind: int, tid: bytes, attrs: list, key: bytes | None = None) -> bytes:
    body = b"".join(attrs)
    if key is not None:
        head = struct.pack("!HHI", kind, len(body) + 24, COOKIE) + tid
        body += attr(0x0008, hmac.new(key, head + body, hashlib.sha1).digest())             # MESSAGE-INTEGRITY
    head = struct.pack("!HHI", kind, len(body) + 8, COOKIE) + tid
    crc = (zlib.crc32(head + body) ^ 0x5354554E) & 0xFFFFFFFF
    body += attr(0x8028, struct.pack("!I", crc))                                              # FINGERPRINT
    return struct.pack("!HHI", kind, len(body), COOKIE) + tid + body


def parse(d: bytes) -> tuple:
    kind, ln, _ = struct.unpack("!HHI", d[:8])
    out, i = {}, 20
    while i < 20 + ln and i + 4 <= len(d):
        t, al = struct.unpack("!HH", d[i:i + 4])
        out[t] = d[i + 4:i + 4 + al]
        i += 4 + al + ((4 - al % 4) % 4)
    return kind, out


def xaddr(v: bytes) -> str:
    port = struct.unpack("!H", v[2:4])[0] ^ (COOKIE >> 16)
    ip = bytes(b ^ k for b, k in zip(v[4:8], struct.pack("!I", COOKIE)))
    return "%s:%d" % (socket.inet_ntoa(ip), port)


class Conn:
    def __init__(self, host: str, port: int, tcp: bool):
        self.tcp = tcp
        self.s = socket.create_connection((host, port), timeout=5) if tcp else socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.s.settimeout(5)
        self.addr = (host, port)

    def ask(self, m: bytes) -> bytes:
        if self.tcp:
            self.s.sendall(m)
            d = b""
            while len(d) < 20 or len(d) < 20 + struct.unpack("!H", d[2:4])[0]:
                c = self.s.recv(4096)
                if not c:
                    raise OSError("closed")
                d += c
            return d
        for _ in range(3):
            self.s.sendto(m, self.addr)
            try:
                return self.s.recvfrom(4096)[0]
            except socket.timeout:
                continue
        raise socket.timeout("no answer")


def check(url: str, user: str, cred: str) -> str:
    m = re.match(r"^turns?:([^:?]+):(\d+)(?:\?transport=(udp|tcp))?$", url)
    if not m:
        raise ValueError("url")
    host, port, tr = m.group(1), int(m.group(2)), m.group(3) or "udp"
    c = Conn(host, port, tr == "tcp")
    want = attr(0x0019, bytes([17, 0, 0, 0]))                                                # REQUESTED-TRANSPORT UDP
    kind, a = parse(c.ask(message(0x0003, os.urandom(12), [want])))
    if kind != 0x0113 or 0x0014 not in a or 0x0015 not in a:
        raise ValueError("no-401 kind=%#x" % kind)
    realm, nonce = a[0x0014], a[0x0015]
    key = hashlib.md5(user.encode() + b":" + realm + b":" + cred.encode()).digest()
    who = [attr(0x0006, user.encode()), attr(0x0014, realm), attr(0x0015, nonce)]
    kind, a = parse(c.ask(message(0x0003, os.urandom(12), [want] + who, key)))
    if kind != 0x0103 or 0x0016 not in a:
        code = a.get(0x0009, b"\0\0\0\0")
        raise ValueError("refused kind=%#x code=%d" % (kind, (code[2] & 7) * 100 + code[3]))
    relay = xaddr(a[0x0016])
    try:
        c.ask(message(0x0004, os.urandom(12), [attr(0x000D, struct.pack("!I", 0))] + who, key))   # Refresh, lifetime 0
    except OSError:
        pass
    return relay


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--conf", required=True)
    o = ap.parse_args()
    text = open(o.conf, encoding="utf-8").read()
    block = text.partition('"webrtc": {')[2].split("\n\t}", 1)[0]
    m = re.search(r'"ice_servers":\s*(\[.*?\]),\s*\n', block, re.S)
    servers = json.loads(m.group(1)) if m else []
    turns = [s for s in servers if any(str(u).startswith("turn") for u in s.get("urls") or [])]
    if not turns:
        print("TURN_LIVE_FAIL - no-turn-in-conf")
        return 1
    bad = 0
    for s in turns:
        for u in s["urls"]:
            try:
                print("ok  %s relay %s" % (u, check(u, s.get("username") or "", s.get("credential") or "")))
            except (OSError, ValueError) as e:
                bad += 1
                print("TURN_LIVE_FAIL %s %s" % (u, e))
    stuns = [u for s in servers for u in s.get("urls") or [] if str(u).startswith("stun:")]
    print("stun in conf: %s" % ", ".join(stuns))
    if bad:
        return 1
    print("TURN_LIVE_OK=1")
    return 0


if __name__ == "__main__":
    sys.exit(main())
