#!/usr/bin/env python3
"""company-agents-generic-v1: server/company-root/AGENTS.md is the template setup-server.ps1 seeds into every company's
share root (every session reads it). It is no company's: no customer's name or trade in it (BIGDAY, 2026-12-02: a new
wedding planner's assistant described a polyurethane-screen factory, the first customer whose list this had been). Its
company section is a placeholder; the identity lines stay. Prints COMPANY_AGENTS_PROVE_OK=1."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
t = (ROOT / "server" / "company-root" / "AGENTS.md").read_text(encoding="utf-8")


def fail(why):
    print("COMPANY_AGENTS_PROVE_FAIL=" + why)
    sys.exit(1)


# Customers so far and their trades: none of it belongs in the template.
for w in ("壹通达", "一通达", "腾达", "聚氨酯", "筛板", "TDI", "MDI", "PTMEG", "莫卡", "BIG DAY", "BIGDAY", "婚礼", "婚禮"):
    if w in t:
        fail("customer-word " + w)
if "## 公司" not in t or "还没录入" not in t:
    fail("no-company-placeholder")
for s in ("你是「TDH 助手」", "不说你背后用的是哪个模型", "不要只回一句", "不提 DeepSeek"):
    if s not in t:
        fail("identity " + s)
setup = (ROOT / "scripts" / "setup-server.ps1").read_text(encoding="utf-8")
if "company-root\\AGENTS.md" not in setup or "if (-not (Test-Path -LiteralPath $rootAgents))" not in setup:
    fail("setup-no-longer-seeds-once")
print("COMPANY_AGENTS_PROVE_OK=1")
