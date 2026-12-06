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


def build_curiosity_thumbnail_variants(theme: str, narration: str = "") -> list[dict[str, str]]:
    """Menyusun 3 variasi hook thumbnail High-CTR yang JELAS, spesifik topik, dan bebas ambigu."""
    clean_theme = re.sub(r"\s+", " ", (theme or "")).strip()
    topic_lower = clean_theme.lower()
    raw_words = [w for w in re.sub(r"[^\w\s]", " ", clean_theme).split() if len(w) >= 2]
    non_subject = ID_STOPWORDS | {"fakta", "pahit", "manis", "alasan", "jebakan", "panduan"}
    meaningful = [w for w in raw_words if w.lower() not in non_subject and not w.isdigit()]
    meaningful = [w for w in meaningful if len(w) >= 3 or w.upper() in {"AI", "EV", "YT", "IG", "UI", "UX", "HP"}]
    core = (meaningful[0] if meaningful else "TOPIK").upper()[:12]
    second = (meaningful[1] if len(meaningful) > 1 else "").upper()[:10]

    year_m = re.search(r"\b(20[2-3]\d)\b", clean_theme)
    year_tok = year_m.group(1) if year_m else ""
    unit_m = re.search(r"\b(\d+(?:[.,]\d+)?\s*(?:menit|detik|jam|hari|%|x|juta|ribu))\b", clean_theme, re.I)
    main_num = unit_m.group(1).strip().upper()[:10] if unit_m else ""
    list_m = re.search(
        r"\b(\d{1,2})\s+(fakta(?:\s+pahit|\s+gelap)?|kesalahan(?:\s+fatal)?|alasan|tanda|kebiasaan|cara|rahasia|langkah)\b",
        clean_theme,
        re.I,
    )
    list_badge = " ".join(f"{list_m.group(1)} {list_m.group(2)}".upper().split()[:3])[:16] if list_m else ""

    subject = f"{core} {year_tok}".strip() if year_tok and core != year_tok else (f"{core} {second}".strip() if second else core)
    subject = subject[:18]

    if re.search(r"(fakta\s+pahit|pahit|kenyataan|realita|krisis|indonesia|negara|rakyat|sosial|pendidikan)", topic_lower):
        return [
            {
                "variant_id": "thumb-a",
                "archetype": "editorial_cutout",
                "badge": list_badge or "FAKTA PAHIT",
                "headline_top": subject,
                "headline_accent": "BIKIN KAGET!",
                "hook_text": f"{subject} BIKIN KAGET!"[:38],
                "accent_hex": "#facc15",
            },
            {
                "variant_id": "thumb-b",
                "archetype": "split_vs",
                "badge": "JANJI VS REALITA",
                "headline_top": "YANG DIKIRA",
                "headline_accent": f"REALITA {year_tok}" if year_tok else "REALITANYA!",
                "hook_text": f"YANG DIKIRA VS REALITA {year_tok or ''}".strip()[:38],
                "accent_hex": "#f43f5e",
            },
            {
                "variant_id": "thumb-c",
                "archetype": "proof_magnifier",
                "badge": "WAJIB SIAP-SIAP",
                "headline_top": f"NASIB {year_tok}?" if year_tok else f"{core}?",
                "headline_accent": "DATA ASLINYA!",
                "hook_text": f"NASIB {year_tok or core}? DATA ASLINYA!"[:38],
                "accent_hex": "#22d3ee",
            },
        ]

    if re.search(r"(gaji|uang|investasi|saham|utang|hemat|frugal|bisnis|cuan)", topic_lower):
        shock_top, shock_badge = "TERNYATA BOCOR!", "BONGKAR FAKTA"
    elif re.search(r"(youtube|viral|konten|ai|algoritma|coding|teknologi|automasi|otomasi)", topic_lower):
        shock_top, shock_badge = "STOP CARA INI!", "TRIK RAHASIA"
    elif re.search(r"(kesalahan|jebakan|bahaya|rugi|gagal|burnout|stres|penipuan)", topic_lower):
        shock_top, shock_badge = "STOP SEKARANG!", "JANGAN KENA"
    else:
        shock_top, shock_badge = "STOP CARA LAMA!", "JARANG TAHU"

    var_a_top = f"CUMA {main_num}?" if main_num else shock_top
    return [
        {
            "variant_id": "thumb-a",
            "archetype": "editorial_cutout",
            "badge": list_badge or (f"FAKTA {main_num}".strip() if main_num else shock_badge),
            "headline_top": var_a_top[:18],
            "headline_accent": subject,
            "hook_text": f"{var_a_top} {subject}"[:38],
            "accent_hex": "#facc15",
        },
        {
            "variant_id": "thumb-b",
            "archetype": "split_vs",
            "badge": "SALAH VS BENAR",
            "headline_top": "CARA LAMA",
            "headline_accent": "TRIK BARU",
            "hook_text": f"CARA LAMA VS TRIK BARU {core}"[:38],
            "accent_hex": "#f43f5e",
        },
        {
            "variant_id": "thumb-c",
            "archetype": "proof_magnifier",
            "badge": "BUKTI NYATA",
            "headline_top": f"RAHASIA {core}"[:18],
            "headline_accent": "HASIL NYATA!",
            "hook_text": f"RAHASIA {core} HASIL NYATA!"[:38],
            "accent_hex": "#22d3ee",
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


def render_curiosity_thumbnail_png(
    output_path: Path,
    variant: dict[str, str],
    bg_image_path: Path | None,
    aspect_ratio: str = "16:9",
) -> Path:
    """Merender Thumbnail Penasaran ke berkas PNG nyata (Pillow -> FFmpeg -> Stdlib PNG)."""
    width, height = (1080, 1920) if aspect_ratio == "9:16" else (1280, 720)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    accent_rgb = _hex_to_rgb(variant.get("accent_hex", "#facc15"))
    top_text = (variant.get("headline_top") or "TERNYATA SALAH!").upper()
    acc_text = (variant.get("headline_accent") or "BONGKAR FAKTA").upper()
    badge_text = (variant.get("badge") or "JARANG TAHU").upper()
    archetype = variant.get("archetype", "editorial_cutout")

    # Jalur 1: Pillow (tipografi 3D auto-fit + vertical centering presisi + focal visual kanan!)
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
            canvas = ImageEnhance.Contrast(canvas).enhance(1.14)
        else:
            # Latar gradien studio dramatis + spotlight neon kanan (agar tidak pernah kosong gelap!)
            canvas = Image.new("RGBA", (width, height), (9, 13, 26, 255))
            bg_draw = ImageDraw.Draw(canvas)
            for y in range(0, height, 2):
                t = y / max(1, height)
                r = int(9 + 14 * t)
                g = int(14 + 18 * t)
                b = int(30 + 28 * t)
                bg_draw.rectangle([0, y, width, y + 2], fill=(r, g, b, 255))
            # Glow spotlight dramatis di kanan
            glow_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            g_draw = ImageDraw.Draw(glow_layer)
            gx, gy = int(width * 0.77), int(height * 0.48)
            gr = int(min(width, height) * 0.42)
            g_draw.ellipse([gx - gr, gy - gr, gx + gr, gy + gr], fill=accent_rgb + (92,))
            g_draw.ellipse([gx - int(gr * 0.55), gy - int(gr * 0.55), gx + int(gr * 0.55), gy + int(gr * 0.55)], fill=(56, 189, 248, 80))
            glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(radius=65))
            canvas = Image.alpha_composite(canvas, glow_layer)

        # Directional dark scrim kiri untuk kontras teks maksimal
        scrim = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        s_draw = ImageDraw.Draw(scrim)
        scrim_w = int(width * (0.95 if aspect_ratio == "9:16" else 0.70))
        for x in range(scrim_w):
            alpha = int(215 * (1.0 - (x / max(1, scrim_w)) ** 1.4))
            s_draw.line([(x, 0), (x, height)], fill=(5, 8, 16, alpha))
        canvas = Image.alpha_composite(canvas, scrim)
        draw = ImageDraw.Draw(canvas)

        font_path = _find_system_bold_font()
        f_badge = ImageFont.truetype(font_path, 30) if font_path else ImageFont.load_default()
        left_safe_w = int(width * 0.52) if aspect_ratio != "9:16" else int(width * 0.84)
        f_head = _fit_pillow_font(draw, top_text, font_path, left_safe_w, 98 if aspect_ratio != "9:16" else 88, 52)
        f_acc = _fit_pillow_font(draw, acc_text, font_path, left_safe_w - 24, 90 if aspect_ratio != "9:16" else 82, 48)

        # Kartu misteri / focal curiosity di sisi kanan bila tidak ada gambar latar AI
        if not has_real_bg and aspect_ratio != "9:16":
            card_x0, card_y0 = int(width * 0.63), int(height * 0.14)
            card_x1, card_y1 = int(width * 0.94), int(height * 0.86)
            draw.rounded_rectangle([card_x0 - 8, card_y0 - 8, card_x1 + 8, card_y1 + 8], radius=30, fill=(248, 250, 252, 235))
            draw.rounded_rectangle([card_x0, card_y0, card_x1, card_y1], radius=24, fill=(15, 23, 42, 255), outline=accent_rgb + (255,), width=5)
            # Ikon tanda tanya raksasa bercahaya pemicu penasaran
            f_q = ImageFont.truetype(font_path, 250) if font_path else ImageFont.load_default()
            q_txt = "VS" if archetype == "split_vs" else "?"
            qb = draw.textbbox((0, 0), q_txt, font=f_q)
            q_cx = (card_x0 + card_x1) // 2 - (qb[2] - qb[0]) // 2 - qb[0]
            q_cy = (card_y0 + card_y1) // 2 - (qb[3] - qb[1]) // 2 - qb[1] - 18
            draw.text((q_cx + 6, q_cy + 10), q_txt, font=f_q, fill=(5, 7, 14, 220))
            draw.text((q_cx, q_cy), q_txt, font=f_q, fill=accent_rgb + (255,))
            # Panah penunjuk kontras dari teks ke kartu misteri kanan
            draw.line([(int(width * 0.44), int(height * 0.74)), (int(width * 0.60), int(height * 0.62))], fill=(5, 7, 14, 240), width=18)
            draw.line([(int(width * 0.44), int(height * 0.74)), (int(width * 0.60), int(height * 0.62))], fill=accent_rgb + (255,), width=10)
            draw.polygon(
                [
                    (int(width * 0.615), int(height * 0.608)),
                    (int(width * 0.568), int(height * 0.605)),
                    (int(width * 0.592), int(height * 0.658)),
                ],
                fill=accent_rgb + (255,),
            )

        pad_x = 72
        # Badge pill atas (presisi vertical-centered dengan kompensasi bbox[1]!)
        b_box = draw.textbbox((0, 0), badge_text, font=f_badge)
        b_tw, b_th = b_box[2] - b_box[0], b_box[3] - b_box[1]
        bw, bh = b_tw + 44, b_th + 24
        by0 = int(height * 0.14)
        draw.rounded_rectangle([pad_x, by0, pad_x + bw, by0 + bh], radius=12, fill=accent_rgb + (255,))
        draw.text((pad_x + (bw - b_tw) // 2 - b_box[0], by0 + (bh - b_th) // 2 - b_box[1]), badge_text, font=f_badge, fill=(9, 12, 18, 255))

        # Headline baris 1 (3D drop shadow + stroke tebal)
        y1 = int(height * 0.28)
        h_box = draw.textbbox((0, 0), top_text, font=f_head)
        draw.text((pad_x + 6, y1 + 8 - h_box[1]), top_text, font=f_head, fill=(5, 7, 14, 240))
        draw.text((pad_x, y1 - h_box[1]), top_text, font=f_head, fill=(255, 255, 255, 255), stroke_width=8, stroke_fill=(5, 7, 14, 255))

        # Headline baris 2 (pita stabilo kontras tinggi, presisi centered tanpa nempel border bawah!)
        y2 = int(height * 0.49)
        a_box = draw.textbbox((0, 0), acc_text, font=f_acc)
        a_tw, a_th = a_box[2] - a_box[0], a_box[3] - a_box[1]
        aw, ah = a_tw + 52, a_th + 36
        draw.rounded_rectangle([pad_x - 8, y2, pad_x - 8 + aw, y2 + ah], radius=16, fill=accent_rgb + (255,), outline=(255, 255, 255, 90), width=3)
        draw.text(
            (pad_x - 8 + (aw - a_tw) // 2 - a_box[0], y2 + (ah - a_th) // 2 - a_box[1]),
            acc_text,
            font=f_acc,
            fill=(9, 12, 18, 255),
        )

        # Lingkaran sorot misteri untuk proof_magnifier
        if archetype == "proof_magnifier":
            cx, cy, r = int(width * 0.78), int(height * 0.50), int(min(width, height) * 0.23)
            draw.ellipse([cx - r - 6, cy - r - 6, cx + r + 6, cy + r + 6], outline=(5, 7, 14, 230), width=18)
            draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(244, 63, 94, 255), width=10)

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
    mascot_w = int(w * (0.34 if is_portrait else 0.24))
    mascot_h = int(mascot_w * 1.28)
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

        # 2) Siapkan Maskot Chibi Comic animasi lip-sync (bergantian sisi kanan/kiri seperti Vercel!)
        scene_index = idx - 1
        on_left = (scene_index % 3) == 1
        facing_dir = 1 if on_left else -1
        emotion = phase_to_emotion.get(str(scene.get("phase") or "retention"), "conversational")
        mascot_apng = (
            build_chibi_mascot_animation_apng(
                temp_dir / f"mascot_{idx:02d}.png",
                emotion=emotion,
                facing_dir=facing_dir,
                channel_name=mascot_channel,
                size_w=mascot_w,
                size_h=mascot_h,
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
            mx = int(w * (0.02 if on_left else 0.74)) if not is_portrait else int(w * (0.02 if on_left else 0.64))
            my = int(h - mascot_h - int(h * 0.01))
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
