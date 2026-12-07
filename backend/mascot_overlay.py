"""
Albet AI Studio v3.0 — Studio Ghibli / 2D Anime Host Mascot Renderer (Python/Pillow Port).
100% sinkron dengan `drawChibiComicMascot` di frontend Vercel (`src/features/office/puppet-engine.ts`):
- Proporsi karakter Anime 2D setengah badan (waist-up host ala VTuber / Studio Ghibli)
- Wajah anime berahang V lembut, kulit cel-shaded hangat (#FFE2C6 / #F0BD95), rona pipi + garis blush (///)
- Mata anime ber-eyelash wing, gradasi iris safir-biru langit, bayangan sklera atas, & 3 kilau catchlight
- Rambut anime berlapis panjang-sedang (back hair, side locks pembingkai pipi, 7 poni runcing, angel-ring shine, & ahoge hidup)
- Leher & tulang selangka ramping, hoodie/jaket kasual terbuka di atas kaos biru royal bertuliskan nama channel ("ALBET STUDIO")
- 8 ekspresi anime hidup (conversational, wink, curious, idea, enthusiastic, happy, authoritative, shocked/worried) + lip-sync & kedipan mata!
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


def _quad_pts(
    p0: tuple[float, float],
    p1: tuple[float, float],
    p2: tuple[float, float],
    steps: int = 16,
) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    for i in range(steps + 1):
        t = i / steps
        mt = 1.0 - t
        pts.append((mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0], mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1]))
    return pts


def _cubic_pts(
    p0: tuple[float, float],
    p1: tuple[float, float],
    p2: tuple[float, float],
    p3: tuple[float, float],
    steps: int = 18,
) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    for i in range(steps + 1):
        t = i / steps
        mt = 1.0 - t
        x = (mt**3) * p0[0] + 3 * (mt**2) * t * p1[0] + 3 * mt * (t**2) * p2[0] + (t**3) * p3[0]
        y = (mt**3) * p0[1] + 3 * (mt**2) * t * p1[1] + 3 * mt * (t**2) * p2[1] + (t**3) * p3[1]
        pts.append((x, y))
    return pts


def _draw_thick_curve(
    draw: Any,
    pts: list[tuple[float, float]],
    color: tuple[int, int, int, int],
    width: int,
) -> None:
    r = max(1.0, width / 2.0)
    for i in range(len(pts) - 1):
        draw.line([pts[i], pts[i + 1]], fill=color, width=width)
        draw.ellipse([pts[i][0] - r, pts[i][1] - r, pts[i][0] + r, pts[i][1] + r], fill=color)
    draw.ellipse([pts[-1][0] - r, pts[-1][1] - r, pts[-1][0] + r, pts[-1][1] + r], fill=color)


def _draw_thick_quad(
    draw: Any,
    p0: tuple[float, float],
    p1: tuple[float, float],
    p2: tuple[float, float],
    color: tuple[int, int, int, int],
    width: int,
    steps: int = 16,
) -> None:
    _draw_thick_curve(draw, _quad_pts(p0, p1, p2, steps), color, width)


def _draw_poly_with_outline(
    draw: Any,
    pts: list[tuple[float, float]],
    fill: tuple[int, int, int, int],
    outline: tuple[int, int, int, int],
    width: int,
) -> None:
    draw.polygon(pts, fill=fill)
    draw.line(pts + [pts[0]], fill=outline, width=width, joint="curve")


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
    hair_color: str = "#1C243B",
    accessory: str = "backpack",
    phase_t: float = 0.0,
) -> Any:
    """Merender 1 frame PIL.Image RGBA transparan 2x supersampled untuk maskot Anime 2D v3.0 (Waist-Up Host)."""
    from PIL import Image, ImageDraw, ImageFont  # type: ignore

    ss = 2
    W, H = size_w * ss, size_h * ss
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Sistem koordinat terpusat pada dasar dada/pinggang (y=0 di bawah, kepala di y=-124)
    unit = min(H * 0.90 / 186.0, W * 0.92 / 145.0)
    cx = W * 0.50
    base_y = H * 0.985 + bounce_px * ss

    ink = (26, 27, 46, 255)            # Tinta anime hangat (indigo gelap, bukan hitam mati)
    white = (255, 255, 255, 255)
    skin = (255, 226, 198, 255)        # Kulit anime hangat ala Studio Ghibli
    skin_shade = (238, 189, 154, 255)  # Cel-shading leher / dagu / telinga
    skin_deep = (212, 152, 118, 255)
    shirt_rgba = _hex_rgba(shirt_color)
    shirt_shade = (max(0, int(shirt_rgba[0] * 0.78)), max(0, int(shirt_rgba[1] * 0.78)), max(0, int(shirt_rgba[2] * 0.88)), 255)
    jacket = (20, 95, 102, 255)        # Jaket/hoodie teal-slate ikonik Albet Studio
    jacket_dark = (14, 68, 76, 255)
    jacket_hi = (45, 138, 144, 255)
    hair_base = _hex_rgba(hair_color) if hair_color != "#111827" else (28, 36, 59, 255)
    hair_dark = (max(0, hair_base[0] - 14), max(0, hair_base[1] - 16), max(0, hair_base[2] - 18), 255)
    hair_shine = (min(255, hair_base[0] + 68), min(255, hair_base[1] + 80), min(255, hair_base[2] + 98), 255)
    ink_w = max(3, int(round(2.3 * unit)))

    def pt(ux: float, uy: float) -> tuple[float, float]:
        return (cx + ux * unit, base_y + uy * unit)

    # 8 ekspresi anime hidup
    is_auth = emotion == "authoritative"
    is_shocked = emotion in ("shocked", "empathetic")
    is_worried = emotion == "worried"
    is_idea = emotion == "idea" or (emotion == "curious" and phase_t > 0.55)
    is_curious = emotion == "curious" and not is_idea
    is_enth = emotion == "enthusiastic"
    is_happy_arc = (is_enth and phase_t > 0.65) or emotion == "happy"
    is_wink = emotion == "wink" or (emotion == "conversational" and 0.72 < phase_t < 0.88)

    wave = math.sin(phase_t * math.pi * 2.0) * 5.0 * max(0.35, mouth_level)
    hy = -126.0  # Pusat kepala anime

    # =========================================================================
    # 1. RAMBUT BELAKANG SHONEN ANIME (Berlapis & Runcing di Tengkuk — Gaya Ghibli/Anime Modern)
    # =========================================================================
    back_hair = [
        pt(-34, hy - 14),
        pt(-41, hy + 2),
        pt(-35, hy + 16),
        pt(-39, hy + 24),
        pt(-26, hy + 28),
        pt(-22, hy + 34),
        pt(-12, hy + 26),
        pt(0, hy + 30),
        pt(12, hy + 26),
        pt(22, hy + 34),
        pt(26, hy + 28),
        pt(39, hy + 24),
        pt(35, hy + 16),
        pt(41, hy + 2),
        pt(34, hy - 14),
    ] + _cubic_pts(pt(34, hy - 14), pt(22, hy - 44), pt(-22, hy - 44), pt(-34, hy - 14), 16)
    _draw_poly_with_outline(draw, back_hair, hair_dark, ink, ink_w)

    # =========================================================================
    # 2. HOOD / TUDUNG JAKET DI BELAKANG LEHER
    # =========================================================================
    hood_pts = (
        _cubic_pts(pt(-26, -78), pt(-32, -92), pt(-14, -95), pt(0, -90), 12)
        + _cubic_pts(pt(0, -90), pt(14, -95), pt(32, -92), pt(26, -78), 12)
        + [pt(18, -70), pt(-18, -70)]
    )
    _draw_poly_with_outline(draw, hood_pts, jacket_dark, ink, ink_w)

    # =========================================================================
    # 3. BADAN ANIME WAIST-UP (Bahu miring natural + Kaos Biru + Jaket Terbuka)
    # =========================================================================
    # Siluet torso luar (jaket hoodie terbuka)
    torso_pts = (
        _cubic_pts(pt(-16, -84), pt(-34, -81), pt(-42, -70), pt(-44, -46), 12)
        + [pt(-41, 2), pt(41, 2), pt(44, -46)]
        + _cubic_pts(pt(44, -46), pt(42, -70), pt(34, -81), pt(16, -84), 12)
    )
    _draw_poly_with_outline(draw, torso_pts, jacket, ink, ink_w)

    # Bayangan lipatan jaket kiri & kanan
    draw.polygon([pt(-41, 2), pt(-32, 2), pt(-31, -66), pt(-41, -50)], fill=jacket_dark)
    draw.polygon([pt(41, 2), pt(32, 2), pt(31, -66), pt(41, -50)], fill=jacket_dark)
    # Highlight bahu hangat Ghibli
    _draw_thick_quad(draw, pt(-35, -75), pt(-26, -81), pt(-17, -82), jacket_hi, max(3, int(2.6 * unit)), steps=10)
    _draw_thick_quad(draw, pt(17, -82), pt(26, -81), pt(35, -75), jacket_hi, max(3, int(2.6 * unit)), steps=10)

    # Kaos dalam biru royal (terlihat di tengah bukaan jaket)
    shirt_pts = [
        pt(-17, -83),
        pt(17, -83),
        pt(22, -48),
        pt(21, 2),
        pt(-21, 2),
        pt(-22, -48),
    ]
    _draw_poly_with_outline(draw, shirt_pts, shirt_rgba, ink, ink_w)
    # Cel-shading samping kaos dalam
    draw.polygon([pt(12, -80), pt(17, -82), pt(21, 2), pt(14, 2)], fill=shirt_shade)

    # Kerah jaket / lapel + tali hoodie putih
    for side in (-1, 1):
        lapel = [
            pt(side * 15, -83),
            pt(side * 25, -74),
            pt(side * 23, -38),
            pt(side * 21, 2),
            pt(side * 16, 2),
            pt(side * 18, -46),
        ]
        _draw_poly_with_outline(draw, lapel, jacket_hi if side < 0 else jacket, ink, max(2, int(ink_w * 0.85)))
        # Tali hoodie putih (berhenti rapi di atas teks ALBET STUDIO agar tidak menabrak huruf!)
        _draw_thick_quad(
            draw,
            pt(side * 14.5, -78),
            pt(side * 15.5, -69),
            pt(side * 15.0, -60),
            white,
            max(3, int(2.0 * unit)),
            steps=8,
        )
        tc = pt(side * 15.0, -59)
        draw.ellipse([tc[0] - 1.8 * unit, tc[1] - 1.8 * unit, tc[0] + 1.8 * unit, tc[1] + 1.8 * unit], fill=(226, 232, 240, 255), outline=ink, width=max(1, int(unit)))

    # Cetakan Nama Channel di dada kaos (posisi lapang bersih bebas tali hoodie!)
    font_path = _find_bold_font()
    f_shirt = ImageFont.truetype(font_path, max(12, int(8.2 * unit))) if font_path else ImageFont.load_default()
    words = [w for w in (channel_name or "ALBET STUDIO").upper().split() if w]
    l1 = (words[0] if words else "ALBET")[:8]
    l2 = (" ".join(words[1:]))[:9] if len(words) > 1 else ""
    for line_txt, uy in ((l1, -43 if l2 else -38), (l2, -33)):
        if not line_txt:
            continue
        tb = draw.textbbox((0, 0), line_txt, font=f_shirt)
        tw, th = tb[2] - tb[0], tb[3] - tb[1]
        pc = pt(0, uy)
        draw.text((pc[0] - tw / 2 - tb[0], pc[1] - th / 2 - tb[1]), line_txt, font=f_shirt, fill=white)

    # =========================================================================
    # 4. LEHER ANIME RAMPING + TULANG SELANGKA + BAYANGAN DAGU V
    # =========================================================================
    neck_pts = [
        pt(-8.2, -101),
        pt(8.2, -101),
        pt(9.8, -81),
        pt(0.0, -74),
        pt(-9.8, -81),
    ]
    _draw_poly_with_outline(draw, neck_pts, skin, ink, ink_w)
    # Cel-shading V tajam di bawah dagu (khas anime!)
    chin_sh = [pt(-8.0, -99), pt(8.0, -99), pt(7.2, -88), pt(0.0, -83), pt(-7.2, -88)]
    draw.polygon(chin_sh, fill=skin_shade)
    # Garis kerah kaos V lembut
    _draw_thick_quad(draw, pt(-14, -82), pt(0, -72), pt(14, -82), ink, max(2, int(ink_w * 0.9)), steps=10)
    # Tulang selangka halus
    draw.line([pt(-7, -79), pt(-2.5, -77.5)], fill=skin_deep, width=max(2, int(1.3 * unit)))
    draw.line([pt(7, -79), pt(2.5, -77.5)], fill=skin_deep, width=max(2, int(1.3 * unit)))

    # =========================================================================
    # 5. LENGAN & TANGAN ANIME EKSPRESIF (Lengan Jaket + Manset + Tangan Berjari)
    # =========================================================================
    def draw_anime_arm(
        sx: float,
        sy: float,
        ex: float,
        ey: float,
        hx: float,
        hy_arm: float,
        hand_pose: str = "open",
    ) -> None:
        # Lengan jaket dari bahu ke siku
        arm_curve = _quad_pts(pt(sx, sy), pt(ex, ey), pt(hx, hy_arm), 18)
        mid_idx = 11
        # Lengan bawah kulit (dari 55% sampai pergelangan)
        _draw_thick_curve(draw, arm_curve[mid_idx - 2 :], ink, int(ink_w * 4.0))
        _draw_thick_curve(draw, arm_curve[mid_idx - 2 :], skin, max(5, int(ink_w * 2.5)))
        # Lengan jaket atas (dari bahu sampai 60%)
        _draw_thick_curve(draw, arm_curve[: mid_idx + 1], ink, int(ink_w * 5.2))
        _draw_thick_curve(draw, arm_curve[: mid_idx + 1], jacket, max(6, int(ink_w * 3.7)))
        # Sambungan bahu jaket mulus agar tidak terpotong garis torso
        sc_p = pt(sx, sy)
        sr_j = max(5.0, 6.8 * unit)
        draw.ellipse([sc_p[0] - sr_j, sc_p[1] - sr_j, sc_p[0] + sr_j, sc_p[1] + sr_j], fill=jacket)
        # Manset rapi di ujung lengan baju
        cuff_p = arm_curve[mid_idx]
        cr = max(4.2, 5.2 * unit)
        draw.ellipse([cuff_p[0] - cr, cuff_p[1] - cr, cuff_p[0] + cr, cuff_p[1] + cr], fill=jacket_hi, outline=ink, width=max(2, int(ink_w * 0.8)))

        # Tangan anime berjari terdefinisi
        hc = pt(hx, hy_arm)
        wo = max(2, int(ink_w * 0.85))
        if hand_pose == "point":
            # Telapak + jari telunjuk menunjuk tajam + jempol
            rx, ry = 6.2 * unit, 5.8 * unit
            draw.ellipse([hc[0] - rx, hc[1] - ry, hc[0] + rx, hc[1] + ry], fill=skin, outline=ink, width=wo)
            fx0 = hx + (2.5 if facing_dir > 0 else -15.5)
            f_tl, f_br = pt(fx0, hy_arm - 3.0), pt(fx0 + 13.0, hy_arm + 1.8)
            draw.rounded_rectangle([f_tl[0], f_tl[1], f_br[0], f_br[1]], radius=int(2.4 * unit), fill=skin, outline=ink, width=wo)
            tc = pt(hx + facing_dir * 1.5, hy_arm - 5.4)
            draw.ellipse([tc[0] - 2.8 * unit, tc[1] - 2.2 * unit, tc[0] + 2.8 * unit, tc[1] + 2.2 * unit], fill=skin, outline=ink, width=wo)
        elif hand_pose == "point_up":
            rx, ry = 6.2 * unit, 5.8 * unit
            draw.ellipse([hc[0] - rx, hc[1] - ry + 1.5 * unit, hc[0] + rx, hc[1] + ry + 1.5 * unit], fill=skin, outline=ink, width=wo)
            f_tl, f_br = pt(hx - 2.4, hy_arm - 15.5), pt(hx + 2.4, hy_arm - 2.0)
            draw.rounded_rectangle([f_tl[0], f_tl[1], f_br[0], f_br[1]], radius=int(2.4 * unit), fill=skin, outline=ink, width=wo)
            # Jari tengah terlipat
            draw.ellipse([hc[0] + 2.0 * unit, hc[1] - 2.5 * unit, hc[0] + 7.0 * unit, hc[1] + 2.5 * unit], fill=skin, outline=ink, width=wo)
        elif hand_pose == "fist":
            f_tl, f_br = pt(hx - 6.8, hy_arm - 6.2), pt(hx + 6.8, hy_arm + 6.2)
            draw.rounded_rectangle([f_tl[0], f_tl[1], f_br[0], f_br[1]], radius=int(4.8 * unit), fill=skin, outline=ink, width=wo)
            draw.line([pt(hx - 3.5, hy_arm - 1.5), pt(hx + 3.5, hy_arm - 1.5)], fill=ink, width=max(2, int(ink_w * 0.7)))
            draw.line([pt(hx - 3.0, hy_arm + 2.0), pt(hx + 3.0, hy_arm + 2.0)], fill=ink, width=max(2, int(ink_w * 0.65)))
        elif hand_pose == "chin":
            # Tangan menopang dagu (telapak + 2 jari halus)
            rx, ry = 6.6 * unit, 5.2 * unit
            draw.ellipse([hc[0] - rx, hc[1] - ry, hc[0] + rx, hc[1] + ry], fill=skin, outline=ink, width=wo)
            f_tl, f_br = pt(hx - facing_dir * 4.5, hy_arm - 6.5), pt(hx - facing_dir * 0.5, hy_arm + 0.5)
            draw.rounded_rectangle([min(f_tl[0], f_br[0]), f_tl[1], max(f_tl[0], f_br[0]), f_br[1]], radius=int(2 * unit), fill=skin, outline=ink, width=wo)
        else:
            # Telapak tangan anime terbuka lembut (rapi & proporsional)
            rx, ry = 6.2 * unit, 6.0 * unit
            draw.ellipse([hc[0] - rx, hc[1] - ry, hc[0] + rx, hc[1] + ry], fill=skin, outline=ink, width=wo)
            for f_off, f_len in ((-2.8, 5.4), (0.0, 6.4), (2.8, 5.2)):
                ft_tl, ft_br = pt(hx + f_off - 1.4, hy_arm - f_len - 1.8), pt(hx + f_off + 1.4, hy_arm - 1.2)
                draw.rounded_rectangle([ft_tl[0], ft_tl[1], ft_br[0], ft_br[1]], radius=int(1.4 * unit), fill=skin, outline=ink, width=max(2, int(wo * 0.8)))
            t_side = -1 if hx >= 0 else 1
            tc = pt(hx + t_side * 5.6, hy_arm - 1.0)
            draw.ellipse([tc[0] - 2.4 * unit, tc[1] - 2.0 * unit, tc[0] + 2.4 * unit, tc[1] + 2.0 * unit], fill=skin, outline=ink, width=wo)

    # Gambar lengan sesuai pose emosi (foreground arms!)
    if is_shocked:
        draw_anime_arm(-34, -66, -54, -90, -37, -114, "open")
        draw_anime_arm(34, -66, 54, -90, 37, -114, "open")
    elif is_worried:
        draw_anime_arm(facing_dir * 34, -66, facing_dir * 48, -46, facing_dir * 45, -62 - wave * 0.4, "open")
        draw_anime_arm(-facing_dir * 34, -66, -facing_dir * 42, -42, -facing_dir * 16, -48, "open")
    elif is_auth:
        draw_anime_arm(facing_dir * 34, -66, facing_dir * 52, -74 - wave * 0.4, facing_dir * 60, -82 - wave * 0.7, "point")
    elif is_idea:
        draw_anime_arm(facing_dir * 34, -66, facing_dir * 52, -88, facing_dir * 44, -116 - wave * 0.4, "point_up")
    elif is_curious:
        draw_anime_arm(facing_dir * 34, -66, facing_dir * 42, -72, facing_dir * 14, -92, "chin")
    elif is_enth:
        draw_anime_arm(facing_dir * 34, -66, facing_dir * 54, -92, facing_dir * 52, -116 - wave, "fist")
    else:
        draw_anime_arm(facing_dir * 34, -66, facing_dir * 50, -48, facing_dir * 48, -64 - wave * 0.6, "open")

    # =========================================================================
    # 6. KEPALA ANIME 2D (Rahang V Halus, Telinga Natural, Kulit Hangat Ghibli)
    # =========================================================================
    # Telinga anime ramping
    for side in (-1, 1):
        ear_pts = [
            pt(side * 28.5, hy - 3),
            pt(side * 34.5, hy - 1),
            pt(side * 33.5, hy + 11),
            pt(side * 27.5, hy + 13),
        ]
        _draw_poly_with_outline(draw, ear_pts, skin, ink, max(2, int(ink_w * 0.85)))
        draw.line([pt(side * 30.0, hy + 2), pt(side * 31.8, hy + 8)], fill=skin_deep, width=max(2, int(1.6 * unit)))

    # Kontur wajah anime asli: dahi membulat -> pipi lembut -> rahang V halus -> dagu runcing lembut!
    face_pts = (
        _cubic_pts(pt(0, hy - 32), pt(22, hy - 32), pt(30, hy - 16), pt(29.5, hy + 2), 14)
        + _cubic_pts(pt(29.5, hy + 2), pt(28.5, hy + 16), pt(16, hy + 27), pt(0, hy + 32.5), 14)
        + _cubic_pts(pt(0, hy + 32.5), pt(-16, hy + 27), pt(-28.5, hy + 16), pt(-29.5, hy + 2), 14)
        + _cubic_pts(pt(-29.5, hy + 2), pt(-30, hy - 16), pt(-22, hy - 32), pt(0, hy - 32), 14)
    )
    _draw_poly_with_outline(draw, face_pts, skin, ink, ink_w)

    # Bayangan lembut poni di dahi
    draw.polygon([pt(-24, hy - 14), pt(24, hy - 14), pt(21, hy - 4), pt(-21, hy - 4)], fill=(246, 206, 176, 255))

    # Rona pipi anime hangat + 3 garis blush miring (///)!
    blush_rgb = (252, 168, 168, 255) if (is_enth or is_happy_arc) else ((253, 204, 188, 255) if is_shocked else (252, 188, 180, 255))
    blush_line_col = (240, 128, 138, 255)
    for side in (-1, 1):
        bc = pt(side * 16.5, hy + 11.5)
        brx, bry = 6.2 * unit, 3.0 * unit
        draw.ellipse([bc[0] - brx, bc[1] - bry, bc[0] + brx, bc[1] + bry], fill=blush_rgb)
        if not is_shocked:
            for off in (-2.4, 0.0, 2.4):
                draw.line(
                    [pt(side * 16.5 + off - 0.8, hy + 12.8), pt(side * 16.5 + off + 0.8, hy + 10.2)],
                    fill=blush_line_col,
                    width=max(2, int(1.2 * unit)),
                )

    # =========================================================================
    # 7. MATA ANIME ASLI (Almond Eyelash Wing + Gradasi Iris + 3 Catchlight!)
    # =========================================================================
    eye_y = hy + 3.0
    eye_off = 12.2
    for side in (-1, 1):
        ex = side * eye_off
        wink_this = is_wink and side == facing_dir
        if is_happy_arc:
            # Mata tertawa anime melengkung (tebal di puncak, runcing di ujung)
            _draw_thick_quad(draw, pt(ex - 6.8, eye_y + 2.2), pt(ex, eye_y - 5.5), pt(ex + 6.8, eye_y + 2.2), ink, max(4, int(3.0 * unit)), steps=12)
        elif blink or wink_this:
            _draw_thick_quad(
                draw,
                pt(ex - 7.0, eye_y + 1.0),
                pt(ex, eye_y - (3.8 if wink_this else -2.2)),
                pt(ex + 7.0, eye_y + 1.2),
                ink,
                max(4, int(2.8 * unit)),
                steps=10,
            )
        else:
            # Sklera berbentuk almond anime (bukan bulat bola!)
            erx = 7.4 if not is_shocked else 7.8
            ery = 7.2 if not is_shocked else 8.2
            e_tl, e_br = pt(ex - erx, eye_y - ery), pt(ex + erx, eye_y + ery)
            draw.ellipse([e_tl[0], e_tl[1], e_br[0], e_br[1]], fill=white)
            # Bayangan kelopak atas pada sklera (khas anime!)
            sh_tl, sh_br = pt(ex - erx, eye_y - ery), pt(ex + erx, eye_y - ery * 0.15)
            draw.pieslice([e_tl[0], e_tl[1], e_br[0], e_br[1]], start=185, end=355, fill=(226, 232, 240, 255))

            # Iris anime multi-tone (safir gelap atas -> biru cerah bawah -> pupil vertikal)
            gx_u = ex + facing_dir * 1.1
            gy_u = eye_y + 0.5
            ir_x = (2.6 if is_shocked else 5.2) * unit
            ir_y = (3.0 if is_shocked else 6.0) * unit
            gc = pt(gx_u, gy_u)
            draw.ellipse([gc[0] - ir_x, gc[1] - ir_y, gc[0] + ir_x, gc[1] + ir_y], fill=(23, 37, 84, 255), outline=ink, width=max(2, int(1.4 * unit)))
            if not is_shocked:
                # Gradasi tengah iris biru kobalt
                draw.ellipse([gc[0] - ir_x * 0.82, gc[1] - ir_y * 0.35, gc[0] + ir_x * 0.82, gc[1] + ir_y * 0.88], fill=(37, 99, 235, 255))
                # Bulan sabit terang bawah iris (sky-cyan luminous glow!)
                glow_col = (56, 189, 248, 255) if not is_enth else (125, 211, 252, 255)
                draw.ellipse([gc[0] - ir_x * 0.65, gc[1] + ir_y * 0.12, gc[0] + ir_x * 0.65, gc[1] + ir_y * 0.82], fill=glow_col)
                # Pupil oval gelap di tengah
                draw.ellipse([gc[0] - ir_x * 0.36, gc[1] - ir_y * 0.42, gc[0] + ir_x * 0.36, gc[1] + ir_y * 0.30], fill=(15, 23, 42, 255))
                # 2-3 catchlight kilau anime!
                c1 = (gc[0] - ir_x * 0.42, gc[1] - ir_y * 0.42)
                r1 = max(2.2, 2.0 * unit)
                draw.ellipse([c1[0] - r1, c1[1] - r1, c1[0] + r1, c1[1] + r1], fill=white)
                c2 = (gc[0] + ir_x * 0.42, gc[1] + ir_y * 0.36)
                r2 = max(1.4, 1.1 * unit)
                draw.ellipse([c2[0] - r2, c2[1] - r2, c2[0] + r2, c2[1] + r2], fill=white)
                if is_enth or is_idea:
                    c3 = (gc[0] + ir_x * 0.38, gc[1] - ir_y * 0.45)
                    r3 = max(1.2, 0.9 * unit)
                    draw.ellipse([c3[0] - r3, c3[1] - r3, c3[0] + r3, c3[1] + r3], fill=(254, 240, 138, 255))
            else:
                c1 = (gc[0] - 1.0 * unit, gc[1] - 1.2 * unit)
                draw.ellipse([c1[0] - 1.4 * unit, c1[1] - 1.4 * unit, c1[0] + 1.4 * unit, c1[1] + 1.4 * unit], fill=white)

            # Bulu mata atas anime tebal dengan sayap sudut luar (upper lash wing!)
            lash_pts = _quad_pts(
                pt(ex - side * (erx + 0.4), eye_y - 1.2),
                pt(ex + side * 0.8, eye_y - ery - 1.8),
                pt(ex + side * (erx + 2.2), eye_y - 2.6),
                14,
            )
            _draw_thick_curve(draw, lash_pts, ink, max(4, int(3.4 * unit)))
            # Garis tipis kelopak bawah
            _draw_thick_quad(draw, pt(ex - 4.5, eye_y + ery - 0.5), pt(ex, eye_y + ery + 0.8), pt(ex + 4.5, eye_y + ery - 0.5), (71, 85, 105, 255), max(2, int(1.3 * unit)), steps=8)
            # Lipatan kelopak mata atas (eyelid crease)
            _draw_thick_quad(draw, pt(ex - 5.2, eye_y - ery - 2.4), pt(ex, eye_y - ery - 4.2), pt(ex + 5.2, eye_y - ery - 2.2), skin_deep, max(2, int(1.2 * unit)), steps=8)

        # Alis anime ekspresif tipis-tegas
        brow_w = max(3, int(2.2 * unit))
        if is_auth:
            _draw_thick_quad(draw, pt(ex - side * 7.5, eye_y - 10.0), pt(ex, eye_y - 12.2), pt(ex + side * 6.5, eye_y - 14.2), ink, brow_w, steps=8)
        elif is_shocked:
            _draw_thick_quad(draw, pt(ex - 6.8, eye_y - 13.5), pt(ex, eye_y - 17.5), pt(ex + 6.8, eye_y - 13.5), ink, brow_w, steps=8)
        elif is_worried:
            _draw_thick_quad(draw, pt(ex - side * 6.8, eye_y - 14.8), pt(ex, eye_y - 13.2), pt(ex + side * 6.5, eye_y - 10.8), ink, brow_w, steps=8)
        elif (is_curious or is_idea) and side == 1:
            _draw_thick_quad(draw, pt(ex - 6.5, eye_y - 15.0), pt(ex, eye_y - 17.2), pt(ex + 6.5, eye_y - 13.5), ink, brow_w, steps=8)
        elif is_enth or is_happy_arc:
            _draw_thick_quad(draw, pt(ex - 6.8, eye_y - 12.5), pt(ex, eye_y - 15.6), pt(ex + 6.8, eye_y - 12.5), ink, brow_w, steps=8)
        else:
            _draw_thick_quad(draw, pt(ex - 6.5, eye_y - 12.2), pt(ex, eye_y - 13.6), pt(ex + 6.5, eye_y - 12.0), ink, brow_w, steps=8)

    # Hidung anime halus (wedge shadow mungil)
    draw.polygon([pt(facing_dir * 0.2, hy + 10.0), pt(facing_dir * 2.2, hy + 12.8), pt(facing_dir * 0.0, hy + 13.4)], fill=skin_deep)

    # Mulut Anime Ekspresif + Lip-Sync
    my = hy + 20.5
    lv = max(0.0, min(1.0, mouth_level))
    if lv < 0.08:
        mw = max(3, int(2.2 * unit))
        if is_shocked:
            o_tl, o_br = pt(-4.2, my - 4.0), pt(4.2, my + 5.2)
            draw.ellipse([o_tl[0], o_tl[1], o_br[0], o_br[1]], fill=(136, 36, 52, 255), outline=ink, width=mw)
        elif is_worried:
            _draw_thick_quad(draw, pt(-6.5, my + 2.0), pt(0, my - 2.6), pt(6.5, my + 2.0), ink, mw, steps=10)
        elif is_auth:
            _draw_thick_quad(draw, pt(-6.8, my + 0.8), pt(facing_dir * 2.5, my + 2.8), pt(7.8, my - 1.6), ink, mw, steps=10)
        elif is_enth or is_happy_arc or is_idea:
            # Senyum D terbuka ceria khas anime!
            smile_d = [pt(-8.0, my - 1.5), pt(8.0, my - 1.5)] + _quad_pts(pt(8.0, my - 1.5), pt(0.0, my + 8.8), pt(-8.0, my - 1.5), 14)
            _draw_poly_with_outline(draw, smile_d, (148, 38, 56, 255), ink, mw)
            draw.polygon([pt(-6.2, my - 0.8), pt(6.2, my - 0.8), pt(5.4, my + 1.5), pt(-5.4, my + 1.5)], fill=white)
            draw.ellipse([pt(-4.2, my + 2.4)[0], pt(-4.2, my + 2.4)[1], pt(4.2, my + 6.4)[0], pt(4.2, my + 6.4)[1]], fill=(251, 113, 133, 255))
        elif is_curious:
            _draw_thick_quad(draw, pt(-4.5, my + 0.6), pt(0.5, my - 1.0), pt(5.2, my + 0.4), ink, mw, steps=8)
        else:
            _draw_thick_quad(draw, pt(-7.0, my - 0.2), pt(0.0, my + 4.2), pt(7.0, my - 0.2), ink, mw, steps=10)
    else:
        ow = min(10.5, 4.8 + lv * 6.0)
        oh = min(9.0, 2.6 + lv * 6.8)
        m_pts = (
            _quad_pts(pt(-ow, my - oh * 0.45), pt(0, my - oh * 0.85), pt(ow, my - oh * 0.45), 10)
            + _quad_pts(pt(ow, my - oh * 0.45), pt(0, my + oh * 1.25), pt(-ow, my - oh * 0.45), 12)
        )
        _draw_poly_with_outline(draw, m_pts, (148, 38, 56, 255), ink, max(2, int(2.1 * unit)))
        if oh > 3.2:
            draw.polygon([pt(-ow * 0.65, my - oh * 0.42), pt(ow * 0.65, my - oh * 0.42), pt(ow * 0.55, my - oh * 0.05), pt(-ow * 0.55, my - oh * 0.05)], fill=white)
        if oh > 4.0:
            t_tl, t_br = pt(-ow * 0.52, my + oh * 0.14), pt(ow * 0.52, my + oh * 0.82)
            draw.ellipse([t_tl[0], t_tl[1], t_br[0], t_br[1]], fill=(251, 113, 133, 255))

    # =========================================================================
    # 8. RAMBUT DEPAN SHONEN ANIME BERLAPIS (Cambang Runcing + 6 Poni Dinamis + Kilau Halus + Ahoge!)
    # =========================================================================
    front_hair = (
        # Mahkota atas kepala dengan sedikit volume spiky anime
        _cubic_pts(pt(-35, hy - 4), pt(-37, hy - 42), pt(37, hy - 42), pt(35, hy - 4), 24)
        # Cambang kanan pendek runcing di depan telinga (gaya anime pria modern)
        + [
            pt(36, hy + 8),
            pt(31, hy + 17),
            pt(29, hy + 3),
            pt(26, hy - 11),
            # 6 poni runcing asimetris yang rapi
            pt(20, hy - 2),
            pt(17, hy - 15),
            pt(9, hy - 2),
            pt(5, hy - 17),
            pt(-3, hy - 1),
            pt(-8, hy - 17),
            pt(-16, hy - 3),
            pt(-21, hy - 15),
            pt(-26, hy - 10),
            # Cambang kiri pendek runcing di depan telinga
            pt(-29, hy + 3),
            pt(-31, hy + 17),
            pt(-36, hy + 8),
        ]
    )
    _draw_poly_with_outline(draw, front_hair, hair_base, ink, ink_w)

    # Kilau "Angel-Ring" anime ramping & halus
    for sx0, sx1, sy_hi in ((-20, -9, hy - 22), (-3, 7, hy - 24), (12, 21, hy - 21)):
        _draw_thick_quad(draw, pt(sx0, sy_hi + 1.5), pt((sx0 + sx1) / 2, sy_hi - 1.5), pt(sx1, sy_hi + 1.5), hair_shine, max(2, int(2.2 * unit)), steps=8)

    # Ahoge (helai rambut puncak bergoyang hidup!)
    ahoge_sway = math.sin(phase_t * math.pi * 2.0) * 3.5
    ahoge_pts = (
        _quad_pts(pt(-1, hy - 33), pt(9 + ahoge_sway, hy - 50), pt(22 + ahoge_sway, hy - 41), 10)
        + _quad_pts(pt(22 + ahoge_sway, hy - 41), pt(10 + ahoge_sway, hy - 42), pt(5, hy - 32), 10)
    )
    _draw_poly_with_outline(draw, ahoge_pts, hair_base, ink, max(2, int(ink_w * 0.85)))

    # =========================================================================
    # 9. EMOTE ANIME HIDUP DI SEKITAR KEPALA
    # =========================================================================
    emote_bob = math.sin(phase_t * math.pi * 2.0) * 2.2
    f_emote = ImageFont.truetype(font_path, max(18, int(16.0 * unit))) if font_path else ImageFont.load_default()
    if is_shocked or is_worried:
        # Tetes keringat anime di pelipis
        d_pts = _quad_pts(pt(22, hy - 14 + emote_bob * 0.4), pt(27.5, hy - 3 + emote_bob * 0.4), pt(22, hy + 1 + emote_bob * 0.4), 10) + _quad_pts(pt(22, hy + 1 + emote_bob * 0.4), pt(16.5, hy - 3 + emote_bob * 0.4), pt(22, hy - 14 + emote_bob * 0.4), 10)
        _draw_poly_with_outline(draw, d_pts, (56, 189, 248, 255), ink, max(2, int(1.6 * unit)))
        dc = pt(20.6, hy - 4.5 + emote_bob * 0.4)
        draw.ellipse([dc[0] - 1.2 * unit, dc[1] - 1.8 * unit, dc[0] + 1.2 * unit, dc[1] + 1.8 * unit], fill=white)
    elif is_idea:
        bc = pt(facing_dir * 44.0, hy - 22.0 + emote_bob)
        br_r = 7.2 * unit
        draw.ellipse([bc[0] - br_r, bc[1] - br_r, bc[0] + br_r, bc[1] + br_r], fill=(253, 224, 71, 255), outline=ink, width=max(3, int(2.0 * unit)))
        draw.ellipse([bc[0] - br_r * 0.45, bc[1] - br_r * 0.45, bc[0] + br_r * 0.1, bc[1] + br_r * 0.1], fill=(255, 255, 240, 255))
        draw.rectangle([bc[0] - 2.6 * unit, bc[1] + 6.2 * unit, bc[0] + 2.6 * unit, bc[1] + 9.6 * unit], fill=(100, 116, 139, 255), outline=ink, width=max(2, int(1.4 * unit)))
    elif is_curious:
        qc = pt(facing_dir * 42.0, hy - 18.0 + emote_bob)
        tb = draw.textbbox((0, 0), "?", font=f_emote)
        draw.text((qc[0] - (tb[2] - tb[0]) / 2 - tb[0], qc[1] - (tb[3] - tb[1]) / 2 - tb[1]), "?", font=f_emote, fill=(253, 224, 71, 255), stroke_width=max(3, int(2.4 * unit)), stroke_fill=ink)
    elif is_enth or is_happy_arc:
        for sx_u, sy_u, sr_u in (
            (facing_dir * 42.0, hy - 20.0 + emote_bob, 6.8),
            (-facing_dir * 38.0, hy - 26.0 - emote_bob * 0.7, 4.6),
        ):
            sc = pt(sx_u, sy_u)
            sr = sr_u * unit
            star = [
                (sc[0], sc[1] - sr),
                (sc[0] + sr * 0.28, sc[1] - sr * 0.28),
                (sc[0] + sr, sc[1]),
                (sc[0] + sr * 0.28, sc[1] + sr * 0.28),
                (sc[0], sc[1] + sr),
                (sc[0] - sr * 0.28, sc[1] + sr * 0.28),
                (sc[0] - sr, sc[1]),
                (sc[0] - sr * 0.28, sc[1] - sr * 0.28),
            ]
            draw.polygon(star, fill=(253, 224, 71, 255), outline=ink)
    elif is_auth:
        ec_m = pt(facing_dir * 42.0, hy - 18.0 + emote_bob)
        tb = draw.textbbox((0, 0), "!", font=f_emote)
        draw.text((ec_m[0] - (tb[2] - tb[0]) / 2 - tb[0], ec_m[1] - (tb[3] - tb[1]) / 2 - tb[1]), "!", font=f_emote, fill=(245, 158, 11, 255), stroke_width=max(3, int(2.4 * unit)), stroke_fill=ink)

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
    untuk maskot Anime 2D v3.0 yang di-overlay FFmpeg di atas video Ghibli!
    """
    try:
        from PIL import Image  # type: ignore  # noqa: F401
    except Exception:
        return None

    frame_specs = [
        (0.05, False, 0.0, 0.00),
        (0.55, False, -2.5, 0.09),
        (0.92, False, -4.5, 0.18),
        (0.45, False, -2.0, 0.27),
        (0.85, False, -4.0, 0.36),
        (0.20, False, -0.8, 0.45),
        (0.70, True, -3.0, 0.54),
        (0.95, False, -4.2, 0.63),
        (0.35, False, -1.6, 0.72),
        (0.80, False, -3.5, 0.81),
        (0.15, False, -0.6, 0.90),
        (0.60, False, -2.5, 0.96),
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
