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


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    if edge1 <= edge0:
        return 1.0 if x >= edge1 else 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def compute_natural_blink_amount(elapsed_sec: float) -> float:
    """
    Kurva kedipan mata manusiawi yang asimetris & tidak metronomik:
    - Interval organik bervariasi (~3.2s - 4.2s) dengan sesekali double-blink halus
    - Tutup cepat (34% durasi), tahan singkat (12%), buka lambat-lembut ease-out (54%)
    """
    cycle_len = 19.2
    t = max(0.0, float(elapsed_sec)) % cycle_len
    # (start_sec, duration_sec, peak_amount)
    schedule = (
        (3.24, 0.20, 1.00),
        (7.35, 0.20, 1.00),
        (10.55, 0.18, 1.00),
        (14.70, 0.17, 1.00),
        (15.02, 0.20, 0.92),  # Natural subtle double-blink
        (18.30, 0.19, 1.00),
    )
    peak = 0.0
    for start_t, dur_t, max_amp in schedule:
        if start_t <= t <= start_t + dur_t:
            u = (t - start_t) / dur_t
            if u < 0.34:
                c = u / 0.34
                val = c * c * (3.0 - 2.0 * c)
            elif u < 0.46:
                val = 1.0
            else:
                o = (u - 0.46) / 0.54
                val = (1.0 - o) ** 2.35
            peak = max(peak, val * max_amp)
    return max(0.0, min(1.0, peak))


def compute_organic_speech_mouth_level(time_sec: float, duration_sec: float | None = None) -> float:
    """
    Kurva bicara fallback yang natural (suku kata 3-4 Hz + jeda napas antar frasa sehingga mulut
    benar-benar menutup lembut di jeda kata, bukan bergetar cepat terus-menerus).
    """
    t = max(0.0, float(time_sec))
    if duration_sec is not None and duration_sec > 0.5:
        if t < 0.08 or t > duration_sec - 0.22:
            return 0.0
    # Jeda frasa lembut setiap ~1.75 detik (menutup natural ~0.26 detik)
    phrase_phase = t % 1.75
    if phrase_phase > 1.48:
        pause_u = (phrase_phase - 1.48) / 0.27
        phrase_env = 1.0 - math.sin(pause_u * math.pi)
        phrase_env = max(0.0, phrase_env * 0.25)
    else:
        edge_in = _smoothstep(0.0, 0.10, phrase_phase)
        edge_out = 1.0 - _smoothstep(1.36, 1.48, phrase_phase)
        phrase_env = edge_in * edge_out

    syllable = (
        0.52 * (0.5 + 0.5 * math.sin(t * 21.5))
        + 0.30 * (0.5 + 0.5 * math.sin(t * 13.8 + 1.1))
        + 0.18 * (0.5 + 0.5 * math.sin(t * 7.4 + 2.3))
    )
    # Kurva soft-knee agar pembukaan bervariasi antara tertutup, sedang, dan lebar
    shaped = max(0.0, (syllable - 0.24) / 0.76)
    shaped = shaped ** 1.15
    return max(0.0, min(0.92, shaped * phrase_env))


def smooth_mouth_envelope(raw_levels: list[float], attack: float = 0.58, release: float = 0.24) -> list[float]:
    """Asymmetric attack/release smoothing agar rahang membuka responsif & menutup lembut seperti manusia asli."""
    if not raw_levels:
        return []
    out: list[float] = []
    curr = 0.0
    for target in raw_levels:
        t = max(0.0, min(1.0, float(target)))
        alpha = attack if t > curr else release
        curr = curr + (t - curr) * alpha
        out.append(0.0 if curr < 0.015 else round(curr, 4))
    return out


