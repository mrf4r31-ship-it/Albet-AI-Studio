"""
Albet AI Studio v4.0 — Korean Manhwa / Webtoon Charismatic Young Man Mascot Renderer (Python/Pillow).
100% sinkron dengan `drawChibiComicMascot` di frontend Vercel (`src/features/office/puppet-engine.ts`):
- Proporsi pria muda Korean Manhwa modern (waist-up three-quarter view, bahu bidang, leher atletis proporsional, rahang tajam, 5 jari anatomis)
- Bebas elemen chibi/kekanak-kanakan (tanpa blush pipi, tanpa kepala kebesaran, tanpa mata bulat besar)
- Identitas khas: rambut messy dark navy-black berlapis + 1 ahoge hidup, mata biru safir tajam bercahaya, hoodie biru royal ("ALBET STUDIO" statis tajam), jaket outer dark teal disampirkan santai di bahu
- Ekspresi default cool & karismatik (subtle confident smirk) + 8 variasi emosi dewasa/manhwa
- Animasi 24fps halus (subtle breathing bahu, kedipan mata mulus, goyangan rambut & ahoge, gestur menunjuk halus, lip-sync rapi, latar transparan RGBA)
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any


# =============================================================================
# KONFIGURASI PROMPT AI IMAGE & VIDEO MASKOT (KOREAN MANHWA v4.0)
# =============================================================================
MANHWA_MASCOT_BASE_IMAGE_PROMPT = (
    "High-end Korean manhwa webtoon character art, waist-up shot of a cool charismatic young man mascot "
    "facing slightly three-quarter toward the camera. Messy dark navy-black hair with a signature ahoge strand, "
    "sharp glowing sapphire blue eyes, confident subtle smirk, clean sharp jawline. Wearing a royal blue hoodie "
    "with crisp, flat, legible white bold text 'ALBET STUDIO' centered on the chest, layered under a stylish "
    "dark teal open jacket draped naturally over his shoulders. Anatomically accurate broad shoulders and "
    "detailed hands, one hand raised in a relaxed confident pointing gesture to the side, natural fabric folds. "
    "Clean bold lineart, polished cel-shading with subtle cinematic rim lighting, isolated on a solid flat "
    "chroma green background, masterpiece, ultra-detailed."
)

MANHWA_MASCOT_NEGATIVE_PROMPT = (
    "chibi, big head, childish, blush, kawaii, bad anatomy, deformed hands, extra fingers, fused fingers, "
    "messy text, misspelled text, warped letters, cluttered background, blurry, lowres, sketch, 3d render, watermark"
)

MANHWA_MASCOT_MOTION_PROMPT = (
    "Smooth 2D manhwa anime animation. The cool young man speaks confidently with subtle natural lip movement, "
    "expressive eyebrow raises, and smooth eye blinking. His messy dark hair and ahoge gently sway, and he makes "
    "a smooth, relaxed hand gesture pointing to the side while shifting his weight slightly. The 'ALBET STUDIO' "
    "text on his blue hoodie remains completely sharp, static, and undistorted. Locked-off camera, fluid 24fps "
    "motion, consistent lineart."
)

MANHWA_MASCOT_MOTION_STRENGTH = 0.40  # Rentang ideal 0.30–0.50 agar wajah & teks hoodie tetap stabil
MANHWA_MASCOT_FPS = 24
MANHWA_MASCOT_CHROMA_KEY_HEX = "#00B140"

_ASSET_DIR = Path(__file__).resolve().parent / "assets"
_MANHWA_SPRITE_CACHE: dict[str, Any] = {}

MANHWA_GESTURE_NAMES = ("point", "crossed", "thinking", "idea", "thumbsup", "shocked")


def resolve_manhwa_gesture(
    emotion: str = "conversational",
    scene_index: int = 0,
    gesture_override: str | None = None,
) -> str:
    """Memilih 1 dari 6 gesture Korean Manhwa (point, crossed, thinking, idea, thumbsup, shocked) agar karakter tidak monoton."""
    if gesture_override and gesture_override in MANHWA_GESTURE_NAMES:
        return gesture_override
    emo = (emotion or "conversational").lower()
    if emo in {"shocked", "surprised", "worried", "empathetic"}:
        return "shocked"
    if emo == "curious":
        return "thinking"
    if emo == "idea":
        return "idea"
    if emo == "authoritative":
        return "crossed" if (scene_index % 2 == 0) else "point"
    if emo in {"enthusiastic", "happy"}:
        return "thumbsup" if (scene_index % 2 == 0) else "idea"
    # Default conversational / wink: rotasi anti-monoton lintas scene!
    cycle = ("point", "idea", "crossed", "thumbsup", "thinking")
    return cycle[abs(int(scene_index)) % len(cycle)]


def _load_manhwa_master_sprite(facing_dir: int, gesture: str = "point") -> tuple[Any | None, bool]:
    """
    Memuat & men-cache cutout RGBA resolusi tinggi Maskot Korean Manhwa v4.0 untuk 6 gesture.
    Mengembalikan (sprite_image, is_flipped_coords) agar koordinat mata/mulut tetap presisi.
    """
    g = gesture if gesture in MANHWA_GESTURE_NAMES else "point"
    if g == "point":
        side = "left" if facing_dir < 0 else "right"
        key = f"point_{side}"
        asset_path = _ASSET_DIR / f"mascot-manhwa-{side}.png"
        is_flipped = facing_dir < 0
    else:
        key = g
        asset_path = _ASSET_DIR / f"mascot-manhwa-{g}.png"
        is_flipped = False

    if key in _MANHWA_SPRITE_CACHE:
        return _MANHWA_SPRITE_CACHE[key], is_flipped
    if not asset_path.exists():
        # Fallback ke point sprite bila gesture spesifik tidak ditemukan
        if g != "point":
            return _load_manhwa_master_sprite(facing_dir, "point")
        return None, is_flipped
    try:
        from PIL import Image  # type: ignore

        im = Image.open(asset_path).convert("RGBA")
        _MANHWA_SPRITE_CACHE[key] = im
        return im, is_flipped
    except Exception:
        return None, is_flipped


def _render_manhwa_master_rig_frame(
    base_sprite: Any,
    size_w: int,
    size_h: int,
    emotion: str,
    mouth_level: float,
    blink_amt: float,
    facing_dir: int,
    bounce_px: float,
    phase_t: float,
    chroma_bg_hex: str | None,
    is_flipped: bool = False,
    gesture: str = "point",
) -> Any:
    """
    Live2D-style 24fps Rig di atas cutout masterpiece Korean Manhwa v4.0 (6 gesture dinamis):
    - Subtle breathing (skala vertikal mikro 1.0..1.012 jangkar bawah, teks ALBET STUDIO tetap tajam!)
    - Smooth natural eye-blink (kelopak mata turun mulus tepat di koordinat mata safir)
    - Real-time lip-sync mouth (default mempertahankan ekspresi asli, saat bicara terbuka proporsional)
    - Micro sway & aksen emosi minimalis (curious '?', idea spark, charismatic wink)
    """
    from PIL import Image, ImageDraw, ImageFilter, ImageFont  # type: ignore

    sw, sh = base_sprite.size
    work = base_sprite.copy()
    draw = ImageDraw.Draw(work)

    emo = (emotion or "conversational").lower()
    is_curious = emo == "curious"
    is_idea = emo == "idea"
    is_wink = emo == "wink"

    # Koordinat terkalibrasi dari referensi 764x1024 (hanya mirror bila sprite benar-benar di-flip horizontal!)
    if not is_flipped:
        eye_boxes = [
            (0.382, 0.259, 0.474, 0.291),  # Mata kiri (viewer left)
            (0.525, 0.258, 0.615, 0.290),  # Mata kanan (viewer right)
        ]
        mouth_cx = 0.502
    else:
        eye_boxes = [
            (1.0 - 0.615, 0.258, 1.0 - 0.525, 0.290),
            (1.0 - 0.474, 0.259, 1.0 - 0.382, 0.291),
        ]
        mouth_cx = 1.0 - 0.502
    # Pose shocked memiliki mulut terbuka sedikit lebih rendah ~0.367
    mouth_cy = 0.366 if gesture == "shocked" else 0.360

    # 1. Seamless Live2D Eye Blink / Charismatic Wink (HANYA mengganti piksel bola mata terang; poni rambut gelap TETAP di depan!)
    wpx = work.load()
    ink_eye = (15, 19, 32, 255)

    for idx_e, (ex0_r, ey0_r, ex1_r, ey1_r) in enumerate(eye_boxes):
        is_wink_eye = is_wink and ((facing_dir < 0 and idx_e == 0) or (facing_dir >= 0 and idx_e == 1))
        e_blink = 1.0 if is_wink_eye else blink_amt
        if e_blink > 0.08:
            x0, y0 = int(ex0_r * sw), int(ey0_r * sh)
            x1, y1 = int(ex1_r * sw), int(ey1_r * sh)
            ey_h = max(1, y1 - y0)
            drop_y = int(y0 + ey_h * min(1.0, e_blink * 1.08))
            # Ambil sampel warna kulit kelopak presis dari pipi tepat di bawah mata (tidak pernah terlalu gelap!)
            sample_y = min(sh - 1, y1 + int(sh * 0.014))
            sample_x = max(0, min(sw - 1, (x0 + x1) // 2))
            sr, sg, sb, _ = wpx[sample_x, sample_y]
            lid_col = (min(255, int(sr * 0.98)), min(255, int(sg * 0.97)), min(255, int(sb * 0.96)), 255)

            # Ganti HANYA piksel terang mata (sklera putih / iris biru safir) di area kelopak turun — poni rambut hitam tetap utuh!
            cx_e = (x0 + x1) * 0.5
            rx_e = max(1.0, (x1 - x0) * 0.52)
            cy_e = (y0 + y1) * 0.52
            ry_e = max(1.0, ey_h * 0.56)
            for py_i in range(max(0, y0), min(sh, drop_y + 2)):
                for px_i in range(max(0, x0 - 1), min(sw, x1 + 2)):
                    # Cek masuk dalam kontur almond mata
                    nx = (px_i - cx_e) / rx_e
                    ny = (py_i - cy_e) / ry_e
                    if nx * nx + ny * ny <= 1.15:
                        r, g, b, a = wpx[px_i, py_i]
                        # Abaikan piksel tinta rambut/alis gelap (luma rendah); timpa sklera/iris biru/tepi mata
                        is_eye_or_lash_interior = (r > 105 or g > 105 or b > 120) or (py_i > y0 + ey_h * 0.30 and py_i < drop_y - 1)
                        if a > 120 and is_eye_or_lash_interior:
                            wpx[px_i, py_i] = lid_col

            # Gambar garis bulu mata melengkung rapi di tepi kelopak yang turun
            lash_pts = _quad_pts(
                (x0 + 2, drop_y - 1.0),
                ((x0 + x1) * 0.5, drop_y + (2.4 if e_blink > 0.72 else -1.2)),
                (x1 - 2, drop_y - 1.0),
                12,
            )
            _draw_thick_curve(draw, lash_pts, ink_eye, max(3, int(round(sw * 0.0072))))

    # 2. Real-Time Lip-Sync Mouth (saat diam/jeda = 100% mempertahankan smirk asli!)
    ml = max(0.0, min(1.0, float(mouth_level)))
    if ml >= 0.08:
        mcx, mcy = mouth_cx * sw, mouth_cy * sh
        # Sampel warna kulit dagu tepat di atas mulut agar tambalan 100% menyatu (NOL cincin kecoklatan!)
        sx_m = max(0, min(sw - 1, int(mcx)))
        sy_m = max(0, min(sh - 1, int(mcy - sh * 0.019)))
        mr, mg, mb, _ = wpx[sx_m, sy_m]
        skin_mouth_match = (mr, mg, mb, 255)

        # Gunakan transparent-skin (mr, mg, mb, 0) bukan black-transparent agar GaussianBlur 100% bebas halo abu-abu!
        patch = Image.new("RGBA", (sw, sh), (mr, mg, mb, 0))
        pd = ImageDraw.Draw(patch)
        pw = sw * 0.056
        ph = sh * 0.011
        pd.ellipse([mcx - pw, mcy - ph, mcx + pw, mcy + ph], fill=skin_mouth_match)
        patch = patch.filter(ImageFilter.GaussianBlur(radius=2.2))
        work = Image.alpha_composite(work, patch)
        draw = ImageDraw.Draw(work)

        # Mulut berbicara Korean Manhwa proporsional ramping mengikuti amplitudo suara (ml)
        mw = sw * (0.023 + ml * 0.017)
        mh = sh * (0.005 + ml * 0.013)
        m_pts = [
            (mcx - mw, mcy - mh * 0.15),
            (mcx - mw * 0.42, mcy - mh * 0.80),
            (mcx + mw * 0.42, mcy - mh * 0.80),
            (mcx + mw, mcy - mh * 0.15),
            (mcx + mw * 0.56, mcy + mh * 0.90),
            (mcx - mw * 0.56, mcy + mh * 0.90),
        ]
        _draw_poly_with_outline(draw, m_pts, (108, 34, 48, 255), (26, 22, 34, 255), max(2, int(round(sw * 0.0048))))
        if ml > 0.28:
            teeth = [
                (mcx - mw * 0.54, mcy - mh * 0.64),
                (mcx + mw * 0.54, mcy - mh * 0.64),
                (mcx + mw * 0.44, mcy - mh * 0.12),
                (mcx - mw * 0.44, mcy - mh * 0.12),
            ]
            draw.polygon(teeth, fill=(252, 252, 255, 255))
        if ml > 0.52:
            tongue = [
                (mcx - mw * 0.34, mcy + mh * 0.32),
                (mcx + mw * 0.34, mcy + mh * 0.32),
                (mcx + mw * 0.26, mcy + mh * 0.78),
                (mcx - mw * 0.26, mcy + mh * 0.78),
            ]
            draw.polygon(tongue, fill=(182, 72, 86, 255))

    # 3. Subtle Breathing (skala mikro vertikal dari bawah) + Micro Sway (24fps fluid, teks hoodie tetap tajam!)
    breath_scale = 1.0 + math.sin(phase_t * math.pi * 2.0) * 0.011
    sway_x = math.sin(phase_t * math.pi * 2.0 - 0.5) * max(1.0, size_w * 0.006)
    tilt_deg = math.sin(phase_t * math.pi * 2.0 + 0.3) * 0.55

    # Skala proporsional muat rapi di (size_w, size_h) dengan jangkar bawah
    fit_scale = min((size_w * 0.96) / sw, (size_h * 0.98) / sh)
    target_w = max(16, int(round(sw * fit_scale)))
    target_h = max(16, int(round(sh * fit_scale * breath_scale)))
    resized = work.resize((target_w, target_h), Image.Resampling.LANCZOS)
    if abs(tilt_deg) > 0.08:
        resized = resized.rotate(tilt_deg, resample=Image.Resampling.BICUBIC, expand=True)

    bg_fill = _hex_rgba(chroma_bg_hex, 255) if chroma_bg_hex else (0, 0, 0, 0)
    out = Image.new("RGBA", (size_w, size_h), bg_fill)
    px = int(round((size_w - resized.width) / 2.0 + sway_x))
    py = int(round(size_h - resized.height + bounce_px + 2))
    layer = Image.new("RGBA", (size_w, size_h), (0, 0, 0, 0))
    layer.paste(resized, (px, py), resized)
    out = Image.alpha_composite(out, layer)

    # 4. Aksen Emosi Minimalis Elegan (Curious "?" / Idea Spark)
    if is_curious or is_idea:
        od = ImageDraw.Draw(out)
        font_fp = _find_bold_font()
        em_bob = math.sin(phase_t * math.pi * 2.0) * 2.5
        ex_m = int(size_w * (0.20 if facing_dir < 0 else 0.80))
        ey_m = int(size_h * 0.24 + em_bob)
        if is_curious:
            f_q = ImageFont.truetype(font_fp, max(22, int(size_w * 0.11))) if font_fp else ImageFont.load_default()
            tb = od.textbbox((0, 0), "?", font=f_q)
            od.text(
                (ex_m - (tb[2] - tb[0]) / 2 - tb[0], ey_m - (tb[3] - tb[1]) / 2 - tb[1]),
                "?",
                font=f_q,
                fill=(56, 189, 248, 255),
                stroke_width=max(3, int(size_w * 0.015)),
                stroke_fill=(15, 20, 34, 255),
            )
        elif is_idea:
            sr = max(10.0, size_w * 0.055)
            star = [
                (ex_m, ey_m - sr), (ex_m + sr * 0.22, ey_m - sr * 0.22),
                (ex_m + sr, ey_m), (ex_m + sr * 0.22, ey_m + sr * 0.22),
                (ex_m, ey_m + sr), (ex_m - sr * 0.22, ey_m + sr * 0.22),
                (ex_m - sr, ey_m), (ex_m - sr * 0.22, ey_m - sr * 0.22),
            ]
            od.polygon(star, fill=(250, 204, 21, 255), outline=(15, 20, 34, 255))

    return out


def get_manhwa_mascot_prompt_pack(
    channel_name: str = "ALBET STUDIO",
    motion_strength: float = MANHWA_MASCOT_MOTION_STRENGTH,
) -> dict[str, Any]:
    """Mengembalikan paket prompt AI Image/Video Maskot Korean Manhwa v4.0 yang terstandar."""
    clean_brand = (channel_name or "ALBET STUDIO").strip().upper()[:22] or "ALBET STUDIO"
    clamped_strength = round(max(0.30, min(0.50, float(motion_strength))), 2)
    return {
        "style": "korean_manhwa_v4",
        "base_image_prompt": MANHWA_MASCOT_BASE_IMAGE_PROMPT.replace("ALBET STUDIO", clean_brand),
        "negative_prompt": MANHWA_MASCOT_NEGATIVE_PROMPT,
        "motion_prompt": MANHWA_MASCOT_MOTION_PROMPT.replace("ALBET STUDIO", clean_brand),
        "motion_strength": clamped_strength,
        "fps": MANHWA_MASCOT_FPS,
        "chroma_key_hex": MANHWA_MASCOT_CHROMA_KEY_HEX,
    }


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


def _draw_tapered_limb(
    draw: Any,
    a: tuple[float, float],
    b: tuple[float, float],
    r_a: float,
    r_b: float,
    fill: tuple[int, int, int, int],
    shade: tuple[int, int, int, int],
    outline: tuple[int, int, int, int],
    ink_w: int,
) -> None:
    """Menggambar segmen lengan anatomis berbentuk kapsul meruncing (tidak pernah menyilang/melintir)."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    dist = max(1e-5, math.hypot(dx, dy))
    nx, ny = -dy / dist, dx / dist

    p1 = (a[0] + nx * r_a, a[1] + ny * r_a)
    p2 = (b[0] + nx * r_b, b[1] + ny * r_b)
    p3 = (b[0] - nx * r_b, b[1] - ny * r_b)
    p4 = (a[0] - nx * r_a, a[1] - ny * r_a)

    # Bulatan sendi halus + badan segmen
    draw.ellipse([a[0] - r_a, a[1] - r_a, a[0] + r_a, a[1] + r_a], fill=fill, outline=outline, width=ink_w)
    draw.ellipse([b[0] - r_b, b[1] - r_b, b[0] + r_b, b[1] + r_b], fill=fill, outline=outline, width=ink_w)
    draw.polygon([p1, p2, p3, p4], fill=fill)
    # Cel-shading bawah segmen
    m1 = (a[0] - nx * r_a * 0.2, a[1] - ny * r_a * 0.2)
    m2 = (b[0] - nx * r_b * 0.2, b[1] - ny * r_b * 0.2)
    draw.polygon([m1, m2, p3, p4], fill=shade)
    draw.line([p1, p2], fill=outline, width=ink_w)
    draw.line([p4, p3], fill=outline, width=ink_w)


