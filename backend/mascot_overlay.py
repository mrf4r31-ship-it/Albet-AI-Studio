"""
Albet AI Studio v1.3 — Procedural 2D Chibi Comic Mascot Renderer (Python/Pillow Port).
Menghasilkan sprite PNG transparan (2x supersampled anti-aliased) identik dengan
`drawChibiComicMascot` di frontend Vercel (`src/features/office/puppet-engine.ts`):
- Kaos biru royal (#2563EB) bertuliskan nama channel ("ALBET STUDIO")
- Ransel teal (#0F766E) + tali pundak (#14B8A6)
- Celana pendek khaki (#D6C5A7) & sneakers merah-putih (#DC2626)
- Kepala chibi bulat putih ber-outline tinta tebal (#0F172A), rambut berjambul (#111827)
- 5 pose emosi (curious, empathetic/shocked, authoritative, enthusiastic, conversational)
- Animasi lip-sync (mulut buka-tutup) + kedipan mata natural + pantulan bicara!
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any


def _hex_rgba(hex_str: str, alpha: int = 255) -> tuple[int, int, int, int]:
    cleaned = (hex_str or "").strip().lstrip("#")
    if len(cleaned) == 6:
        try:
            return (int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16), alpha)
        except ValueError:
            pass
    return (37, 99, 235, alpha)


def _find_bold_font() -> str | None:
    for fp in (
        "C:/Windows/Fonts/arialbd.ttf",
        "C:/Windows/Fonts/segoeuib.ttf",
        "C:/Windows/Fonts/impact.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ):
        if Path(fp).exists():
            return fp
    return None


def _draw_thick_quad_curve(
    draw: Any,
    p0: tuple[float, float],
    p1: tuple[float, float],
    p2: tuple[float, float],
    color: tuple[int, int, int, int],
    width: int,
    steps: int = 16,
) -> None:
    pts: list[tuple[float, float]] = []
    for i in range(steps + 1):
        t = i / steps
        mt = 1.0 - t
        x = mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0]
        y = mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1]
        pts.append((x, y))
    r = max(1.0, width / 2.0)
    for i in range(len(pts) - 1):
        draw.line([pts[i], pts[i + 1]], fill=color, width=width)
        draw.ellipse([pts[i][0] - r, pts[i][1] - r, pts[i][0] + r, pts[i][1] + r], fill=color)
    draw.ellipse([pts[-1][0] - r, pts[-1][1] - r, pts[-1][0] + r, pts[-1][1] + r], fill=color)


def render_chibi_mascot_frame(
    size_w: int = 340,
    size_h: int = 440,
    emotion: str = "conversational",
    mouth_level: float = 0.0,
    blink: bool = False,
    facing_dir: int = -1,
    bounce_px: float = 0.0,
    channel_name: str = "ALBET STUDIO",
    shirt_color: str = "#2563EB",
    hair_color: str = "#111827",
    accessory: str = "backpack",
) -> Any:
    """Merender 1 frame PIL.Image RGBA transparan 2x supersampled untuk maskot Chibi Comic."""
    from PIL import Image, ImageDraw, ImageFont  # type: ignore

    ss = 2  # 2x supersampling untuk garis vektor super halus
    W, H = size_w * ss, size_h * ss
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    unit = (H * 0.80) / 172.0
    cx = W * 0.50
    base_y = H * 0.90 + bounce_px * ss

    ink = (15, 23, 42, 255)
    white = (255, 255, 255, 255)
    shirt_rgba = _hex_rgba(shirt_color)
    hair_rgba = _hex_rgba(hair_color)
    ink_w = max(4, int(round(3.6 * unit)))

    def pt(ux: float, uy: float) -> tuple[float, float]:
        return (cx + ux * unit, base_y + uy * unit)

    # Bayangan pijakan oval
    sh_l, sh_t = pt(-38, -7)
    sh_r, sh_b = pt(38, 11)
    draw.ellipse([sh_l, sh_t, sh_r, sh_b], fill=(2, 6, 23, 95))

    # 1. Ransel belakang
    if accessory == "backpack":
        bx0 = -facing_dir * 22 - 13
        bx1 = bx0 + 26
        p_tl = pt(min(bx0, bx1), -84)
        p_br = pt(max(bx0, bx1), -46)
        draw.rounded_rectangle([p_tl[0], p_tl[1], p_br[0], p_br[1]], radius=int(8 * unit), fill=(15, 118, 110, 255), outline=ink, width=ink_w)

    # 2. Kaki & Sepatu Sneakers merah-putih
    draw.line([pt(-11, -28), pt(-13, -6)], fill=ink, width=int(ink_w * 1.35))
    draw.line([pt(11, -28), pt(13, -6)], fill=ink, width=int(ink_w * 1.35))
    for lx, sdir in ((-13, -1), (13, 1)):
        sx0 = lx - (15 if sdir < 0 else 8)
        sx1 = sx0 + 23
        tl = pt(sx0, -10)
        br = pt(sx1, 1)
        draw.rounded_rectangle([tl[0], tl[1], br[0], br[1]], radius=int(5 * unit), fill=(220, 38, 38, 255), outline=ink, width=max(3, int(ink_w * 0.9)))
        sol0 = pt(lx - (13 if sdir < 0 else 6), -1)
        sol1 = pt(lx + (6 if sdir < 0 else 13), -1)
        draw.line([sol0, sol1], fill=(248, 250, 252, 255), width=max(3, int(2.6 * unit)))

    # 3. Celana pendek khaki
    c_tl, c_br = pt(-22, -46), pt(22, -25)
    draw.rounded_rectangle([c_tl[0], c_tl[1], c_br[0], c_br[1]], radius=int(5 * unit), fill=(214, 197, 167, 255), outline=ink, width=ink_w)
    draw.line([pt(0, -34), pt(0, -25)], fill=ink, width=ink_w)

    # 4. Lengan ekspresif
    is_auth = emotion == "authoritative"
    is_shocked = emotion == "empathetic"
    is_curious = emotion == "curious"
    is_enth = emotion == "enthusiastic"
    wave = math.sin(mouth_level * math.pi) * 6.0

    def draw_arm(sx: float, sy: float, ex: float, ey: float, hx: float, hy: float) -> None:
        _draw_thick_quad_curve(draw, pt(sx, sy), pt(ex, ey), pt(hx, hy), ink, int(ink_w * 1.55))
        _draw_thick_quad_curve(draw, pt(sx, sy), pt(ex, ey), pt(hx, hy), white, max(3, int(ink_w * 0.65)))
        hc = pt(hx, hy)
        hr = 7.5 * unit
        draw.ellipse([hc[0] - hr, hc[1] - hr, hc[0] + hr, hc[1] + hr], fill=white, outline=ink, width=max(3, int(ink_w * 0.9)))

    if is_shocked:
        draw_arm(-20, -74, -42, -96, -34, -118)
        draw_arm(20, -74, 42, -96, 34, -118)
    elif is_auth:
        draw_arm(facing_dir * 20, -74, facing_dir * 44, -84 - wave * 0.5, facing_dir * 58, -90 - wave)
        draw_arm(-facing_dir * 20, -74, -facing_dir * 34, -60, -facing_dir * 24, -48)
    elif is_curious:
        draw_arm(facing_dir * 20, -74, facing_dir * 32, -82, facing_dir * 12, -90)
        draw_arm(-facing_dir * 20, -74, -facing_dir * 30, -56, -facing_dir * 26, -42)
    elif is_enth:
        draw_arm(facing_dir * 20, -74, facing_dir * 42, -98, facing_dir * 46, -118 - wave)
        draw_arm(-facing_dir * 20, -74, -facing_dir * 34, -58, -facing_dir * 28, -44)
    else:
        draw_arm(facing_dir * 20, -74, facing_dir * 34, -58, facing_dir * 32, -46 - wave * 0.6)
        draw_arm(-facing_dir * 20, -74, -facing_dir * 32, -58, -facing_dir * 28, -44)

    # 5. Kaos biru royal + tali ransel + cetakan nama channel
    k_tl, k_br = pt(-24, -86), pt(24, -42)
    draw.rounded_rectangle([k_tl[0], k_tl[1], k_br[0], k_br[1]], radius=int(10 * unit), fill=shirt_rgba, outline=ink, width=ink_w)
    if accessory == "backpack":
        strap_w = max(4, int(4.5 * unit))
        draw.line([pt(-14, -84), pt(-15, -46)], fill=(20, 184, 166, 255), width=strap_w)
        draw.line([pt(14, -84), pt(15, -46)], fill=(20, 184, 166, 255), width=strap_w)

    font_path = _find_bold_font()
    f_shirt = ImageFont.truetype(font_path, max(12, int(9.5 * unit))) if font_path else ImageFont.load_default()
    words = [w for w in (channel_name or "ALBET STUDIO").upper().split() if w]
    l1 = (words[0] if words else "ALBET")[:8]
    l2 = (" ".join(words[1:]))[:9] if len(words) > 1 else ""
    for line_txt, uy in ((l1, -70 if l2 else -64), (l2, -59)):
        if not line_txt:
            continue
        tb = draw.textbbox((0, 0), line_txt, font=f_shirt)
        tw, th = tb[2] - tb[0], tb[3] - tb[1]
        pc = pt(0, uy)
        draw.text((pc[0] - tw / 2 - tb[0], pc[1] - th / 2 - tb[1]), line_txt, font=f_shirt, fill=white)

    # 6. Kepala Chibi Komik 2D
    hy = -118.0
    hrx, hry = 33.0, 31.0

    # Telinga
    for side in (-1, 1):
        ec = pt(side * (hrx - 2), hy + 2)
        er = 7.0 * unit
        draw.ellipse([ec[0] - er, ec[1] - er, ec[0] + er, ec[1] + er], fill=white, outline=ink, width=max(3, int(ink_w * 0.9)))

    # Wajah bulat putih
    f_tl, f_br = pt(-hrx, hy - hry), pt(hrx, hy + hry)
    draw.ellipse([f_tl[0], f_tl[1], f_br[0], f_br[1]], fill=white, outline=ink, width=ink_w)

    # Rambut chibi berjambul (poligon lengkung mulus)
    hair_pts: list[tuple[float, float]] = []
    for i in range(24):
        ang = math.pi + (math.pi * i) / 23.0  # pi -> 2*pi (bagian atas kepala)
        hx = math.cos(ang) * (hrx * 1.03)
        hpy = hy + math.sin(ang) * (hry * 1.08)
        hair_pts.append(pt(hx, hpy))
    # Jambul zig-zag khas komik chibi
    for jx, jy in (
        (hrx * 0.96, hy - hry * 0.12),
        (hrx * 0.72, hy - hry * 0.36),
        (hrx * 0.44, hy - hry * 0.18),
        (hrx * 0.12, hy - hry * 0.44),
        (-hrx * 0.18, hy - hry * 0.22),
        (-hrx * 0.56, hy - hry * 0.42),
        (-hrx * 0.96, hy - hry * 0.12),
    ):
        hair_pts.append(pt(jx, jy))
    draw.polygon(hair_pts, fill=hair_rgba, outline=ink)
    draw.line(hair_pts + [hair_pts[0]], fill=ink, width=max(3, int(ink_w * 0.85)), joint="curve")

    # Mata & Alis
    eye_y = hy - 1.0
    eye_off = 12.5
    eye_rx, eye_ry = 7.2, 8.6
    for side in (-1, 1):
        ex = side * eye_off
        if blink:
            draw.line([pt(ex - eye_rx, eye_y), pt(ex + eye_rx, eye_y)], fill=ink, width=max(3, int(ink_w * 0.95)))
        else:
            e_tl, e_br = pt(ex - eye_rx, eye_y - eye_ry), pt(ex + eye_rx, eye_y + eye_ry)
            draw.ellipse([e_tl[0], e_tl[1], e_br[0], e_br[1]], fill=white, outline=ink, width=max(3, int(2.4 * unit)))
            pr = (2.4 if is_shocked else 3.8) * unit
            pc = pt(ex + facing_dir * 1.8, eye_y + 0.5)
            draw.ellipse([pc[0] - pr, pc[1] - pr, pc[0] + pr, pc[1] + pr], fill=ink)
            cl = pt(ex + facing_dir * 0.8, eye_y - 1.2)
            cr = max(2.0, 1.4 * unit)
            draw.ellipse([cl[0] - cr, cl[1] - cr, cl[0] + cr, cl[1] + cr], fill=white)

        brow_w = max(3, int(3.0 * unit))
        if is_auth:
            draw.line([pt(ex - side * 8, eye_y - 11), pt(ex + side * 6, eye_y - 14.5)], fill=ink, width=brow_w)
        elif is_shocked:
            _draw_thick_quad_curve(draw, pt(ex - 7, eye_y - 14), pt(ex, eye_y - 18), pt(ex + 7, eye_y - 14), ink, brow_w, steps=8)
        elif is_curious and side == 1:
            draw.line([pt(ex - 7, eye_y - 15), pt(ex + 7, eye_y - 13)], fill=ink, width=brow_w)
        else:
            draw.line([pt(ex - 7, eye_y - 12), pt(ex + 7, eye_y - 12)], fill=ink, width=brow_w)

    # Keringat komik saat kaget
    if is_shocked:
        d_tl, d_br = pt(hrx * 0.65, hy - hry * 0.25), pt(hrx * 0.90, hy + 5)
        draw.ellipse([d_tl[0], d_tl[1], d_br[0], d_br[1]], fill=(56, 189, 248, 255), outline=ink, width=max(2, int(1.8 * unit)))

    # Mulut Lip-Sync
    my = hy + 15.0
    lv = max(0.0, min(1.0, mouth_level))
    if lv < 0.08:
        mw = max(3, int(2.8 * unit))
        if is_auth or is_shocked:
            _draw_thick_quad_curve(draw, pt(-9, my + 2), pt(0, my - 4), pt(9, my + 2), ink, mw, steps=10)
        elif is_enth:
            _draw_thick_quad_curve(draw, pt(-10, my - 2), pt(0, my + 8), pt(10, my - 2), ink, mw, steps=10)
        else:
            _draw_thick_quad_curve(draw, pt(-8, my), pt(0, my + 3.5), pt(8, my), ink, mw, steps=10)
    else:
        ow = min(13.0, 6.0 + lv * 8.0)
        oh = min(11.0, 3.0 + lv * 9.0)
        m_tl, m_br = pt(-ow, my - oh * 0.85), pt(ow, my + oh * 1.05)
        draw.ellipse([m_tl[0], m_tl[1], m_br[0], m_br[1]], fill=(127, 29, 29, 255), outline=ink, width=max(3, int(2.4 * unit)))
        if oh > 4.0:
            t_tl, t_br = pt(-ow * 0.56, my + oh * 0.15), pt(ow * 0.56, my + oh * 0.90)
            draw.ellipse([t_tl[0], t_tl[1], t_br[0], t_br[1]], fill=(244, 63, 94, 255))

    return img.resize((size_w, size_h), Image.Resampling.LANCZOS)


def build_chibi_mascot_animation_apng(
    output_path: Path,
    emotion: str = "conversational",
    facing_dir: int = -1,
    channel_name: str = "ALBET STUDIO",
    shirt_color: str = "#2563EB",
    size_w: int = 340,
    size_h: int = 440,
) -> Path | None:
    """
    Menghasilkan sprite animasi APNG transparan (looping lip-sync + kedipan mata + pantulan bicara)
    yang bisa langsung di-overlay FFmpeg di atas video Ghibli!
    """
    try:
        from PIL import Image  # type: ignore  # noqa: F401
    except Exception:
        return None

    # 12 frame @ 125ms/frame = loop 1.5 detik super alami (bicara + 1 kedipan mata natural)
    frame_specs = [
        (0.05, False, 0.0),
        (0.55, False, -3.0),
        (0.92, False, -5.5),
        (0.45, False, -2.5),
        (0.85, False, -4.5),
        (0.20, False, -1.0),
        (0.70, True, -3.5),   # Kedipan mata natural!
        (0.95, False, -5.0),
        (0.35, False, -2.0),
        (0.80, False, -4.0),
        (0.15, False, -0.8),
        (0.60, False, -3.0),
    ]
    frames = [
        render_chibi_mascot_frame(
            size_w=size_w,
            size_h=size_h,
            emotion=emotion,
            mouth_level=ml,
            blink=blk,
            facing_dir=facing_dir,
            bounce_px=bnc,
            channel_name=channel_name,
            shirt_color=shirt_color,
        )
        for ml, blk, bnc in frame_specs
    ]
    output_path.parent.mkdir(parents=True, exist_ok=True)
    frames[0].save(
        str(output_path),
        format="PNG",
        save_all=True,
        append_images=frames[1:],
        duration=125,
        loop=0,
        disposal=2,
    )
    return output_path if output_path.exists() else None
