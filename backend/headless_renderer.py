"""
Albet AI Studio v1.2 — Headless AI Illustration, Curiosity Thumbnail PNG, & FFmpeg MP4 Renderer.
Berjalan 100% tanpa browser menggunakan Python stdlib (+ FFmpeg / Pillow bila terpasang):
1. Menghasilkan ilustrasi AI tajam per scene (Cloudflare -> Pollinations -> Gemini -> Fallback Lokal)
   dengan prompt terdefinisi, anti-bug anatomi, validasi magic-bytes, & sinkron narasi topik.
2. Merender Thumbnail Penasaran (High-CTR) ke berkas .png nyata (Pillow -> FFmpeg -> Stdlib PNG).
3. Merakit Master Video .mp4 dengan gerak Ken Burns halus, teks layar safe-zone, VO Edge-TTS,
   BGM ducking -18 dB, dan normalisasi -14 LUFS.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from pathlib import Path
from typing import Any

from backend.mood_director import direct_scenes_mood_and_motion
from backend.scene_prompt_director import (
    GLOBAL_NEGATIVE_PROMPT,
    GLOBAL_STYLE_SUFFIX,
    SCENE_DIRECTOR_SYSTEM_PROMPT,
    build_deterministic_scene_direction,
    direct_scene_visual_prompt_with_llm,
    parse_and_validate_scene_director_json,
    sanitize_image_prompt,
)

ROOT_DIR = Path(__file__).resolve().parent.parent

NEGATIVE_PROMPT_DEFAULT = GLOBAL_NEGATIVE_PROMPT

STYLE_PROMPT_MAP: dict[str, str] = {
    "motion_graph": (
        "Modern flat vector editorial illustration in Kurzgesagt style, crisp geometric shapes, "
        "high-contrast cyan violet and warm amber palette on deep dark navy backdrop"
    ),
    "cartoon_2d": (
        "Vibrant 2D storybook cartoon animation illustration, warm bright colors, friendly expressive "
        "character, clean smooth cel-shaded ink outlines"
    ),
    "illustration_3d": (
        "Stylized 3D clay isometric diorama illustration in Pixar miniature aesthetic, smooth matte "
        "soft-touch textures, soft diffused studio rim lighting"
    ),
    "hybrid_talking_head": (
        "Modern studio documentary 2D editorial illustration, rich cinematic teal-and-amber lighting, "
        "crisp foreground subject and clean atmospheric depth"
    ),
    "cinematic_storytelling": (
        "Hand-painted 2D Studio Ghibli anime film still illustration, lush warm painterly background, "
        "warm golden-hour sunlight filtering through soft sunlit cream clouds, cerulean sky and lush sage-emerald tones, "
        "expressive Japanese anime cel-shading with delicate linework, serene nostalgic warm cinematic atmosphere"
    ),
    "whiteboard_doodle": (
        "Expressive hand-drawn minimalist black ink stickman character illustration on crisp warm "
        "off-white sketchbook paper with subtle yellow highlighter accents"
    ),
}

TOPIC_VISUAL_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (
        re.compile(r"(gaji\s+bocor|bocor\s+halus|boros|habis\s+di\s+tengah\s+bulan|belanja\s+impulsif|ludes)", re.I),
        "medium wide shot of an empty leather wallet resting on the left of a wooden desk next to scattered coffee cups and crumpled blank paper sheets with soft shadows, no readable text, dim moody evening lighting",
    ),
    (
        re.compile(r"(investasi|saham|reksadana|dividen|crypto|kripto|trading|emas|aset)", re.I),
        "medium wide shot of a sleek glowing screen with abstract blurred shapes, no readable text, beside stacked brass coins on the upper-left of a dark wooden desk, quiet moody evening study room",
    ),
    (
        re.compile(r"(gaji|uang|keuangan|finansial|rupiah|tabung|menabung|hemat|frugal|utang|boros|budget)", re.I),
        "medium shot of a clear glass savings jar filled with glowing coins on the left of a wooden desk beside a closed minimalist leather notebook, warm amber desk lamp glow in a dim evening room",
    ),
    (
        re.compile(r"(youtube|konten|kreator|thumbnail|viral|algoritma|monetisasi|subscriber|views)", re.I),
        "medium wide shot of a studio condenser microphone beside a laptop with a glowing screen with abstract blurred shapes, no readable text, positioned on the left of a dark desk, moody night studio lighting",
    ),
    (
        re.compile(r"\b(ai|robot|teknologi|coding|koding|otomasi|aplikasi|laptop|komputer)\b", re.I),
        "medium wide shot of an open laptop casting a glowing screen with abstract blurred shapes, no readable text, on the left side of a minimalist dark desk, quiet nocturnal workspace with soft blue ambient light",
    ),
    (
        re.compile(r"(produktivitas|waktu|fokus|belajar|menunda|prokrastinasi|burnout|kebiasaan|habit|rutinitas|pagi)", re.I),
        "medium wide shot of a brass hourglass and steaming ceramic coffee mug on the upper-left of a tidy wooden desk beside a closed book, calm sunlit room with warm morning light rays",
    ),
    (
        re.compile(r"(bisnis|umkm|jualan|omzet|cuan|toko|warung|marketing|ecommerce|shopee|tokopedia)", re.I),
        "wide shot of neatly stacked blank kraft parcels beside a laptop showing a glowing screen with abstract blurred shapes, no readable text, on the left of a workshop desk, warm afternoon moody lighting",
    ),
    (
        re.compile(r"(psikologi|otak|pikiran|stres|overthinking|cemas|manipulasi|karisma|stoik|mental|tidur)", re.I),
        "wide atmospheric shot of a lone figure silhouette sitting thoughtfully on the left by a rain-streaked glass window overlooking blurred city lights, moody deep indigo evening lighting",
    ),
    (
        re.compile(r"(sehat|olahraga|lari|gym|gula|puasa|diet|nutrisi|kopi|makan|jantung)", re.I),
        "wide scenic shot of a lone morning jogger framed on the left along a quiet tree-lined park path, misty dawn golden sunrise rays with cool shadowed foreground",
    ),
    (
        re.compile(r"(sejarah|kerajaan|nusantara|kolonial|perang|kemerdekaan|biografi|tokoh)", re.I),
        "wide cinematic shot of a lone traditional Nusantara wooden sailing ship positioned on the upper-left gliding across calm misty twilight waters, golden-amber sunset clouds",
    ),
    (
        re.compile(r"(horor|misteri|seram|hantu|malam|lorong|konspirasi|aneh|rahasia)", re.I),
        "wide atmospheric shot of an empty dimly lit vintage corridor with a single warm flashlight beam across the upper-left doorway, deep nocturnal shadows filling the bottom-right",
    ),
    (
        re.compile(r"(hp|ponsel|smartphone|scroll|sosmed|tiktok|instagram|begadang)", re.I),
        "medium wide shot of a lone silhouette resting on the upper-left of a dim bedroom illuminated by a small glowing screen with abstract blurred shapes, no readable text, moody midnight blue shadows",
    ),
    (
        re.compile(r"(guru|sekolah|kuliah|kampus|skripsi|sarjana|ijazah|ujian|pendidikan)", re.I),
        "wide shot of a quiet classroom wooden desk on the left holding a neat stack of closed textbooks beside a clean blank chalkboard, warm late-afternoon sunlight beams and soft shadows",
    ),
    (
        re.compile(r"(rumah|properti|kpr|kos|apartemen|mobil|motor|listrik)", re.I),
        "medium shot of a single metallic house key resting on the left of a dark wooden sill overlooking glowing twilight city roofs, moody blue-and-amber dusk lighting",
    ),
)

ID_STOPWORDS = {
    "yang", "dan", "di", "ke", "dari", "untuk", "pada", "dengan", "adalah", "ini", "itu",
    "atau", "jika", "kalau", "akan", "bisa", "agar", "supaya", "tidak", "tak", "dalam",
    "oleh", "sebagai", "tentang", "saat", "ketika", "kamu", "anda", "kita", "mereka",
    "saya", "aku", "lebih", "paling", "sangat", "hanya", "sudah", "belum", "jadi",
    "buat", "bikin", "cara", "tips", "kenapa", "mengapa", "bagaimana", "stop", "lakukan",
    "menjalankan", "mau", "hasil", "cepat", "rahasia", "ternyata", "kesalahan", "fatal",
    "langkah", "kebiasaan", "kecil", "orang", "gagal", "ubah", "sekarang", "hari", "pakai",
    "metode", "lama", "baru", "praktis", "strategi", "bedah", "data", "nyata", "tanda",
    "trik", "diam", "efek", "dampak", "perbandingan", "eksperimen", "pemula", "tanpa",
    "ribet", "hidup", "tenang", "populer", "justru", "sering", "lapangan", "mitos", "mana",
    "terbukti", "jarang", "dibahas", "terasa", "mengubah", "rugi", "sehari", "menit",
    "edisi", "bagian", "langsung", "kunci", "ampuh", "lengkap",
}


def resolve_ffmpeg_bin() -> str | None:
    """Mencari executable ffmpeg di PATH atau lokasi standar WinGet Windows."""
    found = shutil.which("ffmpeg")
    if found:
        return found
    local_app = os.environ.get("LOCALAPPDATA", "").strip()
    if local_app:
        winget_link = Path(local_app) / "Microsoft" / "WinGet" / "Links" / "ffmpeg.exe"
        if winget_link.is_file():
            return str(winget_link)
        pkg_root = Path(local_app) / "Microsoft" / "WinGet" / "Packages"
        if pkg_root.is_dir():
            for cand in sorted(pkg_root.glob("Gyan.FFmpeg*/**/bin/ffmpeg.exe"), reverse=True):
                if cand.is_file():
                    return str(cand)
    return None


def is_valid_raster_image_bytes(data: bytes) -> bool:
    """Validasi magic bytes PNG / JPEG / WebP / GIF agar halaman error HTML tidak dianggap gambar."""
    if not data or len(data) < 16:
        return False
    if data[:4] == b"\x89PNG":
        return True
    if data[:3] == b"\xff\xd8\xff":
        return True
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return True
    if data[:4] == b"GIF8":
        return True
    return False


def extract_topic_visual_english(text: str) -> str:
    """Mengembalikan TEPAT 1 adegan metafora visual konkret Bahasa Inggris (maks 1 fokus utama)."""
    lower = (text or "").lower()
    for pattern, desc in TOPIC_VISUAL_PATTERNS:
        if pattern.search(lower):
            return desc
    return (
        "medium wide shot of a lone thoughtful figure seated on the left of a minimalist dark desk "
        "beside a warm glowing desk lamp, quiet moody evening studio room"
    )


def resolve_ai_target_dimensions(aspect_ratio: str) -> tuple[int, int]:
    """Menjaga rasio asli 16:9 (1024x576) atau 9:16 (576x1024) agar ilustrasi tidak terpotong 1:1."""
    return (576, 1024) if aspect_ratio == "9:16" else (1024, 576)


def build_scene_illustration_prompt(
    theme: str,
    scene: dict[str, Any],
    video_style: str,
    aspect_ratio: str,
    previous_scene: dict[str, Any] | None = None,
) -> str:
    """
    Menyusun prompt ilustrasi scene dengan struktur wajib 4 bagian:
      [Camera Shot & Framing] + [Main Subject & Action] + [Environment/Setting] + [Lighting & Mood]
    Disertai Safe Zone off-center (ruang gelap bersih kanan-bawah untuk maskot ALBET STUDIO & bawah untuk subtitle),
    kontinuitas dari 1 scene sebelumnya, sanitasi anti-kutip/anti-teks, dan GLOBAL_STYLE_SUFFIX otomatis.
    """
    scene_id = str(scene.get("scene_id") or "scene-01")
    narration = str(scene.get("narration") or scene.get("on_screen_text") or theme)
    phase = str(scene.get("phase") or scene.get("scene_type") or "retention")
    existing_en = str(scene.get("image_prompt") or scene.get("visual_prompt") or "").strip()

    directed = build_deterministic_scene_direction(
        scene_id=scene_id,
        narration=narration,
        theme=theme,
        aspect_ratio=aspect_ratio,
        phase=phase,
        previous_scene=previous_scene,
        existing_visual_prompt=existing_en,
    )
    return directed["image_prompt"]


def build_curiosity_thumbnail_prompt(
    theme: str,
    narration: str,
    video_style: str,
    aspect_ratio: str,
    archetype: str = "editorial_cutout",
    custom_visual_prompt: str = "",
) -> str:
    # Pakai gaya ilustrasi stylized super tajam (hindari gaya foto webcam gelap/buram!)
    thumb_style = (
        STYLE_PROMPT_MAP.get(video_style)
        if video_style in ("illustration_3d", "cartoon_2d", "cinematic_storytelling", "motion_graph")
        else STYLE_PROMPT_MAP["cinematic_storytelling"]
    )
    visual_world = (
        custom_visual_prompt.strip()
        if len(custom_visual_prompt.strip()) >= 12
        else extract_topic_visual_english(f"{theme} {narration}")
    )
    is_portrait = aspect_ratio == "9:16"
    if archetype == "split_vs":
        comp = (
            "dramatic high-contrast dual-lighting YouTube thumbnail illustration: left half bathed in tense "
            "crimson-red shadows showing chaos, right half glowing in vibrant golden-emerald clarity showing triumph"
        )
    elif archetype == "proof_magnifier":
        comp = (
            f"high-suspense mystery YouTube thumbnail illustration: dramatic golden spotlight illuminating an intriguing "
            f"glowing focal object of {visual_world} positioned cleanly on the {'lower half' if is_portrait else 'far right half of the frame'}, "
            f"leaving completely clean dark empty background space on the {'upper half' if is_portrait else 'left 45% of the frame'}"
        )
    else:
        comp = (
            f"high-CTR YouTube thumbnail illustration: expressive wide-eyed amazed character and vivid glowing focal object of {visual_world} "
            f"positioned STRICTLY on the {'lower half' if is_portrait else 'right half (x > 52%)'} of the frame, "
            f"leaving completely clean dark uncluttered negative space on the {'upper half' if is_portrait else 'left 45%'} for giant headline typography, "
            "face and subject completely unobstructed on the right side"
        )
    lighting_note = (
        "Rich dramatic golden-amber and electric-cyan studio rim lighting, high micro-contrast readable at tiny phone size"
    )
    raw_thumb_prompt = (
        f"Single full-bleed {'9:16 vertical' if is_portrait else '16:9 widescreen'} YouTube thumbnail artwork. "
        f"{comp}. "
        f"{lighting_note}, "
        "strictly zero text, zero letters, zero words, zero numbers, zero logos, zero watermarks."
    )
    return sanitize_image_prompt(
        raw_thumb_prompt,
        append_style_suffix=True,
        ensure_safe_zone=False,
        max_body_chars=920,
    )


_CF_QUOTA_EXHAUSTED = False


def _fetch_cloudflare_ai_image(
    prompt: str,
    width: int,
    height: int,
    seed: int,
    negative_prompt: str = GLOBAL_NEGATIVE_PROMPT,
) -> bytes | None:
    global _CF_QUOTA_EXHAUSTED
    if _CF_QUOTA_EXHAUSTED or os.environ.get("ALBET_OFFLINE_RENDER", "").strip() == "1":
        return None
    account_id = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip()
    api_token = os.environ.get("CLOUDFLARE_API_TOKEN", "").strip()
    if not (account_id and api_token):
        return None
    w = max(256, min(1024, (width // 8) * 8))
    h = max(256, min(1024, (height // 8) * 8))
    safe_prompt = sanitize_image_prompt(prompt, append_style_suffix=True, ensure_safe_zone=False, max_body_chars=650)
    safe_neg = (negative_prompt or GLOBAL_NEGATIVE_PROMPT).strip()
    # Prioritaskan FLUX.2 Klein 4B & Leonardo Lucid Origin (native 16:9 1024x576, ultra tajam!) lalu FLUX.1-schnell
    models = (
        "@cf/black-forest-labs/flux-2-klein-4b",
        "@cf/leonardo/lucid-origin",
        "@cf/black-forest-labs/flux-1-schnell",
    )
    for model_id in models:
        url = f"https://api.cloudflare.com/client/v4/accounts/{urllib.parse.quote(account_id)}/ai/run/{model_id}"
        if "flux-2" in model_id:
            boundary = "albet_cf_flux2_boundary"
            fields = [
                ("prompt", safe_prompt),
                ("width", str(w)),
                ("height", str(h)),
                ("steps", "4"),
                ("seed", str(seed)),
            ]
            body_parts = [
                f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'
                for k, v in fields
            ]
            body_parts.append(f"--{boundary}--\r\n")
            req = urllib.request.Request(
                url,
                data="".join(body_parts).encode("utf-8"),
                headers={
                    "Authorization": f"Bearer {api_token}",
                    "Content-Type": f"multipart/form-data; boundary={boundary}",
                    "Accept": "application/json,image/png,image/jpeg,*/*",
                },
                method="POST",
            )
        elif "leonardo/" in model_id:
            payload = {
                "prompt": safe_prompt,
                "negative_prompt": safe_neg,
                "width": w,
                "height": h,
                "num_steps": 20,
                "seed": seed,
            }
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Authorization": f"Bearer {api_token}",
                    "Content-Type": "application/json",
                    "Accept": "application/json,image/png,image/jpeg,*/*",
                },
                method="POST",
            )
        else:
            payload = {"prompt": safe_prompt, "steps": 4, "seed": seed}
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Authorization": f"Bearer {api_token}",
                    "Content-Type": "application/json",
                    "Accept": "application/json,image/png,image/jpeg,*/*",
                },
                method="POST",
            )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                ct = (resp.headers.get("Content-Type") or "").lower()
                raw = resp.read()
                if "json" in ct:
                    parsed = json.loads(raw.decode("utf-8", errors="replace"))
                    b64 = (parsed.get("result") or {}).get("image") or parsed.get("image")
                    if isinstance(b64, str) and b64:
                        img_bytes = base64.b64decode(b64)
                        if is_valid_raster_image_bytes(img_bytes):
                            return img_bytes
                elif is_valid_raster_image_bytes(raw):
                    return raw
        except urllib.error.HTTPError as exc:
            if exc.code == 429:
                _CF_QUOTA_EXHAUSTED = True
                return None
            continue
        except Exception:
            continue
    return None


def _trim_pollinations_border_and_watermark(raw: bytes) -> bytes:
    """Pangkas tepi tipis 3% & pojok kanan-bawah 10% agar bebas watermark pollinations.ai & full-bleed."""
    try:
        from io import BytesIO
        from PIL import Image  # type: ignore

        with Image.open(BytesIO(raw)) as img:
            w, h = img.size
            if w < 200 or h < 200:
                return raw
            cropped = img.crop((int(w * 0.03), int(h * 0.03), int(w * 0.97), int(h * 0.89)))
            resized = cropped.resize((w, h), Image.Resampling.LANCZOS).convert("RGB")
            out = BytesIO()
            resized.save(out, format="JPEG", quality=92, optimize=True)
            return out.getvalue()
    except Exception:
        return raw


def _compact_pollinations_prompt(prompt: str) -> str:
    """Memendekkan isi prompt untuk URL Pollinations tanpa pernah memotong GLOBAL_STYLE_SUFFIX."""
    cleaned = re.sub(
        r"^Single full-bleed standalone\s+(?:16:9 widescreen|9:16 vertical)\s+(?:illustration|YouTube thumbnail artwork)[^.]*\.\s*",
        "",
        (prompt or "").strip(),
        flags=re.I,
    )
    max_body = max(120, 455 - len(GLOBAL_STYLE_SUFFIX))
    return sanitize_image_prompt(
        cleaned,
        append_style_suffix=True,
        ensure_safe_zone=False,
        max_body_chars=max_body,
    )


def _fetch_pollinations_image(
    prompt: str,
    width: int,
    height: int,
    seed: int,
    negative_prompt: str = GLOBAL_NEGATIVE_PROMPT,
) -> bytes | None:
    if os.environ.get("ALBET_OFFLINE_RENDER", "").strip() == "1":
        return None
    w = min(1024, max(512, width))
    h = min(1024, max(512, height))
    compact = _compact_pollinations_prompt(prompt)
    encoded = urllib.parse.quote(compact, safe="")
    safe_neg = (negative_prompt or GLOBAL_NEGATIVE_PROMPT).strip()
    api_key = os.environ.get("POLLINATIONS_API_KEY", "").strip()
    bases = (
        [("https://gen.pollinations.ai/image", True), ("https://image.pollinations.ai/prompt", False)]
        if api_key
        else [("https://image.pollinations.ai/prompt", False)]
    )
    models = ("flux", "turbo") if api_key else ("turbo",)
    for base_url, use_auth in bases:
        for model in models:
            for attempt in range(2):
                query = urllib.parse.urlencode(
                    {
                        "width": w,
                        "height": h,
                        "seed": seed + attempt,
                        "model": model,
                        "nologo": "true",
                        "enhance": "false",
                        "negative_prompt": safe_neg,
                    }
                )
                headers = {"Accept": "image/*,*/*;q=0.8", "User-Agent": "AlbetAIStudio/1.3"}
                if use_auth and api_key:
                    headers["Authorization"] = f"Bearer {api_key}"
                req = urllib.request.Request(f"{base_url}/{encoded}?{query}", headers=headers, method="GET")
                try:
                    with urllib.request.urlopen(req, timeout=40) as resp:
                        raw = resp.read()
                        if is_valid_raster_image_bytes(raw):
                            return _trim_pollinations_border_and_watermark(raw)
                except Exception:
                    if attempt == 0:
                        time.sleep(2.0)
                    continue
    return None


def _fetch_gemini_image(
    prompt: str,
    aspect_ratio: str,
    negative_prompt: str = GLOBAL_NEGATIVE_PROMPT,
) -> bytes | None:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key or os.environ.get("ALBET_OFFLINE_RENDER", "").strip() == "1":
        return None
    safe_prompt = sanitize_image_prompt(prompt, append_style_suffix=True, ensure_safe_zone=False, max_body_chars=650)
    safe_neg = (negative_prompt or GLOBAL_NEGATIVE_PROMPT).strip()
    full_gemini_prompt = f"{safe_prompt}. Strictly avoid: {safe_neg}."
    for model in ("gemini-3.1-flash-image", "gemini-3.1-flash-lite-image", "gemini-2.5-flash-image"):
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        gen_cfg: dict[str, Any] = (
            {"responseModalities": ["TEXT", "IMAGE"]}
            if "2.0-flash-exp" in model
            else {"responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": aspect_ratio}}
        )
        req = urllib.request.Request(
            url,
            data=json.dumps({"contents": [{"parts": [{"text": full_gemini_prompt}]}], "generationConfig": gen_cfg}).encode("utf-8"),
            headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=35) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="replace"))
                for cand in data.get("candidates") or []:
                    for part in (cand.get("content") or {}).get("parts") or []:
                        inline = part.get("inlineData") or part.get("inline_data")
                        if isinstance(inline, dict) and isinstance(inline.get("data"), str):
                            raw = base64.b64decode(inline["data"])
                            if is_valid_raster_image_bytes(raw):
                                return raw
        except Exception:
            continue
    return None


def _fetch_huggingface_image(
    prompt: str,
    width: int,
    height: int,
    negative_prompt: str = GLOBAL_NEGATIVE_PROMPT,
) -> bytes | None:
    token = (os.environ.get("HF_TOKEN") or os.environ.get("HUGGINGFACE_TOKEN") or "").strip()
    if not token or os.environ.get("ALBET_OFFLINE_RENDER", "").strip() == "1":
        return None
    w = max(512, min(1024, (width // 8) * 8))
    h = max(512, min(1024, (height // 8) * 8))
    safe_prompt = sanitize_image_prompt(prompt, append_style_suffix=True, ensure_safe_zone=False, max_body_chars=650)
    safe_neg = (negative_prompt or GLOBAL_NEGATIVE_PROMPT).strip()
    for model_id in ("black-forest-labs/FLUX.1-schnell", "stabilityai/stable-diffusion-xl-base-1.0"):
        url = f"https://router.huggingface.co/hf-inference/models/{model_id}"
        params: dict[str, Any] = {"width": w, "height": h}
        if "stable-diffusion" in model_id.lower():
            params["negative_prompt"] = safe_neg
        req = urllib.request.Request(
            url,
            data=json.dumps({"inputs": safe_prompt, "parameters": params}).encode("utf-8"),
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json", "Accept": "image/jpeg,image/png,*/*"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=28) as resp:
                raw = resp.read()
                if is_valid_raster_image_bytes(raw):
                    return raw
        except Exception:
            continue
    return None


def _fetch_aihorde_image(
    prompt: str,
    aspect_ratio: str,
    seed: int,
    negative_prompt: str = GLOBAL_NEGATIVE_PROMPT,
) -> bytes | None:
    """
    AI Horde (https://aihorde.net/api/v2) — persis provider gratis unlimited di Vercel (`api/ai-image.ts`).
    Menggunakan anonymous key resmi `0000000000` (atau AI_HORDE_API_KEY) tanpa kuota harian & tanpa watermark.
    """
    if os.environ.get("ALBET_OFFLINE_RENDER", "").strip() == "1":
        return None
    api_key = os.environ.get("AI_HORDE_API_KEY", "").strip() or "0000000000"
    is_anon = api_key == "0000000000"
    if aspect_ratio == "9:16":
        w, h = (384, 576) if is_anon else (576, 1024)
    else:
        w, h = (576, 384) if is_anon else (1024, 576)
    steps = 16 if is_anon else 20
    safe_prompt = sanitize_image_prompt(prompt, append_style_suffix=True, ensure_safe_zone=False, max_body_chars=540)
    safe_neg = (negative_prompt or GLOBAL_NEGATIVE_PROMPT).strip()

    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "apikey": api_key,
        "Client-Agent": "AlbetAIStudio:5.0:https://albet-ai-studio.vercel.app",
        "User-Agent": "AlbetAIStudio/5.0",
    }
    payload = {
        "prompt": f"{safe_prompt} ### {safe_neg[:420]}",
        "params": {
            "width": w,
            "height": h,
            "steps": steps,
            "cfg_scale": 7,
            "sampler_name": "k_euler_a",
            "karras": True,
            "seed": str(seed),
            "n": 1,
        },
        "nsfw": False,
        "censor_nsfw": True,
        "trusted_workers": False,
        "slow_workers": True,
        "r2": True,
    }
    try:
        req = urllib.request.Request(
            "https://aihorde.net/api/v2/generate/async",
            data=json.dumps(payload).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            submitted = json.loads(resp.read().decode("utf-8", errors="replace"))
        job_id = str(submitted.get("id") or "").strip()
        if not job_id:
            return None
    except Exception:
        return None

    deadline = time.time() + 90.0
    check_headers = {
        "Accept": "application/json",
        "Client-Agent": "AlbetAIStudio:5.0:https://albet-ai-studio.vercel.app",
        "User-Agent": "AlbetAIStudio/5.0",
    }
    while time.time() < deadline:
        time.sleep(2.0)
        try:
            creq = urllib.request.Request(
                f"https://aihorde.net/api/v2/generate/check/{urllib.parse.quote(job_id)}",
                headers=check_headers,
                method="GET",
            )
            with urllib.request.urlopen(creq, timeout=12) as cresp:
                cjson = json.loads(cresp.read().decode("utf-8", errors="replace"))
        except Exception:
            continue
        if cjson.get("faulted") or cjson.get("is_possible") is False:
            return None
        if cjson.get("done"):
            try:
                sreq = urllib.request.Request(
                    f"https://aihorde.net/api/v2/generate/status/{urllib.parse.quote(job_id)}",
                    headers=check_headers,
                    method="GET",
                )
                with urllib.request.urlopen(sreq, timeout=15) as sresp:
                    sjson = json.loads(sresp.read().decode("utf-8", errors="replace"))
                gens = sjson.get("generations") or []
                img_ref = str((gens[0] if gens else {}).get("img") or "").strip()
                if not img_ref:
                    return None
                if img_ref.startswith("http"):
                    ireq = urllib.request.Request(img_ref, headers={"User-Agent": "AlbetAIStudio/5.0"}, method="GET")
                    with urllib.request.urlopen(ireq, timeout=20) as iresp:
                        raw = iresp.read()
                else:
                    raw = base64.b64decode(img_ref)
                if not is_valid_raster_image_bytes(raw):
                    return None
                # Konversi WebP AI Horde ke JPEG 93% agar kompatibel penuh dengan FFmpeg/Pillow
                try:
                    from io import BytesIO
                    from PIL import Image  # type: ignore

                    with Image.open(BytesIO(raw)) as im:
                        out = BytesIO()
                        im.convert("RGB").save(out, format="JPEG", quality=93, optimize=True)
                        return out.getvalue()
                except Exception:
                    return raw
            except Exception:
                return None
    return None


def fetch_best_ai_image_bytes(
    prompt: str,
    width: int,
    height: int,
    aspect_ratio: str,
    seed: int,
    negative_prompt: str = GLOBAL_NEGATIVE_PROMPT,
) -> bytes | None:
    """Mencoba Cloudflare Workers AI -> HuggingFace -> AI Horde (Gratis Unlimited Vercel) -> Pollinations -> Gemini Image."""
    sanitized_prompt = sanitize_image_prompt(
        prompt,
        append_style_suffix=True,
        ensure_safe_zone=False,
        max_body_chars=650,
    )
    safe_neg = (negative_prompt or GLOBAL_NEGATIVE_PROMPT).strip()
    for fn in (
        lambda: _fetch_cloudflare_ai_image(sanitized_prompt, width, height, seed, negative_prompt=safe_neg),
        lambda: _fetch_huggingface_image(sanitized_prompt, width, height, negative_prompt=safe_neg),
        lambda: _fetch_aihorde_image(sanitized_prompt, aspect_ratio, seed, negative_prompt=safe_neg),
        lambda: _fetch_pollinations_image(sanitized_prompt, width, height, seed, negative_prompt=safe_neg),
        lambda: _fetch_gemini_image(sanitized_prompt, aspect_ratio, negative_prompt=safe_neg),
    ):
        img = fn()
        if img and is_valid_raster_image_bytes(img):
            return img
    return None


def _write_minimal_gradient_png(path: Path, width: int, height: int, top_rgb: tuple[int, int, int], bot_rgb: tuple[int, int, int], accent_rgb: tuple[int, int, int]) -> Path:
    """Generator PNG murni Python stdlib berkecepatan tinggi (tanpa Pillow/FFmpeg)."""
    w = max(64, min(320, width))
    h = max(64, min(320, height))
    rows = bytearray()
    bar_x0 = int(w * 0.08)
    bar_x1 = int(w * 0.54)
    glow_x0 = int(w * 0.62)
    glow_x1 = int(w * 0.90)
    bar_y0, bar_y1 = int(h * 0.48), int(h * 0.62)
    glow_y0, glow_y1 = int(h * 0.24), int(h * 0.72)

    for y in range(h):
        t = y / max(1, h - 1)
        base_r = int(top_rgb[0] * (1 - t) + bot_rgb[0] * t)
        base_g = int(top_rgb[1] * (1 - t) + bot_rgb[1] * t)
        base_b = int(top_rgb[2] * (1 - t) + bot_rgb[2] * t)
        row = bytearray([0]) + bytearray((base_r, base_g, base_b)) * w
        if bar_y0 <= y <= bar_y1:
            row[1 + bar_x0 * 3 : 1 + bar_x1 * 3] = bytes(accent_rgb) * (bar_x1 - bar_x0)
        if glow_y0 <= y <= glow_y1:
            glow_rgb = (
                min(255, int(base_r * 0.65 + accent_rgb[0] * 0.35)),
                min(255, int(base_g * 0.65 + accent_rgb[1] * 0.35)),
                min(255, int(base_b * 0.65 + accent_rgb[2] * 0.35)),
            )
            row[1 + glow_x0 * 3 : 1 + glow_x1 * 3] = bytes(glow_rgb) * (glow_x1 - glow_x0)
        rows.extend(row)

    def _chunk(tag: bytes, payload: bytes) -> bytes:
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    idat = zlib.compress(bytes(rows), level=6)
    png_bytes = b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", ihdr) + _chunk(b"IDAT", idat) + _chunk(b"IEND", b"")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png_bytes)
    return path


def _hex_to_rgb(hex_str: str, fallback: tuple[int, int, int] = (250, 204, 21)) -> tuple[int, int, int]:
    cleaned = (hex_str or "").strip().lstrip("#")
    if len(cleaned) == 6:
        try:
            return (int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16))
        except ValueError:
            pass
    return fallback


def _escape_ffmpeg_drawtext(text: str) -> str:
    clean = re.sub(r"[\r\n]+", " ", text or "").strip()
    clean = clean.replace("\\", "\\\\").replace(":", "\\:").replace("'", "")
    return clean


FORBIDDEN_THUMBNAIL_CLICHES_RE = re.compile(
    r"\b(bongkar\s+fakta|bukti\s+nyata|rahasia|salah\s+vs\s+benar|ternyata)\b",
    re.IGNORECASE,
)


def _find_system_bold_font() -> str | None:
    local_app = os.environ.get("LOCALAPPDATA", "")
    user_font_dir = Path(local_app) / "Microsoft" / "Windows" / "Fonts" if local_app else None
    project_font_dir = ROOT_DIR / "backend" / "assets" / "fonts"
    candidates: list[str] = [
        # Prioritas utama: Font modern bold/black (Montserrat Black, Poppins ExtraBold/Black, Anton)
        str(project_font_dir / "Montserrat-Black.ttf"),
        str(project_font_dir / "Poppins-ExtraBold.ttf"),
        str(project_font_dir / "Poppins-Black.ttf"),
        str(project_font_dir / "Anton-Regular.ttf"),
    ]
    if user_font_dir:
        candidates.extend(
            [
                str(user_font_dir / "Montserrat-Black.ttf"),
                str(user_font_dir / "Poppins-ExtraBold.ttf"),
                str(user_font_dir / "Poppins-Black.ttf"),
                str(user_font_dir / "Anton-Regular.ttf"),
            ]
        )
    candidates.extend(
        [
            "C:/Windows/Fonts/Montserrat-Black.ttf",
            "C:/Windows/Fonts/Poppins-ExtraBold.ttf",
            "C:/Windows/Fonts/Anton-Regular.ttf",
            # Fallback geometric modern black/bold sistem (lebih clean daripada Impact kaku)
            "C:/Windows/Fonts/ariblk.ttf",
            "C:/Windows/Fonts/segoeuib.ttf",
            "C:/Windows/Fonts/bahnschrift.ttf",
            "C:/Windows/Fonts/arialbd.ttf",
            "/usr/share/fonts/truetype/montserrat/Montserrat-Black.ttf",
            "/usr/share/fonts/truetype/poppins/Poppins-ExtraBold.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
            "C:/Windows/Fonts/impact.ttf",
        ]
    )
    for fp in candidates:
        if Path(fp).exists():
            return fp
    return None


def _trim_words_clean(text: str, max_chars: int) -> str:
    """Memotong frasa thumbnail secara ketat di batas kata (tidak pernah memotong tengah kata)."""
    clean = re.sub(r"\s+", " ", (text or "")).strip()
    if len(clean) <= max_chars:
        return clean
    words = clean.split(" ")
    kept: list[str] = []
    for w in words:
        candidate = " ".join(kept + [w])
        if len(candidate) <= max_chars:
            kept.append(w)
        else:
            break
    if kept:
        return " ".join(kept)
    return words[0][:max_chars].strip()


DANGLING_THUMBNAIL_CONNECTORS = frozenset(
    {
        "yang", "harus", "bisa", "akan", "untuk", "dengan", "dari", "di", "ke", "dan", "atau",
        "pada", "dalam", "karena", "agar", "supaya", "jika", "kalau", "saat", "ketika", "oleh",
        "sebagai", "tentang", "sebelum", "sesudah", "tapi", "tetapi", "yg", "dgn", "sama",
    }
)
_THUMB_NUMBER_UNITS = frozenset(
    {"juta", "ribu", "miliar", "triliun", "menit", "detik", "jam", "hari", "minggu", "bulan", "tahun", "persen", "kali", "x", "kg", "rb", "jt"}
)
THUMBNAIL_HEADLINE_MIN_WORDS = 3
THUMBNAIL_HEADLINE_MAX_WORDS = 5
THUMBNAIL_HEADLINE_MAX_TOP_CHARS = 26
THUMBNAIL_HEADLINE_MAX_HIGHLIGHT_CHARS = 22
_THUMB_FALLBACK_MAX_WORDS = 8

THUMBNAIL_HEADLINE_RULES = (
    "Tulis SATU frasa pendek yang utuh dan nyambung, lalu pecah jadi dua baris: top_text (pembuka/konteks, ukuran sedang) "
    "dan highlight_text (inti paling kuat/angka/hasil, ukuran raksasa); keduanya dibaca berurutan sebagai satu kalimat. "
    "ATURAN KETAT: (1) Total 3-5 kata gabungan, BUKAN potongan judul video. "
    "(2) Bahasa Indonesia sehari-hari yang tajam & natural, memicu rasa penasaran, dan LANGSUNG berkaitan dengan inti topik/skrip. "
    "(3) DILARANG mengakhiri baris pertama dengan kata sambung/kata bantu: 'yang', 'harus', 'bisa', 'akan', 'untuk', 'dengan', 'dari', 'di', 'ke' "
    "(dan jangan membuka baris kedua dengan kata-kata itu). "
    "(4) DILARANG klise: 'Bongkar Fakta', 'Bukti Nyata', 'Rahasia', 'Salah vs Benar', 'Ternyata'. "
    "(5) Jangan menyalin judul apa adanya dan jangan memutus kalimat di tengah. "
    "Contoh BAGUS: {\"top_text\": \"GAJI 5 JUTA\", \"highlight_text\": \"CEPAT LUDES?\"} | "
    "{\"top_text\": \"KESALAHAN FATAL\", \"highlight_text\": \"ANAK MUDA\"} | "
    "{\"top_text\": \"TRIK NAIK GAJI\", \"highlight_text\": \"2X LIPAT\"}. "
    "Contoh BURUK: {\"top_text\": \"HAL HARUS\", \"highlight_text\": \"BIKIN KAGET!\"} (patah, tidak nyambung, klise)."
)

THUMBNAIL_ANGLE_HINTS = (
    "Curiosity gap: bikin penonton bertanya-tanya hasil/akibatnya.",
    "Kontras: sorot perbedaan sebelum vs sesudah atau masalah vs solusi dari topik ini.",
    "Angka kuat: soroti angka/hasil paling mencolok yang benar-benar ada di topik atau skrip.",
)


def _thumb_tokens(text: str) -> list[str]:
    return [w for w in re.sub(r"\s+", " ", text or "").strip().split(" ") if w]


def _thumb_bare(word: str) -> str:
    return re.sub(r"[^\w]", "", word.lower(), flags=re.UNICODE)


def _thumb_is_connector(word: str) -> bool:
    return _thumb_bare(word) in DANGLING_THUMBNAIL_CONNECTORS


def normalize_thumbnail_headline_part(text: str) -> str:
    cleaned = re.sub(r"[\"\u201c\u201d\u2018\u2019`*_#]", "", text or "")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    cleaned = re.sub(r"^[\s\-\u2013\u2014,;:.]+|[\s\-\u2013\u2014,;:.]+$", "", cleaned)
    return cleaned.upper()


def sanitize_thumbnail_headline_pair(raw_top: str, raw_highlight: str) -> tuple[str, str]:
    """Membersihkan klise & format. TIDAK memotong jumlah kata (pemotongan paksa menghasilkan kalimat patah)."""
    top = normalize_thumbnail_headline_part(FORBIDDEN_THUMBNAIL_CLICHES_RE.sub(" ", raw_top or ""))
    hl = normalize_thumbnail_headline_part(FORBIDDEN_THUMBNAIL_CLICHES_RE.sub(" ", raw_highlight or ""))
    return top, hl


def validate_thumbnail_headline(top: str, highlight: str) -> list[str]:
    """Mengembalikan daftar alasan penolakan (kosong = valid): 3-5 kata utuh, tanpa klise, tanpa kata sambung menggantung."""
    reasons: list[str] = []
    top, highlight = (top or "").strip(), (highlight or "").strip()
    if not top or not highlight:
        return ["top_text dan highlight_text wajib sama-sama terisi."]
    total = len([w for w in _thumb_tokens(f"{top} {highlight}") if re.search(r"\w", w)])
    if total < THUMBNAIL_HEADLINE_MIN_WORDS or total > THUMBNAIL_HEADLINE_MAX_WORDS:
        reasons.append(f"Total {total} kata; wajib {THUMBNAIL_HEADLINE_MIN_WORDS}-{THUMBNAIL_HEADLINE_MAX_WORDS} kata gabungan.")
    if FORBIDDEN_THUMBNAIL_CLICHES_RE.search(f"{top} {highlight}"):
        reasons.append("Mengandung klise terlarang (Bongkar Fakta/Bukti Nyata/Rahasia/Salah vs Benar/Ternyata).")
    top_w, hl_w = _thumb_tokens(top), _thumb_tokens(highlight)
    if top_w and _thumb_is_connector(top_w[-1]):
        reasons.append(f"Baris pertama berakhir dengan kata sambung '{_thumb_bare(top_w[-1])}'.")
    if hl_w and _thumb_is_connector(hl_w[0]):
        reasons.append(f"Baris kedua dibuka dengan kata sambung '{_thumb_bare(hl_w[0])}'.")
    if hl_w and _thumb_is_connector(hl_w[-1]):
        reasons.append(f"Headline berakhir menggantung dengan kata '{_thumb_bare(hl_w[-1])}'.")
    if top_w and _thumb_is_connector(top_w[0]):
        reasons.append(f"Headline dibuka dengan kata sambung '{_thumb_bare(top_w[0])}'.")
    if len(top) > THUMBNAIL_HEADLINE_MAX_TOP_CHARS or len(highlight) > THUMBNAIL_HEADLINE_MAX_HIGHLIGHT_CHARS:
        reasons.append("Salah satu baris terlalu panjang untuk layar HP.")
    if top.lower() == highlight.lower():
        reasons.append("top_text dan highlight_text tidak boleh sama.")
    return reasons


def build_thumbnail_headline_prompt(
    theme: str,
    narration: str = "",
    angle_hint: str = "",
    feedback: list[str] | None = None,
    previous: tuple[str, str] | None = None,
) -> str:
    lines = [
        "Kamu adalah copywriter thumbnail YouTube Indonesia berpengalaman.",
        THUMBNAIL_HEADLINE_RULES,
        "",
        f'Judul/topik video: "{re.sub(chr(10), " ", (theme or "").strip())}"',
    ]
    narr = re.sub(r"\s+", " ", narration or "").strip()[:600]
    if narr:
        lines.append(f'Ringkasan skrip video: "{narr}"')
    if angle_hint:
        lines.append(f"Sudut pandang headline: {angle_hint}")
    if feedback:
        prev_txt = f' ("{previous[0]} {previous[1]}")' if previous else ""
        lines.append(f"Percobaan sebelumnya DITOLAK{prev_txt} karena: " + " ".join(feedback) + " Tulis ulang headline baru yang memenuhi semua aturan.")
    lines.append('Balas HANYA JSON valid tanpa markdown: {"top_text": "...", "highlight_text": "..."}')
    return "\n".join(lines)


def _thumb_prepare_words(raw: str) -> list[str]:
    cleaned = FORBIDDEN_THUMBNAIL_CLICHES_RE.sub(" ", re.sub(r"#\w+", " ", raw or ""))
    words = _thumb_tokens(normalize_thumbnail_headline_part(cleaned))
    while words and _thumb_is_connector(words[0]):
        words.pop(0)
    while words and _thumb_is_connector(words[-1]):
        words.pop()
    return words


def _thumb_valid_split(words: list[str], top_count: int) -> bool:
    if top_count <= 0 or top_count >= len(words):
        return False
    if _thumb_is_connector(words[top_count - 1]) or _thumb_is_connector(words[top_count]):
        return False
    if re.search(r"\d", words[top_count - 1]) and _thumb_bare(words[top_count]) in _THUMB_NUMBER_UNITS:
        return False
    return True


def _thumb_split_words(words: list[str]) -> tuple[str, str]:
    n = len(words)
    if n == 0:
        return "", ""
    if n == 1:
        return "", words[0]
    if n == 2:
        return words[0], words[1]
    ideal_hl = 3 if n >= 7 else (2 if n >= 4 else 1)
    cands = sorted(range(1, n), key=lambda k: (abs(n - k - ideal_hl), -k))
    chosen = next((k for k in cands if _thumb_valid_split(words, k)), n - ideal_hl)
    return " ".join(words[:chosen]), " ".join(words[chosen:])


def _thumb_extract_clauses(raw: str) -> list[str]:
    parts = [cl.strip() for cl in re.split(r"\s[-\u2013\u2014]\s|[:|;(),]", raw) if cl.strip()]
    stripped = re.sub(
        r"^(?:begini\s+|ini\s+)?(?:cara|tips|trik|panduan|strategi|langkah)\s+(?:mudah|cepat|ampuh|tepat|efektif|praktis)?\s*(?:mengatur\s+waktu|mengatur|mengelola|membuat|membangun|meningkatkan|mengatasi|menghindari)\s+",
        "",
        raw.strip(),
        flags=re.IGNORECASE,
    )
    stripped = re.sub(
        r"^(?:\d+\s+)?hal\s+(?:penting\s+)?yang\s+(?:harus|wajib|perlu)\s+(?:kamu|anda|kita)\s+(?:tahu|ketahui|pahami|siapkan|lakukan|hindari)\s+",
        "WAJIB TAHU ",
        stripped.strip(),
        flags=re.IGNORECASE,
    ).strip()
    if stripped and stripped.lower() != raw.strip().lower():
        parts.insert(0, stripped)
    return parts


def build_intact_fallback_headline(candidates: list[str | None]) -> tuple[str, str]:
    """
    Fallback bila LLM gagal: memakai judul pendek yang UTUH (atau satu klausa utuh darinya) dan memecahnya
    menjadi dua baris di batas yang aman. Judul TIDAK pernah dipotong di tengah kalimat / ditempel teks acak.
    """
    sources = [(c or "").strip() for c in candidates if (c or "").strip()]
    sets = [
        (
            _thumb_prepare_words(raw),
            [_thumb_prepare_words(cl) for cl in _thumb_extract_clauses(raw)],
        )
        for raw in sources
    ]
    for lo, hi in (
        (THUMBNAIL_HEADLINE_MIN_WORDS, THUMBNAIL_HEADLINE_MAX_WORDS),
        (THUMBNAIL_HEADLINE_MAX_WORDS + 1, _THUMB_FALLBACK_MAX_WORDS),
    ):
        for whole, clauses in sets:
            hit = next((c for c in clauses if lo <= len(c) <= hi), None)
            if hit and (len(whole) > THUMBNAIL_HEADLINE_MAX_WORDS or len(hit) < len(whole)):
                return _thumb_split_words(hit)
            if lo <= len(whole) <= hi:
                return _thumb_split_words(whole)
    first = next((whole for whole, _ in sets if whole), None)
    return _thumb_split_words(first) if first else ("", "")


def build_curiosity_thumbnail_variants(
    theme: str,
    narration: str = "",
    headlines: list[tuple[str, str] | None] | None = None,
) -> list[dict[str, str]]:
    """
    3 variasi thumbnail (A/B/C). Teks headline berasal dari LLM (`headlines`, sudah divalidasi) atau, bila belum ada,
    judul pendek UTUH. Tidak ada pemotongan per kata dan tidak ada teks clickbait tetap; tanpa badge sudut kiri atas.
    """
    clean_theme = re.sub(r"\s+", " ", (theme or "")).strip()
    topic_lower = clean_theme.lower()
    fb_top, fb_hl = build_intact_fallback_headline([clean_theme])

    # Ekspresi maskot ditentukan oleh KATEGORI topik (bukan oleh teks headline)
    if re.search(r"(fakta\s+pahit|pahit|kenyataan|realita|krisis|indonesia|negara|rakyat|sosial|pendidikan|gaji|uang|investasi|saham|utang|kesalahan|jebakan|bahaya|rugi|gagal|burnout|stres|penipuan)", topic_lower):
        emo_a = "shocked"
    else:
        emo_a = "idea"

    specs = (
        ("thumb-a", "editorial_cutout", "#facc15", emo_a),
        ("thumb-b", "split_vs", "#f43f5e", "authoritative"),
        ("thumb-c", "proof_magnifier", "#22d3ee", "curious"),
    )
    out: list[dict[str, str]] = []
    for idx, (variant_id, archetype, accent_hex, emotion) in enumerate(specs):
        supplied = headlines[idx] if headlines and idx < len(headlines) else None
        top_txt, hl_txt = fb_top, fb_hl
        if supplied:
            s_top, s_hl = sanitize_thumbnail_headline_pair(supplied[0], supplied[1])
            if s_top and s_hl and not FORBIDDEN_THUMBNAIL_CLICHES_RE.search(f"{s_top} {s_hl}"):
                top_txt, hl_txt = s_top, s_hl
        out.append(
            {
                "variant_id": variant_id,
                "archetype": archetype,
                "badge": "",
                "top_text": top_txt,
                "highlight_text": hl_txt,
                "headline_top": top_txt,
                "headline_accent": hl_txt,
                "hook_text": f"{top_txt} {hl_txt}".strip(),
                "accent_hex": accent_hex,
                "mascot_emotion": emotion,
            }
        )
    return out


def _draw_modern_shadowed_text(
    canvas: Any,
    x: int,
    y: int,
    text: str,
    font: Any,
    fill_rgba: tuple[int, int, int, int],
    stroke_width: int = 2,
    stroke_rgba: tuple[int, int, int, int] = (5, 8, 16, 145),
) -> Any:
    """Merender teks modern bersih dengan multi-layer soft dark drop-shadow (tanpa outline hitam tebal kaku)."""
    from PIL import Image, ImageDraw, ImageFilter  # type: ignore

    width, height = canvas.size
    tmp_draw = ImageDraw.Draw(canvas)
    bbox = tmp_draw.textbbox((0, 0), text, font=font)
    draw_x = int(x - bbox[0])
    draw_y = int(y - bbox[1])

    # 3-layer soft drop-shadow gelap agar teks tetap super kontras & modern-clean
    shadow_specs = (
        (0, 18, 28, (2, 4, 10, 110)),   # Wide ambient shadow
        (0, 10, 14, (4, 7, 15, 150)),   # Medium soft depth shadow
        (0, 4, 5, (4, 7, 15, 190)),     # Tight grounding shadow
    )
    for ox, oy, blur_r, col in shadow_specs:
        sh_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh_layer)
        sd.text((draw_x + ox, draw_y + oy), text, font=font, fill=col)
        sh_layer = sh_layer.filter(ImageFilter.GaussianBlur(radius=blur_r))
        canvas = Image.alpha_composite(canvas, sh_layer)

    # Teks utama tajam dengan stroke tipis halus (<= 2px)
    fg_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    fd = ImageDraw.Draw(fg_layer)
    if stroke_width > 0:
        fd.text(
            (draw_x, draw_y),
            text,
            font=font,
            fill=fill_rgba,
            stroke_width=stroke_width,
            stroke_fill=stroke_rgba,
        )
    else:
        fd.text((draw_x, draw_y), text, font=font, fill=fill_rgba)
    return Image.alpha_composite(canvas, fg_layer)


def _fit_pillow_font(draw: Any, text: str, font_path: str | None, max_width: int, start_size: int, min_size: int = 44) -> Any:
    from PIL import ImageFont  # type: ignore

    if not font_path:
        return ImageFont.load_default()
    size = start_size
    while size > min_size:
        font = ImageFont.truetype(font_path, size)
        box = draw.textbbox((0, 0), text, font=font)
        if (box[2] - box[0]) <= max_width:
            return font
        size -= 4
    return ImageFont.truetype(font_path, min_size)


def _draw_tilted_ribbon_rgba(
    text: str,
    font: Any,
    bg_rgb: tuple[int, int, int],
    fg_rgb: tuple[int, int, int],
    angle_deg: float = -2.4,
    pad_x: int = 34,
    pad_y: int = 20,
    radius: int = 18,
    outline_rgba: tuple[int, int, int, int] = (255, 255, 255, 115),
) -> Any:
    """Merender pita stabilo miring bergaya pro YouTube dengan drop shadow lembut & centering presisi."""
    from PIL import Image, ImageDraw, ImageFilter  # type: ignore

    tmp = Image.new("RGBA", (10, 10), (0, 0, 0, 0))
    td = ImageDraw.Draw(tmp)
    tb = td.textbbox((0, 0), text, font=font)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    bw, bh = tw + pad_x * 2, th + pad_y * 2
    margin = 44
    box_img = Image.new("RGBA", (bw + margin * 2, bh + margin * 2), (0, 0, 0, 0))

    # Drop shadow lembut di lapisan terpisah
    shad = Image.new("RGBA", box_img.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shad)
    sd.rounded_rectangle(
        [margin + 8, margin + 12, margin + bw + 8, margin + bh + 12],
        radius=radius,
        fill=(4, 6, 14, 215),
    )
    shad = shad.filter(ImageFilter.GaussianBlur(radius=9))
    box_img = Image.alpha_composite(box_img, shad)

    # Pita warna utama + tepi terang tipis + teks kontras
    bd = ImageDraw.Draw(box_img)
    bd.rounded_rectangle(
        [margin, margin, margin + bw, margin + bh],
        radius=radius,
        fill=bg_rgb + (255,),
        outline=outline_rgba,
        width=4,
    )
    tx = margin + (bw - tw) // 2 - tb[0]
    ty = margin + (bh - th) // 2 - tb[1]
    bd.text((tx, ty), text, font=font, fill=fg_rgb + (255,))

    if abs(angle_deg) > 0.05:
        box_img = box_img.rotate(angle_deg, resample=Image.Resampling.BICUBIC, expand=True)
    return box_img


def _safe_alpha_paste(canvas: Any, overlay: Any, x: int, y: int) -> Any:
    """Menggabungkan overlay RGBA pada posisi (x, y) walau sebagian koordinat negatif/keluar batas."""
    from PIL import Image  # type: ignore

    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    layer.paste(overlay, (int(x), int(y)), overlay)
    return Image.alpha_composite(canvas, layer)


def _composite_anime_host_with_rim_glow(
    canvas: Any,
    emotion: str,
    rim_rgb: tuple[int, int, int],
    target_cx: int,
    target_bottom_y: int,
    mascot_w: int,
    mascot_h: int,
    facing_dir: int = -1,
) -> Any:
    """Memasang Maskot Host Anime 2D v3.0 bust-up dengan rim-light studio glow agar langsung POP dari background."""
    from PIL import Image, ImageDraw, ImageFilter  # type: ignore

    try:
        from backend.mascot_overlay import render_chibi_mascot_frame
    except Exception:
        return canvas

    width, height = canvas.size
    # Pertahankan senyum tipis cool smirk karismatik di thumbnail YouTube (bersih & berwibawa!)
    mouth_open = 0.0
    sprite = render_chibi_mascot_frame(
        size_w=mascot_w,
        size_h=mascot_h,
        emotion=emotion,
        mouth_level=mouth_open,
        phase_t=0.35,
        facing_dir=facing_dir,
        channel_name="ALBET STUDIO",
    )

    paste_x = target_cx - mascot_w // 2
    paste_y = target_bottom_y - mascot_h

    # 1. Cahaya latar belakang radial hangat/neon (rim atmosphere di belakang karakter)
    halo = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    hd = ImageDraw.Draw(halo)
    hx = target_cx
    hy = paste_y + int(mascot_h * 0.40)
    hr = int(mascot_w * 0.62)
    hd.ellipse([hx - hr, hy - hr, hx + hr, hy + hr], fill=rim_rgb + (135,))
    hd.ellipse(
        [hx - int(hr * 0.58), hy - int(hr * 0.58), hx + int(hr * 0.58), hy + int(hr * 0.58)],
        fill=(255, 248, 220, 120),
    )
    halo = halo.filter(ImageFilter.GaussianBlur(radius=62))
    canvas = Image.alpha_composite(canvas, halo)

    # 2. Sticker Rim-Light Glow persis mengikuti siluet maskot (memisahkan karakter dari latar ramai!)
    alpha_mask = sprite.split()[3]
    rim_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    rim_tint = Image.new("RGBA", sprite.size, rim_rgb + (230,))
    rim_tint.putalpha(alpha_mask)
    rim_layer.paste(rim_tint, (paste_x, paste_y), rim_tint)
    rim_layer = rim_layer.filter(ImageFilter.GaussianBlur(radius=14))
    canvas = Image.alpha_composite(canvas, rim_layer)

    # 3. Drop shadow lembut di belakang karakter
    sh_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    sh_tint = Image.new("RGBA", sprite.size, (4, 7, 16, 175))
    sh_tint.putalpha(alpha_mask)
    sh_layer.paste(sh_tint, (paste_x - 10, paste_y + 10), sh_tint)
    sh_layer = sh_layer.filter(ImageFilter.GaussianBlur(radius=16))
    canvas = Image.alpha_composite(canvas, sh_layer)

    # 4. Maskot Anime 2D v3.0 tajam di depan
    fg_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    fg_layer.paste(sprite, (paste_x, paste_y), sprite)
    return Image.alpha_composite(canvas, fg_layer)


def _draw_curved_arrow_overlay(
    width: int,
    height: int,
    p0: tuple[float, float],
    p1: tuple[float, float],
    p2: tuple[float, float],
    color_rgb: tuple[int, int, int],
    stroke_w: int = 12,
) -> Any:
    """Menggambar 1 panah melengkung organik (Bezier kuadrat) ber-outline gelap agar kontras di 160x90 px."""
    import math
    from PIL import Image, ImageDraw  # type: ignore

    layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    pts: list[tuple[float, float]] = []
    steps = 28
    for i in range(steps + 1):
        t = i / steps
        mt = 1.0 - t
        x = mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0]
        y = mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1]
        pts.append((x, y))

    # Under-stroke gelap untuk kontras maksimal
    d.line(pts, fill=(5, 7, 14, 240), width=stroke_w + 10, joint="curve")
    d.line(pts, fill=color_rgb + (255,), width=stroke_w, joint="curve")

    # Kepala panah tegas
    ang = math.atan2(p2[1] - pts[-3][1], p2[0] - pts[-3][0])
    head_len = stroke_w * 3.1
    left_pt = (p2[0] - head_len * math.cos(ang - 0.52), p2[1] - head_len * math.sin(ang - 0.52))
    right_pt = (p2[0] - head_len * math.cos(ang + 0.52), p2[1] - head_len * math.sin(ang + 0.52))
    tip_pt = (p2[0] + stroke_w * 0.9 * math.cos(ang), p2[1] + stroke_w * 0.9 * math.sin(ang))
    d.polygon([tip_pt, left_pt, right_pt], fill=color_rgb + (255,), outline=(5, 7, 14, 245))
    return layer


def render_curiosity_thumbnail_png(
    output_path: Path,
    variant: dict[str, str],
    bg_image_path: Path | None,
    aspect_ratio: str = "16:9",
) -> Path:
    """Merender Thumbnail YouTube Pro (8 Prinsip High-CTR: Rule of Thirds, Safe-Zone 10:24, Rim-Light Anime Host v3.0, Tipografi 160x90 px)."""
    width, height = (1080, 1920) if aspect_ratio == "9:16" else (1280, 720)
    is_portrait = aspect_ratio == "9:16"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    accent_rgb = _hex_to_rgb(variant.get("accent_hex", "#facc15"))
    raw_top = variant.get("top_text") or variant.get("headline_top") or ""
    raw_hl = variant.get("highlight_text") or variant.get("headline_accent") or ""
    top_text, acc_text = sanitize_thumbnail_headline_pair(raw_top, raw_hl)
    archetype = variant.get("archetype", "editorial_cutout")
    mascot_emotion = variant.get("mascot_emotion") or (
        "authoritative" if archetype == "split_vs" else ("curious" if archetype == "proof_magnifier" else "shocked")
    )

    # Jalur 1: Pillow Pro YouTube Designer Engine
    try:
        from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont  # type: ignore

        has_real_bg = bool(bg_image_path and bg_image_path.exists() and bg_image_path.stat().st_size > 4000)
        if has_real_bg and bg_image_path is not None:
            canvas = Image.open(bg_image_path).convert("RGBA")
            src_ratio = canvas.width / max(1, canvas.height)
            dst_ratio = width / height
            if src_ratio > dst_ratio:
                new_w = int(canvas.height * dst_ratio)
                left = (canvas.width - new_w) // 2
                canvas = canvas.crop((left, 0, left + new_w, canvas.height))
            else:
                new_h = int(canvas.width / dst_ratio)
                top = (canvas.height - new_h) // 2
                canvas = canvas.crop((0, top, canvas.width, top + new_h))
            canvas = canvas.resize((width, height), Image.Resampling.LANCZOS)
            # Kontras & saturasi hangat bergaya YouTube HD
            canvas = ImageEnhance.Contrast(canvas).enhance(1.16)
            canvas = ImageEnhance.Color(canvas).enhance(1.12)

            # Soft-blur hanya pada sisi kiri teks (Rule of 3 visual cleanliness)
            if not is_portrait:
                blurred_left = canvas.filter(ImageFilter.GaussianBlur(radius=5))
                mask = Image.new("L", (width, height), 0)
                md = ImageDraw.Draw(mask)
                fade_end = int(width * 0.56)
                for x in range(fade_end):
                    a = int(220 * (1.0 - (x / max(1, fade_end)) ** 1.35))
                    md.line([(x, 0), (x, height)], fill=a)
                canvas = Image.composite(blurred_left, canvas, mask)
        else:
            # Latar gradien sinematik hangat + atmosfer bokeh (tidak pernah datar polos)
            canvas = Image.new("RGBA", (width, height), (10, 15, 30, 255))
            bg_draw = ImageDraw.Draw(canvas)
            for y in range(0, height, 2):
                t = y / max(1, height)
                r = int(10 + 18 * t)
                g = int(15 + 22 * t)
                b = int(32 + 34 * t)
                bg_draw.rectangle([0, y, width, y + 2], fill=(r, g, b, 255))

        # 1. Atmospheric Scrim & Archetype Lighting
        if archetype == "split_vs" and not is_portrait:
            # Kontras Ekstrem: Kiri Merah Crimson (Masalah) vs Kanan Emas-Emerald (Solusi)
            split_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            sd = ImageDraw.Draw(split_layer)
            top_split = int(width * 0.55)
            bot_split = int(width * 0.47)
            sd.polygon([(0, 0), (top_split, 0), (bot_split, height), (0, height)], fill=(120, 12, 36, 178))
            sd.polygon([(top_split, 0), (width, 0), (width, height), (bot_split, height)], fill=(6, 95, 70, 132))
            # Garis slash pemisah diagonal bercahaya
            sd.line([(top_split, 0), (bot_split, height)], fill=(10, 12, 22, 230), width=18)
            sd.line([(top_split, 0), (bot_split, height)], fill=(250, 248, 240, 245), width=8)
            canvas = Image.alpha_composite(canvas, split_layer)

            # Scrim gelap tipis kiri agar headline merah/putih super tajam
            scrim = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            s_draw = ImageDraw.Draw(scrim)
            for x in range(int(width * 0.56)):
                alpha = int(130 * (1.0 - (x / max(1, int(width * 0.56))) ** 1.3))
                s_draw.line([(x, 0), (x, height)], fill=(6, 8, 16, alpha))
            canvas = Image.alpha_composite(canvas, scrim)
        else:
            # Directional cinema scrim kiri→kanan (0.88 → 0.0 di 62% lebar) agar teks meledak kontrasnya
            scrim = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            s_draw = ImageDraw.Draw(scrim)
            if is_portrait:
                scrim_h = int(height * 0.58)
                for y in range(scrim_h):
                    alpha = int(225 * (1.0 - (y / max(1, scrim_h)) ** 1.45))
                    s_draw.line([(0, y), (width, y)], fill=(5, 8, 18, alpha))
            else:
                scrim_w = int(width * 0.65)
                for x in range(scrim_w):
                    alpha = int(228 * (1.0 - (x / max(1, scrim_w)) ** 1.35))
                    s_draw.line([(x, 0), (x, height)], fill=(5, 8, 18, alpha))
            canvas = Image.alpha_composite(canvas, scrim)

        # 2. Subjek Fokus Ekspresif: 2D Anime Host v3.0 (Bust-Up) dengan Rim-Light Studio Glow
        # Posisi tepat di Rule of Thirds kanan (template VS diperbesar +18% agar proporsional & tidak menyisakan ruang kosong!)
        rim_color = (52, 211, 153) if archetype == "split_vs" else ((56, 189, 248) if archetype == "proof_magnifier" else (251, 191, 36))
        if is_portrait:
            p_mascot_w = int(width * (0.75 if archetype == "split_vs" else 0.64))
            canvas = _composite_anime_host_with_rim_glow(
                canvas,
                emotion=mascot_emotion,
                rim_rgb=rim_color,
                target_cx=int(width * 0.50),
                target_bottom_y=int(height * 0.99),
                mascot_w=p_mascot_w,
                mascot_h=int(p_mascot_w * 1.28),
                facing_dir=-1,
            )
        else:
            mascot_cx = int(width * (0.78 if archetype == "split_vs" else 0.77))
            mascot_w = int(width * (0.44 if archetype == "split_vs" else 0.43))
            mascot_h = int(mascot_w * 1.24)
            mascot_bot = int(height * (1.10 if archetype == "split_vs" else 1.07))
            canvas = _composite_anime_host_with_rim_glow(
                canvas,
                emotion=mascot_emotion,
                rim_rgb=rim_color,
                target_cx=mascot_cx,
                target_bottom_y=mascot_bot,
                mascot_w=mascot_w,
                mascot_h=mascot_h,
                facing_dir=-1,
            )

        # 3. Lingkaran Sorot Misteri (khusus proof_magnifier — membingkai ikon "?" di sisi kiri kepala Manhwa Host!)
        if archetype == "proof_magnifier" and not is_portrait:
            ring_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            rd = ImageDraw.Draw(ring_layer)
            cx, cy, r = int(width * 0.635), int(height * 0.328), int(height * 0.075)
            rd.ellipse([cx - r - 5, cy - r - 5, cx + r + 5, cy + r + 5], outline=(5, 7, 14, 225), width=15)
            rd.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(244, 63, 94, 255), width=9)
            rd.ellipse([cx - r + 6, cy - r + 6, cx + r - 6, cy + r - 6], outline=(255, 255, 255, 175), width=3)
            canvas = Image.alpha_composite(canvas, ring_layer)

        # 4. Tipografi Modern Clean Mobile-First (Tanpa badge kiri atas, hirarki highlight +38%, multi-layer soft drop-shadow)
        draw = ImageDraw.Draw(canvas)
        font_path = _find_system_bold_font()

        if archetype == "split_vs" and not is_portrait:
            # Layout VS Clean & Proporsional (tanpa badge kiri atas + maskot kanan lebih besar 18%):
            left_max_w = int(width * 0.40)
            pad_x = 56

            # Ikon silang vektor X merah bersih di sisi kiri
            icon_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            idraw = ImageDraw.Draw(icon_layer)
            ix, iy, ir = pad_x + 36, int(height * 0.31), 30
            idraw.ellipse([ix - ir - 4, iy - ir - 4, ix + ir + 4, iy + ir + 4], fill=(4, 7, 15, 180))
            idraw.ellipse([ix - ir, iy - ir, ix + ir, iy + ir], fill=(225, 29, 72, 255), outline=(255, 255, 255, 230), width=3)
            idraw.line([(ix - 13, iy - 13), (ix + 13, iy + 13)], fill=(255, 255, 255, 255), width=8)
            idraw.line([(ix + 13, iy - 13), (ix - 13, iy + 13)], fill=(255, 255, 255, 255), width=8)
            canvas = Image.alpha_composite(canvas, icon_layer)

            # Sisi Kanan Atas (highlight_text raksasa 35-40% lebih besar daripada top_text)
            clean_right = re.sub(r"[✕✓✗✔×]", "", acc_text).strip() or "SISA 2X!"
            right_max_w = int(width * 0.38)
            f_right = _fit_pillow_font(draw, clean_right, font_path, right_max_w, 108, 62)
            right_sz = getattr(f_right, "size", 96)
            rb = draw.textbbox((0, 0), clean_right, font=f_right)
            rw = rb[2] - rb[0]
            rx = int(width * 0.77 - rw / 2)
            rx = max(int(width * 0.58), min(width - rw - 36, rx))
            ry = int(height * 0.08)
            canvas = _draw_modern_shadowed_text(
                canvas,
                rx,
                ry,
                clean_right,
                f_right,
                fill_rgba=(52, 211, 153, 255),
                stroke_width=2,
            )

            # Sisi Kiri (top_text ukuran sedang, rasio ~1/1.38 terhadap highlight_text)
            clean_left = re.sub(r"[✕✓✗✔×]", "", top_text).strip() or "BOROS TERUS"
            target_left_sz = max(48, int(round(right_sz / 1.38)))
            f_left = _fit_pillow_font(draw, clean_left, font_path, left_max_w, target_left_sz, 44)
            ly = int(height * 0.44)
            canvas = _draw_modern_shadowed_text(
                canvas,
                pad_x,
                ly,
                clean_left,
                f_left,
                fill_rgba=(255, 255, 255, 255),
                stroke_width=2,
            )

            # Badge lingkaran "VS" bersih di garis diagonal pemisah
            vs_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            vd = ImageDraw.Draw(vs_layer)
            vx, vy, vr = int(width * 0.51), int(height * 0.50), 54
            vd.ellipse([vx - vr - 5, vy - vr - 5, vx + vr + 5, vy + vr + 5], fill=(4, 7, 15, 200))
            vd.ellipse([vx - vr, vy - vr, vx + vr, vy + vr], fill=(250, 204, 21, 255), outline=(255, 255, 255, 235), width=4)
            f_vs = ImageFont.truetype(font_path, 52) if font_path else ImageFont.load_default()
            vb = vd.textbbox((0, 0), "VS", font=f_vs)
            vd.text(
                (vx - (vb[2] - vb[0]) // 2 - vb[0], vy - (vb[3] - vb[1]) // 2 - vb[1] - 2),
                "VS",
                font=f_vs,
                fill=(9, 12, 18, 255),
            )
            canvas = Image.alpha_composite(canvas, vs_layer)
        else:
            # Layout Standar Modern Clean (editorial_cutout & proof_magnifier):
            # TANPA badge sudut kiri atas; top_text sedang + highlight_text raksasa (+38% lebih besar) dengan line-height rapat (0.98-1.02)
            pad_x = 64 if not is_portrait else 70
            left_safe_w = int(width * 0.49) if not is_portrait else int(width * 0.86)

            # Fit highlight_text (raksasa) terlebih dahulu, lalu skala top_text ke ~1/1.38 agar hirarki tegas +38%
            f_acc = _fit_pillow_font(draw, acc_text, font_path, left_safe_w, 134 if not is_portrait else 122, 72)
            hl_size = getattr(f_acc, "size", 112)
            target_top_size = max(46, int(round(hl_size / 1.38)))
            f_head = _fit_pillow_font(draw, top_text, font_path, left_safe_w, target_top_size, 42)

            h_box = draw.textbbox((0, 0), top_text, font=f_head)
            h_th = h_box[3] - h_box[1]
            a_box = draw.textbbox((0, 0), acc_text, font=f_acc)
            a_th = a_box[3] - a_box[1]

            # Line-height rapat (~0.98 - 1.04) dan terpusat rapi secara vertikal di sisi kiri
            tight_gap = max(10, int(h_th * 0.14))
            block_h = h_th + tight_gap + a_th
            y1 = int((height * 0.45 - block_h / 2) if not is_portrait else (height * 0.24 - block_h / 2))
            y1 = max(int(height * 0.14), y1)
            y2 = y1 + h_th + tight_gap

            # top_text (ukuran sedang, putih bersih + multi-layer soft drop-shadow)
            canvas = _draw_modern_shadowed_text(
                canvas,
                pad_x,
                y1,
                top_text,
                f_head,
                fill_rgba=(255, 255, 255, 255),
                stroke_width=2,
            )

            # highlight_text (ukuran raksasa +38%, warna aksen kontras tinggi + multi-layer soft drop-shadow)
            canvas = _draw_modern_shadowed_text(
                canvas,
                pad_x,
                y2,
                acc_text,
                f_acc,
                fill_rgba=accent_rgb + (255,),
                stroke_width=2,
            )

            # 1 Panah melengkung organik menunjuk ke reaksi Maskot Anime (hanya di landscape, jauh dari zona 10:24!)
            if not is_portrait:
                arrow_end = (width * 0.59, height * 0.56) if archetype == "editorial_cutout" else (width * 0.56, height * 0.44)
                arrow_layer = _draw_curved_arrow_overlay(
                    width,
                    height,
                    p0=(width * 0.28, height * 0.78),
                    p1=(width * 0.44, height * 0.82),
                    p2=arrow_end,
                    color_rgb=accent_rgb,
                    stroke_w=10,
                )
                canvas = Image.alpha_composite(canvas, arrow_layer)

        # Vignette tepi sinematik halus (memfokuskan mata ke tengah & kanan)
        vig = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        vd = ImageDraw.Draw(vig)
        border = int(min(width, height) * 0.015)
        vd.rectangle([0, 0, width - 1, height - 1], outline=(5, 8, 16, 110), width=border)
        canvas = Image.alpha_composite(canvas, vig)

        canvas.convert("RGB").save(str(output_path), format="PNG", optimize=True)
        if output_path.exists() and is_valid_raster_image_bytes(output_path.read_bytes()):
            return output_path
    except Exception:
        pass

    # Jalur 2: FFmpeg drawtext (tanpa butuh Pillow! Tanpa badge, hirarki +38%, stroke tipis + soft shadow)
    ffmpeg_bin = resolve_ffmpeg_bin()
    if ffmpeg_bin:
        font_path = _find_system_bold_font()
        font_opt = f":fontfile='{font_path.replace(':', '\\:')}'" if font_path else ""
        accent_ff = "0x" + variant.get("accent_hex", "#facc15").lstrip("#")
        vf_parts = [
            f"scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height}",
            f"drawbox=x=0:y=0:w={int(width * 0.62)}:h={height}:color=0x060A12@0.62:t=fill",
            f"drawtext=expansion=none:text='{_escape_ffmpeg_drawtext(top_text)}'{font_opt}:fontsize=76:fontcolor=white:borderw=2:bordercolor=0x050810@0.65:shadowx=0:shadowy=8:shadowcolor=0x03050C@0.75:x=64:y={int(height * 0.30)}",
            f"drawtext=expansion=none:text='{_escape_ffmpeg_drawtext(acc_text)}'{font_opt}:fontsize=106:fontcolor={accent_ff}:borderw=2:bordercolor=0x050810@0.65:shadowx=0:shadowy=10:shadowcolor=0x03050C@0.80:x=64:y={int(height * 0.43)}",
        ]
        cmd = [ffmpeg_bin, "-y"]
        if bg_image_path and bg_image_path.exists():
            cmd.extend(["-i", str(bg_image_path)])
        else:
            cmd.extend(["-f", "lavfi", "-i", f"color=c=0x0B1120:s={width}x{height}:d=1"])
        cmd.extend(["-vf", ",".join(vf_parts), "-frames:v", "1", str(output_path)])
        subprocess.run(cmd, capture_output=True, timeout=30, check=False)
        if output_path.exists() and is_valid_raster_image_bytes(output_path.read_bytes()):
            return output_path

    # Jalur 3: Pure-Python stdlib PNG fallback (selalu valid 100% walau FFmpeg/Pillow belum terpasang)
    return _write_minimal_gradient_png(output_path, 480 if aspect_ratio != "9:16" else 270, 270 if aspect_ratio != "9:16" else 480, (11, 17, 32), (24, 34, 60), accent_rgb)


def generate_project_scene_images(
    blueprint: dict[str, Any],
    project_dir: Path,
) -> list[Path]:
    """Menghasilkan 1 ilustrasi AI 16:9 / 9:16 HD terdefinisi per scene di folder terisolasi proyek."""
    scenes_dir = project_dir / "scenes"
    scenes_dir.mkdir(parents=True, exist_ok=True)
    aspect_ratio = blueprint["config"].get("aspect_ratio", "16:9")
    video_style = blueprint["config"].get("video_style", "cinematic_storytelling")
    theme = blueprint["config"].get("theme", "Konten Edukasi")
    img_w, img_h = resolve_ai_target_dimensions(aspect_ratio)

    saved_paths: list[Path] = []
    previous_scene_ctx: dict[str, Any] | None = None
    for idx, scene in enumerate(blueprint.get("scenes", []), start=1):
        out_path = scenes_dir / f"scene_{idx:02d}.png"
        seed_src = f"{blueprint.get('project_id')}:{idx}:{theme}:{video_style}".encode("utf-8")
        seed = (int(hashlib.sha256(seed_src).hexdigest()[:8], 16) % 2_000_000_000) + 1
        scene_id = str(scene.get("scene_id") or f"scene-{idx:02d}")
        narration = str(scene.get("narration") or scene.get("on_screen_text") or theme)
        phase = str(scene.get("phase") or scene.get("scene_type") or "retention")
        existing_prompt = str(scene.get("image_prompt") or scene.get("visual_prompt") or "").strip()

        # Jika scene belum punya image_prompt terarah dengan GLOBAL_STYLE_SUFFIX, jalankan LLM Scene Director
        # sambil meneruskan konteks 1 scene sebelumnya agar warna, waktu, dan mood tetap nyambung.
        if GLOBAL_STYLE_SUFFIX.lower() in existing_prompt.lower() and scene.get("visual_concept"):
            prompt = sanitize_image_prompt(existing_prompt, append_style_suffix=True, ensure_safe_zone=True)
            visual_concept = str(scene.get("visual_concept") or "")
        else:
            directed = direct_scene_visual_prompt_with_llm(
                scene_id=scene_id,
                narration=narration,
                theme=theme,
                aspect_ratio=aspect_ratio,
                phase=phase,
                previous_scene=previous_scene_ctx,
                existing_visual_prompt=existing_prompt,
            )
            prompt = directed["image_prompt"]
            visual_concept = directed["visual_concept"]
            scene["visual_concept"] = visual_concept
            scene["image_prompt"] = prompt
            scene["visual_prompt"] = prompt

        img_bytes = fetch_best_ai_image_bytes(
            prompt,
            img_w,
            img_h,
            aspect_ratio,
            seed,
            negative_prompt=GLOBAL_NEGATIVE_PROMPT,
        )
        previous_scene_ctx = {
            "scene_id": scene_id,
            "narration": narration,
            "visual_concept": visual_concept,
            "image_prompt": prompt,
        }
        if img_bytes:
            ext = ".jpg" if img_bytes[:3] == b"\xff\xd8\xff" else ".png"
            out_path = scenes_dir / f"scene_{idx:02d}{ext}"
            out_path.write_bytes(img_bytes)
            scene["is_ai_illustration"] = True
            if os.environ.get("ALBET_OFFLINE_RENDER", "").strip() != "1":
                time.sleep(0.8)
        else:
            palette_shift = ((idx * 23) % 60, (idx * 37) % 80, 140 + (idx * 19) % 90)
            _write_minimal_gradient_png(
                out_path,
                320 if aspect_ratio != "9:16" else 180,
                180 if aspect_ratio != "9:16" else 320,
                (11, 16, 30),
                (22, 32, 56),
                palette_shift,
            )
            scene["is_ai_illustration"] = False
        scene["image_path"] = out_path.relative_to(ROOT_DIR).as_posix()
        saved_paths.append(out_path)
    return saved_paths


def _probe_audio_duration_sec(audio_path: Path | None) -> float | None:
    if not audio_path or not audio_path.exists():
        return None
    if audio_path.suffix.lower() == ".wav":
        try:
            import wave

            with wave.open(str(audio_path), "rb") as wf:
                frames = wf.getnframes()
                rate = wf.getframerate()
                if rate > 0 and frames > 0:
                    return frames / float(rate)
        except Exception:
            pass
    ffprobe_bin = shutil.which("ffprobe")
    if not ffprobe_bin:
        ffmpeg_bin = resolve_ffmpeg_bin()
        if ffmpeg_bin:
            cand = Path(ffmpeg_bin).with_name("ffprobe.exe")
            if cand.is_file():
                ffprobe_bin = str(cand)
    if ffprobe_bin:
        try:
            proc = subprocess.run(
                [ffprobe_bin, "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(audio_path)],
                capture_output=True,
                text=True,
                timeout=10,
                check=False,
            )
            val = float((proc.stdout or "").strip())
            if val > 0.15:
                return val
        except Exception:
            pass
    return None


_ID_SPOKEN_SYLLABLE_OVERRIDES: dict[str, float] = {
    "ai": 2.0,
    "chatgpt": 4.0,
    "youtube": 2.2,
    "youtuber": 3.0,
    "tiktok": 2.0,
    "whatsapp": 2.2,
    "instagram": 3.0,
    "shorts": 1.6,
    "reels": 1.5,
    "hp": 2.0,
    "pc": 2.0,
    "wifi": 2.2,
    "broll": 2.0,
    "burnout": 2.4,
    "mindset": 2.2,
    "deadline": 2.2,
    "overthinking": 4.2,
    "overwhelmed": 3.2,
    "workflow": 2.4,
    "subscribe": 2.5,
    "subscriber": 3.5,
    "subscribers": 3.5,
    "thumbnail": 2.2,
    "thumbnails": 2.2,
    "clickbait": 2.2,
    "scrolling": 2.4,
    "budgeting": 3.0,
    "freelance": 2.4,
    "freelancer": 3.2,
    "storytelling": 4.2,
    "autopilot": 4.0,
    "cashflow": 2.4,
    "screenshot": 2.6,
    "umkm": 4.0,
    "seo": 3.0,
    "roi": 3.0,
    "kpi": 3.0,
    "cta": 3.0,
    "ctr": 3.0,
    "fyp": 3.0,
    "wib": 3.0,
    "api": 3.0,
    "ceo": 3.0,
    "hrd": 3.0,
    "pdf": 3.0,
    "tts": 3.0,
    "mp4": 3.8,
}


def _estimate_number_syllables_id(digits: str) -> float:
    n = len(digits)
    if n <= 0:
        return 1.0
    if n == 1:
        return 2.0
    if n == 2:
        return 3.5
    if n == 3:
        return 5.0
    if n <= 6:
        return 6.6
    return min(10.0, 7.2 + (n - 6) * 0.9)


def _estimate_id_word_weight(word: str) -> float:
    """Estimasi bobot durasi kata Bahasa Indonesia (suku kata + Rupiah/persen/akronim + jeda tanda baca)."""
    raw = (word or "").strip()
    lower_raw = raw.lower()
    stripped_punct = re.sub(r"^[\"'(\[{\u201c\u2018]+|[\"'.,!?;:)\]}\u201d\u2019…]+$", "", lower_raw)

    # 1) Rupiah: Rp300.000, Rp5jt, Rp1,5m, Rp50rb
    rp_match = re.match(r"^rp\.?\s*([0-9][0-9.,]*)(rb|ribu|jt|juta|m|miliar|k)?$", stripped_punct)
    if rp_match:
        digits = re.sub(r"[^0-9]", "", rp_match.group(1))
        unit = rp_match.group(2) or ""
        unit_syl = 2.5 if unit in ("m", "miliar") else (2.0 if unit else 0.0)
        syllables = _estimate_number_syllables_id(digits) + unit_syl + 3.0
    # 2) Persen: 15%, 99,5%
    elif re.match(r"^[0-9][0-9.,]*%$", stripped_punct):
        digits = re.sub(r"[^0-9]", "", stripped_punct)
        syllables = _estimate_number_syllables_id(digits) + 2.2
    # 3) Rasio / waktu: 24/7, 16:9
    elif re.match(r"^[0-9]+[/:\-][0-9]+$", stripped_punct):
        parts = re.split(r"[/:\-]", stripped_punct)
        syllables = sum(_estimate_number_syllables_id(p) for p in parts) + 1.5
    # 4) Pengali: 2x, 10x
    elif re.match(r"^[0-9][0-9.,]*x$", stripped_punct):
        digits = re.sub(r"[^0-9]", "", stripped_punct)
        syllables = _estimate_number_syllables_id(digits) + 2.0
    else:
        clean = re.sub(r"[^a-z0-9]", "", stripped_punct)
        if not clean:
            syllables = 1.0
        elif clean in _ID_SPOKEN_SYLLABLE_OVERRIDES:
            syllables = _ID_SPOKEN_SYLLABLE_OVERRIDES[clean]
        elif clean.isdigit():
            syllables = _estimate_number_syllables_id(clean)
        else:
            vowels = re.findall(r"[aiueo]+", clean)
            syllables = float(max(1, min(9, len(vowels) if vowels else max(1, len(clean) // 2))))

    pause = (
        4.8
        if raw.endswith(("...", "…"))
        else (
            3.6
            if raw.endswith((".", "!", "?"))
            else (2.0 if raw.endswith((",", ";", ":", "—", "–", "-")) else 0.0)
        )
    )
    return syllables * 2.1 + min(3.5, len(raw) * 0.22) + pause


def _chunk_subtitle_words(words: list[str], max_words: int) -> list[list[str]]:
    """Memecah deretan kata menjadi chunk subtitle ringkas (2-4 kata 9:16; 5-8 kata/baris 16:9)."""
    safe_max = max(2, int(max_words))
    chunks: list[list[str]] = []
    buf: list[str] = []
    for w in words:
        buf.append(w)
        ends_phrase = w.endswith((".", "!", "?", "…", ",", ":", ";"))
        if len(buf) >= safe_max or (ends_phrase and len(buf) >= max(2, int(safe_max * 0.55))):
            chunks.append(buf)
            buf = []
    if buf:
        if chunks and len(buf) == 1 and len(chunks[-1]) + 1 <= safe_max + 1:
            chunks[-1].extend(buf)
        else:
            chunks.append(buf)
    return chunks


def _chunk_timed_subtitle_words(
    timed_words: list[tuple[str, float, float]],
    max_words: int,
    pause_break_sec: float = 0.36,
) -> list[list[tuple[str, float, float]]]:
    """
    Memecah kata bertimestamp menjadi chunk subtitle yang menghormati batas kalimat & jeda napas VO asli.
    Bila ada jeda suara >= pause_break_sec, chunk dipecah agar teks lama bersih sebelum kalimat baru mulai.
    """
    safe_max = max(2, int(max_words))
    chunks: list[list[tuple[str, float, float]]] = []
    buf: list[tuple[str, float, float]] = []

    for idx_w, item in enumerate(timed_words):
        w_txt, ws, we = item
        if buf:
            prev_txt, _, prev_end = buf[-1]
            gap = ws - prev_end
            strong_pause = gap >= pause_break_sec and (len(buf) >= 2 or gap >= 0.55 or prev_txt.endswith((".", "!", "?", "…")))
            if strong_pause:
                chunks.append(buf)
                buf = []
        buf.append(item)
        ends_sentence = w_txt.endswith((".", "!", "?", "…"))
        ends_clause = w_txt.endswith((",", ":", ";"))
        next_gap = (timed_words[idx_w + 1][1] - we) if idx_w + 1 < len(timed_words) else 0.0
        if (
            len(buf) >= safe_max
            or (ends_sentence and len(buf) >= max(2, int(safe_max * 0.45)))
            or (ends_clause and len(buf) >= max(2, int(safe_max * 0.55)))
            or (next_gap >= pause_break_sec and len(buf) >= 2)
        ):
            chunks.append(buf)
            buf = []

    if buf:
        if chunks and len(buf) == 1:
            last_gap = buf[0][1] - chunks[-1][-1][2]
            if last_gap < pause_break_sec and len(chunks[-1]) + 1 <= safe_max + 1:
                chunks[-1].extend(buf)
            else:
                chunks.append(buf)
        else:
            chunks.append(buf)
    return chunks


def compute_zero_drift_xfade_plan(
    scene_durs: list[float],
    xfade_dur: float = 0.28,
    transition_durs: list[float] | None = None,
) -> dict[str, Any]:
    """
    Menghitung durasi render tiap klip & offset xfade tanpa geser audio/video (0 ms drift).
    Mendukung durasi transisi dinamis per scene (`transition_durs`) mengikuti Context-Aware Mood Director:
    - Klip `i` (0..N-2) dirender sepanjang `dur[i] + xfade_durs[i]` (tail ekstra visual bersih saat transisi).
    - Klip N-1 dirender sepanjang `dur[N-1]`.
    - Offset xfade untuk klip `i` (i >= 1) jatuh tepat di `sum(scene_durs[:i])`, sehingga
      t=0 klip `i` (subtitle & maskot scene `i`) sinkron 100% dengan awal audio scene `i`,
      dan total durasi video akhir tepat sama dengan `sum(scene_durs)`.
    """
    clean_durs = [max(0.5, float(d)) for d in scene_durs]
    if len(clean_durs) < 2 or (xfade_dur <= 0.0 and not transition_durs):
        return {
            "use_xfade": False,
            "xfade_dur": 0.0,
            "xfade_durs": [],
            "clip_render_durs": clean_durs,
            "offsets": [],
            "expected_total_dur": round(sum(clean_durs), 3),
        }

    num_transitions = len(clean_durs) - 1
    safe_durs: list[float] = []
    for i in range(num_transitions):
        raw_td = (
            float(transition_durs[i])
            if transition_durs and i < len(transition_durs)
            else float(xfade_dur)
        )
        max_safe = min(clean_durs[i], clean_durs[i + 1]) * 0.35
        safe_durs.append(round(max(0.15, min(raw_td, max_safe)), 3))

    clip_render_durs = [
        round(d + (safe_durs[i] if i < num_transitions else 0.0), 3)
        for i, d in enumerate(clean_durs)
    ]
    offsets: list[float] = []
    logical_cursor = clean_durs[0]
    for i in range(1, len(clean_durs)):
        offsets.append(round(logical_cursor, 3))
        logical_cursor += clean_durs[i]
    return {
        "use_xfade": True,
        "xfade_dur": safe_durs[0] if safe_durs else 0.0,
        "xfade_durs": safe_durs,
        "clip_render_durs": clip_render_durs,
        "offsets": offsets,
        "expected_total_dur": round(sum(clean_durs), 3),
    }


def _hex_to_ass_bgr(hex_color: str, alpha_hex: str = "00") -> str:
    """Konversi #RRGGBB ke format ASS &HAABBGGRR."""
    c = (hex_color or "#FFD600").strip().lstrip("#")
    if len(c) != 6:
        c = "FFD600"
    r, g, b = c[0:2].upper(), c[2:4].upper(), c[4:6].upper()
    return f"&H{alpha_hex}{b}{g}{r}"


def _build_scene_karaoke_ass(
    ass_path: Path,
    narration: str,
    duration_sec: float,
    width: int,
    height: int,
    words_per_chunk: int | None = None,
    subtitle_style: str | None = None,
    accent_hex: str = "#FFD600",
    word_timestamps: list[dict[str, Any]] | None = None,
    avoid_mascot_side: str | None = None,
) -> Path:
    """
    Menghasilkan subtitle ASS profesional dengan 2 preset resmi:
    - `dynamic_shorts`: font tebal kapital (Montserrat/Arial Black), 2–4 kata/chunk, safe-zone tengah-bawah (>20% dari bawah),
      pop-up halus saat chunk baru masuk, dan Active Word Highlight (#FFD600 / #00E5FF) + scale pulse 1.10!
    - `clean_longform`: font bersih (Montserrat/Arial Bold), 5–8 kata/baris maks 2 baris, putih bersih + highlight kata aktif,
      thin stroke (2px) + soft dark drop shadow + margin aman anti-tabrak maskot ALBET STUDIO.
    """
    is_portrait = height > width
    style_id = (subtitle_style or ("dynamic_shorts" if is_portrait else "clean_longform")).strip().lower()
    is_dynamic = style_id == "dynamic_shorts"

    if words_per_chunk is not None:
        max_words = max(2, int(words_per_chunk))
    else:
        max_words = 3 if is_portrait else (4 if is_dynamic else 10)

    # Gunakan word_timestamps asli (Edge-TTS WordBoundary / Whisper) bila tersedia untuk scene ini;
    # jika belum ada, hitung proporsional suku kata Indonesia yang akurat.
    timed_words: list[tuple[str, float, float]] = []
    if word_timestamps:
        prev_s = 0.0
        for item in word_timestamps:
            w_txt = str(item.get("word") or "").strip()
            if not w_txt:
                continue
            w_s = max(prev_s, min(max(0.0, duration_sec - 0.06), float(item.get("start", prev_s))))
            w_e = max(w_s + 0.05, min(duration_sec, float(item.get("end", w_s + 0.2))))
            if timed_words and timed_words[-1][2] > w_s:
                last_txt, last_s, _ = timed_words[-1]
                timed_words[-1] = (last_txt, last_s, max(last_s + 0.04, w_s))
            timed_words.append((w_txt, w_s, w_e))
            prev_s = w_s

    if not timed_words:
        raw_words = [w.strip() for w in re.split(r"\s+", (narration or "").strip()) if w.strip()]
        if not raw_words:
            raw_words = ["ALBET", "AI", "STUDIO"]
        weights = [_estimate_id_word_weight(w) for w in raw_words]
        total_w = sum(weights) or 1.0
        # Sisakan napas awal/akhir ringan agar teks selaras onset suara
        lead_pad = min(0.06, duration_sec * 0.02)
        tail_pad = min(0.18, duration_sec * 0.06)
        usable_dur = max(0.35, duration_sec - lead_pad - tail_pad)
        cur = lead_pad
        for idx_w, (w_txt, wt) in enumerate(zip(raw_words, weights)):
            span = usable_dur * (wt / total_w)
            end_w = (lead_pad + usable_dur) if idx_w == len(raw_words) - 1 else min(duration_sec, cur + span)
            timed_words.append((w_txt, cur, max(cur + 0.05, end_w)))
            cur = end_w

    # Kelompokkan timed_words sesuai chunking + jeda napas VO asli (2-4 kata 9:16; 5-8 kata/baris maks 2 baris 16:9)
    timed_chunks = _chunk_timed_subtitle_words(timed_words, max_words)

    def _ass_ts(sec: float) -> str:
        s = max(0.0, sec)
        h = int(s // 3600)
        m = int((s % 3600) // 60)
        rem = s % 60.0
        return f"{h}:{m:02d}:{rem:05.2f}"

    font_name = "Montserrat" if Path("C:/Windows/Fonts/Montserrat-Black.ttf").exists() else "Arial"
    font_size = (64 if is_portrait else 56) if is_dynamic else (44 if is_portrait else 46)
    # Safe-zone vertikal: 9:16 hindari 20% paling bawah (MarginV = 26% tinggi); 16:9 proporsional di bawah (9-11%)
    margin_v = int(height * (0.26 if is_portrait else (0.11 if is_dynamic else 0.085)))
    # Safe-zone horizontal anti-tabrak maskot ALBET STUDIO
    if is_portrait:
        margin_l = int(width * 0.09)
        margin_r = int(width * 0.09)
    else:
        margin_l = int(width * (0.25 if avoid_mascot_side == "left" else 0.14))
        margin_r = int(width * (0.25 if avoid_mascot_side == "right" else 0.14))

    primary_ass = _hex_to_ass_bgr(accent_hex, "00")      # Warna kata aktif (#FFD600 / #00E5FF)
    secondary_ass = "&H00FFFFFF"                         # Warna teks putih bersih
    outline_ass = "&H38050810"                           # Stroke tipis gelap lembut (anti-kaku!)
    shadow_ass = "&H7002050E"                            # Soft dark drop-shadow

    header = "\n".join(
        [
            "[Script Info]",
            "ScriptType: v4.00+",
            f"PlayResX: {width}",
            f"PlayResY: {height}",
            "ScaledBorderAndShadow: yes",
            "",
            "[V4+ Styles]",
            "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
            # BorderStyle=1 + Outline=2 (stroke tipis 2px) + Shadow=3 (soft dark drop shadow)
            f"Style: Karaoke,{font_name},{font_size},{primary_ass},{secondary_ass},{outline_ass},{shadow_ass},-1,0,0,0,100,100,0,0,1,2,3,2,{margin_l},{margin_r},{margin_v},1",
            "",
            "[Events]",
            "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
        ]
    )

    events: list[str] = []
    max_words_per_line = 4 if is_portrait else 7
    prev_chunk_end = 0.0
    for ch_idx, chunk in enumerate(timed_chunks):
        if not chunk:
            continue
        raw_start = chunk[0][1]
        # Lead-in visual 30ms agar mata siap tepat saat suara kata pertama keluar (tanpa tumpang tindih chunk sebelumnya)
        start_t = max(prev_chunk_end + 0.01 if ch_idx > 0 else 0.0, raw_start - 0.03)
        next_raw_start = timed_chunks[ch_idx + 1][0][1] if ch_idx + 1 < len(timed_chunks) and timed_chunks[ch_idx + 1] else duration_sec
        natural_end = min(duration_sec, chunk[-1][2] + 0.12)
        end_t = min(natural_end, max(start_t + 0.16, next_raw_start - 0.02))
        end_t = min(duration_sec, max(start_t + 0.14, end_t))
        prev_chunk_end = end_t

        split_at = (len(chunk) + 1) // 2 if (not is_portrait and len(chunk) > max_words_per_line) else -1

        kara_pieces: list[str] = []
        cursor_sec = start_t
        for w_idx, (w_txt, ws, we) in enumerate(chunk):
            # Hormati jeda hening antar kata (mis. koma / napas) agar highlight karaoke tidak mendahului suara!
            gap_sec = max(0.0, ws - cursor_sec)
            gap_cs = int(round(gap_sec * 100.0))
            eff_start = max(cursor_sec, ws)
            w_dur_sec = max(0.05, we - eff_start)
            w_dur_ms = max(50, int(round(w_dur_sec * 1000.0)))
            w_dur_cs = max(5, int(round(w_dur_sec * 100.0)))

            disp = w_txt.upper() if is_dynamic else w_txt
            safe_w = disp.replace("{", "").replace("}", "").replace("\\", "")
            prefix_break = "\\N" if w_idx == split_at else ("" if w_idx == 0 else " ")
            gap_tag = f"{{\\k{gap_cs}}}" if gap_cs >= 2 else ""

            if is_dynamic:
                # Active Word Highlight + smooth spring scale-up (110%) tepat di milidetik kata aktif diucapkan
                t0 = max(0, int(round((eff_start - start_t) * 1000.0)))
                t1 = t0 + min(85, max(25, w_dur_ms // 2))
                t2 = t0 + w_dur_ms
                kara_pieces.append(
                    f"{prefix_break}{gap_tag}{{\\k{w_dur_cs}\\t({t0},{t1},\\fscx110\\fscy110)\\t({t1},{t2},\\fscx100\\fscy100)}}{safe_w}"
                )
            else:
                kara_pieces.append(f"{prefix_break}{gap_tag}{{\\k{w_dur_cs}}}{safe_w}")
            cursor_sec = eff_start + w_dur_sec

        chunk_anim = "{\\blur1.1\\fscx92\\fscy92\\t(0,110,\\fscx100\\fscy100)}" if is_dynamic else "{\\blur0.8}"
        events.append(f"Dialogue: 0,{_ass_ts(start_t)},{_ass_ts(end_t)},Karaoke,,0,0,0,,{chunk_anim}{''.join(kara_pieces)}")

    ass_path.parent.mkdir(parents=True, exist_ok=True)
    ass_path.write_text(header + "\n" + "\n".join(events) + "\n", encoding="utf-8")
    return ass_path


def _format_srt_ts(sec: float) -> str:
    ms_total = max(0, int(round(sec * 1000)))
    h = ms_total // 3_600_000
    m = (ms_total % 3_600_000) // 60_000
    s = (ms_total % 60_000) // 1000
    ms = ms_total % 1000
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def export_project_srt(
    blueprint: dict[str, Any],
    srt_path: Path,
) -> Path:
    """
    Mengekspor softsub `.srt` bersih untuk upload Closed Captions (SEO YouTube),
    memakai word_timestamps Whisper bila ada atau estimasi durasi proporsional per suku kata.
    """
    res = blueprint.get("config", {}).get("resolution", {})
    w, h = int(res.get("width", 1920)), int(res.get("height", 1080))
    is_portrait = h > w
    subtitle_style = str(blueprint.get("config", {}).get("subtitle_style") or ("dynamic_shorts" if is_portrait else "clean_longform"))
    max_words = 3 if is_portrait else (4 if subtitle_style == "dynamic_shorts" else 10)
    max_words_per_line = 4 if is_portrait else 7

    blocks: list[str] = []
    cue_idx = 1

    whisper_words = blueprint.get("audio", {}).get("word_timestamps") or []
    if isinstance(whisper_words, list) and len(whisper_words) >= 3:
        clean_timed: list[tuple[str, float, float]] = []
        for it in whisper_words:
            w_txt = str(it.get("word") or "").strip()
            if not w_txt:
                continue
            ws = max(0.0, float(it.get("start", 0.0)))
            we = max(ws + 0.05, float(it.get("end", ws + 0.2)))
            clean_timed.append((w_txt, ws, we))
        timed_chunks = _chunk_timed_subtitle_words(clean_timed, max_words)
        for ch_idx, seg in enumerate(timed_chunks):
            if not seg:
                continue
            s_t = max(0.0, seg[0][1] - 0.02)
            next_s = timed_chunks[ch_idx + 1][0][1] if ch_idx + 1 < len(timed_chunks) and timed_chunks[ch_idx + 1] else (seg[-1][2] + 0.2)
            e_t = min(max(s_t + 0.16, seg[-1][2] + 0.08), max(s_t + 0.16, next_s - 0.02))
            words_only = [x[0] for x in seg]
            if not is_portrait and len(words_only) > max_words_per_line:
                mid = (len(words_only) + 1) // 2
                txt = f"{' '.join(words_only[:mid])}\n{' '.join(words_only[mid:])}"
            else:
                txt = " ".join(words_only)
            blocks.append(f"{cue_idx}\n{_format_srt_ts(s_t)} --> {_format_srt_ts(e_t)}\n{txt}")
            cue_idx += 1
    else:
        for scene in blueprint.get("scenes", []):
            narr = re.sub(r"\s+", " ", str(scene.get("narration") or scene.get("on_screen_text") or "")).strip()
            if not narr:
                continue
            s_start = float(scene.get("start_sec", 0.0))
            s_end = max(s_start + 0.4, float(scene.get("end_sec", s_start + 4.0)))
            s_dur = s_end - s_start
            scene_local_wts = scene.get("word_timestamps")
            timed: list[tuple[str, float, float]] = []
            if isinstance(scene_local_wts, list) and len(scene_local_wts) >= 2:
                for it in scene_local_wts:
                    w_txt = str(it.get("word") or "").strip()
                    if not w_txt:
                        continue
                    ws = s_start + max(0.0, float(it.get("start", 0.0)))
                    we = s_start + max(0.05, float(it.get("end", 0.2)))
                    timed.append((w_txt, ws, min(s_end, max(ws + 0.05, we))))
            if not timed:
                raw_words = narr.split(" ")
                weights = [_estimate_id_word_weight(w_tok) for w_tok in raw_words]
                tot_w = sum(weights) or 1.0
                c_t = s_start
                for w_tok, wt in zip(raw_words, weights):
                    sp = s_dur * (wt / tot_w)
                    timed.append((w_tok, c_t, min(s_end, c_t + sp)))
                    c_t = min(s_end, c_t + sp)
            timed_chunks = _chunk_timed_subtitle_words(timed, max_words)
            for ch_idx, seg in enumerate(timed_chunks):
                if not seg:
                    continue
                ws = seg[0][1]
                next_s = timed_chunks[ch_idx + 1][0][1] if ch_idx + 1 < len(timed_chunks) and timed_chunks[ch_idx + 1] else s_end
                we = min(max(ws + 0.16, seg[-1][2] + 0.08), max(ws + 0.16, next_s - 0.02))
                words_only = [x[0] for x in seg]
                if not is_portrait and len(words_only) > max_words_per_line:
                    mid = (len(words_only) + 1) // 2
                    txt = f"{' '.join(words_only[:mid])}\n{' '.join(words_only[mid:])}"
                else:
                    txt = " ".join(words_only)
                blocks.append(f"{cue_idx}\n{_format_srt_ts(ws)} --> {_format_srt_ts(we)}\n{txt}")
                cue_idx += 1

    srt_path.parent.mkdir(parents=True, exist_ok=True)
    srt_path.write_text("\n\n".join(blocks) + ("\n" if blocks else ""), encoding="utf-8")
    return srt_path


def render_headless_mp4_from_scenes(
    blueprint: dict[str, Any],
    scene_image_paths: list[Path],
    master_full: Path,
) -> bool:
    """
    Merender video MP4 HD identik dengan Vercel:
    - Ilustrasi AI Studio Ghibli hangat 16:9 / 9:16 + gerak Ken Burns bergantian
    - Maskot Chibi Comic animasi lip-sync & kedipan mata (bergantian kanan/kiri!)
    - Subtitle karaoke word-by-word kuning (#FDE047) sinkron narasi
    - Progress bar tipis ungu-cyan di tepi bawah + audio master -14 LUFS!
    """
    from backend.mascot_overlay import (
        build_chibi_mascot_animation_apng,
        extract_audio_mouth_envelope_ffmpeg,
    )

    ffmpeg_bin = resolve_ffmpeg_bin()
    if not ffmpeg_bin or not scene_image_paths:
        return False

    res = blueprint["config"]["resolution"]
    w, h, fps = int(res["width"]), int(res["height"]), int(res.get("fps", 30))
    is_portrait = h > w
    scenes = blueprint.get("scenes", [])
    temp_dir = master_full.parent / "_clips"
    temp_dir.mkdir(parents=True, exist_ok=True)

    audio_rel = blueprint.get("audio", {}).get("vo_path") or blueprint.get("audio", {}).get("bgm_path")
    audio_full = (ROOT_DIR / audio_rel) if audio_rel else None
    real_audio_dur = _probe_audio_duration_sec(audio_full) if blueprint.get("audio", {}).get("vo_path") else None

    # Sinkronisasi durasi tiap scene:
    # 1) Bila Audio Engineer sudah menyintesis VO per scene (`per_scene_synced=True`), pakai durasi asli tiap scene 1:1 (0ms drift!).
    # 2) Bila masih legacy single-pass audio, bagi durasi asli audio berdasarkan bobot suku kata narasi tiap scene (bukan tebakan rata LLM).
    is_per_scene_synced = bool(blueprint.get("audio", {}).get("per_scene_synced"))
    raw_durs = [max(1.5, float(sc.get("end_sec", 4.0)) - float(sc.get("start_sec", 0.0))) for sc in scenes]
    if is_per_scene_synced and raw_durs:
        synced_durs = list(raw_durs)
        if real_audio_dur and real_audio_dur > 1.0:
            diff = real_audio_dur - sum(synced_durs)
            # Serap selisih pembulatan kecil kontainer di scene terakhir tanpa menggeser awal scene sebelumnya
            if abs(diff) <= 0.65 and synced_durs[-1] + diff >= 1.2:
                synced_durs[-1] = round(synced_durs[-1] + diff, 3)
        cursor = 0.0
        for sc, sd in zip(scenes, synced_durs):
            sc["start_sec"] = round(cursor, 3)
            sc["end_sec"] = round(cursor + sd, 3)
            cursor += sd
    elif real_audio_dur and real_audio_dur > 4.0 and scenes:
        speech_weights: list[float] = []
        for sc, fallback_d in zip(scenes, raw_durs):
            words = [w for w in re.split(r"\s+", str(sc.get("narration") or "").strip()) if w]
            w_sum = sum(_estimate_id_word_weight(w) for w in words) if words else fallback_d * 10.0
            speech_weights.append(max(4.0, w_sum))
        total_sw = sum(speech_weights) or 1.0
        synced_durs = [max(1.6, real_audio_dur * (sw / total_sw)) for sw in speech_weights]
        # Normalkan ulang agar total persis sama dengan real_audio_dur
        norm_ratio = real_audio_dur / (sum(synced_durs) or 1.0)
        synced_durs = [round(d * norm_ratio, 3) for d in synced_durs]
        cursor = 0.0
        for sc, sd in zip(scenes, synced_durs):
            sc["start_sec"] = round(cursor, 3)
            sc["end_sec"] = round(cursor + sd, 3)
            cursor += sd
    else:
        synced_durs = raw_durs

    total_video_dur = max(1.0, sum(synced_durs))
    phase_to_emotion = {
        "hook": "curious",
        "data_proof": "empathetic",
        "retention": "authoritative",
        "payoff": "enthusiastic",
        "cta": "conversational",
    }
    mascot_w = int(w * (0.36 if is_portrait else 0.25))
    mascot_h = int(mascot_w * 1.24)
    cfg = blueprint.get("config", {})
    mascot_channel = (
        str(cfg.get("mascot_channel_name") or "").strip()
        or os.environ.get("ALBET_MASCOT_CHANNEL_NAME", "ALBET STUDIO").strip()
        or "ALBET STUDIO"
    )
    cfg_mascot = cfg.get("enable_mascot")
    show_mascot = (
        bool(cfg_mascot)
        if cfg_mascot is not None
        else os.environ.get("ALBET_ENABLE_MASCOT", "1").strip() != "0"
    )
    cfg_progress_bar = cfg.get("show_progress_bar")
    show_progress_bar = (
        bool(cfg_progress_bar)
        if cfg_progress_bar is not None
        else os.environ.get("ALBET_ENABLE_PROGRESS_BAR", "0").strip() == "1"
    )
    color_grade = str(cfg.get("color_grade") or "kodak_warm").strip().lower()
    enable_crossfade = cfg.get("enable_crossfade", True) is not False

    # Filter Color Grading Sinematik setara Studio Lab (kodak_warm / teal_orange / moody_noir / clean_studio)
    grade_vf_map = {
        "kodak_warm": "eq=contrast=1.06:saturation=1.10:brightness=0.01,colorbalance=rs=0.03:gs=0.01:bs=-0.02:rh=0.04:bh=-0.02,vignette=PI/6",
        "teal_orange": "eq=contrast=1.09:saturation=1.12,colorbalance=rs=-0.03:bs=0.05:rh=0.05:gh=0.01:bh=-0.03,vignette=PI/5.5",
        "moody_noir": "eq=contrast=1.14:saturation=0.82:brightness=-0.02,vignette=PI/4.5",
        "clean_studio": "eq=contrast=1.04:saturation=1.05,vignette=PI/7",
        "none": "",
    }
    grade_vf = grade_vf_map.get(color_grade, grade_vf_map["kodak_warm"])
    grade_chain = f",{grade_vf}" if grade_vf else ""

    # Context-Aware Mood Director: pastikan setiap scene punya scene_mood, energy_level,
    # camera_motion, dan transisi xfade kontekstual bebas repetisi sebelum render klip
    direct_scenes_mood_and_motion(scenes)

    # Rencana xfade nol-drift dengan durasi transisi dinamis per mood (0.2s hook_shock, 0.35s insight_data, 0.6s story_emotional, 0.32s solution_action)
    can_xfade = enable_crossfade and len(scenes) >= 2 and all(d >= 1.5 for d in synced_durs)
    mood_transition_durs = [
        float(sc.get("transition_duration_sec") or 0.32) for sc in scenes[:-1]
    ]
    xfade_plan = (
        compute_zero_drift_xfade_plan(
            synced_durs,
            xfade_dur=0.28,
            transition_durs=mood_transition_durs,
        )
        if can_xfade
        else {
            "use_xfade": False,
            "xfade_dur": 0.0,
            "xfade_durs": [],
            "clip_render_durs": list(synced_durs),
            "offsets": [],
            "expected_total_dur": round(sum(synced_durs), 3),
        }
    )
    clip_render_durs: list[float] = xfade_plan["clip_render_durs"]

    clip_paths: list[Path] = []
    clip_durs: list[float] = []
    clip_logical_durs: list[float] = []
    elapsed_so_far = 0.0
    for idx, (scene, img_path, dur, render_dur) in enumerate(
        zip(scenes, scene_image_paths, synced_durs, clip_render_durs), start=1
    ):
        frames = max(30, int(round(render_dur * fps)))
        clip_path = temp_dir / f"clip_{idx:02d}.mp4"

        # 1) Siapkan subtitle ASS karaoke word-by-word sinkron narasi (dynamic_shorts / clean_longform + anti-tabrak maskot)
        scene_index = idx - 1
        on_left = (scene_index % 3) == 1
        sub_style = str(
            blueprint.get("config", {}).get("subtitle_style")
            or os.environ.get("ALBET_SUBTITLE_STYLE", "").strip()
            or ("dynamic_shorts" if is_portrait else "clean_longform")
        )
        sub_accent = str(
            blueprint.get("config", {}).get("subtitle_accent_hex")
            or os.environ.get("ALBET_SUBTITLE_ACCENT", "").strip()
            or "#FFD600"
        )
        scene_wts: list[dict[str, Any]] = []
        direct_scene_wts = scene.get("word_timestamps")
        if isinstance(direct_scene_wts, list) and len(direct_scene_wts) >= 1:
            for wt in direct_scene_wts:
                w_txt = str(wt.get("word") or "").strip()
                if not w_txt:
                    continue
                w_st = max(0.0, min(dur - 0.05, float(wt.get("start", 0.0))))
                w_en = max(w_st + 0.05, min(dur, float(wt.get("end", w_st + 0.2))))
                scene_wts.append({"word": w_txt, "start": w_st, "end": w_en})
        else:
            all_wts = blueprint.get("audio", {}).get("word_timestamps") or []
            if isinstance(all_wts, list) and all_wts:
                s_win_start = elapsed_so_far
                s_win_end = elapsed_so_far + dur
                for wt in all_wts:
                    w_st = float(wt.get("start", -1.0))
                    w_en = float(wt.get("end", -1.0))
                    if w_st >= s_win_start - 0.05 and w_st < s_win_end:
                        scene_wts.append(
                            {
                                "word": wt.get("word", ""),
                                "start": max(0.0, w_st - s_win_start),
                                "end": max(0.06, min(dur, w_en - s_win_start)),
                            }
                        )

        ass_file = _build_scene_karaoke_ass(
            temp_dir / f"sub_{idx:02d}.ass",
            str(scene.get("narration") or scene.get("on_screen_text") or ""),
            dur,
            w,
            h,
            subtitle_style=sub_style,
            accent_hex=sub_accent,
            word_timestamps=scene_wts if len(scene_wts) >= 1 else None,
            avoid_mascot_side=("left" if on_left else "right") if show_mascot else None,
        )
        ass_escaped = ass_file.resolve().as_posix().replace(":", "\\:")

        # 2) Siapkan Maskot Korean Manhwa v4.0 animasi halus transparan RGBA (lip-sync VO asli + kedipan asimetris natural 3.2-4.2 dtk!)
        facing_dir = 1 if on_left else -1
        emotion = phase_to_emotion.get(str(scene.get("phase") or "retention"), "conversational")
        # Rotasi 6 gesture lintas scene (tidak pernah 2 scene berurutan memakai gesture yang sama!)
        scene_gesture_cycle = ("thinking", "shocked", "idea", "point", "crossed", "thumbsup")
        scene_gesture = scene_gesture_cycle[scene_index % len(scene_gesture_cycle)]
        mascot_fps = 20
        has_real_vo = bool(blueprint.get("audio", {}).get("vo_path") and audio_full and audio_full.exists())
        scene_mouth_env = (
            extract_audio_mouth_envelope_ffmpeg(
                audio_full,
                start_sec=elapsed_so_far,
                duration_sec=dur,
                fps=mascot_fps,
                ffmpeg_bin=ffmpeg_bin,
            )
            if (show_mascot and has_real_vo)
            else None
        )
        if scene_mouth_env and render_dur > dur + 0.01:
            tail_frames = max(0, int(round((render_dur - dur) * mascot_fps)))
            scene_mouth_env = list(scene_mouth_env) + [0.0] * tail_frames
        mascot_anim_dur = render_dur if scene_mouth_env else min(render_dur, 4.0)
        mascot_apng = (
            build_chibi_mascot_animation_apng(
                temp_dir / f"mascot_{idx:02d}.png",
                emotion=emotion,
                facing_dir=facing_dir,
                channel_name=mascot_channel,
                size_w=mascot_w,
                size_h=mascot_h,
                fps=mascot_fps,
                gesture=scene_gesture,
                scene_index=scene_index,
                duration_sec=mascot_anim_dur,
                mouth_envelope=scene_mouth_env,
                time_offset_sec=elapsed_so_far,
            )
            if show_mascot
            else None
        )

        # 3) Gerak kamera kontekstual mengikuti Context-Aware Mood Director (bukan modulo acak!)
        cam_motion = str(scene.get("camera_motion") or "").strip().lower()
        if cam_motion == "fast_zoom_shake":
            # Hook/Shock: zoom-in cepat + sedikit micro-shake halus di awal scene
            zp = (
                f"zoompan=z='min(1.03+0.0018*on,1.11)':"
                f"x='iw/2-(iw/zoom/2)+if(lt(on,18),sin(on*1.9)*6,0)':"
                f"y='ih/2-(ih/zoom/2)+if(lt(on,18),cos(on*1.5)*4,0)':d={frames}:s={w}x{h}:fps={fps}"
            )
        elif cam_motion == "slow_ken_burns":
            # Story/Emosional: slow Ken Burns tenang & lembut
            zp = f"zoompan=z='min(1.01+0.00028*on,1.055)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={w}x{h}:fps={fps}"
        elif cam_motion == "ken_burns_out":
            zp = f"zoompan=z='if(eq(on,1),1.09,max(zoom-0.00055,1.0))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={w}x{h}:fps={fps}"
        elif cam_motion == "pan_right":
            zp = f"zoompan=z='1.06':x='(iw-iw/zoom)*on/{max(1, frames)}':y='ih/2-(ih/zoom/2)':d={frames}:s={w}x{h}:fps={fps}"
        elif cam_motion == "pan_left":
            zp = f"zoompan=z='1.06':x='(iw-iw/zoom)*(1-on/{max(1, frames)})':y='ih/2-(ih/zoom/2)':d={frames}:s={w}x{h}:fps={fps}"
        else:
            zp = f"zoompan=z='min(zoom+0.00055,1.09)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={w}x{h}:fps={fps}"

        # Progress bar tipis cyan di tepi bawah (default OFF; aktifkan via config.show_progress_bar=True / ALBET_ENABLE_PROGRESS_BAR=1)
        prog_start = int(w * (elapsed_so_far / total_video_dur))
        prog_end = int(w * ((elapsed_so_far + dur) / total_video_dur))
        prog_delta = max(1, prog_end - prog_start)
        elapsed_so_far += dur

        base_chain = (
            f"[0:v]scale={int(w * 1.12)}:{int(h * 1.12)}:force_original_aspect_ratio=increase,"
            f"crop={int(w * 1.12)}:{int(h * 1.12)},{zp}{grade_chain},"
            f"subtitles=filename='{ass_escaped}'[bgsub]"
        )

        cmd = [ffmpeg_bin, "-y", "-loop", "1", "-i", str(img_path)]
        has_mascot = bool(mascot_apng and mascot_apng.exists())
        if has_mascot and mascot_apng is not None:
            cmd.extend(["-ignore_loop", "0", "-i", str(mascot_apng)])
            mx = int(w * (0.015 if on_left else 0.745)) if not is_portrait else int(w * (0.02 if on_left else 0.64))
            my = int(h - mascot_h)
            if show_progress_bar:
                pbar_src = f"color=c=0x38BDF8@0.95:s={w}x6:r={fps}[pbar]"
                pbar_overlay = f"overlay=x='-{w}+{prog_start}+{prog_delta}*min(1,t/{dur:.2f})':y={h - 6}:shortest=1[vout]"
                filter_complex = (
                    f"{base_chain};{pbar_src};"
                    f"[bgsub][1:v]overlay={mx}:{my}:shortest=1,"
                    f"drawbox=x=0:y={h - 6}:w={w}:h=6:color=0xFFFFFF@0.12:t=fill[withbar];"
                    f"[withbar][pbar]{pbar_overlay}"
                )
            else:
                filter_complex = f"{base_chain};[bgsub][1:v]overlay={mx}:{my}:shortest=1[vout]"
            cmd.extend(["-filter_complex", filter_complex, "-map", "[vout]"])
        else:
            if show_progress_bar:
                pbar_src = f"color=c=0x38BDF8@0.95:s={w}x6:r={fps}[pbar]"
                pbar_overlay = f"overlay=x='-{w}+{prog_start}+{prog_delta}*min(1,t/{dur:.2f})':y={h - 6}:shortest=1[vout]"
                filter_complex = (
                    f"{base_chain};{pbar_src};"
                    f"[bgsub]drawbox=x=0:y={h - 6}:w={w}:h=6:color=0xFFFFFF@0.12:t=fill[withbar];"
                    f"[withbar][pbar]{pbar_overlay}"
                )
            else:
                filter_complex = f"{base_chain};[bgsub]null[vout]"
            cmd.extend(["-filter_complex", filter_complex, "-map", "[vout]"])

        cmd.extend(
            [
                "-t",
                f"{render_dur:.3f}",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-pix_fmt",
                "yuv420p",
                "-an",
                str(clip_path),
            ]
        )
        proc = subprocess.run(cmd, capture_output=True, timeout=150, check=False)
        if proc.returncode == 0 and clip_path.exists() and clip_path.stat().st_size > 1000:
            clip_paths.append(clip_path)
            clip_durs.append(render_dur)
            clip_logical_durs.append(dur)

    if not clip_paths:
        return False

    audio_rel = blueprint.get("audio", {}).get("vo_path") or blueprint.get("audio", {}).get("bgm_path")
    audio_full = (ROOT_DIR / audio_rel) if audio_rel else None
    has_vo = bool(blueprint.get("audio", {}).get("vo_path"))

    # Transisi xfade kontekstual nol-drift mengikuti Context-Aware Mood Director (offset = sum(logical_durs[:i]))
    if xfade_plan["use_xfade"] and len(clip_paths) == len(synced_durs) and len(clip_paths) >= 2:
        xfade_durs: list[float] = xfade_plan.get("xfade_durs") or [
            float(xfade_plan["xfade_dur"]) for _ in range(len(clip_paths) - 1)
        ]
        xfade_offsets: list[float] = xfade_plan["offsets"]
        xfade_cmd = [ffmpeg_bin, "-y"]
        for cp in clip_paths:
            xfade_cmd.extend(["-i", str(cp)])
        audio_input_idx: int | None = None
        if audio_full and audio_full.exists():
            audio_input_idx = len(clip_paths)
            if not has_vo:
                xfade_cmd.extend(["-stream_loop", "-1"])
            xfade_cmd.extend(["-i", str(audio_full)])

        valid_ffmpeg_xfades = {
            "fade", "fadewhite", "wipeleft", "wiperight", "slideup", "slidedown",
            "diagtl", "diagbr", "zoomin", "pixelize", "dissolve",
        }
        xfade_filters: list[str] = []
        prev_label = "[0:v]"
        for i in range(1, len(clip_paths)):
            offset = max(0.2, float(xfade_offsets[i - 1]))
            xf_dur = float(xfade_durs[i - 1]) if i - 1 < len(xfade_durs) else float(xfade_plan["xfade_dur"])
            raw_xf = str(scenes[i - 1].get("ffmpeg_xfade_transition") or "fade").strip().lower()
            xf_name = raw_xf if raw_xf in valid_ffmpeg_xfades else "fade"
            out_label = "[vfinal]" if i == len(clip_paths) - 1 else f"[vx{i}]"
            xfade_filters.append(
                f"{prev_label}[{i}:v]xfade=transition={xf_name}:duration={xf_dur:.3f}:offset={offset:.3f}{out_label}"
            )
            prev_label = out_label

        xfade_cmd.extend(["-filter_complex", ";".join(xfade_filters), "-map", "[vfinal]"])
        if audio_input_idx is not None:
            xfade_cmd.extend(["-map", f"{audio_input_idx}:a", "-c:a", "aac", "-b:a", "192k", "-shortest"])
        else:
            xfade_cmd.extend(["-an"])
        xfade_cmd.extend(
            [
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                str(master_full),
            ]
        )
        xproc = subprocess.run(xfade_cmd, capture_output=True, timeout=220, check=False)
        if xproc.returncode == 0 and master_full.exists() and master_full.stat().st_size > 2000:
            return True

    # Fallback aman: concat dengan outpoint durasi logis agar tetap 0ms drift meski xfade gagal
    concat_list = temp_dir / "concat.txt"
    concat_lines: list[str] = []
    for p, l_dur in zip(clip_paths, clip_logical_durs):
        concat_lines.append(f"file '{p.resolve().as_posix()}'")
        concat_lines.append(f"outpoint {l_dur:.3f}")
    concat_list.write_text("\n".join(concat_lines), encoding="utf-8")

    mux_cmd = [
        ffmpeg_bin,
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        str(concat_list),
    ]
    if audio_full and audio_full.exists():
        if not has_vo:
            # Loop BGM agar tidak memotong durasi video menjadi 8 detik saat hanya pakai BGM
            mux_cmd.extend(["-stream_loop", "-1"])
        mux_cmd.extend(["-i", str(audio_full), "-c:a", "aac", "-b:a", "192k", "-shortest"])
    else:
        mux_cmd.extend(["-an"])
    mux_cmd.extend(
        [
            "-c:v",
            "copy",
            "-movflags",
            "+faststart",
            str(master_full),
        ]
    )
    proc = subprocess.run(mux_cmd, capture_output=True, timeout=180, check=False)
    return proc.returncode == 0 and master_full.exists() and master_full.stat().st_size > 2000