def _draw_manhwa_pointing_hand(
    draw: Any,
    wrist_u: tuple[float, float],
    pointing_dir: int,
    pt_fn: Any,
    unit: float,
    skin: tuple[int, int, int, int],
    skin_shade: tuple[int, int, int, int],
    ink: tuple[int, int, int, int],
    ink_w: int,
) -> None:
    """Menggambar tangan 5 jari pria muda Korean Manhwa yang ramping & anatomis (telunjuk menunjuk santai, 3 jari menekuk natural, ibu jari rapi)."""
    wx, wy = wrist_u
    d = float(pointing_dir)
    s = 0.86  # Skala tangan ramping proporsional pria muda

    def hp(dx_u: float, dy_u: float) -> tuple[float, float]:
        return pt_fn(wx + d * dx_u * s, wy + dy_u * s)

    # 1. Jari manis & kelingking menekuk di belakang telapak
    ring_pts = [hp(9.5, 4.4), hp(16.2, 5.5), hp(15.0, 9.2), hp(8.8, 8.2)]
    _draw_poly_with_outline(draw, ring_pts, skin_shade, ink, max(2, int(ink_w * 0.80)))

    pinky_pts = [hp(7.8, 7.8), hp(13.5, 8.8), hp(12.2, 12.0), hp(6.8, 10.6)]
    _draw_poly_with_outline(draw, pinky_pts, skin_shade, ink, max(2, int(ink_w * 0.78)))

    # 2. Telapak tangan metakarpal proporsional
    palm_pts = (
        _quad_pts(hp(-2.0, -4.6), hp(4.8, -6.5), hp(12.6, -4.8), 8)
        + [hp(16.0, -0.4), hp(14.6, 6.2), hp(7.8, 9.2), hp(-2.2, 5.6)]
    )
    _draw_poly_with_outline(draw, palm_pts, skin, ink, max(2, int(ink_w * 0.86)))
    draw.polygon([hp(-1.0, 2.8), hp(11.4, 3.2), hp(7.8, 8.6), hp(-1.8, 5.2)], fill=skin_shade)

    # 3. Jari tengah menekuk santai
    mid_pts = [hp(11.2, 0.8), hp(19.0, 1.8), hp(18.0, 5.6), hp(10.6, 4.8)]
    _draw_poly_with_outline(draw, mid_pts, skin, ink, max(2, int(ink_w * 0.82)))

    # 4. Jari telunjuk panjang lurus santai menunjuk ke samping
    idx_pts = [
        hp(10.2, -4.8),
        hp(23.6, -7.0),
        hp(30.4, -6.5),
        hp(30.8, -3.8),
        hp(23.0, -2.2),
        hp(10.8, -0.5),
    ]
    _draw_poly_with_outline(draw, idx_pts, skin, ink, max(2, int(ink_w * 0.85)))
    draw.line([hp(21.0, -6.2), hp(20.8, -3.5)], fill=skin_shade, width=max(2, int(1.0 * unit)))

    # 5. Ibu jari natural rileks di tepi atas telapak
    thumb_pts = (
        _quad_pts(hp(2.2, -4.6), hp(7.2, -11.4), hp(13.2, -10.8), 8)
        + _quad_pts(hp(13.2, -10.8), hp(14.5, -7.8), hp(9.6, -3.2), 8)
    )
    _draw_poly_with_outline(draw, thumb_pts, skin, ink, max(2, int(ink_w * 0.85)))


