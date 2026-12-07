"""
Albet AI Studio v2.0 — Human-Defined 2D Anime-Chibi Mascot Renderer (Python/Pillow Port).
100% sinkron dengan `drawChibiComicMascot` di frontend Vercel (`src/features/office/puppet-engine.ts`):
- Proporsi manusia chibi terdefinisi: kulit hangat (#FFE0C2) + rona pipi + leher + kerah kaos
- Lengan baju pendek biru royal (#2563EB) + lengan bawah kulit + telapak tangan berjempol/telunjuk/kepalan
- Betis kulit + kaus kaki putih bergaris merah + sneakers merah-putih ber-toe-cap & sol tebal
- Rambut anime berlapis + kilau rambut + ahoge bergoyang + mata anime ber-iris biru & dual catchlight
- 8 ekspresi hidup dinamis (curious, idea/eureka, enthusiastic/happy_arc, shocked, worried/empathetic,
  authoritative, conversational, playful wink) lengkap dengan emote (? / bohlam / bintang / ! / keringat)!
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


def _draw_thick_line(
    draw: Any,
    p0: tuple[float, float],
    p1: tuple[float, float],
    color: tuple[int, int, int, int],
    width: int,
) -> None:
    r = max(1.0, width / 2.0)
    draw.line([p0, p1], fill=color, width=width)
    draw.ellipse([p0[0] - r, p0[1] - r, p0[0] + r, p0[1] + r], fill=color)
    draw.ellipse([p1[0] - r, p1[1] - r, p1[0] + r, p1[1] + r], fill=color)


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
    phase_t: float = 0.0,
) -> Any:
    """Merender 1 frame PIL.Image RGBA transparan 2x supersampled untuk maskot Chibi Anime Manusiawi v2.0."""
    from PIL import Image, ImageDraw, ImageFont  # type: ignore

    ss = 2
    W, H = size_w * ss, size_h * ss
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    unit = (H * 0.78) / 178.0
    cx = W * 0.50
    base_y = H * 0.905 + bounce_px * ss

    ink = (15, 23, 42, 255)
    white = (255, 255, 255, 255)
    skin = (255, 224, 194, 255)
    skin_shadow = (241, 190, 152, 255)
    shirt_rgba = _hex_rgba(shirt_color)
    hair_rgba = _hex_rgba(hair_color)
    ink_w = max(4, int(round(3.2 * unit)))

    def pt(ux: float, uy: float) -> tuple[float, float]:
        return (cx + ux * unit, base_y + uy * unit)

    # 8 sub-ekspresi hidup
    is_auth = emotion == "authoritative"
    is_shocked = emotion in ("shocked", "empathetic") and emotion != "worried"
    is_worried = emotion == "worried"
    is_idea = emotion == "idea" or (emotion == "curious" and phase_t > 0.55)
    is_curious = emotion == "curious" and not is_idea
    is_enth = emotion == "enthusiastic"
    is_happy_arc = (is_enth and phase_t > 0.65) or emotion == "happy"
    is_wink = emotion == "wink" or (emotion == "conversational" and 0.72 < phase_t < 0.88)

    wave = math.sin(phase_t * math.pi * 2.0) * 6.0 * max(0.35, mouth_level)

    # Bayangan pijakan oval lembut
    sh_l, sh_t = pt(-38, -6)
    sh_r, sh_b = pt(38, 12)
    draw.ellipse([sh_l, sh_t, sh_r, sh_b], fill=(2, 6, 23, 92))

    # 1. Ransel belakang + kantong resleting
    if accessory == "backpack":
        bx0 = -facing_dir * 22 - 13
        bx1 = bx0 + 26
        p_tl, p_br = pt(min(bx0, bx1), -83), pt(max(bx0, bx1), -45)
        draw.rounded_rectangle([p_tl[0], p_tl[1], p_br[0], p_br[1]], radius=int(9 * unit), fill=(15, 118, 110, 255), outline=ink, width=ink_w)
        pk_tl, pk_br = pt(min(bx0, bx1) + 3, -60), pt(max(bx0, bx1) - 3, -48)
        draw.rounded_rectangle([pk_tl[0], pk_tl[1], pk_br[0], pk_br[1]], radius=int(4 * unit), fill=(17, 94, 89, 255))

    # 2. Kaki Manusiawi (Betis kulit + Kaus kaki putih bergaris merah + Sneakers detail toe-cap)
    for lx, sdir in ((-11.0, -1), (11.0, 1)):
        c_tl, c_br = pt(lx - 5.2, -30), pt(lx + 5.2, -8)
        draw.rounded_rectangle([c_tl[0], c_tl[1], c_br[0], c_br[1]], radius=int(4.5 * unit), fill=skin, outline=ink, width=max(3, int(ink_w * 0.9)))
        sk_tl, sk_br = pt(lx - 5.4, -16), pt(lx + 5.4, -7)
        draw.rounded_rectangle([sk_tl[0], sk_tl[1], sk_br[0], sk_br[1]], radius=int(2.5 * unit), fill=(248, 250, 252, 255), outline=ink, width=max(3, int(ink_w * 0.85)))
        draw.line([pt(lx - 4.2, -13.2), pt(lx + 4.2, -13.2)], fill=(239, 68, 68, 255), width=max(2, int(1.8 * unit)))

        sx0 = lx + sdir * 1.5 - (15.5 if sdir < 0 else 8.5)
        sx1 = sx0 + 24.0
        tl, br = pt(sx0, -10.5), pt(sx1, 1.0)
        draw.rounded_rectangle([tl[0], tl[1], br[0], br[1]], radius=int(5.5 * unit), fill=(220, 38, 38, 255), outline=ink, width=max(3, int(ink_w * 0.9)))
        toe_x0 = sx0 + 1.4 if sdir < 0 else sx1 - 7.8
        t_tl, t_br = pt(toe_x0, -8.4), pt(toe_x0 + 6.4, -2.4)
        draw.rounded_rectangle([t_tl[0], t_tl[1], t_br[0], t_br[1]], radius=int(3 * unit), fill=(248, 250, 252, 255))
        draw.line([pt(sx0 + 2.5, -0.8), pt(sx1 - 2.5, -0.8)], fill=(248, 250, 252, 255), width=max(3, int(3.0 * unit)))

    # 3. Celana pendek khaki + bayangan pinggang (opaque blend agar anti-gelap di Pillow RGBA)
    p_tl, p_br = pt(-22.5, -47), pt(22.5, -25)
    draw.rounded_rectangle([p_tl[0], p_tl[1], p_br[0], p_br[1]], radius=int(6 * unit), fill=(214, 197, 167, 255), outline=ink, width=ink_w)
    shw_tl, shw_br = pt(-20.0, -45.5), pt(20.0, -41.5)
    draw.rectangle([shw_tl[0], shw_tl[1], shw_br[0], shw_br[1]], fill=(189, 169, 138, 255))
    draw.line([pt(0, -35), pt(0, -25)], fill=ink, width=ink_w)

    # 4. Lengan Manusiawi (lengan baju biru + lengan bawah kulit + telapak tangan berjempol/telunjuk/kepalan)
    def draw_human_arm(
        sx: float,
        sy: float,
        ex: float,
        ey: float,
        hx: float,
        hy: float,
        hand_pose: str = "open",
    ) -> None:
        _draw_thick_quad_curve(draw, pt(sx, sy), pt(ex, ey), pt(hx, hy), ink, int(ink_w * 3.1))
        _draw_thick_quad_curve(draw, pt(sx, sy), pt(ex, ey), pt(hx, hy), skin, max(4, int(ink_w * 1.65)))
        slx = sx + (ex - sx) * 0.52
        sly = sy + (ey - sy) * 0.52
        _draw_thick_line(draw, pt(sx, sy), pt(slx, sly), ink, int(ink_w * 4.1))
        _draw_thick_line(draw, pt(sx, sy), pt(slx, sly), shirt_rgba, max(5, int(ink_w * 2.65)))

        hc = pt(hx, hy)
        w_out = max(3, int(ink_w * 0.85))
        if hand_pose == "point":
            rx, ry = 7.0 * unit, 6.4 * unit
            draw.ellipse([hc[0] - rx, hc[1] - ry, hc[0] + rx, hc[1] + ry], fill=skin, outline=ink, width=w_out)
            fx0 = hx + (3.5 if facing_dir > 0 else -15.0)
            f_tl, f_br = pt(fx0, hy - 3.2), pt(fx0 + 11.5, hy + 2.4)
            draw.rounded_rectangle([f_tl[0], f_tl[1], f_br[0], f_br[1]], radius=int(2.8 * unit), fill=skin, outline=ink, width=w_out)
            tc = pt(hx + facing_dir * 1.5, hy - 5.5)
            draw.ellipse([tc[0] - 3.2 * unit, tc[1] - 2.5 * unit, tc[0] + 3.2 * unit, tc[1] + 2.5 * unit], fill=skin, outline=ink, width=w_out)
        elif hand_pose == "point_up":
            rx, ry = 6.8 * unit, 6.2 * unit
            draw.ellipse([hc[0] - rx, hc[1] - ry + 1.2 * unit, hc[0] + rx, hc[1] + ry + 1.2 * unit], fill=skin, outline=ink, width=w_out)
            f_tl, f_br = pt(hx - 2.8, hy - 14.5), pt(hx + 2.8, hy - 3.0)
            draw.rounded_rectangle([f_tl[0], f_tl[1], f_br[0], f_br[1]], radius=int(2.8 * unit), fill=skin, outline=ink, width=w_out)
        elif hand_pose == "fist":
            f_tl, f_br = pt(hx - 7.2, hy - 6.8), pt(hx + 7.2, hy + 6.6)
            draw.rounded_rectangle([f_tl[0], f_tl[1], f_br[0], f_br[1]], radius=int(5.5 * unit), fill=skin, outline=ink, width=w_out)
            draw.line([pt(hx - 3.0, hy - 1.0), pt(hx + 3.5, hy - 1.0)], fill=ink, width=max(2, int(ink_w * 0.7)))
        elif hand_pose == "chin":
            rx, ry = 7.2 * unit, 5.8 * unit
            draw.ellipse([hc[0] - rx, hc[1] - ry, hc[0] + rx, hc[1] + ry], fill=skin, outline=ink, width=w_out)
        else:
            rx, ry = 7.0 * unit, 6.5 * unit
            draw.ellipse([hc[0] - rx, hc[1] - ry, hc[0] + rx, hc[1] + ry], fill=skin, outline=ink, width=w_out)
            t_side = -1 if hx >= 0 else 1
            tc = pt(hx + t_side * 5.2, hy - 3.2)
            draw.ellipse([tc[0] - 3.2 * unit, tc[1] - 2.5 * unit, tc[0] + 3.2 * unit, tc[1] + 2.5 * unit], fill=skin, outline=ink, width=w_out)

    if is_shocked:
        draw_human_arm(-21, -75, -44, -98, -34, -118, "open")
        draw_human_arm(21, -75, 44, -98, 34, -118, "open")
    elif is_worried:
        draw_human_arm(facing_dir * 21, -75, facing_dir * 39, -62, facing_dir * 44, -74 - wave * 0.4, "open")
        draw_human_arm(-facing_dir * 21, -75, -facing_dir * 31, -60, -facing_dir * 12, -64, "open")
    elif is_auth:
        draw_human_arm(facing_dir * 21, -75, facing_dir * 44, -83 - wave * 0.4, facing_dir * 56, -89 - wave * 0.8, "point")
        draw_human_arm(-facing_dir * 21, -75, -facing_dir * 36, -61, -facing_dir * 23, -47, "fist")
    elif is_idea:
        draw_human_arm(facing_dir * 21, -75, facing_dir * 41, -96, facing_dir * 38, -121 - wave * 0.5, "point_up")
        draw_human_arm(-facing_dir * 21, -75, -facing_dir * 32, -58, -facing_dir * 27, -45, "open")
    elif is_curious:
        draw_human_arm(facing_dir * 21, -75, facing_dir * 34, -81, facing_dir * 12, -90, "chin")
        draw_human_arm(-facing_dir * 21, -75, -facing_dir * 31, -57, -facing_dir * 26, -44, "open")
    elif is_enth:
        draw_human_arm(facing_dir * 21, -75, facing_dir * 43, -99, facing_dir * 46, -119 - wave, "fist")
        draw_human_arm(-facing_dir * 21, -75, -facing_dir * 34, -59, -facing_dir * 28, -45, "open")
    else:
        draw_human_arm(facing_dir * 21, -75, facing_dir * 38, -61, facing_dir * 40, -71 - wave * 0.7, "open")
        draw_human_arm(-facing_dir * 21, -75, -facing_dir * 32, -58, -facing_dir * 27, -45, "open")

    # 5. Kaos biru royal bervolume + tali ransel + leher kulit + kerah + nama channel
    k_tl, k_br = pt(-24.0, -87.0), pt(24.0, -41.5)
    draw.rounded_rectangle([k_tl[0], k_tl[1], k_br[0], k_br[1]], radius=int(11 * unit), fill=shirt_rgba, outline=ink, width=ink_w)
    shirt_shade = (max(0, int(shirt_rgba[0] * 0.82)), max(0, int(shirt_rgba[1] * 0.82)), max(0, int(shirt_rgba[2] * 0.86)), 255)
    sd_tl, sd_br = pt(13.5, -84.0), pt(21.5, -43.5)
    draw.rounded_rectangle([sd_tl[0], sd_tl[1], sd_br[0], sd_br[1]], radius=int(4 * unit), fill=shirt_shade)
    if accessory == "backpack":
        strap_w = max(4, int(4.4 * unit))
        draw.line([pt(-14.5, -85), pt(-15.5, -45)], fill=(20, 184, 166, 255), width=strap_w)
        draw.line([pt(14.5, -85), pt(15.5, -45)], fill=(20, 184, 166, 255), width=strap_w)

    # Leher manusiawi + bayangan dagu + lengkung kerah
    nk_tl, nk_br = pt(-7.2, -96.0), pt(7.2, -82.0)
    draw.rounded_rectangle([nk_tl[0], nk_tl[1], nk_br[0], nk_br[1]], radius=int(5 * unit), fill=skin, outline=ink, width=max(3, int(ink_w * 0.85)))
    ns_tl, ns_br = pt(-6.0, -93.2), pt(6.0, -87.5)
    draw.ellipse([ns_tl[0], ns_tl[1], ns_br[0], ns_br[1]], fill=skin_shadow)
    col_tl, col_br = pt(-9.5, -94.0), pt(9.5, -77.0)
    draw.arc([col_tl[0], col_tl[1], col_br[0], col_br[1]], start=22, end=158, fill=ink, width=max(3, int(2.5 * unit)))

    font_path = _find_bold_font()
    f_shirt = ImageFont.truetype(font_path, max(12, int(9.2 * unit))) if font_path else ImageFont.load_default()
    words = [w for w in (channel_name or "ALBET STUDIO").upper().split() if w]
    l1 = (words[0] if words else "ALBET")[:8]
    l2 = (" ".join(words[1:]))[:9] if len(words) > 1 else ""
    for line_txt, uy in ((l1, -68 if l2 else -62.5), (l2, -57.5)):
        if not line_txt:
            continue
        tb = draw.textbbox((0, 0), line_txt, font=f_shirt)
        tw, th = tb[2] - tb[0], tb[3] - tb[1]
        pc = pt(0, uy)
        draw.text((pc[0] - tw / 2 - tb[0], pc[1] - th / 2 - tb[1]), line_txt, font=f_shirt, fill=white)

    # 6. Kepala Manusia Chibi Anime 2D
    hy = -121.0
    hrx, hry = 33.5, 31.5

    # Telinga manusiawi + lekuk dalam
    for side in (-1, 1):
        ec = pt(side * (hrx - 1.5), hy + 3.0)
        erx, ery = 6.8 * unit, 8.2 * unit
        draw.ellipse([ec[0] - erx, ec[1] - ery, ec[0] + erx, ec[1] + ery], fill=skin, outline=ink, width=max(3, int(ink_w * 0.88)))
        ic = pt(side * (hrx - 2.5), hy + 3.5)
        ir = 3.0 * unit
        draw.ellipse([ic[0] - ir, ic[1] - ir, ic[0] + ir, ic[1] + ir], fill=skin_shadow)

    # Wajah lembut berkulit hangat (dagu lebih halus manusiawi)
    face_pts: list[tuple[float, float]] = []
    for i in range(48):
        ang = (2.0 * math.pi * i) / 48.0
        # Sedikit lebih meruncing di bagian dagu bawah (sin(ang) > 0)
        sn = math.sin(ang)
        cs = math.cos(ang)
        taper = 1.0 - (0.08 * max(0.0, sn) ** 1.4)
        fx = cs * hrx * taper
        fy = hy + sn * hry * (1.04 if sn > 0 else 1.0)
        face_pts.append(pt(fx, fy))
    draw.polygon(face_pts, fill=skin)
    draw.line(face_pts + [face_pts[0]], fill=ink, width=ink_w, joint="curve")

    # Rona pipi hangat (pre-blended dengan kulit agar tampil lembut merah-persik di Pillow RGBA!)
    blush_rgb = (252, 168, 166, 255) if (is_enth or is_happy_arc) else ((253, 200, 184, 255) if is_shocked else (252, 186, 178, 255))
    for side in (-1, 1):
        bc = pt(side * 19.5, hy + 9.5)
        brx, bry = 6.5 * unit, 3.6 * unit
        draw.ellipse([bc[0] - brx, bc[1] - bry, bc[0] + brx, bc[1] + bry], fill=blush_rgb)

    # Rambut anime berlapis (cambang + poni + kilau + ahoge bergoyang)
    hair_pts: list[tuple[float, float]] = []
    for i in range(28):
        ang = math.pi + (math.pi * i) / 27.0
        hx_p = math.cos(ang) * (hrx * 1.04)
        hy_p = hy + math.sin(ang) * (hry * 1.09)
        hair_pts.append(pt(hx_p, hy_p))
    for jx, jy in (
        (hrx * 0.99, hy + 2.0),
        (hrx * 0.86, hy - hry * 0.28),
        (hrx * 0.68, hy - hry * 0.08),
        (hrx * 0.48, hy - hry * 0.36),
        (hrx * 0.18, hy - hry * 0.10),
        (-hrx * 0.08, hy - hry * 0.40),
        (-hrx * 0.36, hy - hry * 0.12),
        (-hrx * 0.66, hy - hry * 0.36),
        (-hrx * 0.86, hy - hry * 0.18),
        (-hrx * 0.99, hy + 2.0),
    ):
        hair_pts.append(pt(jx, jy))
    draw.polygon(hair_pts, fill=hair_rgba)
    draw.line(hair_pts + [hair_pts[0]], fill=ink, width=max(3, int(ink_w * 0.88)), joint="curve")

    # Ahoge hidup bergoyang
    ahoge_sway = math.sin(phase_t * math.pi * 2.0) * 3.5
    _draw_thick_quad_curve(
        draw,
        pt(2.0, hy - hry * 0.96),
        pt(10.0 + ahoge_sway, hy - hry * 1.38),
        pt(18.0 + ahoge_sway, hy - hry * 1.14),
        hair_rgba,
        max(4, int(4.2 * unit)),
        steps=10,
    )

    # Kilau lengkung rambut anime (opaque blend dengan warna rambut)
    hl_tl, hl_br = pt(-hrx * 0.62, hy - hry * 0.92), pt(hrx * 0.62, hy + hry * 0.32)
    hair_hl = (min(255, hair_rgba[0] + 64), min(255, hair_rgba[1] + 72), min(255, hair_rgba[2] + 84), 255)
    draw.arc([hl_tl[0], hl_tl[1], hl_br[0], hl_br[1]], start=212, end=278, fill=hair_hl, width=max(3, int(3.0 * unit)))

    # Mata Anime Ekspresif + Alis Dinamis
    eye_y = hy + 0.5
    eye_off = 12.8
    eye_rx, eye_ry = 7.2, 8.6
    for side in (-1, 1):
        ex = side * eye_off
        wink_this = is_wink and side == facing_dir
        if is_happy_arc:
            a_tl, a_br = pt(ex - 6.8, eye_y - 4.3), pt(ex + 6.8, eye_y + 9.3)
            draw.arc([a_tl[0], a_tl[1], a_br[0], a_br[1]], start=200, end=340, fill=ink, width=max(4, int(3.4 * unit)))
        elif blink or wink_this:
            _draw_thick_quad_curve(
                draw,
                pt(ex - eye_rx * 0.95, eye_y + 1.0),
                pt(ex, eye_y - (3.5 if wink_this else 1.5)),
                pt(ex + eye_rx * 0.95, eye_y + 1.0),
                ink,
                max(4, int(3.2 * unit)),
                steps=8,
            )
        else:
            e_tl, e_br = pt(ex - eye_rx, eye_y - eye_ry), pt(ex + eye_rx, eye_y + eye_ry)
            draw.ellipse([e_tl[0], e_tl[1], e_br[0], e_br[1]], fill=white, outline=ink, width=max(3, int(2.2 * unit)))
            ir = (2.6 if is_shocked else 4.9) * unit
            gc = pt(ex + facing_dir * 1.6, eye_y + 0.6)
            draw.ellipse([gc[0] - ir, gc[1] - ir, gc[0] + ir, gc[1] + ir], fill=(30, 41, 59, 255))
            if not is_shocked:
                gl_r = ir * 0.54
                gl_c = (gc[0], gc[1] + 1.7 * unit)
                gl_col = (56, 189, 248, 255) if (is_enth or is_idea) else (59, 130, 246, 255)
                draw.ellipse([gl_c[0] - gl_r, gl_c[1] - gl_r * 0.7, gl_c[0] + gl_r, gl_c[1] + gl_r * 0.85], fill=gl_col)
            # Dual catchlight
            c1 = (gc[0] - 1.4 * unit, gc[1] - 1.8 * unit)
            r1 = max(2.2, 1.8 * unit)
            draw.ellipse([c1[0] - r1, c1[1] - r1, c1[0] + r1, c1[1] + r1], fill=white)
            if not is_shocked:
                c2 = (gc[0] + 1.6 * unit, gc[1] + 1.4 * unit)
                r2 = max(1.4, 1.0 * unit)
                draw.ellipse([c2[0] - r2, c2[1] - r2, c2[0] + r2, c2[1] + r2], fill=white)
            # Bulu mata atas tebal
            draw.arc([e_tl[0] - 1, e_tl[1] - 1, e_br[0] + 1, e_br[1] + 1], start=198, end=342, fill=ink, width=max(4, int(3.2 * unit)))

        brow_w = max(3, int(2.9 * unit))
        if is_auth:
            draw.line([pt(ex - side * 7.5, eye_y - 10.5), pt(ex + side * 6.5, eye_y - 14.5)], fill=ink, width=brow_w)
        elif is_shocked:
            _draw_thick_quad_curve(draw, pt(ex - 7, eye_y - 14), pt(ex, eye_y - 18.5), pt(ex + 7, eye_y - 14), ink, brow_w, steps=8)
        elif is_worried:
            draw.line([pt(ex - side * 7.0, eye_y - 14.5), pt(ex + side * 6.5, eye_y - 11.0)], fill=ink, width=brow_w)
        elif (is_curious or is_idea) and side == 1:
            _draw_thick_quad_curve(draw, pt(ex - 7, eye_y - 15.5), pt(ex, eye_y - 17.5), pt(ex + 7, eye_y - 13.5), ink, brow_w, steps=8)
        elif is_enth or is_happy_arc:
            _draw_thick_quad_curve(draw, pt(ex - 7, eye_y - 13), pt(ex, eye_y - 16), pt(ex + 7, eye_y - 13), ink, brow_w, steps=8)
        else:
            _draw_thick_quad_curve(draw, pt(ex - 6.5, eye_y - 12.2), pt(ex, eye_y - 13.4), pt(ex + 6.5, eye_y - 12.2), ink, brow_w, steps=8)

    # Hidung mungil manusiawi
    _draw_thick_quad_curve(
        draw,
        pt(facing_dir * 0.5, hy + 6.2),
        pt(facing_dir * 2.8, hy + 8.2),
        pt(facing_dir * 0.2, hy + 9.2),
        (198, 139, 99, 255),
        max(2, int(2.0 * unit)),
        steps=6,
    )

    # Emote hidup di sekitar kepala
    emote_bob = math.sin(phase_t * math.pi * 2.0) * 2.2
    f_emote = ImageFont.truetype(font_path, max(18, int(17.0 * unit))) if font_path else ImageFont.load_default()
    if is_shocked or is_worried:
        d_tl, d_br = pt(hrx * 0.66, hy - hry * 0.22 + emote_bob * 0.4), pt(hrx * 0.94, hy + 7.0 + emote_bob * 0.4)
        draw.ellipse([d_tl[0], d_tl[1], d_br[0], d_br[1]], fill=(56, 189, 248, 255), outline=ink, width=max(2, int(1.8 * unit)))
    elif is_idea:
        bc = pt(facing_dir * (hrx + 10.0), hy - hry * 0.72 + emote_bob)
        br_r = 6.8 * unit
        draw.ellipse([bc[0] - br_r, bc[1] - br_r, bc[0] + br_r, bc[1] + br_r], fill=(253, 224, 71, 255), outline=ink, width=max(3, int(2.2 * unit)))
        draw.ellipse([bc[0] - br_r * 0.45, bc[1] - br_r * 0.45, bc[0] + br_r * 0.1, bc[1] + br_r * 0.1], fill=(255, 255, 240, 255))
        draw.rectangle([bc[0] - 2.6 * unit, bc[1] + 5.8 * unit, bc[0] + 2.6 * unit, bc[1] + 9.2 * unit], fill=(100, 116, 139, 255), outline=ink, width=max(2, int(1.5 * unit)))
    elif is_curious:
        qc = pt(facing_dir * (hrx + 9.0), hy - hry * 0.62 + emote_bob)
        tb = draw.textbbox((0, 0), "?", font=f_emote)
        draw.text((qc[0] - (tb[2] - tb[0]) / 2 - tb[0], qc[1] - (tb[3] - tb[1]) / 2 - tb[1]), "?", font=f_emote, fill=(253, 224, 71, 255), stroke_width=max(3, int(2.6 * unit)), stroke_fill=ink)
    elif is_enth:
        for sx_u, sy_u, sr_u in (
            (facing_dir * (hrx + 8.0), hy - hry * 0.68 + emote_bob, 6.5),
            (-facing_dir * (hrx + 4.0), hy - hry * 0.85 - emote_bob * 0.7, 4.5),
        ):
            sc = pt(sx_u, sy_u)
            sr = sr_u * unit
            star = [
                (sc[0], sc[1] - sr),
                (sc[0] + sr * 0.32, sc[1] - sr * 0.32),
                (sc[0] + sr, sc[1]),
                (sc[0] + sr * 0.32, sc[1] + sr * 0.32),
                (sc[0], sc[1] + sr),
                (sc[0] - sr * 0.32, sc[1] + sr * 0.32),
                (sc[0] - sr, sc[1]),
                (sc[0] - sr * 0.32, sc[1] - sr * 0.32),
            ]
            draw.polygon(star, fill=(253, 224, 71, 255), outline=ink)
    elif is_auth:
        ec_m = pt(facing_dir * (hrx + 8.0), hy - hry * 0.62 + emote_bob)
        tb = draw.textbbox((0, 0), "!", font=f_emote)
        draw.text((ec_m[0] - (tb[2] - tb[0]) / 2 - tb[0], ec_m[1] - (tb[3] - tb[1]) / 2 - tb[1]), "!", font=f_emote, fill=(245, 158, 11, 255), stroke_width=max(3, int(2.6 * unit)), stroke_fill=ink)

    # Mulut Ekspresif + Gigi Atas + Lip-Sync
    my = hy + 16.5
    lv = max(0.0, min(1.0, mouth_level))
    if lv < 0.08:
        mw = max(3, int(2.7 * unit))
        if is_shocked:
            o_tl, o_br = pt(-4.8, my - 4.6), pt(4.8, my + 6.6)
            draw.ellipse([o_tl[0], o_tl[1], o_br[0], o_br[1]], fill=(127, 29, 29, 255), outline=ink, width=mw)
        elif is_worried:
            _draw_thick_quad_curve(draw, pt(-7.5, my + 2), pt(0, my - 3), pt(7.5, my + 2), ink, mw, steps=10)
        elif is_auth:
            _draw_thick_quad_curve(draw, pt(-7.5, my + 1), pt(facing_dir * 3.0, my + 3.5), pt(8.5, my - 1.5), ink, mw, steps=10)
        elif is_enth or is_happy_arc or is_idea:
            _draw_thick_quad_curve(draw, pt(-9.5, my - 1.5), pt(0, my + 8.5), pt(9.5, my - 1.5), ink, mw, steps=10)
        elif is_curious:
            _draw_thick_quad_curve(draw, pt(-5.5, my + 1.0), pt(1.0, my - 1.0), pt(6.5, my + 0.5), ink, mw, steps=10)
        else:
            _draw_thick_quad_curve(draw, pt(-8.0, my), pt(0, my + 4.8), pt(8.0, my), ink, mw, steps=10)
    else:
        ow = min(12.5, 5.8 + lv * 7.5)
        oh = min(10.5, 3.0 + lv * 8.5)
        m_tl, m_br = pt(-ow, my - oh * 0.85), pt(ow, my + oh * 1.05)
        draw.ellipse([m_tl[0], m_tl[1], m_br[0], m_br[1]], fill=(127, 29, 29, 255), outline=ink, width=max(3, int(2.3 * unit)))
        if oh > 3.5:
            gt_tl, gt_br = pt(-ow * 0.55, my - oh * 0.70), pt(ow * 0.55, my - oh * 0.28)
            draw.rounded_rectangle([gt_tl[0], gt_tl[1], gt_br[0], gt_br[1]], radius=int(1.5 * unit), fill=white)
        if oh > 4.2:
            t_tl, t_br = pt(-ow * 0.54, my + oh * 0.16), pt(ow * 0.54, my + oh * 0.88)
            draw.ellipse([t_tl[0], t_tl[1], t_br[0], t_br[1]], fill=(251, 113, 133, 255))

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
    Menghasilkan sprite animasi APNG transparan (looping lip-sync + kedipan mata + ahoge + gestur hidup)
    yang bisa langsung di-overlay FFmpeg di atas video Ghibli!
    """
    try:
        from PIL import Image  # type: ignore  # noqa: F401
    except Exception:
        return None

    # 12 frame @ 125ms/frame = loop 1.5 detik super hidup (bicara + kedip + variasi ekspresi mikro)
    frame_specs = [
        (0.05, False, 0.0, 0.00),
        (0.55, False, -3.0, 0.09),
        (0.92, False, -5.5, 0.18),
        (0.45, False, -2.5, 0.27),
        (0.85, False, -4.5, 0.36),
        (0.20, False, -1.0, 0.45),
        (0.70, True, -3.5, 0.54),   # Kedipan mata natural!
        (0.95, False, -5.0, 0.63),
        (0.35, False, -2.0, 0.72),
        (0.80, False, -4.0, 0.81),
        (0.15, False, -0.8, 0.90),
        (0.60, False, -3.0, 0.96),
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
            phase_t=pt_val,
        )
        for ml, blk, bnc, pt_val in frame_specs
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