def extract_audio_mouth_envelope_ffmpeg(
    audio_path: Path | None,
    start_sec: float,
    duration_sec: float,
    fps: int = MANHWA_MASCOT_FPS,
    ffmpeg_bin: str | None = None,
) -> list[float] | None:
    """Mengekstrak kurva amplitudo RMS per frame dari file audio VO via FFmpeg agar lip-sync 100% sinkron suara asli."""
    if not audio_path or not audio_path.exists() or duration_sec <= 0.1:
        return None
    import shutil
    import struct
    import subprocess

    ff = ffmpeg_bin or shutil.which("ffmpeg")
    if not ff:
        return None
    sr = 8000
    cmd = [
        ff,
        "-hide_banner",
        "-loglevel",
        "error",
        "-ss",
        f"{max(0.0, start_sec):.3f}",
        "-t",
        f"{duration_sec:.3f}",
        "-i",
        str(audio_path),
        "-ac",
        "1",
        "-ar",
        str(sr),
        "-f",
        "s16le",
        "pipe:1",
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, timeout=15, check=False)
        raw = proc.stdout
        if proc.returncode != 0 or len(raw) < 64:
            return None
        sample_count = len(raw) // 2
        samples = struct.unpack(f"<{sample_count}h", raw[: sample_count * 2])
        total_frames = max(1, int(round(duration_sec * fps)))
        win = max(64, int(round(sr / float(fps))))
        raw_rms: list[float] = []
        for f_idx in range(total_frames):
            s0 = int(f_idx * sr / float(fps))
            s1 = min(sample_count, s0 + win)
            if s0 >= s1:
                raw_rms.append(0.0)
                continue
            acc = 0.0
            for v in samples[s0:s1]:
                nv = v / 32768.0
                acc += nv * nv
            rms = math.sqrt(acc / max(1, s1 - s0))
            norm = max(0.0, min(1.0, (rms - 0.014) * 5.0))
            raw_rms.append(norm)
        # Smoothing 3-tap ringan + asymmetric attack/release agar super fluid tanpa jitter
        blended: list[float] = []
        for i, v in enumerate(raw_rms):
            prev_v = raw_rms[i - 1] if i > 0 else v
            next_v = raw_rms[i + 1] if i + 1 < len(raw_rms) else v
            blended.append(prev_v * 0.20 + v * 0.60 + next_v * 0.20)
        return smooth_mouth_envelope(blended, attack=0.60, release=0.25)
    except Exception:
        return None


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

    # 1. Seamless Anti-Aliased Live2D Eye Blink / Charismatic Wink
    # (HANYA menutup bola mata/iris secara smooth anti-aliased; poni rambut gelap TETAP di depan; kurva bulu mata lerp mulus tanpa snap!)
    wpx = work.load()
    ink_eye = (15, 19, 32, 255)

    for idx_e, (ex0_r, ey0_r, ex1_r, ey1_r) in enumerate(eye_boxes):
        is_wink_eye = is_wink and ((facing_dir < 0 and idx_e == 0) or (facing_dir >= 0 and idx_e == 1))
        e_blink = 1.0 if is_wink_eye else blink_amt
        if e_blink > 0.015:
            x0, y0 = int(ex0_r * sw), int(ey0_r * sh)
            x1, y1 = int(ex1_r * sw), int(ey1_r * sh)
            ey_h = max(2, y1 - y0)
            # Kelopak atas turun halus (~90%), kelopak bawah naik lembut (~12%) saat hampir menutup penuh seperti mata manusia asli
            close_prog = min(1.0, e_blink * 1.03)
            lower_lift = ey_h * 0.12 * (close_prog ** 1.6)
            drop_y = y0 + (ey_h - lower_lift) * close_prog

            # Sampel warna kulit pipi tepat di bawah mata agar warna kelopak 100% menyatu natural
            sample_y = min(sh - 1, y1 + int(sh * 0.014))
            sample_x = max(0, min(sw - 1, (x0 + x1) // 2))
            sr, sg, sb, _ = wpx[sample_x, sample_y]
            lid_top = (min(255, int(sr * 0.99)), min(255, int(sg * 0.98)), min(255, int(sb * 0.97)))
            lid_shadow = (max(0, int(sr * 0.87)), max(0, int(sg * 0.82)), max(0, int(sb * 0.80)))

            # Ganti piksel sklera/iris dengan anti-aliased vertical edge & shadow lipatan kelopak (poni rambut tetap utuh!)
            cx_e = (x0 + x1) * 0.5
            rx_e = max(1.0, (x1 - x0) * 0.53)
            cy_e = (y0 + y1) * 0.52
            ry_e = max(1.0, ey_h * 0.58)
            curve_bend = -1.6 + _smoothstep(0.22, 0.90, e_blink) * 4.2
            py_max = min(sh, int(math.ceil(drop_y + abs(curve_bend) + 4)))

            for py_i in range(max(0, y0 - 1), py_max):
                for px_i in range(max(0, x0 - 2), min(sw, x1 + 3)):
                    nx = (px_i - cx_e) / rx_e
                    ny = (py_i - cy_e) / ry_e
                    ell = nx * nx + ny * ny
                    if ell <= 1.22:
                        # Kurva batas kelopak melengkung mengikuti kontur almond mata
                        local_u = max(-1.0, min(1.0, nx))
                        local_drop = drop_y + curve_bend * (1.0 - local_u * local_u)
                        dist_edge = local_drop - py_i
                        if dist_edge > -1.2:
                            r, g, b, a = wpx[px_i, py_i]
                            is_eye_interior = (r > 102 or g > 102 or b > 118) or (py_i > y0 + ey_h * 0.28 and py_i < local_drop - 1.5)
                            if a > 120 and is_eye_interior:
                                # Anti-alias halus 2.2px di tepi bawah kelopak + tepi almond
                                edge_alpha = max(0.0, min(1.0, (dist_edge + 1.2) / 2.2))
                                ell_alpha = max(0.0, min(1.0, (1.22 - ell) / 0.22))
                                blend_a = edge_alpha * ell_alpha
                                # Sedikit bayangan lembut di tepi atas bulu mata
                                sh_mix = _smoothstep(0.0, 5.0, max(0.0, 5.0 - dist_edge)) * 0.45
                                tr = int(lid_top[0] * (1.0 - sh_mix) + lid_shadow[0] * sh_mix)
                                tg = int(lid_top[1] * (1.0 - sh_mix) + lid_shadow[1] * sh_mix)
                                tb = int(lid_top[2] * (1.0 - sh_mix) + lid_shadow[2] * sh_mix)
                                nr = int(r * (1.0 - blend_a) + tr * blend_a)
                                ng = int(g * (1.0 - blend_a) + tg * blend_a)
                                nb = int(b * (1.0 - blend_a) + tb * blend_a)
                                wpx[px_i, py_i] = (nr, ng, nb, a)

            # Lipatan kelopak atas (subtle crease line) saat mata menutup > 35%
            if e_blink > 0.35:
                crease_a = int(115 * _smoothstep(0.35, 0.85, e_blink))
                crease_layer = Image.new("RGBA", (sw, sh), (0, 0, 0, 0))
                cd = ImageDraw.Draw(crease_layer)
                c_pts = _quad_pts(
                    (x0 + (x1 - x0) * 0.16, drop_y - ey_h * 0.36),
                    (cx_e, drop_y - ey_h * 0.48),
                    (x1 - (x1 - x0) * 0.16, drop_y - ey_h * 0.34),
                    10,
                )
                _draw_thick_curve(cd, c_pts, (lid_shadow[0], lid_shadow[1], lid_shadow[2], crease_a), max(1, int(round(sw * 0.0028))))
                work = Image.alpha_composite(work, crease_layer)
                draw = ImageDraw.Draw(work)

            # Garis bulu mata melengkung smooth-interpolated (ZERO snap!)
            lash_layer = Image.new("RGBA", (sw, sh), (0, 0, 0, 0))
            ld = ImageDraw.Draw(lash_layer)
            lash_alpha = int(255 * _smoothstep(0.015, 0.18, e_blink))
            lash_pts = _quad_pts(
                (x0 + 1.5, drop_y - 0.6),
                (cx_e, drop_y + curve_bend),
                (x1 - 1.5, drop_y - 0.6),
                14,
            )
            _draw_thick_curve(
                ld,
                lash_pts,
                (ink_eye[0], ink_eye[1], ink_eye[2], lash_alpha),
                max(2, int(round(sw * (0.0058 + 0.0018 * e_blink)))),
            )
            work = Image.alpha_composite(work, lash_layer)
            draw = ImageDraw.Draw(work)
            wpx = work.load()

    # 2. Smooth Real-Time Lip-Sync Mouth (transisi fade-in/out mulus tanpa pop + kurva Bezier + variasi viseme!)
    ml = max(0.0, min(1.0, float(mouth_level)))
    if ml >= 0.02:
        mcx, mcy = mouth_cx * sw, mouth_cy * sh
        sx_m = max(0, min(sw - 1, int(mcx)))
        sy_m = max(0, min(sh - 1, int(mcy - sh * 0.019)))
        mr, mg, mb, _ = wpx[sx_m, sy_m]

        # Fade-in halus patch kulit dari 0.02..0.16 sehingga bibir tertutup -> terbuka 100% seamless tanpa pop!
        patch_alpha = _smoothstep(0.02, 0.16, ml)
        patch = Image.new("RGBA", (sw, sh), (mr, mg, mb, 0))
        pd = ImageDraw.Draw(patch)
        pw = sw * 0.058
        ph = sh * 0.012
        pd.ellipse([mcx - pw, mcy - ph, mcx + pw, mcy + ph], fill=(mr, mg, mb, int(255 * patch_alpha)))
        patch = patch.filter(ImageFilter.GaussianBlur(radius=2.4))
        work = Image.alpha_composite(work, patch)

        # Variasi viseme lembut (A/E lebih lebar, O/U lebih bulat) agar bicara tidak monoton seperti engsel
        viseme = math.sin(phase_t * math.pi * 6.0) * 0.55 + math.sin(phase_t * math.pi * 10.0 + 1.1) * 0.45
        width_mod = 1.0 + viseme * 0.14 * ml
        height_mod = 1.0 - viseme * 0.10 * ml

        open_eased = ml ** 0.88
        mw = sw * (0.021 + open_eased * 0.016) * width_mod
        mh = sh * (0.0018 + open_eased * 0.0145) * height_mod
        jaw_shift = mh * 0.16

        # Kurva Bezier mulut Korean Manhwa lembut (bukan poligon heksagon kaku!)
        upper_curve = _quad_pts((mcx - mw, mcy), (mcx, mcy - mh * 0.68), (mcx + mw, mcy), 14)
        lower_curve = _quad_pts((mcx + mw, mcy), (mcx, mcy + mh * 1.15 + jaw_shift), (mcx - mw, mcy), 14)
        mouth_poly = upper_curve + lower_curve[1:]

        mouth_layer = Image.new("RGBA", (sw, sh), (0, 0, 0, 0))
        md = ImageDraw.Draw(mouth_layer)
        cavity_alpha = int(255 * _smoothstep(0.02, 0.14, ml))
        # Rongga mulut bagian dalam lembut
        md.polygon(mouth_poly, fill=(96, 30, 44, cavity_alpha))

        # Gigi atas fade-in bertahap & pas di bawah bibir atas (bebas kedap-kedip biner!)
        teeth_alpha = _smoothstep(0.20, 0.44, ml)
        if teeth_alpha > 0.01 and mh > 2.0:
            t_top = _quad_pts((mcx - mw * 0.70, mcy - mh * 0.16), (mcx, mcy - mh * 0.56), (mcx + mw * 0.70, mcy - mh * 0.16), 10)
            t_bot = _quad_pts((mcx + mw * 0.62, mcy - mh * 0.02), (mcx, mcy + mh * 0.06), (mcx - mw * 0.62, mcy - mh * 0.02), 10)
            md.polygon(t_top + t_bot, fill=(250, 250, 255, int(245 * teeth_alpha)))

        # Lidah lembut fade-in bertahap di dasar rongga
        tongue_alpha = _smoothstep(0.42, 0.72, ml)
        if tongue_alpha > 0.01 and mh > 3.5:
            tg_top = _quad_pts((mcx - mw * 0.48, mcy + mh * 0.45), (mcx, mcy + mh * 0.22), (mcx + mw * 0.48, mcy + mh * 0.45), 10)
            tg_bot = _quad_pts((mcx + mw * 0.42, mcy + mh * 0.85), (mcx, mcy + mh * 1.02), (mcx - mw * 0.42, mcy + mh * 0.85), 10)
            md.polygon(tg_top + tg_bot, fill=(184, 74, 88, int(235 * tongue_alpha)))

        # Garis bibir atas & bawah rapi (tipis alami, mengikuti garis tinta manhwa)
        lip_lw = max(2, int(round(sw * 0.0040)))
        _draw_thick_curve(md, upper_curve, (24, 20, 32, cavity_alpha), lip_lw)
        _draw_thick_curve(md, lower_curve, (38, 28, 42, int(cavity_alpha * 0.88)), max(1, int(round(lip_lw * 0.82))))

        # Bayangan tipis bawah bibir yang ikut turun bersama rahang
        lip_sh_a = int(95 * patch_alpha)
        sh_pts = _quad_pts(
            (mcx - mw * 0.46, mcy + mh * 1.38 + jaw_shift),
            (mcx, mcy + mh * 1.56 + jaw_shift),
            (mcx + mw * 0.46, mcy + mh * 1.38 + jaw_shift),
            8,
        )
        _draw_thick_curve(md, sh_pts, (max(0, int(mr * 0.78)), max(0, int(mg * 0.70)), max(0, int(mb * 0.68)), lip_sh_a), max(1, int(round(sw * 0.0026))))

        work = Image.alpha_composite(work, mouth_layer)
        draw = ImageDraw.Draw(work)

    # 3. Subtle Breathing + Micro Head-Nod/Emphasis Sinkron Bicara (24fps fluid, teks hoodie tetap tajam!)
    breath_scale = 1.0 + math.sin(phase_t * math.pi * 2.0) * 0.010
    sway_x = math.sin(phase_t * math.pi * 2.0 - 0.5) * max(1.0, size_w * 0.0055)
    speech_tilt = ml * math.sin(phase_t * math.pi * 4.0) * 0.42
    tilt_deg = math.sin(phase_t * math.pi * 2.0 + 0.3) * 0.48 + speech_tilt
    speech_bob = -ml * max(0.8, size_h * 0.0035)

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
    py = int(round(size_h - resized.height + bounce_px + speech_bob + 2))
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
    duration_sec: float | None = None,
    mouth_envelope: list[float] | None = None,
    time_offset_sec: float = 0.0,
) -> Path | None:
    """
    Menghasilkan sprite animasi APNG 24fps halus berlatar transparan RGBA (atau chroma green)
    untuk Maskot Korean Manhwa v4.0:
    - Bila `mouth_envelope` & `duration_sec` disediakan: lip-sync 100% sinkron suara VO asli + kedipan asimetris natural (~3.2-4.2 dtk)
    - Bila `duration_sec` diisi tanpa audio: loop alami 3.8-4.0 detik dengan ritme suku kata & jeda napas + 1 kedipan natural
    - Default tanpa `duration_sec`: 1 detik (24 frame) agar kompatibel penuh dengan pengujian unit & preview cepat.
    """
    try:
        from PIL import Image  # type: ignore  # noqa: F401
    except Exception:
        return None

    target_fps = max(12, min(30, int(fps)))
    eff_dur = float(duration_sec) if (duration_sec is not None and duration_sec > 0.2) else 1.0
    total_frames = max(12, int(round(eff_dur * target_fps)))
    duration_ms = max(33, int(round(1000.0 / target_fps)))
    active_gesture = resolve_manhwa_gesture(emotion, scene_index, gesture)

    # Siapkan kurva mulut halus (audio asli bila ada, atau ritme bicara organik dengan attack/release)
    if mouth_envelope and len(mouth_envelope) > 0:
        env_len = len(mouth_envelope)
        mouth_series = []
        for idx in range(total_frames):
            pos = (idx / float(max(1, total_frames - 1))) * max(0, env_len - 1) if total_frames > 1 else 0.0
            lo = int(math.floor(pos))
            hi = min(env_len - 1, lo + 1)
            frac = pos - lo
            mouth_series.append(mouth_envelope[lo] * (1.0 - frac) + mouth_envelope[hi] * frac)
    else:
        raw_series = [
            compute_organic_speech_mouth_level(idx / float(target_fps), eff_dur if duration_sec is not None else None)
            for idx in range(total_frames)
        ]
        mouth_series = smooth_mouth_envelope(raw_series, attack=0.58, release=0.26)

    frames = []
    for idx in range(total_frames):
        t_local = idx / float(target_fps)
        t_global = time_offset_sec + t_local
        # Fase napas 0..1 setiap ~3.0 detik agar napas & sway tenang, tidak kejang saat durasi panjang
        breath_period = eff_dur if eff_dur <= 1.5 else max(2.6, eff_dur / max(1, round(eff_dur / 3.0)))
        phase_t = (t_local % breath_period) / breath_period
        mouth_lv = mouth_series[idx]

        # Kedipan asimetris natural: saat durasi panjang (>1.5s) ikuti jadwal manusiawi 3.2-4.2s,
        # saat preview 1.0s tetap tampilkan 1 kedipan asimetris mulus di 0.64..0.82
        if eff_dur > 1.5:
            blink_amt = compute_natural_blink_amount(t_global)
        else:
            blink_amt = 0.0
            if 0.64 <= phase_t <= 0.83:
                u = (phase_t - 0.64) / 0.19
                if u < 0.34:
                    c = u / 0.34
                    blink_amt = c * c * (3.0 - 2.0 * c)
                elif u < 0.46:
                    blink_amt = 1.0
                else:
                    o = (u - 0.46) / 0.54
                    blink_amt = (1.0 - o) ** 2.35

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