def render_chibi_mascot_frame(
    size_w: int = 340,
    size_h: int = 440,
    emotion: str = "conversational",
    mouth_level: float = 0.0,
    blink: bool | float = False,
    facing_dir: int = -1,
    bounce_px: float = 0.0,
    channel_name: str = "ALBET STUDIO",
    shirt_color: str = "#2563EB",
    hair_color: str = "#111827",
    accessory: str = "backpack",
    phase_t: float = 0.0,
    chroma_bg_hex: str | None = None,
    gesture: str | None = None,
    scene_index: int = 0,
) -> Any:
    """
    Merender 1 frame PIL.Image RGBA transparan (atau chroma key bila chroma_bg_hex diisi)
    untuk Maskot Pria Muda Korean Manhwa v4.0 (Live2D-style rig 6 gesture dinamis di atas cutout masterpiece,
    dengan fallback prosedural 2x supersampled bila aset belum ada).
    """
    from PIL import Image, ImageDraw, ImageFont  # type: ignore

    blink_amt_norm = float(blink) if isinstance(blink, (int, float)) and not isinstance(blink, bool) else (1.0 if blink else 0.0)
    blink_amt_norm = max(0.0, min(1.0, blink_amt_norm))

    # Jalur Utama: Cutout Masterpiece Korean Manhwa v4.0 (6 Gesture Dinamis) + Live2D Blink, Lip-Sync & Breathing
    clean_brand_chk = (channel_name or "ALBET STUDIO").strip().upper()
    if clean_brand_chk in {"", "ALBET STUDIO"}:
        resolved_gesture = resolve_manhwa_gesture(emotion, scene_index, gesture)
        master_sprite, is_flipped = _load_manhwa_master_sprite(facing_dir, resolved_gesture)
        if master_sprite is not None:
            return _render_manhwa_master_rig_frame(
                base_sprite=master_sprite,
                size_w=size_w,
                size_h=size_h,
                emotion=emotion,
                mouth_level=mouth_level,
                blink_amt=blink_amt_norm,
                facing_dir=facing_dir,
                bounce_px=bounce_px,
                phase_t=phase_t,
                chroma_bg_hex=chroma_bg_hex,
                is_flipped=is_flipped,
                gesture=resolved_gesture,
            )

    ss = 2
    W, H = size_w * ss, size_h * ss
    bg_fill = _hex_rgba(chroma_bg_hex, 255) if chroma_bg_hex else (0, 0, 0, 0)
    img = Image.new("RGBA", (W, H), bg_fill)
    draw = ImageDraw.Draw(img)

    # Proporsi Korean Manhwa pria muda (waist-up ~198u, bahu bidang ~108u, leher proporsional atletis!)
    unit = min(H * 0.94 / 200.0, W * 0.94 / 172.0)
    cx = W * (0.55 if facing_dir < 0 else 0.45)
    base_y = H * 0.992 + bounce_px * ss

    # Gerakan 24fps halus: subtle breathing di bahu, ayunan rambut & ahoge, gestur tangan mulus
    breath_y = math.sin(phase_t * math.pi * 2.0) * 1.15
    weight_x = math.sin(phase_t * math.pi * 2.0 - 0.5) * 0.60
    hair_sway = math.sin(phase_t * math.pi * 2.0 + 0.4) * 2.2
    gesture_sway = math.sin(phase_t * math.pi * 2.0 - 0.8) * 1.9
    head_bob = math.sin(phase_t * math.pi * 2.0 - 0.35) * 0.65

    # Palet Korean Manhwa modern (cel-shading tajam, cinematic rim light, ZERO blush!)
    ink = (18, 22, 38, 255)
    white = (255, 255, 255, 255)
    skin = (248, 220, 198, 255)
    skin_shade = (221, 178, 149, 255)
    skin_deep = (190, 142, 114, 255)

    hoodie = _hex_rgba(shirt_color)      # Royal blue (#2563EB)
    hoodie_mid = (max(0, int(hoodie[0] * 0.80)), max(0, int(hoodie[1] * 0.80)), max(0, int(hoodie[2] * 0.90)), 255)
    hoodie_dark = (max(0, int(hoodie[0] * 0.54)), max(0, int(hoodie[1] * 0.58)), max(0, int(hoodie[2] * 0.74)), 255)

    teal = (15, 92, 100, 255)            # Jaket outer dark teal disampirkan santai di bahu
    teal_dark = (9, 58, 66, 255)
    teal_deep = (6, 38, 46, 255)
    teal_rim = (56, 186, 194, 255)

    hair_base = _hex_rgba(hair_color) if hair_color and hair_color.upper() != "#111827" else (18, 24, 42, 255)
    hair_dark = (max(0, hair_base[0] - 9), max(0, hair_base[1] - 11), max(0, hair_base[2] - 16), 255)
    hair_shine = (min(255, hair_base[0] + 50), min(255, hair_base[1] + 72), min(255, hair_base[2] + 108), 255)

    ink_w = max(3, int(round(1.95 * unit)))
    d = float(facing_dir)

    def pt_body(x_u: float, y_u: float) -> tuple[float, float]:
        return (cx + (x_u + weight_x) * unit, base_y + (y_u + breath_y) * unit)

    def pt_head(x_u: float, y_u: float) -> tuple[float, float]:
        return (cx + (x_u + weight_x * 0.85) * unit, base_y + (y_u + breath_y * 0.72 + head_bob) * unit)

    blink_amt = float(blink) if isinstance(blink, (int, float)) and not isinstance(blink, bool) else (1.0 if blink else 0.0)
    blink_amt = max(0.0, min(1.0, blink_amt))

    emo = (emotion or "conversational").lower()
    is_shocked = emo in {"shocked", "surprised"}
    is_worried = emo in {"worried", "empathetic"}
    is_curious = emo == "curious"
    is_idea = emo == "idea"
    is_enth = emo == "enthusiastic"
    is_happy = emo == "happy"
    is_wink = emo == "wink"
    is_auth = emo == "authoritative"

    hy = -144.0  # Proporsi leher & kepala atletis Korean Manhwa (menyatu mulus tanpa celah!)
    turn = d * 3.6

    # =========================================================================
    # 1. BELAKANG JAKET DARK TEAL (FLOWING SHOULDER-DRAPED COAT)
    # =========================================================================
    cape_back = (
        _quad_pts(pt_body(-54, -98), pt_body(-64, -46), pt_body(-60, 4), 10)
        + [pt_body(60, 4)]
        + _quad_pts(pt_body(60, 4), pt_body(64, -46), pt_body(54, -98), 10)
    )
    _draw_poly_with_outline(draw, cape_back, teal_deep, ink, ink_w)

    # =========================================================================
    # 2. RAMBUT BELAKANG MESSY TAPERED (TENGKUK RAMPING MANHWA, BUKAN BOB!)
    # =========================================================================
    back_hair = (
        _cubic_pts(pt_head(-21, hy - 14), pt_head(-14, hy - 34), pt_head(14, hy - 34), pt_head(21, hy - 14), 12)
        + [
            pt_head(24 + hair_sway * 0.20, hy - 4),
            pt_head(21 + hair_sway * 0.25, hy + 8),
            pt_head(23 + hair_sway * 0.30, hy + 15),   # Ujung rambut tengkuk runcing
            pt_head(14 + hair_sway * 0.20, hy + 19),
            pt_head(11, hy + 25),
            pt_head(4, hy + 20),
            pt_head(-4, hy + 20),
            pt_head(-11, hy + 25),
            pt_head(-14 - hair_sway * 0.20, hy + 19),
            pt_head(-23 - hair_sway * 0.30, hy + 15),
            pt_head(-21 - hair_sway * 0.25, hy + 8),
            pt_head(-24 - hair_sway * 0.20, hy - 4),
        ]
    )
    _draw_poly_with_outline(draw, back_hair, hair_dark, ink, ink_w)

    # =========================================================================
    # 3. HOODIE BIRU ROYAL (DADA BIDANG + TEKS "ALBET STUDIO" STATIS TAJAM)
    # =========================================================================
    hood_back = (
        _quad_pts(pt_body(-23, -104), pt_body(-28, -118), pt_body(-10, -115), 8)
        + _quad_pts(pt_body(-10, -115), pt_body(0, -112), pt_body(10, -115), 6)
        + _quad_pts(pt_body(10, -115), pt_body(28, -118), pt_body(23, -104), 8)
        + [pt_body(18, -94), pt_body(-18, -94)]
    )
    _draw_poly_with_outline(draw, hood_back, hoodie_dark, ink, ink_w)

    torso_pts = [
        pt_body(-17, -108),
        pt_body(-40 - d * 2.0, -100),
        pt_body(-41 - d * 1.2, -48),
        pt_body(-36, 4),
        pt_body(36, 4),
        pt_body(41 - d * 1.2, -48),
        pt_body(40 - d * 2.0, -100),
        pt_body(17, -108),
    ]
    _draw_poly_with_outline(draw, torso_pts, hoodie, ink, ink_w)

    # Cel-shading dada & rusuk (bersih di tengah untuk teks "ALBET STUDIO")
    draw.polygon([pt_body(-38, -94), pt_body(-27, -92), pt_body(-24, 4), pt_body(-35, 4)], fill=hoodie_mid)
    draw.polygon([pt_body(38, -94), pt_body(27, -92), pt_body(24, 4), pt_body(35, 4)], fill=hoodie_mid)
    _draw_thick_quad(draw, pt_body(-24, -78), pt_body(-18, -74), pt_body(-15, -70), hoodie_dark, max(2, int(1.2 * unit)), steps=8)
    _draw_thick_quad(draw, pt_body(24, -78), pt_body(18, -74), pt_body(15, -70), hoodie_dark, max(2, int(1.2 * unit)), steps=8)
    _draw_thick_quad(draw, pt_body(-18, -16), pt_body(-2, -19), pt_body(15, -15), hoodie_dark, max(2, int(1.3 * unit)), steps=8)

    # Kerah hoodie V-lipat + tali hoodie putih rapi di atas area teks
    collar_l = [pt_body(-17, -109), pt_body(-22, -96), pt_body(-5, -89), pt_body(2, -95), pt_body(-10, -106)]
    collar_r = [pt_body(17, -109), pt_body(22, -96), pt_body(5, -89), pt_body(-2, -95), pt_body(10, -106)]
    _draw_poly_with_outline(draw, collar_l, hoodie_mid, ink, max(2, int(ink_w * 0.85)))
    _draw_poly_with_outline(draw, collar_r, hoodie, ink, max(2, int(ink_w * 0.85)))

    for sx_d, bend in ((-7.2, -1.5), (7.2, 1.3)):
        _draw_thick_quad(draw, pt_body(sx_d, -92), pt_body(sx_d + bend, -83), pt_body(sx_d + bend * 0.7, -75), (241, 245, 249, 255), max(2, int(1.8 * unit)), steps=8)
        tip_p = pt_body(sx_d + bend * 0.7, -75)
        draw.ellipse([tip_p[0] - 1.3 * unit, tip_p[1] - 1.3 * unit, tip_p[0] + 1.3 * unit, tip_p[1] + 1.3 * unit], fill=(203, 213, 225, 255), outline=ink, width=max(1, int(0.8 * unit)))

    # TEKS "ALBET STUDIO" TEBAL PUTIH TAJAM & STATIS DI DADA HOODIE
    brand = (channel_name or "ALBET STUDIO").strip().upper()[:22] or "ALBET STUDIO"
    brand_words = brand.split()
    lines = [" ".join(brand_words[: len(brand_words) // 2]), " ".join(brand_words[len(brand_words) // 2 :])] if len(brand_words) >= 2 else [brand]
    font_path = _find_bold_font()
    f_size = max(14, int(round((9.6 if len(lines) == 2 else 8.8) * unit)))
    font_shirt = ImageFont.truetype(font_path, f_size) if font_path else ImageFont.load_default()
    chest_cx_u = turn * 0.35
    chest_y_u = -54.0 if len(lines) == 2 else -51.0
    for idx_l, ln in enumerate(lines):
        tb = draw.textbbox((0, 0), ln, font=font_shirt)
        tw, th = tb[2] - tb[0], tb[3] - tb[1]
        pos_c = pt_body(chest_cx_u, chest_y_u + idx_l * 11.2)
        tx = pos_c[0] - tw / 2.0 - tb[0]
        ty = pos_c[1] - th / 2.0 - tb[1]
        draw.text((tx, ty + max(1.0, 0.9 * unit)), ln, font=font_shirt, fill=(18, 36, 98, 225))
        draw.text((tx, ty), ln, font=font_shirt, fill=white)

    # =========================================================================
    # 4. LENGAN BELAKANG (RILEKS) & LENGAN DEPAN ATAS (DI BALIK JAKET TEAL)
    # =========================================================================
    # Lengan sisi belakang (rileks di samping pinggang)
    _draw_tapered_limb(
        draw,
        pt_body(-d * 34, -84),
        pt_body(-d * 42, -30),
        8.5 * unit,
        7.5 * unit,
        hoodie_mid,
        hoodie_dark,
        ink,
        ink_w,
    )
    _draw_tapered_limb(
        draw,
        pt_body(-d * 42, -30),
        pt_body(-d * 38, 4),
        7.4 * unit,
        6.8 * unit,
        hoodie_mid,
        hoodie_dark,
        ink,
        ink_w,
    )

    # =========================================================================
    # 5. LENGAN ATAS DEPAN (DI BALIK JAKET BAHU) + JAKET OUTER DARK TEAL DRAPED
    # =========================================================================
    sh_pt = pt_body(d * 34.0, -82.0)
    if is_curious:
        elbow_u = (d * 40.0, -48.0 + gesture_sway * 0.35)
        wrist_u = (d * 17.0, -96.0 + gesture_sway * 0.55)
    else:
        point_y = -62.0 if (is_auth or is_idea or is_enth) else -54.0
        elbow_u = (d * 38.0, -36.0 + gesture_sway * 0.30)
        wrist_u = (d * 56.0, point_y + gesture_sway * 0.70)

    # Lengan atas hoodie diletakkan di bawah jaket dark teal agar tampak alami keluar dari balik sampiran jaket!
    _draw_tapered_limb(draw, sh_pt, pt_body(*elbow_u), 8.2 * unit, 7.3 * unit, hoodie, hoodie_mid, ink, ink_w)

    # Panel kiri & kanan jaket outer dark teal disampirkan santai di bahu bidang
    jacket_l = (
        _quad_pts(pt_body(-16, -110), pt_body(-38, -111), pt_body(-56, -96), 10)
        + _quad_pts(pt_body(-56, -96), pt_body(-64, -52), pt_body(-58, 4), 10)
        + [pt_body(-30, 4), pt_body(-28, -54), pt_body(-23, -94)]
    )
    _draw_poly_with_outline(draw, jacket_l, teal, ink, ink_w)

    jacket_r = (
        _quad_pts(pt_body(16, -110), pt_body(38, -111), pt_body(56, -96), 10)
        + _quad_pts(pt_body(56, -96), pt_body(64, -52), pt_body(58, 4), 10)
        + [pt_body(30, 4), pt_body(28, -54), pt_body(23, -94)]
    )
    _draw_poly_with_outline(draw, jacket_r, teal, ink, ink_w)

    # Lapel kerah tajam & bayangan lipatan jaket
    lapel_l = [pt_body(-16, -110), pt_body(-29, -92), pt_body(-36, -64), pt_body(-26, -50), pt_body(-23, -94)]
    lapel_r = [pt_body(16, -110), pt_body(29, -92), pt_body(36, -64), pt_body(26, -50), pt_body(23, -94)]
    _draw_poly_with_outline(draw, lapel_l, teal_dark, ink, max(2, int(ink_w * 0.85)))
    _draw_poly_with_outline(draw, lapel_r, teal_dark, ink, max(2, int(ink_w * 0.85)))

    draw.polygon([pt_body(-57, -84), pt_body(-46, -80), pt_body(-44, 4), pt_body(-56, 4)], fill=teal_dark)
    draw.polygon([pt_body(57, -84), pt_body(46, -80), pt_body(44, 4), pt_body(56, 4)], fill=teal_dark)
    # Garis lipatan kain diagonal elegan + cinematic rim light bahu
    _draw_thick_quad(draw, pt_body(-46, -52), pt_body(-40, -30), pt_body(-37, -6), teal_deep, max(2, int(1.4 * unit)), steps=8)
    _draw_thick_quad(draw, pt_body(46, -52), pt_body(40, -30), pt_body(37, -6), teal_deep, max(2, int(1.4 * unit)), steps=8)
    _draw_thick_quad(draw, pt_body(-24, -109), pt_body(-42, -106), pt_body(-54, -95), teal_rim, max(2, int(2.2 * unit)), steps=8)
    _draw_thick_quad(draw, pt_body(24, -109), pt_body(42, -106), pt_body(54, -95), teal_rim, max(2, int(2.2 * unit)), steps=8)

    # =========================================================================
    # 6. LENGAN BAWAH (KELUAR ALAMI DARI BALIK JAKET) + TANGAN 5 JARI ANATOMIS
    # =========================================================================
    if is_curious:
        _draw_tapered_limb(draw, pt_body(*elbow_u), pt_body(*wrist_u), 7.2 * unit, 6.0 * unit, hoodie, hoodie_mid, ink, ink_w)
        wx, wy = wrist_u
        chin_hand = [
            pt_body(wx - d * 4.5, wy + 2),
            pt_body(wx - d * 9.5, wy - 10),
            pt_body(wx - d * 5.0, wy - 16),
            pt_body(wx + d * 2.5, wy - 10),
            pt_body(wx + d * 5.0, wy + 1),
        ]
        _draw_poly_with_outline(draw, chin_hand, skin, ink, max(2, int(ink_w * 0.85)))
    else:
        _draw_tapered_limb(draw, pt_body(*elbow_u), pt_body(*wrist_u), 7.4 * unit, 5.8 * unit, hoodie, hoodie_mid, ink, ink_w)
        wx, wy = wrist_u
        cuff = [
            pt_body(wx - d * 4.2, wy - 5.8),
            pt_body(wx + d * 1.4, wy - 5.4),
            pt_body(wx + d * 1.4, wy + 5.8),
            pt_body(wx - d * 4.2, wy + 6.2),
        ]
        _draw_poly_with_outline(draw, cuff, hoodie_mid, ink, max(2, int(ink_w * 0.85)))
        _draw_manhwa_pointing_hand(draw, wrist_u, facing_dir, pt_body, unit, skin, skin_shade, ink, ink_w)

    # =========================================================================
    # 7. LEHER ATLETIS PROPORSIONAL (MENYATU MULUS DI BELAKANG DAGU!)
    # =========================================================================
    neck_pts = [
        pt_head(-8.2, hy + 10.0),   # Masuk tinggi di belakang dagu -> NOL celah garis potong!
        pt_body(-10.0, -102.0),
        pt_body(0.0, -93.0),
        pt_body(10.0, -102.0),
        pt_head(8.2, hy + 10.0),
    ]
    _draw_poly_with_outline(draw, neck_pts, skin, ink, max(2, int(ink_w * 0.88)))
    # Bayangan rahang melengkung tegas jatuh ke leher + tulang selangka
    neck_sh = [
        pt_head(-8.0, hy + 12.0),
        pt_head(-7.8, hy + 28.0),
        pt_head(turn * 0.6, hy + 32.5),
        pt_head(7.8, hy + 27.5),
        pt_head(8.0, hy + 12.0),
    ]
    draw.polygon(neck_sh, fill=skin_shade)
    draw.line([pt_body(-6.2, -104), pt_body(-2.0, -98)], fill=skin_deep, width=max(2, int(1.1 * unit)))
    draw.line([pt_body(6.2, -104), pt_body(2.0, -98)], fill=skin_deep, width=max(2, int(1.1 * unit)))

    # =========================================================================
    # 8. WAJAH KOREAN MANHWA (RAHANG TEGAS, TANPA BLUSH, THREE-QUARTER VIEW)
    # =========================================================================
    ear_back_x = -d * 17.8 + turn * 0.20
    ear_front_x = d * 16.0 + turn * 0.20
    for ex_e, rx_e in ((ear_back_x, 4.0), (ear_front_x, 3.0)):
        ec = pt_head(ex_e, hy + 4.0)
        draw.ellipse([ec[0] - rx_e * unit, ec[1] - 6.2 * unit, ec[0] + rx_e * unit, ec[1] + 6.2 * unit], fill=skin, outline=ink, width=max(2, int(ink_w * 0.80)))
        draw.arc([ec[0] - rx_e * 0.45 * unit, ec[1] - 3.2 * unit, ec[0] + rx_e * 0.45 * unit, ec[1] + 3.0 * unit], 30, 210, fill=skin_shade, width=max(2, int(1.1 * unit)))

    face_pts = (
        _quad_pts(pt_head(-17.8 + turn * 0.2, hy - 14), pt_head(-17.4 + turn * 0.3, hy + 2), pt_head(-14.2 + turn * 0.5, hy + 13.0), 10)
        + _quad_pts(pt_head(-14.2 + turn * 0.5, hy + 13.0), pt_head(-7.0 + turn * 0.8, hy + 22.0), pt_head(turn * 0.9, hy + 24.4), 10)
        + _quad_pts(pt_head(turn * 0.9, hy + 24.4), pt_head(7.6 + turn * 0.7, hy + 21.8), pt_head(14.4 + turn * 0.4, hy + 12.8), 10)
        + _quad_pts(pt_head(14.4 + turn * 0.4, hy + 12.8), pt_head(17.2 + turn * 0.2, hy + 2), pt_head(17.5 + turn * 0.1, hy - 14), 10)
        + _quad_pts(pt_head(17.5 + turn * 0.1, hy - 14), pt_head(0, hy - 24), pt_head(-17.8 + turn * 0.2, hy - 14), 10)
    )
    _draw_poly_with_outline(draw, face_pts, skin, ink, ink_w)

    # Cel-shading bidang samping rahang (maskulin, ZERO blush!)
    jaw_sh_side = -d
    jaw_sh = [
        pt_head(jaw_sh_side * 16.8 + turn * 0.2, hy - 5),
        pt_head(jaw_sh_side * 13.8 + turn * 0.45, hy + 12.0),
        pt_head(turn * 0.9, hy + 23.4),
        pt_head(jaw_sh_side * 10.2 + turn * 0.4, hy + 11.4),
        pt_head(jaw_sh_side * 12.8 + turn * 0.25, hy - 4),
    ]
    draw.polygon(jaw_sh, fill=skin_shade)

    # =========================================================================
    # 9. MATA BIRU SAFIR TAJAM BERCAHAYA (SHARP MANHWA EYES + SMOOTH BLINK)
    # =========================================================================
    eye_y = hy + 0.4
    left_ex = -7.8 + turn * 0.85
    right_ex = 7.8 + turn * 0.85

    for idx_eye, ex in enumerate((left_ex, right_ex)):
        is_wink_eye = is_wink and ((facing_dir < 0 and idx_eye == 0) or (facing_dir > 0 and idx_eye == 1))
        ew = 5.8 if (idx_eye == (0 if facing_dir < 0 else 1)) else 6.4
        eh = (4.3 if is_shocked else 3.4) * (1.0 - blink_amt * 0.88)

        if is_wink_eye or blink_amt > 0.78:
            _draw_thick_quad(draw, pt_head(ex - ew, eye_y + 0.5), pt_head(ex, eye_y + (1.8 if blink_amt > 0.78 else -1.5)), pt_head(ex + ew, eye_y + 0.6), ink, max(3, int(2.2 * unit)), steps=10)
        elif is_happy:
            _draw_thick_quad(draw, pt_head(ex - ew, eye_y + 0.9), pt_head(ex, eye_y - 2.4), pt_head(ex + ew, eye_y + 0.9), ink, max(3, int(2.3 * unit)), steps=10)
        else:
            eye_poly = [
                pt_head(ex - ew, eye_y + 0.4),
                pt_head(ex - ew * 0.35, eye_y - eh),
                pt_head(ex + ew * 0.45, eye_y - eh * 0.92),
                pt_head(ex + ew, eye_y - 0.3),
                pt_head(ex + ew * 0.55, eye_y + eh * 0.85),
                pt_head(ex - ew * 0.5, eye_y + eh * 0.88),
            ]
            draw.polygon(eye_poly, fill=white)
            sclera_sh = [
                pt_head(ex - ew * 0.9, eye_y + 0.1),
                pt_head(ex - ew * 0.35, eye_y - eh),
                pt_head(ex + ew * 0.45, eye_y - eh * 0.92),
                pt_head(ex + ew * 0.92, eye_y - 0.2),
                pt_head(ex + ew * 0.4, eye_y - eh * 0.25),
                pt_head(ex - ew * 0.4, eye_y - eh * 0.25),
            ]
            draw.polygon(sclera_sh, fill=(214, 224, 240, 255))

            gaze_x = d * 0.85
            ir_rx = 2.75 * unit if not is_shocked else 2.1 * unit
            ir_ry = min(eh * 0.92, 2.95) * unit
            ic = pt_head(ex + gaze_x, eye_y + 0.1)
            draw.ellipse([ic[0] - ir_rx, ic[1] - ir_ry, ic[0] + ir_rx, ic[1] + ir_ry], fill=(15, 29, 78, 255))
            draw.ellipse([ic[0] - ir_rx * 0.82, ic[1] - ir_ry * 0.82, ic[0] + ir_rx * 0.82, ic[1] + ir_ry * 0.82], fill=(29, 78, 216, 255))
            draw.ellipse([ic[0] - ir_rx * 0.62, ic[1] - ir_ry * 0.08, ic[0] + ir_rx * 0.62, ic[1] + ir_ry * 0.74], fill=(56, 189, 248, 255))
            draw.ellipse([ic[0] - ir_rx * 0.35, ic[1] - ir_ry * 0.38, ic[0] + ir_rx * 0.35, ic[1] + ir_ry * 0.34], fill=(10, 15, 34, 255))
            draw.ellipse([ic[0] - ir_rx * 0.46, ic[1] - ir_ry * 0.54, ic[0] - ir_rx * 0.08, ic[1] - ir_ry * 0.14], fill=white)

            _draw_thick_quad(draw, pt_head(ex - ew - 0.5, eye_y + 0.3), pt_head(ex, eye_y - eh - 0.6), pt_head(ex + ew + 0.7, eye_y - 0.4), ink, max(3, int(2.45 * unit)), steps=10)
            _draw_thick_quad(draw, pt_head(ex - ew * 0.65, eye_y - eh - 2.0), pt_head(ex, eye_y - eh - 2.8), pt_head(ex + ew * 0.65, eye_y - eh - 1.8), (96, 76, 72, 200), max(1, int(1.0 * unit)), steps=8)
            _draw_thick_quad(draw, pt_head(ex - ew * 0.52, eye_y + eh * 0.88), pt_head(ex, eye_y + eh * 0.96), pt_head(ex + ew * 0.52, eye_y + eh * 0.84), (42, 48, 72, 225), max(2, int(1.05 * unit)), steps=8)

    # Alis tajam maskulin
    brow_y = eye_y - 6.4 - (1.2 if (is_shocked or is_idea or mouth_level > 0.65) else 0.0)
    brow_w = max(3, int(2.05 * unit))
    if is_auth:
        _draw_thick_quad(draw, pt_head(left_ex - 5.6, brow_y - 0.8), pt_head(left_ex, brow_y - 0.3), pt_head(left_ex + 5.2, brow_y + 1.6), ink, brow_w, steps=8)
        _draw_thick_quad(draw, pt_head(right_ex - 5.2, brow_y + 1.6), pt_head(right_ex, brow_y - 0.3), pt_head(right_ex + 5.6, brow_y - 0.8), ink, brow_w, steps=8)
    elif is_curious:
        _draw_thick_quad(draw, pt_head(left_ex - 5.6, brow_y + 0.2), pt_head(left_ex, brow_y - 2.2), pt_head(left_ex + 5.2, brow_y - 0.4), ink, brow_w, steps=8)
        _draw_thick_quad(draw, pt_head(right_ex - 5.2, brow_y + 0.7), pt_head(right_ex, brow_y + 0.2), pt_head(right_ex + 5.6, brow_y + 0.5), ink, brow_w, steps=8)
    elif is_worried:
        _draw_thick_quad(draw, pt_head(left_ex - 5.6, brow_y + 1.1), pt_head(left_ex, brow_y - 0.3), pt_head(left_ex + 5.2, brow_y - 1.3), ink, brow_w, steps=8)
        _draw_thick_quad(draw, pt_head(right_ex - 5.2, brow_y - 1.3), pt_head(right_ex, brow_y - 0.3), pt_head(right_ex + 5.6, brow_y + 1.1), ink, brow_w, steps=8)
    else:
        _draw_thick_quad(draw, pt_head(left_ex - 5.8, brow_y + 0.5), pt_head(left_ex, brow_y - 1.3), pt_head(left_ex + 5.4, brow_y - 0.2), ink, brow_w, steps=8)
        _draw_thick_quad(draw, pt_head(right_ex - 5.4, brow_y - 0.2), pt_head(right_ex, brow_y - 1.3), pt_head(right_ex + 5.8, brow_y + 0.5), ink, brow_w, steps=8)

    # Hidung tajam Korean Manhwa
    nose_x = turn * 1.12
    draw.polygon(
        [pt_head(nose_x - d * 0.4, hy + 2.0), pt_head(nose_x + d * 1.5, hy + 8.6), pt_head(nose_x - d * 1.0, hy + 9.0)],
        fill=skin_shade,
    )
    draw.line([pt_head(nose_x + d * 1.2, hy + 8.3), pt_head(nose_x - d * 0.5, hy + 9.5)], fill=ink, width=max(2, int(1.25 * unit)))

    # Mulut Cool Confident Smirk & Lip-Sync Halus
    mouth_x = turn * 0.92
    mouth_y = hy + 15.2
    if mouth_level >= 0.10:
        mw = (3.9 + mouth_level * 2.2) * unit
        mh = (1.5 + mouth_level * 3.4) * unit
        mc = pt_head(mouth_x, mouth_y + 0.5)
        m_pts = [
            (mc[0] - mw, mc[1] - mh * 0.2),
            (mc[0] - mw * 0.45, mc[1] - mh * 0.85),
            (mc[0] + mw * 0.45, mc[1] - mh * 0.85),
            (mc[0] + mw, mc[1] - mh * 0.2),
            (mc[0] + mw * 0.6, mc[1] + mh * 0.88),
            (mc[0] - mw * 0.6, mc[1] + mh * 0.88),
        ]
        _draw_poly_with_outline(draw, m_pts, (124, 42, 54, 255), ink, max(2, int(1.4 * unit)))
        if mh > 3.0 * unit:
            draw.polygon([(mc[0] - mw * 0.60, mc[1] - mh * 0.65), (mc[0] + mw * 0.60, mc[1] - mh * 0.65), (mc[0] + mw * 0.50, mc[1] - mh * 0.12), (mc[0] - mw * 0.50, mc[1] - mh * 0.12)], fill=white)
        draw.line([pt_head(mouth_x - 2.2, mouth_y + 4.1), pt_head(mouth_x + 2.2, mouth_y + 4.1)], fill=skin_shade, width=max(2, int(1.1 * unit)))
    elif is_shocked or is_worried:
        _draw_thick_quad(draw, pt_head(mouth_x - 4.8, mouth_y + 0.9), pt_head(mouth_x, mouth_y - 0.7), pt_head(mouth_x + 4.8, mouth_y + 0.9), ink, max(2, int(1.65 * unit)), steps=8)
    else:
        # Default Cool Confident Smirk (senyum tipis karismatik!)
        smirk_lift = -2.1 if (is_enth or is_happy or is_wink or is_idea) else -1.5
        _draw_thick_quad(
            draw,
            pt_head(mouth_x - d * 5.4, mouth_y + 0.4),
            pt_head(mouth_x + d * 0.8, mouth_y + 1.0),
            pt_head(mouth_x + d * 6.0, mouth_y + smirk_lift),
            ink,
            max(2, int(1.8 * unit)),
            steps=10,
        )
        draw.line([pt_head(mouth_x - 1.9, mouth_y + 2.9), pt_head(mouth_x + 2.0, mouth_y + 2.7)], fill=skin_shade, width=max(2, int(1.05 * unit)))

    # =========================================================================
    # 10. RAMBUT DEPAN MESSY KOREAN MANHWA BERLAPIS + 1 AHOGE HIDUP
    # =========================================================================
    # Puncak rambut spiky/messy (bukan helm bundar!) + belahan poni modern memperlihatkan mata safir
    front_hair = [
        pt_head(-22, hy - 6),
        pt_head(-23, hy - 18),
        pt_head(-18, hy - 27),
        pt_head(-12, hy - 31),
        pt_head(-7, hy - 28),
        pt_head(-2, hy - 33),
        pt_head(6, hy - 32),
        pt_head(12, hy - 28),
        pt_head(18, hy - 26),
        pt_head(23, hy - 16),
        pt_head(22, hy - 5),
        # Sideburn & poni runcing berayun lembut
        pt_head(23 + hair_sway * 0.20, hy + 4),
        pt_head(18 + hair_sway * 0.25, hy + 11),
        pt_head(16, hy - 2),
        pt_head(12 + hair_sway * 0.25, hy + 0.5),
        pt_head(9, hy - 13),
        pt_head(4 + hair_sway * 0.30, hy - 1.5),
        pt_head(0, hy - 15),
        pt_head(-5 + hair_sway * 0.25, hy + 0.0),
        pt_head(-10, hy - 13),
        pt_head(-15 + hair_sway * 0.20, hy + 1.5),
        pt_head(-17, hy - 2),
        pt_head(-19 - hair_sway * 0.25, hy + 10),
        pt_head(-22 - hair_sway * 0.18, hy + 3),
    ]
    _draw_poly_with_outline(draw, front_hair, hair_base, ink, ink_w)

    # Kilau rambut ramping bergaya webtoon (slim crescent sheen, bukan kotak!)
    _draw_thick_quad(draw, pt_head(-15, hy - 19), pt_head(-8, hy - 23), pt_head(-2, hy - 20), hair_shine, max(2, int(2.1 * unit)), steps=8)
    _draw_thick_quad(draw, pt_head(3, hy - 21), pt_head(10, hy - 23), pt_head(16, hy - 18), hair_shine, max(2, int(2.1 * unit)), steps=8)

    # 1 Helai Ahoge Khas di Puncak Kepala (bergoyang lembut 24fps!)
    ahoge_pts = (
        _quad_pts(pt_head(-1.5, hy - 29), pt_head(7.5 + hair_sway * 1.15, hy - 46), pt_head(20.5 + hair_sway * 1.35, hy - 37), 10)
        + _quad_pts(pt_head(20.5 + hair_sway * 1.35, hy - 37), pt_head(8.5 + hair_sway * 0.95, hy - 39), pt_head(3.5, hy - 28.5), 10)
    )
    _draw_poly_with_outline(draw, ahoge_pts, hair_base, ink, max(2, int(ink_w * 0.85)))

    # =========================================================================
    # 11. AKSEN MINIMALIS ELEGAN (CURIOUS "?" / IDEA SPARK)
    # =========================================================================
    f_emote = ImageFont.truetype(font_path, max(16, int(14.5 * unit))) if font_path else ImageFont.load_default()
    if is_curious:
        qc = pt_head(d * 34.0, hy - 12.0 + head_bob * 0.6)
        tb = draw.textbbox((0, 0), "?", font=f_emote)
        draw.text((qc[0] - (tb[2] - tb[0]) / 2 - tb[0], qc[1] - (tb[3] - tb[1]) / 2 - tb[1]), "?", font=f_emote, fill=(56, 189, 248, 255), stroke_width=max(3, int(2.2 * unit)), stroke_fill=ink)
    elif is_idea:
        sc = pt_head(d * 34.0, hy - 16.0 + head_bob * 0.6)
        sr = 7.2 * unit
        star = [
            (sc[0], sc[1] - sr), (sc[0] + sr * 0.22, sc[1] - sr * 0.22),
            (sc[0] + sr, sc[1]), (sc[0] + sr * 0.22, sc[1] + sr * 0.22),
            (sc[0], sc[1] + sr), (sc[0] - sr * 0.22, sc[1] + sr * 0.22),
            (sc[0] - sr, sc[1]), (sc[0] - sr * 0.22, sc[1] - sr * 0.22),
        ]
        draw.polygon(star, fill=(250, 204, 21, 255), outline=ink)

    return img.resize((size_w, size_h), Image.Resampling.LANCZOS)


def build_chibi_mascot_animation_apng(
    output_path: Path,
    emotion: str = "conversational",
    facing_dir: int = -1,
    channel_name: str = "ALBET STUDIO",
    shirt_color: str = "#2563EB",
    size_w: int = 360,
    size_h: int = 440,
    fps: int = MANHWA_MASCOT_FPS,
    chroma_bg_hex: str | None = None,
    gesture: str | None = None,
    scene_index: int = 0,
) -> Path | None:
    """
    Menghasilkan sprite animasi APNG 24fps halus berlatar transparan RGBA (atau chroma green)
    untuk Maskot Korean Manhwa v4.0 (6 gesture dinamis anti-monoton): subtle breathing bahu,
    kedipan mata mulus, lip-sync rapi, dan teks dada 'ALBET STUDIO' statis tajam.
    """
    try:
        from PIL import Image  # type: ignore  # noqa: F401
    except Exception:
        return None

    target_fps = max(12, min(30, int(fps)))
    total_frames = target_fps  # 1.0 detik loop mulus 24fps (24 frame @ 42ms)
    duration_ms = max(33, int(round(1000.0 / target_fps)))
    active_gesture = resolve_manhwa_gesture(emotion, scene_index, gesture)

    frames = []
    for idx in range(total_frames):
        phase_t = idx / float(total_frames)
        wave1 = 0.5 + 0.5 * math.sin(phase_t * math.pi * 6.0)
        wave2 = 0.5 + 0.5 * math.sin(phase_t * math.pi * 10.0 + 0.9)
        mouth_lv = max(0.0, min(0.92, (wave1 * 0.62 + wave2 * 0.38) - 0.14))
        if phase_t < 0.08 or (0.46 <= phase_t <= 0.54):
            mouth_lv = 0.0

        blink_amt = 0.0
        if 0.64 <= phase_t <= 0.78:
            b_u = (phase_t - 0.64) / 0.14
            blink_amt = math.sin(b_u * math.pi)

        frames.append(
            render_chibi_mascot_frame(
                size_w=size_w,
                size_h=size_h,
                emotion=emotion,
                mouth_level=mouth_lv,
                blink=blink_amt,
                facing_dir=facing_dir,
                bounce_px=0.0,
                channel_name=channel_name,
                shirt_color=shirt_color,
                phase_t=phase_t,
                chroma_bg_hex=chroma_bg_hex,
                gesture=active_gesture,
                scene_index=scene_index,
            )
        )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    frames[0].save(
        str(output_path),
        format="PNG",
        save_all=True,
        append_images=frames[1:],
        duration=duration_ms,
        loop=0,
        disposal=2,
    )
    return output_path if output_path.exists() else None
