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

ROOT_DIR = Path(__file__).resolve().parent.parent

NEGATIVE_PROMPT_DEFAULT = (
    "multi-panel, comic strip, comic grid, split screen, diptych, collage, borders, frame, "
    "text, words, letters, numbers, gibberish, watermark, logo, signature, speech bubbles, "
    "deformed hands, extra fingers, mutated limbs, extra limbs, distorted face, cropped head, "
    "blurry, muddy details, lowres, jpeg artifacts, worst quality"
)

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
        re.compile(r"(investasi|saham|reksadana|dividen|crypto|kripto|trading|emas|aset)", re.I),
        "modern investing workspace with glowing financial chart monitor, ledger notebook, and golden coins on wooden desk",
    ),
    (
        re.compile(r"(gaji|uang|keuangan|finansial|rupiah|tabung|menabung|hemat|frugal|utang|boros|budget)", re.I),
        "young Indonesian professional organizing rupiah bills beside a clear glass savings jar and budget planner under warm desk lamp",
    ),
    (
        re.compile(r"(youtube|konten|kreator|thumbnail|viral|algoritma|monetisasi|subscriber|views)", re.I),
        "focused content creator at a glowing studio desk with video editing timeline monitor and condenser microphone",
    ),
    (
        re.compile(r"(ai|robot|teknologi|coding|koding|otomasi|aplikasi|laptop|komputer)", re.I),
        "focused young creator working on a glowing laptop surrounded by futuristic clean digital workspace lighting",
    ),
    (
        re.compile(r"(produktivitas|waktu|fokus|belajar|menunda|prokrastinasi|burnout|kebiasaan|habit|rutinitas|pagi)", re.I),
        "tidy sunlit wooden study desk with classic analog clock, open daily planner, coffee cup, and golden morning window light",
    ),
    (
        re.compile(r"(bisnis|umkm|jualan|omzet|cuan|toko|warung|marketing|ecommerce|shopee|tokopedia)", re.I),
        "lively modern Indonesian small-business studio stacked with neat shipping parcels and glowing sales dashboard",
    ),
    (
        re.compile(r"(psikologi|otak|pikiran|stres|overthinking|cemas|manipulasi|karisma|stoik|mental|tidur)", re.I),
        "expressive character sitting thoughtfully by a glowing window in dramatic chiaroscuro light symbolizing mental breakthrough",
    ),
    (
        re.compile(r"(sehat|olahraga|lari|gym|gula|puasa|diet|nutrisi|kopi|makan|jantung)", re.I),
        "energetic morning jogger in sunlit tropical park or vibrant kitchen table with wholesome fresh food and warm sunlight",
    ),
    (
        re.compile(r"(sejarah|kerajaan|nusantara|kolonial|perang|kemerdekaan|biografi|tokoh)", re.I),
        "atmospheric historical Indonesian archipelago heritage scene with traditional wooden ships and golden sunset clouds",
    ),
    (
        re.compile(r"(horor|misteri|seram|hantu|malam|lorong|konspirasi|aneh|rahasia)", re.I),
        "eerie dimly lit mysterious corridor illuminated by a single warm flashlight beam and dramatic long shadows",
    ),
    (
        re.compile(r"(hp|ponsel|smartphone|scroll|sosmed|tiktok|instagram|begadang)", re.I),
        "person illuminated by a glowing smartphone screen in a dim cozy bedroom at night",
    ),
    (
        re.compile(r"(guru|sekolah|kuliah|kampus|skripsi|sarjana|ijazah|ujian|pendidikan)", re.I),
        "focused Indonesian student or teacher in warm sunlit classroom surrounded by open textbooks and chalkboard",
    ),
    (
        re.compile(r"(rumah|properti|kpr|kos|apartemen|mobil|motor|listrik)", re.I),
        "warm modern Indonesian home facade with house keys and glowing golden-hour lighting",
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
    lower = (text or "").lower()
    matched: list[str] = []
    for pattern, desc in TOPIC_VISUAL_PATTERNS:
        if pattern.search(lower):
            matched.append(desc)
            if len(matched) >= 2:
                break
    if matched:
        return ", combined with ".join(matched)
    return "expressive young Indonesian creator in a warm modern studio surrounded by glowing topic-relevant props"


def resolve_ai_target_dimensions(aspect_ratio: str) -> tuple[int, int]:
    """Menjaga rasio asli 16:9 (1024x576) atau 9:16 (576x1024) agar ilustrasi tidak terpotong 1:1."""
    return (576, 1024) if aspect_ratio == "9:16" else (1024, 576)


def build_scene_illustration_prompt(
    theme: str,
    scene: dict[str, Any],
    video_style: str,
    aspect_ratio: str,
) -> str:
    style_desc = STYLE_PROMPT_MAP.get(video_style, STYLE_PROMPT_MAP["cinematic_storytelling"])
    framing = "9:16 vertical portrait" if aspect_ratio == "9:16" else "16:9 widescreen"
    custom_en = str(scene.get("visual_prompt") or "").strip()
    scene_text = f"{theme} {scene.get('narration', '')} {scene.get('on_screen_text', '')}"
    visual_world = custom_en if len(custom_en) >= 12 else extract_topic_visual_english(scene_text)
    scene_type = str(scene.get("phase") or scene.get("scene_type") or "retention")
    mood = {
        "hook": "dramatic curiosity spotlight lighting, wide-eyed expressive realization, rich vibrant contrast",
        "data_proof": "clear dramatic editorial lighting highlighting key visual contrast, sharp storytelling composition",
        "retention": "clear focused storytelling medium shot, balanced warm golden key light and cool slate shadows",
        "payoff": "uplifting golden breakthrough lighting, triumphant confident posture, bright resolution",
        "cta": "warm inviting eye-level framing looking optimistically toward a bright sunlit horizon",
    }.get(scene_type, "balanced cinematic editorial lighting")

    is_stickman = video_style == "whiteboard_doodle"
    clarity = (
        "clean uniform ink line thickness, well-proportioned circular stickman head and neat limbs, crisp edges"
        if is_stickman
        else "sharp well-defined subject silhouette, clean accurate human anatomy with five-finger hands, coherent single-perspective background, crisp vivid details"
    )
    return (
        f"Single full-bleed standalone {framing} illustration, one unified continuous scene filling the frame edge-to-edge. "
        f"Art style: {style_desc}. "
        f"Concrete scene: {visual_world}. "
        f"Mood & lighting: {mood}. "
        f"Visual definition: {clarity}. "
        "Composition: clear focal subject in upper-middle frame with comfortable headroom and clean unobstructed lower third. "
        "Strict rules: strictly one single scene only, no multi-panel layout, no comic grid, no split screen, no borders, no text, no words, no letters, no watermark."
    )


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
        "Warm golden-hour Studio Ghibli sunlight, soft glowing amber rim light, rich cozy hand-painted anime color palette readable at tiny phone size"
        if video_style == "cinematic_storytelling"
        else "Ultra-crisp focus, vibrant golden-amber and electric-cyan studio rim lighting, high color saturation and micro-contrast readable at tiny phone size"
    )
    return (
        f"Single full-bleed {'9:16 vertical' if is_portrait else '16:9 widescreen'} YouTube thumbnail artwork. "
        f"{comp}. Art style: {thumb_style}. "
        f"{lighting_note}, "
        "clean accurate anatomy and hands, zero blur, zero dark muddy shadows, strictly zero text, zero letters, zero words, zero numbers, zero logos, zero watermarks."
    )


