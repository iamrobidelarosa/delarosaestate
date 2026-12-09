#!/usr/bin/env python3
"""
Jewel Mae @ 18 -- print master builder.

Source : jewel-mae-asset/IMG_Jewel.jpg  (1200 x 1600, 3:4)
Output : jewel-mae-asset/edited/
         - jewel-mae-18_20x30_300dpi.jpg  6000 x 9000  (2:3, print master)
         - preview_jewel-mae-18.jpg       1200 x 1800  (screen preview)

Grade  : warmer skin, softer light, dreamy sepia without an orange cast,
         background softened, subject kept crisp.
Framing: 2:3 vertical, head in the top third.
Text   : "a decade & eight" / "Jewel Mae" lower right over clean ground.
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "IMG_Jewel.jpg"
OUT = ROOT / "edited"

FONT_SERIF = "C:/Windows/Fonts/BASKVILL.TTF"
FONT_SCRIPT = "C:/Windows/Fonts/ITCEDSCR.TTF"

CREAM = (251, 242, 224)
CHAMPAGNE = (238, 219, 188)
RULE = (214, 188, 150)
SCRIM = (44, 31, 21)


# ----------------------------------------------------------------------
# lamp removal
# ----------------------------------------------------------------------
# The garden floodlight in the upper-right corner, in crop coordinates:
# bright bracket arm -> dark reflector plate -> glowing panel, all clipped
# by the right edge. The vine trunk below it is left untouched.
LAMP_MASK = [
    (905, 196),
    (912, 158),
    (938, 138),
    (978, 121),
    (1012, 117),
    (1046, 131),
    (1067, 141),
    (1067, 234),
    (1028, 236),
    (998, 229),
    (948, 213),
    (913, 205),
]

FILL_SCALE = 4  # inpainting runs at 1/4 resolution, then gets scaled back up


def remove_lamp(img: Image.Image) -> Image.Image:
    """Patch the floodlight out. The fill is solved at quarter resolution with
    normalised convolution (known pixels grow inwards as it converges), which
    suits a background that is already soft bokeh."""
    w, h = img.size
    a = np.asarray(img, dtype=np.float32) / 255.0

    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).polygon(LAMP_MASK, fill=255)
    m = m.filter(ImageFilter.MaxFilter(9))
    mask = np.asarray(m, dtype=np.float32) / 255.0

    sw, sh = w // FILL_SCALE, h // FILL_SCALE
    a_s = np.asarray(img.resize((sw, sh), Image.BILINEAR), dtype=np.float32) / 255.0
    m_s = (
        np.asarray(m.resize((sw, sh), Image.BILINEAR), dtype=np.float32) / 255.0
    ) > 0.35

    known = (~m_s).astype(np.float32)
    filled_s = a_s.copy()
    for _ in range(160):
        den = (
            np.asarray(
                Image.fromarray((known * 255).astype(np.uint8), "L").filter(
                    ImageFilter.GaussianBlur(3)
                ),
                dtype=np.float32,
            )
            / 255.0
        )
        num = (
            np.asarray(
                Image.fromarray(
                    (filled_s * known[..., None] * 255).astype(np.uint8), "RGB"
                ).filter(ImageFilter.GaussianBlur(3)),
                dtype=np.float32,
            )
            / 255.0
        )
        update = m_s & (den > 0.05)
        if not update.any():
            break
        estimate = num / np.maximum(den, 1e-6)[..., None]
        filled_s[update] = estimate[update]
        known[update] = 1.0

    estimate_full = np.asarray(
        Image.fromarray(
            (np.clip(filled_s, 0, 1) * 255).astype(np.uint8), "RGB"
        ).resize((w, h), Image.BICUBIC),
        dtype=np.float32,
    ) / 255.0

    # --- leaf quilting -------------------------------------------------
    # The smooth fill alone reads airbrushed, so quilt real blurred leaf
    # texture from the foliage immediately left of the patch, then match it
    # to the base's local colour so the light stays continuous.
    rng = np.random.default_rng(20261213)
    ys, xs = np.nonzero(mask)
    by0, by1 = ys.min(), ys.max() + 1
    bx0, bx1 = xs.min(), xs.max() + 1

    donors = []
    for odd in ((40, 104, 640, 760), (104, 168, 700, 830), (150, 214, 620, 750)):
        dy0, dy1, dx0, dx1 = odd
        if dy1 <= h and dx1 <= w:
            donors.append(a[dy0:dy1, dx0:dx1])
    donor = np.concatenate(donors, axis=1)

    patch = 26
    step = 13
    acc = np.zeros((by1 - by0, bx1 - bx0, 3), dtype=np.float32)
    wacc = np.zeros((by1 - by0, bx1 - bx0, 1), dtype=np.float32)
    dh, dw = donor.shape[:2]

    for oy in range(0, by1 - by0, step):
        for ox in range(0, bx1 - bx0, step):
            sh_, sw_ = min(patch, by1 - by0 - oy), min(patch, bx1 - bx0 - ox)
            py = int(rng.integers(0, dh - sh_))
            px = int(rng.integers(0, dw - sw_))
            piece = donor[py : py + sh_, px : px + sw_]
            if rng.random() < 0.5:
                piece = piece[:, ::-1]
            if rng.random() < 0.3:
                piece = piece[::-1]
            gy = np.hanning(sh_ + 2)[1:-1][:, None]
            gx = np.hanning(sw_ + 2)[1:-1][None, :]
            wgt = (gy * gx)[..., None]
            acc[oy : oy + sh_, ox : ox + sw_] += piece * wgt
            wacc[oy : oy + sh_, ox : ox + sw_] += wgt

    synth = acc / np.maximum(wacc, 1e-6)
    base_region = estimate_full[by0:by1, bx0:bx1]
    for c in range(3):
        m_s, s_s = synth[..., c].mean(), synth[..., c].std() + 1e-6
        m_b, s_b = base_region[..., c].mean(), base_region[..., c].std() + 1e-6
        # keep the donor's real leaf contrast; only trim it if it would shout
        scale = float(np.clip(s_b / s_s, 0.80, 1.15))
        synth[..., c] = (synth[..., c] - m_s) * scale + m_b

    inner = np.asarray(
        m.filter(ImageFilter.GaussianBlur(3)), dtype=np.float32
    ) / 255.0
    inner = np.clip((inner - 0.55) / 0.45, 0, 1)[by0:by1, bx0:bx1][..., None]
    region = estimate_full[by0:by1, bx0:bx1]
    out_region = region * (1 - inner * 0.92) + np.clip(synth, 0, 1) * (inner * 0.92)
    out = estimate_full.copy()
    out[by0:by1, bx0:bx1] = out_region

    soft = np.asarray(m.filter(ImageFilter.GaussianBlur(7)), dtype=np.float32) / 255.0
    blended = a * (1.0 - soft[..., None]) + out * soft[..., None]
    return Image.fromarray((np.clip(blended, 0, 1) * 255).astype(np.uint8), "RGB")


# ----------------------------------------------------------------------
# grade
# ----------------------------------------------------------------------
def luma(a: np.ndarray) -> np.ndarray:
    return a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722


def grade(img: Image.Image) -> Image.Image:
    a = np.asarray(img.convert("RGB"), dtype=np.float32) / 255.0
    h, w = a.shape[:2]

    # 1. soften the light: compress highlights, open the shadows
    a = 0.5 + (a - 0.5) * 0.93
    a = a + 0.020 * (1.0 - a) ** 2

    # 2. warm vintage tone: gentle per-channel gamma, whites stay white
    a[..., 0] = np.clip(a[..., 0], 0, 1) ** 0.965
    a[..., 1] = np.clip(a[..., 1], 0, 1) ** 1.000
    a[..., 2] = np.clip(a[..., 2], 0, 1) ** 1.105

    # 3. matte film blacks (dreamy, not crushed)
    a = a * 0.962 + 0.030

    # 4. tame the orange: desaturate the warm band, keep skin believable
    mx = a.max(axis=2)
    mn = a.min(axis=2)
    sat = np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0.0)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    hue = np.zeros_like(mx)
    d = np.maximum(mx - mn, 1e-6)
    hue = np.where(mx == r, ((g - b) / d) % 6.0, hue)
    hue = np.where(mx == g, (b - r) / d + 2.0, hue)
    hue = np.where(mx == b, (r - g) / d + 4.0, hue)
    hue_deg = hue * 60.0

    warm_band = np.clip(1.0 - np.abs(hue_deg - 28.0) / 34.0, 0.0, 1.0)
    cream_band = np.clip(1.0 - np.abs(hue_deg - 52.0) / 30.0, 0.0, 1.0)
    green_band = np.clip(1.0 - np.abs(hue_deg - 115.0) / 48.0, 0.0, 1.0)

    keep = 0.94 - 0.12 * warm_band - 0.08 * cream_band - 0.26 * green_band
    keep = np.clip(keep, 0.55, 1.0)
    keep = keep * np.clip(sat * 2.2, 0.0, 1.0)  # only touch saturated pixels
    keep = 1.0 - (1.0 - keep) * np.interp(luma(a), [0.15, 0.55, 0.95], [0.35, 1.0, 0.25])
    keep = np.clip(keep, 0.0, 1.0)

    lum = luma(a)[..., None]
    a = lum + (a - lum) * keep[..., None]

    # 4b. sepia shadows: warm brown in the low end, whites left clean
    depth = np.clip(1.0 - lum, 0.0, 1.0) ** 2
    a[..., 0] = a[..., 0] + 0.034 * depth[..., 0]
    a[..., 1] = a[..., 1] + 0.012 * depth[..., 0]
    a[..., 2] = a[..., 2] - 0.014 * depth[..., 0]

    # 5. dreamy bloom, subject kept crisp
    base = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), "RGB")

    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).ellipse(
        (int(w * 0.20), int(h * 0.22), int(w * 0.72), int(h * 0.98)), fill=255
    )
    mask = mask.filter(ImageFilter.GaussianBlur(w * 0.075))
    subject = np.asarray(mask, dtype=np.float32) / 255.0

    aura = np.asarray(base.filter(ImageFilter.GaussianBlur(w * 0.006)), dtype=np.float32) / 255.0
    haze = np.asarray(base.filter(ImageFilter.GaussianBlur(w * 0.030)), dtype=np.float32) / 255.0

    b0 = np.asarray(base, dtype=np.float32) / 255.0
    amount = 0.14 + 0.34 * (1.0 - subject)
    a = b0 * (1.0 - amount[..., None]) + aura * amount[..., None]
    a = a * 0.94 + haze * 0.06

    # 6. gentle glow in the highlights (dreamy, no blowout)
    hl = np.clip((luma(a) - 0.70) / 0.30, 0.0, 1.0)[..., None] ** 1.8
    a = a + 0.035 * hl * (1.0 - a)

    # 6b. a whisper of warmth back into the midtones
    mid = np.clip(1.0 - np.abs(luma(a) - 0.55) / 0.28, 0.0, 1.0)[..., None]
    a[..., 0] = a[..., 0] + 0.014 * mid[..., 0]
    a[..., 1] = a[..., 1] + 0.006 * mid[..., 0]

    # 7. soft vignette
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx, cy = w * 0.46, h * 0.42
    rad = np.sqrt(((xx - cx) / w) ** 2 + ((yy - cy) / h) ** 2)
    vig = np.clip((rad - 0.46) / 0.55, 0.0, 1.0)[..., None]
    a = a * (1.0 - 0.10 * vig)

    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), "RGB")


# ----------------------------------------------------------------------
# text
# ----------------------------------------------------------------------
def tracked(draw, xy, text, font, tracking, fill):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=font, fill=fill)
        x += font.getlength(ch) + tracking
    return x - tracking


def tracked_width(text, font, tracking):
    return sum(font.getlength(c) for c in text) + tracking * (len(text) - 1)


def add_type(img: Image.Image) -> Image.Image:
    w, h = img.size
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)

    # bottom scrim so cream type always holds
    grad = np.zeros((h, w, 4), dtype=np.uint8)
    y0 = int(h * 0.70)
    ramp = np.clip((np.arange(h) - y0) / (h - y0), 0.0, 1.0) ** 1.45
    grad[..., 0], grad[..., 1], grad[..., 2] = SCRIM
    grad[..., 3] = (ramp * 150).astype(np.uint8)[:, None]
    layer.alpha_composite(Image.fromarray(grad, "RGBA"))

    name_px = int(w * 0.198)
    name_font = ImageFont.truetype(FONT_SCRIPT, name_px)
    eyebrow_font = ImageFont.truetype(FONT_SERIF, int(name_px * 0.180))
    date_font = ImageFont.truetype(FONT_SERIF, int(name_px * 0.147))

    eyebrow = "A DECADE & EIGHT"
    tracking = eyebrow_font.size * 0.28
    eyebrow_w = tracked_width(eyebrow, eyebrow_font, tracking)

    name = "Jewel Mae"
    name_w = name_font.getlength(name)

    date = "12/13/2026"
    date_tracking = date_font.size * 0.22
    date_w = tracked_width(date, date_font, date_tracking)

    block_w = max(eyebrow_w, name_w, date_w)
    cx = int(w * 0.600)

    # lay the block out from the bottom up: date, name, eyebrow, rule
    name_h = name_font.getbbox(name)[3] - name_font.getbbox(name)[1]
    date_h = date_font.getbbox(date)[3] - date_font.getbbox(date)[1]
    date_y = int(h * 0.9665) - date_h
    name_y = date_y - int(name_px * 0.190) - name_h
    eyebrow_y = name_y - int(name_px * 0.335)

    # soft bed behind the type block so the eyebrow never fights the stone
    bed = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    bd = ImageDraw.Draw(bed)
    bed_cx, bed_cy = cx, int((eyebrow_y + date_y + date_h) / 2)
    bed_rx, bed_ry = int(block_w * 0.76), int((date_y + date_h - eyebrow_y) * 0.72)
    bd.ellipse(
        (bed_cx - bed_rx, bed_cy - bed_ry, bed_cx + bed_rx, bed_cy + bed_ry),
        fill=(30, 20, 13, 62),
    )
    bed = bed.filter(ImageFilter.GaussianBlur(w * 0.040))
    layer.alpha_composite(bed)

    shadow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    tracked(sd, (cx - eyebrow_w / 2, eyebrow_y), eyebrow, eyebrow_font, tracking, (26, 17, 11, 180))
    sd.text((cx - name_w / 2, name_y), name, font=name_font, fill=(26, 17, 11, 180))
    tracked(sd, (cx - date_w / 2, date_y), date, date_font, date_tracking, (26, 17, 11, 165))
    shadow = shadow.filter(ImageFilter.GaussianBlur(w * 0.007))
    layer.alpha_composite(shadow, (0, int(w * 0.0022)))

    rule_y = eyebrow_y - int(name_px * 0.150)
    rule_w = int(block_w * 0.40)
    d.line([(cx - rule_w / 2, rule_y), (cx + rule_w / 2, rule_y)], fill=RULE + (215,), width=max(2, int(w * 0.0007)))
    tracked(d, (cx - eyebrow_w / 2, eyebrow_y), eyebrow, eyebrow_font, tracking, CHAMPAGNE + (245,))
    d.text((cx - name_w / 2, name_y), name, font=name_font, fill=CREAM + (255,))
    tracked(d, (cx - date_w / 2, date_y), date, date_font, date_tracking, CHAMPAGNE + (232,))

    print(
        f"type     eybrow {eyebrow_y / h:.3f}  name {name_y / h:.3f}-{(name_y + name_h) / h:.3f}"
        f"  date {(date_y + date_h) / h:.3f}  block {block_w / w:.2f}W"
        f"  left {(cx - block_w / 2) / w:.3f}W right {(cx + block_w / 2) / w:.3f}W"
    )

    out = img.convert("RGBA")
    out.alpha_composite(layer)
    return out.convert("RGB")


# ----------------------------------------------------------------------
def main() -> None:
    OUT.mkdir(exist_ok=True)
    src = Image.open(SRC).convert("RGB")

    # 2:3 crop, subject slightly left of centre, head naturally in top third
    w, h = src.size
    crop_w = int(round(h * 2 / 3))
    x0 = 0 if crop_w >= w else (w - crop_w) // 2
    x0 = min(x0, 33)  # hug the left edge: keeps the path, trims flowers right
    frame = src.crop((x0, 0, x0 + crop_w, h))
    print(f"crop     {frame.size}")

    graded = grade(remove_lamp(frame))
    graded.save(OUT / "stage1_grade.jpg", quality=95)

    print_master = graded.resize((6000, 9000), Image.LANCZOS)
    print_master = print_master.filter(
        ImageFilter.UnsharpMask(radius=2.6, percent=48, threshold=3)
    )
    print_master = add_type(print_master)
    print_master.save(
        OUT / "jewel-mae-18_20x30_300dpi.jpg",
        quality=95,
        subsampling=0,
        dpi=(300, 300),
        optimize=True,
    )
    print(f"master   {print_master.size} 300dpi -> 20 x 30 in")

    preview = print_master.resize((1200, 1800), Image.LANCZOS)
    preview.save(OUT / "preview_jewel-mae-18.jpg", quality=92)
    print(f"preview  {preview.size}")


if __name__ == "__main__":
    main()
