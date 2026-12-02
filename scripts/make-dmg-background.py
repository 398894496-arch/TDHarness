#!/usr/bin/env python3
"""company-mac-dmg-layout-v1: TDHarness.dmg 窗口的背景图（desk/mac-app/dmg/background.tiff）。

窗口 660×420（点），TDHarness 在左（170, 190），Applications 在右（490, 190），中间一支箭头写「拖到这里安装」，
下面两行小字：也可以直接双击（外壳会自己装进「应用程序」，company-mac-self-install-v1），第一次打开要点「仍要打开」。
图标位置和窗口大小在 desk/mac-app/dmg/DS_Store 里（scripts/make-dmg-layout.sh 生成），两边要对得上。

  python3 scripts/make-dmg-background.py        要 Pillow 和 macOS 自带的冬青黑体、华文黑体；写出 background.tiff
"""
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "desk" / "mac-app" / "dmg" / "background.tiff"
FONT = "/System/Library/Fonts/Hiragino Sans GB.ttc"
BOLD = "/System/Library/Fonts/STHeiti Medium.ttc"
W, H = 660, 420
APP, APPS, ICON_Y = 170, 490, 190


def draw(scale: int) -> Image.Image:
    s = scale
    im = Image.new("RGB", (W * s, H * s), (246, 246, 244))
    d = ImageDraw.Draw(im)
    bold = lambda n: ImageFont.truetype(BOLD, n * s)
    light = lambda n: ImageFont.truetype(FONT, n * s, index=0)

    def text(x, y, words, font, fill):
        w = d.textlength(words, font=font)
        d.text((x * s - w / 2, y * s), words, font=font, fill=fill)

    text(W / 2, 34, "安装 TDHarness", bold(22), (29, 29, 31))
    # The arrow from the app to Applications, its words above it.
    x0, x1, y = APP + 78, APPS - 82, ICON_Y
    d.line([(x0 * s, y * s), ((x1 - 14) * s, y * s)], fill=(120, 120, 128), width=6 * s)
    d.polygon([((x1 - 20) * s, (y - 13) * s), (x1 * s, y * s), ((x1 - 20) * s, (y + 13) * s)], fill=(120, 120, 128))
    text((x0 + x1) / 2, y - 46, "拖到这里安装", bold(20), (29, 29, 31))
    text(W / 2, 318, "也可以直接双击 TDHarness，它会自己装进「应用程序」并打开。", light(13), (90, 90, 96))
    text(W / 2, 342, "第一次打开若提示「无法验证开发者」：系统设置 → 隐私与安全性 → 仍要打开。", light(13), (90, 90, 96))
    return im


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as t:
        one, two = Path(t) / "bg.png", Path(t) / "bg@2x.png"
        draw(1).save(one, dpi=(72, 72))
        draw(2).save(two, dpi=(144, 144))
        # One TIFF with both sizes: Finder takes the sharp one on a Retina screen.
        subprocess.run(["tiffutil", "-cathidpicheck", str(one), str(two), "-out", str(OUT)], check=True, capture_output=True)
    print("DMG_BACKGROUND=" + str(OUT))


if __name__ == "__main__":
    main()