_CF_QUOTA_EXHAUSTED = False


def _fetch_cloudflare_ai_image(prompt: str, width: int, height: int, seed: int) -> bytes | None:
    global _CF_QUOTA_EXHAUSTED
    if _CF_QUOTA_EXHAUSTED or os.environ.get("ALBET_OFFLINE_RENDER", "").strip() == "1":
        return None
    account_id = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip()
    api_token = os.environ.get("CLOUDFLARE_API_TOKEN", "").strip()
    if not (account_id and api_token):
        return None
    w = max(256, min(1024, (width // 8) * 8))
    h = max(256, min(1024, (height // 8) * 8))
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
                ("prompt", prompt[:980]),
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
                "prompt": prompt[:980],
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
            payload = {"prompt": prompt[:980], "steps": 4, "seed": seed}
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
    clean = re.sub(
        r"^Single full-bleed standalone\s+(?:16:9 widescreen|9:16 vertical)\s+(?:illustration|YouTube thumbnail artwork)[^.]*\.\s*",
        "",
        (prompt or "").strip(),
        flags=re.I,
    )
    clean = re.sub(r"\s+", " ", clean).strip()
    if len(clean) > 420:
        clean = clean[:420].rsplit(" ", 1)[0]
    if "no text" not in clean.lower():
        clean = f"{clean}, no text, no watermark"
    return clean


def _fetch_pollinations_image(prompt: str, width: int, height: int, seed: int) -> bytes | None:
    if os.environ.get("ALBET_OFFLINE_RENDER", "").strip() == "1":
        return None
    w = min(1024, max(512, width))
    h = min(1024, max(512, height))
    compact = _compact_pollinations_prompt(prompt)
    encoded = urllib.parse.quote(compact, safe="")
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


def _fetch_gemini_image(prompt: str, aspect_ratio: str) -> bytes | None:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key or os.environ.get("ALBET_OFFLINE_RENDER", "").strip() == "1":
        return None
    for model in ("gemini-3.1-flash-image", "gemini-3.1-flash-lite-image", "gemini-2.5-flash-image"):
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        gen_cfg: dict[str, Any] = (
            {"responseModalities": ["TEXT", "IMAGE"]}
            if "2.0-flash-exp" in model
            else {"responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": aspect_ratio}}
        )
        req = urllib.request.Request(
            url,
            data=json.dumps({"contents": [{"parts": [{"text": prompt}]}], "generationConfig": gen_cfg}).encode("utf-8"),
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


def _fetch_huggingface_image(prompt: str, width: int, height: int) -> bytes | None:
    token = (os.environ.get("HF_TOKEN") or os.environ.get("HUGGINGFACE_TOKEN") or "").strip()
    if not token or os.environ.get("ALBET_OFFLINE_RENDER", "").strip() == "1":
        return None
    w = max(512, min(1024, (width // 8) * 8))
    h = max(512, min(1024, (height // 8) * 8))
    for model_id in ("black-forest-labs/FLUX.1-schnell", "stabilityai/stable-diffusion-xl-base-1.0"):
        url = f"https://router.huggingface.co/hf-inference/models/{model_id}"
        params: dict[str, Any] = {"width": w, "height": h}
        if "stable-diffusion" in model_id:
            params["negative_prompt"] = NEGATIVE_PROMPT_DEFAULT
        req = urllib.request.Request(
            url,
            data=json.dumps({"inputs": prompt[:950], "parameters": params}).encode("utf-8"),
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


def _fetch_aihorde_image(prompt: str, aspect_ratio: str, seed: int) -> bytes | None:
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

    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "apikey": api_key,
        "Client-Agent": "AlbetAIStudio:5.0:https://albet-ai-studio.vercel.app",
        "User-Agent": "AlbetAIStudio/5.0",
    }
    payload = {
        "prompt": f"{prompt[:820]} ### {NEGATIVE_PROMPT_DEFAULT[:420]}",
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


def fetch_best_ai_image_bytes(prompt: str, width: int, height: int, aspect_ratio: str, seed: int) -> bytes | None:
    """Mencoba Cloudflare Workers AI -> HuggingFace -> AI Horde (Gratis Unlimited Vercel) -> Pollinations -> Gemini Image."""
    for fn in (
        lambda: _fetch_cloudflare_ai_image(prompt, width, height, seed),
        lambda: _fetch_huggingface_image(prompt, width, height),
        lambda: _fetch_aihorde_image(prompt, aspect_ratio, seed),
        lambda: _fetch_pollinations_image(prompt, width, height, seed),
        lambda: _fetch_gemini_image(prompt, aspect_ratio),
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


def _find_system_bold_font() -> str | None:
    candidates = (
        "C:/Windows/Fonts/impact.ttf",
        "C:/Windows/Fonts/arialbd.ttf",
        "C:/Windows/Fonts/segoeuib.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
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


def build_curiosity_thumbnail_variants(theme: str, narration: str = "") -> list[dict[str, str]]:
    """Menyusun 3 variasi hook thumbnail High-CTR (2–4 kata tajam, bebas ambigu, anti-duplikat judul) + ekspresi maskot."""
    clean_theme = re.sub(r"\s+", " ", (theme or "")).strip()
    topic_lower = clean_theme.lower()
    raw_words = [w for w in re.sub(r"[^\w\s]", " ", clean_theme).split() if len(w) >= 2]
    non_subject = ID_STOPWORDS | {
        "fakta", "pahit", "manis", "alasan", "jebakan", "panduan", "cara", "tips", "trik",
        "rahasia", "kesalahan", "fatal", "langkah", "strategi", "metode", "kebiasaan",
        "mengatur", "membuat", "menjadi", "mengelola", "menghindari", "mengatasi", "mengubah",
        "anti", "tanpa", "bocor", "halus", "cepat", "mudah", "praktis", "efektif", "nyata",
        "sehari", "pemula", "orang", "gagal", "sukses", "kecil", "besar", "ampuh", "lengkap",
    }
    meaningful = [w for w in raw_words if w.lower() not in non_subject and not w.isdigit()]
    meaningful = [w for w in meaningful if len(w) >= 3 or w.upper() in {"AI", "EV", "YT", "IG", "UI", "UX", "HP"}]
    core = _trim_words_clean((meaningful[0] if meaningful else "TOPIK").upper(), 12)
    second = _trim_words_clean((meaningful[1] if len(meaningful) > 1 else "").upper(), 10)

    year_m = re.search(r"\b(20[2-3]\d)\b", clean_theme)
    year_tok = year_m.group(1) if year_m else ""
    unit_m = re.search(r"\b(\d+(?:[.,]\d+)?\s*(?:menit|detik|jam|hari|%|x|juta|ribu))\b", clean_theme, re.I)
    main_num = _trim_words_clean(unit_m.group(1).strip().upper(), 10) if unit_m else ""
    list_m = re.search(
        r"\b(\d{1,2})\s+(fakta(?:\s+pahit|\s+gelap)?|kesalahan(?:\s+fatal)?|alasan|tanda|kebiasaan|cara|rahasia|langkah)\b",
        clean_theme,
        re.I,
    )
    list_badge = _trim_words_clean(" ".join(f"{list_m.group(1)} {list_m.group(2)}".upper().split()[:3]), 15) if list_m else ""

    if year_tok and core != year_tok:
        subject = f"{core} {year_tok}".strip()
    elif main_num and core not in main_num:
        subject = f"{core} {main_num}".strip()
    elif second and second not in main_num:
        subject = f"{core} {second}".strip()
    else:
        subject = core
    subject = _trim_words_clean(subject, 16)

    if re.search(r"(fakta\s+pahit|pahit|kenyataan|realita|krisis|indonesia|negara|rakyat|sosial|pendidikan)", topic_lower):
        return [
            {
                "variant_id": "thumb-a",
                "archetype": "editorial_cutout",
                "badge": list_badge or "FAKTA PAHIT",
                "headline_top": subject,
                "headline_accent": "BIKIN KAGET!",
                "hook_text": _trim_words_clean(f"{subject} BIKIN KAGET!", 36),
                "accent_hex": "#facc15",
                "mascot_emotion": "shocked",
            },
            {
                "variant_id": "thumb-b",
                "archetype": "split_vs",
                "badge": "JANJI VS REALITA",
                "headline_top": "YANG DIKIRA",
                "headline_accent": f"REALITA {year_tok}" if year_tok else "REALITANYA!",
                "hook_text": _trim_words_clean(f"YANG DIKIRA VS REALITA {year_tok or ''}", 36),
                "accent_hex": "#f43f5e",
                "mascot_emotion": "authoritative",
            },
            {
                "variant_id": "thumb-c",
                "archetype": "proof_magnifier",
                "badge": "WAJIB TAHU",
                "headline_top": f"NASIB {year_tok}?" if year_tok else f"{core}?",
                "headline_accent": "DATA ASLINYA!",
                "hook_text": _trim_words_clean(f"NASIB {year_tok or core}? DATA ASLINYA!", 36),
                "accent_hex": "#22d3ee",
                "mascot_emotion": "curious",
            },
        ]

    if re.search(r"(gaji|uang|investasi|saham|utang|hemat|frugal|bisnis|cuan)", topic_lower):
        return [
            {
                "variant_id": "thumb-a",
                "archetype": "editorial_cutout",
                "badge": list_badge or "BONGKAR FAKTA",
                "headline_top": subject,
                "headline_accent": "TERNYATA BOCOR!",
                "hook_text": _trim_words_clean(f"{subject} TERNYATA BOCOR!", 36),
                "accent_hex": "#facc15",
                "mascot_emotion": "shocked",
            },
            {
                "variant_id": "thumb-b",
                "archetype": "split_vs",
                "badge": "SALAH VS BENAR",
                "headline_top": "CARA BOROS",
                "headline_accent": "TRIK HEMAT",
                "hook_text": _trim_words_clean(f"CARA BOROS VS TRIK HEMAT {core}", 36),
                "accent_hex": "#f43f5e",
                "mascot_emotion": "authoritative",
            },
            {
                "variant_id": "thumb-c",
                "archetype": "proof_magnifier",
                "badge": "BUKTI NYATA",
                "headline_top": _trim_words_clean(f"RAHASIA {core}", 16),
                "headline_accent": "CEPAT NAIK!",
                "hook_text": _trim_words_clean(f"RAHASIA {core} CEPAT NAIK!", 36),
                "accent_hex": "#22d3ee",
                "mascot_emotion": "curious",
            },
        ]

    if re.search(r"(youtube|viral|konten|ai|algoritma|coding|teknologi|automasi|otomasi)", topic_lower):
        shock_top, shock_badge, emo_a = "STOP CARA INI!", "TRIK RAHASIA", "idea"
    elif re.search(r"(kesalahan|jebakan|bahaya|rugi|gagal|burnout|stres|penipuan)", topic_lower):
        shock_top, shock_badge, emo_a = "STOP SEKARANG!", "JANGAN KENA", "shocked"
    else:
        shock_top, shock_badge, emo_a = "STOP CARA LAMA!", "JARANG TAHU", "idea"

    var_a_top = _trim_words_clean(f"CUMA {main_num}?" if main_num else shock_top, 16)
    return [
        {
            "variant_id": "thumb-a",
            "archetype": "editorial_cutout",
            "badge": list_badge or (_trim_words_clean(f"FAKTA {main_num}", 15) if main_num else shock_badge),
            "headline_top": var_a_top,
            "headline_accent": subject,
            "hook_text": _trim_words_clean(f"{var_a_top} {subject}", 36),
            "accent_hex": "#facc15",
            "mascot_emotion": emo_a,
        },
        {
            "variant_id": "thumb-b",
            "archetype": "split_vs",
            "badge": "SALAH VS BENAR",
            "headline_top": "CARA LAMA",
            "headline_accent": "TRIK BARU",
            "hook_text": _trim_words_clean(f"CARA LAMA VS TRIK BARU {core}", 36),
            "accent_hex": "#f43f5e",
            "mascot_emotion": "authoritative",
        },
        {
            "variant_id": "thumb-c",
            "archetype": "proof_magnifier",
            "badge": "BUKTI NYATA",
            "headline_top": _trim_words_clean(f"RAHASIA {core}", 16),
            "headline_accent": "HASIL NYATA!",
            "hook_text": _trim_words_clean(f"RAHASIA {core} HASIL NYATA!", 36),
            "accent_hex": "#22d3ee",
            "mascot_emotion": "curious",
        },
    ]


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
    top_text = _trim_words_clean((variant.get("headline_top") or "TERNYATA SALAH!").upper(), 18)
    acc_text = _trim_words_clean((variant.get("headline_accent") or "BONGKAR FAKTA").upper(), 18)
    badge_text = _trim_words_clean((variant.get("badge") or "WAJIB TAHU").upper(), 16)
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
        # Posisi tepat di Rule of Thirds kanan (wajah aman di y=18%..56%, 100% BEBAS zona durasi YT 10:24 di pojok kanan bawah!)
        rim_color = (52, 211, 153) if archetype == "split_vs" else ((56, 189, 248) if archetype == "proof_magnifier" else (251, 191, 36))
        if is_portrait:
            canvas = _composite_anime_host_with_rim_glow(
                canvas,
                emotion=mascot_emotion,
                rim_rgb=rim_color,
                target_cx=int(width * 0.50),
                target_bottom_y=int(height * 0.99),
                mascot_w=int(width * 0.64),
                mascot_h=int(width * 0.64 * 1.28),
                facing_dir=-1,
            )
        else:
            mascot_cx = int(width * (0.79 if archetype == "split_vs" else 0.77))
            mascot_w = int(width * (0.37 if archetype == "split_vs" else 0.43))
            mascot_h = int(mascot_w * 1.24)
            mascot_bot = int(height * (1.14 if archetype == "split_vs" else 1.07))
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

        # 4. Tipografi Raksasa Mobile-First (Terbaca Tajam di 160x90 px HP!)
        draw = ImageDraw.Draw(canvas)
        font_path = _find_system_bold_font()

        if archetype == "split_vs" and not is_portrait:
            # Layout VS Pro:
            # Kiri (Zona Merah): Badge + Ikon X vektor merah + Teks Masalah Raksasa
            # Tengah: Lingkaran VS emas menyala tepat di garis diagonal
            # Kanan (Zona Hijau): Pita Menang hijau-emas dengan ikon centang vektor tepat di atas maskot (100% bebas wajah & zona 10:24!)
            left_max_w = int(width * 0.39)
            pad_x = 54

            # Badge kompak kiri atas
            f_badge = _fit_pillow_font(draw, badge_text, font_path, left_max_w - 20, 32, 22)
            badge_img = _draw_tilted_ribbon_rgba(
                badge_text, f_badge, bg_rgb=(225, 29, 72), fg_rgb=(255, 255, 255), angle_deg=-1.5, pad_x=22, pad_y=11, radius=10
            )
            canvas = _safe_alpha_paste(canvas, badge_img, pad_x - 36, int(height * 0.08) - 34)

            # Ikon silang vektor X merah tajam (bebas masalah missing Unicode glyph di Impact!)
            icon_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            idraw = ImageDraw.Draw(icon_layer)
            ix, iy, ir = pad_x + 42, int(height * 0.32), 34
            idraw.ellipse([ix - ir - 5, iy - ir - 5, ix + ir + 5, iy + ir + 5], fill=(5, 7, 14, 235))
            idraw.ellipse([ix - ir, iy - ir, ix + ir, iy + ir], fill=(225, 29, 72, 255), outline=(255, 255, 255, 235), width=4)
            idraw.line([(ix - 15, iy - 15), (ix + 15, iy + 15)], fill=(255, 255, 255, 255), width=9)
            idraw.line([(ix + 15, iy - 15), (ix - 15, iy + 15)], fill=(255, 255, 255, 255), width=9)
            canvas = Image.alpha_composite(canvas, icon_layer)

            # Sisi Kiri (Merah): Teks Masalah Raksasa (bersih dari simbol Unicode box!)
            clean_left = re.sub(r"[✕✓✗✔×]", "", top_text).strip() or "CARA LAMA"
            draw = ImageDraw.Draw(canvas)
            f_left = _fit_pillow_font(draw, clean_left, font_path, left_max_w, 102, 54)
            lb = draw.textbbox((0, 0), clean_left, font=f_left)
            ly = int(height * 0.44)
            draw.text((pad_x + 7, ly + 10 - lb[1]), clean_left, font=f_left, fill=(5, 7, 14, 240))
            draw.text((pad_x, ly - lb[1]), clean_left, font=f_left, fill=(255, 255, 255, 255), stroke_width=10, stroke_fill=(5, 7, 14, 255))

            # Sisi Kanan Atas (Hijau): Pita Menang (Solusi) di atas kepala maskot + Ikon Centang Vektor Hijau!
            clean_right = re.sub(r"[✕✓✗✔×]", "", acc_text).strip() or "TRIK BARU"
            right_max_w = int(width * 0.36)
            f_right = _fit_pillow_font(draw, clean_right, font_path, right_max_w, 76, 46)
            win_ribbon = _draw_tilted_ribbon_rgba(
                clean_right, f_right, bg_rgb=(52, 211, 153), fg_rgb=(5, 32, 18), angle_deg=1.8, pad_x=28, pad_y=16, radius=16
            )
            rx_ribbon = int(width * 0.61) - 38
            ry_ribbon = int(height * 0.08) - 38
            canvas = _safe_alpha_paste(canvas, win_ribbon, rx_ribbon, ry_ribbon)

            # Ikon centang vektor hijau tajam di sebelah kiri pita menang
            chk_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            cd = ImageDraw.Draw(chk_layer)
            cx2, cy2, cr2 = int(width * 0.595), int(height * 0.145), 28
            cd.ellipse([cx2 - cr2 - 4, cy2 - cr2 - 4, cx2 + cr2 + 4, cy2 + cr2 + 4], fill=(5, 7, 14, 235))
            cd.ellipse([cx2 - cr2, cy2 - cr2, cx2 + cr2, cy2 + cr2], fill=(16, 185, 129, 255), outline=(255, 255, 255, 240), width=4)
            cd.line([(cx2 - 13, cy2 + 1), (cx2 - 3, cy2 + 11), (cx2 + 14, cy2 - 11)], fill=(255, 255, 255, 255), width=7, joint="curve")
            canvas = Image.alpha_composite(canvas, chk_layer)

            # Badge lingkaran "VS" bercahaya tepat di garis diagonal pemisah
            vs_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            vd = ImageDraw.Draw(vs_layer)
            vx, vy, vr = int(width * 0.51), int(height * 0.50), 58
            vd.ellipse([vx - vr - 6, vy - vr - 6, vx + vr + 6, vy + vr + 6], fill=(5, 7, 14, 235))
            vd.ellipse([vx - vr, vy - vr, vx + vr, vy + vr], fill=(250, 204, 21, 255), outline=(255, 255, 255, 240), width=5)
            f_vs = ImageFont.truetype(font_path, 58) if font_path else ImageFont.load_default()
            vb = vd.textbbox((0, 0), "VS", font=f_vs)
            vd.text(
                (vx - (vb[2] - vb[0]) // 2 - vb[0], vy - (vb[3] - vb[1]) // 2 - vb[1] - 2),
                "VS",
                font=f_vs,
                fill=(9, 12, 18, 255),
            )
            canvas = Image.alpha_composite(canvas, vs_layer)
        else:
            # Layout Standar Pro (editorial_cutout & proof_magnifier):
            # Kiri 46%: Badge ringkas + Headline Raksasa Putih (stroke 10px + 3D shadow) + Pita Stabilo Miring (-2.4°)
            pad_x = 64 if not is_portrait else 70
            left_safe_w = int(width * 0.48) if not is_portrait else int(width * 0.86)

            f_badge = _fit_pillow_font(draw, badge_text, font_path, int(left_safe_w * 0.72), 34 if not is_portrait else 38, 24)
            badge_img = _draw_tilted_ribbon_rgba(
                badge_text, f_badge, bg_rgb=accent_rgb, fg_rgb=(9, 12, 18), angle_deg=-1.4, pad_x=22, pad_y=11, radius=10
            )
            by0 = int(height * (0.11 if not is_portrait else 0.08))
            canvas = _safe_alpha_paste(canvas, badge_img, pad_x - 40, by0 - 38)

            # Headline baris 1: Putih Raksasa dengan 3D Extrusion Shadow + Stroke Tebal
            draw = ImageDraw.Draw(canvas)
            f_head = _fit_pillow_font(draw, top_text, font_path, left_safe_w, 118 if not is_portrait else 104, 58)
            h_box = draw.textbbox((0, 0), top_text, font=f_head)
            h_th = h_box[3] - h_box[1]
            y1 = int(height * (0.27 if not is_portrait else 0.18))
            # Soft shadow layer + hard extrusion
            draw.text((pad_x + 8, y1 + 11 - h_box[1]), top_text, font=f_head, fill=(4, 6, 14, 240))
            draw.text((pad_x, y1 - h_box[1]), top_text, font=f_head, fill=(255, 255, 255, 255), stroke_width=10, stroke_fill=(5, 7, 14, 255))

            # Headline baris 2: Pita Stabilo Miring (-2.4°) Kontras Ekstrem
            f_acc = _fit_pillow_font(draw, acc_text, font_path, left_safe_w - 36, 102 if not is_portrait else 92, 52)
            ribbon_img = _draw_tilted_ribbon_rgba(
                acc_text, f_acc, bg_rgb=accent_rgb, fg_rgb=(9, 12, 18), angle_deg=-2.4, pad_x=30, pad_y=20, radius=16
            )
            y2 = y1 + h_th + (42 if not is_portrait else 38)
            canvas = _safe_alpha_paste(canvas, ribbon_img, pad_x - 44, y2 - 38)

            # 1 Panah melengkung organik menunjuk ke reaksi Maskot Anime (hanya di landscape, jauh dari zona 10:24!)
            if not is_portrait:
                arrow_end = (width * 0.59, height * 0.56) if archetype == "editorial_cutout" else (width * 0.56, height * 0.44)
                arrow_layer = _draw_curved_arrow_overlay(
                    width,
                    height,
                    p0=(width * 0.30, height * 0.80),
                    p1=(width * 0.46, height * 0.84),
                    p2=arrow_end,
                    color_rgb=accent_rgb,
                    stroke_w=12,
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

    # Jalur 2: FFmpeg drawtext (tanpa butuh Pillow! dengan expansion=none agar % aman)
    ffmpeg_bin = resolve_ffmpeg_bin()
    if ffmpeg_bin:
        font_path = _find_system_bold_font()
        font_opt = f":fontfile='{font_path.replace(':', '\\:')}'" if font_path else ""
        accent_ff = "0x" + variant.get("accent_hex", "#facc15").lstrip("#")
        vf_parts = [
            f"scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height}",
            f"drawbox=x=0:y=0:w={int(width * 0.62)}:h={height}:color=0x060A12@0.62:t=fill",
            f"drawbox=x=64:y={int(height * 0.14)}:w={int(width * 0.30)}:h=54:color={accent_ff}@0.96:t=fill",
            f"drawtext=expansion=none:text='{_escape_ffmpeg_drawtext(badge_text)}'{font_opt}:fontsize=28:fontcolor=0x090C12:x=84:y={int(height * 0.14) + 14}",
            f"drawtext=expansion=none:text='{_escape_ffmpeg_drawtext(top_text)}'{font_opt}:fontsize=88:fontcolor=white:borderw=7:bordercolor=0x05070E:shadowx=5:shadowy=7:shadowcolor=0x05070E@0.9:x=68:y={int(height * 0.28)}",
            f"drawbox=x=60:y={int(height * 0.47)}:w={int(width * 0.52)}:h=112:color={accent_ff}@0.98:t=fill",
            f"drawtext=expansion=none:text='{_escape_ffmpeg_drawtext(acc_text)}'{font_opt}:fontsize=82:fontcolor=0x090C12:x=80:y={int(height * 0.47) + 18}",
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
    for idx, scene in enumerate(blueprint.get("scenes", []), start=1):
        out_path = scenes_dir / f"scene_{idx:02d}.png"
        seed_src = f"{blueprint.get('project_id')}:{idx}:{theme}:{video_style}".encode("utf-8")
        seed = (int(hashlib.sha256(seed_src).hexdigest()[:8], 16) % 2_000_000_000) + 1
        prompt = build_scene_illustration_prompt(theme, scene, video_style, aspect_ratio)
        img_bytes = fetch_best_ai_image_bytes(prompt, img_w, img_h, aspect_ratio, seed)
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
            if val > 1.0:
                return val
        except Exception:
            pass
    return None


def _build_scene_karaoke_ass(
    ass_path: Path,
    narration: str,
    duration_sec: float,
    width: int,
    height: int,
    words_per_chunk: int = 5,
) -> Path:
    """
    Menghasilkan subtitle ASS word-by-word karaoke kuning (#FDE047) di dalam pill gelap rapi
    identik dengan gaya kinetic subtitle Vercel (`video-canvas-renderer.ts`).
    """
    words = [w.strip() for w in re.split(r"\s+", (narration or "").strip()) if w.strip()]
    if not words:
        words = ["ALBET AI STUDIO"]
    chunks = [words[i : i + words_per_chunk] for i in range(0, len(words), words_per_chunk)]
    total_chars = sum(max(2, len(w)) for w in words) or 1

    def _ass_ts(sec: float) -> str:
        s = max(0.0, sec)
        h = int(s // 3600)
        m = int((s % 3600) // 60)
        rem = s % 60.0
        return f"{h}:{m:02d}:{rem:05.2f}"

    font_size = 54 if width >= height else 52
    margin_v = int(height * 0.085)
    margin_lr = int(width * 0.22) if width >= height else int(width * 0.10)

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
            # PrimaryColour = kuning aktif (#FDE047 -> &H0047E0FD), SecondaryColour = putih (#F8FAFC -> &H00FCFAF8), BorderStyle=3 pill gelap mulus tanpa seam
            f"Style: Karaoke,Arial,{font_size},&H0047E0FD,&H00FCFAF8,&H001A1009,&H00000000,-1,0,0,0,100,100,0,0,3,16,0,2,{margin_lr},{margin_lr},{margin_v},1",
            "",
            "[Events]",
            "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
        ]
    )

    events: list[str] = []
    cursor = 0.0
    for chunk in chunks:
        chunk_chars = sum(max(2, len(w)) for w in chunk)
        chunk_dur = max(0.6, duration_sec * (chunk_chars / total_chars))
        start_t = cursor
        end_t = min(duration_sec, cursor + chunk_dur)
        cursor = end_t
        kara_parts: list[str] = []
        for w in chunk:
            w_dur_cs = max(8, int(round((chunk_dur * (max(2, len(w)) / max(1, chunk_chars))) * 100)))
            safe_w = w.replace("{", "").replace("}", "").replace("\\", "")
            kara_parts.append(f"{{\\k{w_dur_cs}}}{safe_w}")
        events.append(f"Dialogue: 0,{_ass_ts(start_t)},{_ass_ts(end_t)},Karaoke,,0,0,0,,{' '.join(kara_parts)}")

    ass_path.parent.mkdir(parents=True, exist_ok=True)
    ass_path.write_text(header + "\n" + "\n".join(events) + "\n", encoding="utf-8")
    return ass_path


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
    from backend.mascot_overlay import build_chibi_mascot_animation_apng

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

    # Sinkronkan durasi tiap scene secara proporsional ke durasi asli voiceover agar narasi & gambar pas 100%!
    raw_durs = [max(2.5, float(sc.get("end_sec", 4.0)) - float(sc.get("start_sec", 0.0))) for sc in scenes]
    total_raw = sum(raw_durs) or 1.0
    if real_audio_dur and real_audio_dur > 4.0:
        scale_t = real_audio_dur / total_raw
        synced_durs = [max(2.2, d * scale_t) for d in raw_durs]
        cursor = 0.0
        for sc, sd in zip(scenes, synced_durs):
            sc["start_sec"] = round(cursor, 2)
            sc["end_sec"] = round(cursor + sd, 2)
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
    mascot_channel = os.environ.get("ALBET_MASCOT_CHANNEL_NAME", "ALBET STUDIO").strip() or "ALBET STUDIO"
    show_mascot = os.environ.get("ALBET_ENABLE_MASCOT", "1").strip() != "0"

    clip_paths: list[Path] = []
    elapsed_so_far = 0.0
    for idx, (scene, img_path, dur) in enumerate(zip(scenes, scene_image_paths, synced_durs), start=1):
        frames = max(30, int(round(dur * fps)))
        clip_path = temp_dir / f"clip_{idx:02d}.mp4"

        # 1) Siapkan subtitle ASS karaoke word-by-word sinkron narasi
        ass_file = _build_scene_karaoke_ass(
            temp_dir / f"sub_{idx:02d}.ass",
            str(scene.get("narration") or scene.get("on_screen_text") or ""),
            dur,
            w,
            h,
            words_per_chunk=3 if is_portrait else 5,
        )
        ass_escaped = ass_file.resolve().as_posix().replace(":", "\\:")

        # 2) Siapkan Maskot Korean Manhwa v4.0 animasi 24fps halus transparan RGBA (6 gesture dinamis anti-monoton!)
        scene_index = idx - 1
        on_left = (scene_index % 3) == 1
        facing_dir = 1 if on_left else -1
        emotion = phase_to_emotion.get(str(scene.get("phase") or "retention"), "conversational")
        # Rotasi 6 gesture lintas scene (tidak pernah 2 scene berurutan memakai gesture yang sama!)
        scene_gesture_cycle = ("thinking", "shocked", "idea", "point", "crossed", "thumbsup")
        scene_gesture = scene_gesture_cycle[scene_index % len(scene_gesture_cycle)]
        mascot_apng = (
            build_chibi_mascot_animation_apng(
                temp_dir / f"mascot_{idx:02d}.png",
                emotion=emotion,
                facing_dir=facing_dir,
                channel_name=mascot_channel,
                size_w=mascot_w,
                size_h=mascot_h,
                fps=24,
                gesture=scene_gesture,
                scene_index=scene_index,
            )
            if show_mascot
            else None
        )

        # 3) Variasi gerak Ken Burns halus antar scene
        if idx % 2 == 1:
            zp = f"zoompan=z='min(zoom+0.0005,1.08)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={w}x{h}:fps={fps}"
        else:
            zp = f"zoompan=z='if(eq(on,1),1.08,max(zoom-0.0005,1.0))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={w}x{h}:fps={fps}"

        # Progress bar tipis cyan di tepi bawah (animasi mulus via color+overlay, persis Vercel!)
        prog_start = int(w * (elapsed_so_far / total_video_dur))
        prog_end = int(w * ((elapsed_so_far + dur) / total_video_dur))
        prog_delta = max(1, prog_end - prog_start)
        elapsed_so_far += dur

        base_chain = (
            f"[0:v]scale={int(w * 1.12)}:{int(h * 1.12)}:force_original_aspect_ratio=increase,"
            f"crop={int(w * 1.12)}:{int(h * 1.12)},{zp},"
            f"subtitles=filename='{ass_escaped}'[bgsub]"
        )
        pbar_src = f"color=c=0x38BDF8@0.95:s={w}x6:r={fps}[pbar]"
        pbar_overlay = f"overlay=x='-{w}+{prog_start}+{prog_delta}*min(1,t/{dur:.2f})':y={h - 6}:shortest=1[vout]"

        cmd = [ffmpeg_bin, "-y", "-loop", "1", "-i", str(img_path)]
        if mascot_apng and mascot_apng.exists():
            cmd.extend(["-ignore_loop", "0", "-i", str(mascot_apng)])
            mx = int(w * (0.015 if on_left else 0.745)) if not is_portrait else int(w * (0.02 if on_left else 0.64))
            my = int(h - mascot_h)
            filter_complex = (
                f"{base_chain};{pbar_src};"
                f"[bgsub][1:v]overlay={mx}:{my}:shortest=1,"
                f"drawbox=x=0:y={h - 6}:w={w}:h=6:color=0xFFFFFF@0.12:t=fill[withbar];"
                f"[withbar][pbar]{pbar_overlay}"
            )
            cmd.extend(["-filter_complex", filter_complex, "-map", "[vout]"])
        else:
            filter_complex = (
                f"{base_chain};{pbar_src};"
                f"[bgsub]drawbox=x=0:y={h - 6}:w={w}:h=6:color=0xFFFFFF@0.12:t=fill[withbar];"
                f"[withbar][pbar]{pbar_overlay}"
            )
            cmd.extend(["-filter_complex", filter_complex, "-map", "[vout]"])

        cmd.extend(
            [
                "-t",
                f"{dur:.2f}",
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

    if not clip_paths:
        return False

    concat_list = temp_dir / "concat.txt"
    concat_list.write_text(
        "\n".join(f"file '{p.resolve().as_posix()}'" for p in clip_paths),
        encoding="utf-8",
    )

    audio_rel = blueprint.get("audio", {}).get("vo_path") or blueprint.get("audio", {}).get("bgm_path")
    audio_full = (ROOT_DIR / audio_rel) if audio_rel else None

    has_vo = bool(blueprint.get("audio", {}).get("vo_path"))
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
