#!/usr/bin/env python3
"""Makes the 1200x630 share image used by Open Graph and Twitter cards.

Output: v2/assets/og-share.png (relative to this repo). Run from anywhere:
    python3 -I scripts/seo/make-share-image.py
Only the BizGrow icon and plain text are drawn, so the image makes no claims beyond the site text.
"""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
ICON = os.path.join(ROOT, "v2", "assets", "icon-512.png")
OUT = os.path.join(ROOT, "v2", "assets", "og-share.png")

BOLD = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
REG = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"

W, H = 1200, 630
NAVY = (10, 25, 47)
WHITE = (255, 255, 255)
SOFT = (219, 230, 255)

img = Image.new("RGB", (W, H), NAVY)
draw = ImageDraw.Draw(img)

# Subtle band at the bottom for depth.
draw.rectangle([0, 520, W, H], fill=(14, 36, 66))

icon = Image.open(ICON).convert("RGBA").resize((220, 220), Image.LANCZOS)
img.paste(icon, (80, 150), icon)

title_font = ImageFont.truetype(BOLD, 112)
sub_font = ImageFont.truetype(REG, 44)
line_font = ImageFont.truetype(BOLD, 40)

draw.text((340, 150), "BizGrow", font=title_font, fill=WHITE)
draw.text((340, 290), "Billing, udhar khata and stock", font=sub_font, fill=SOFT)
draw.text((340, 346), "for small shops. Hindi and English.", font=sub_font, fill=SOFT)

draw.text((80, 548), "Free plan to start. No ads. Your data stays yours.", font=line_font, fill=WHITE)

img.save(OUT, "PNG", optimize=True)
print("wrote", OUT, img.size)
