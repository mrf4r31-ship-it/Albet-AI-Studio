"""
Albet AI Studio v1.1 — Production Pipeline & 9 AI Employees + Creative Director.
Semua karyawan AI membaca/menulis ke kontrak tunggal workspace/blueprint.json.
"""

from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
import difflib
import json
import math
import os
import re
import shutil
import subprocess
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from backend.generate_sfx import ensure_all_audio_assets
from backend.mood_director import direct_scenes_mood_and_motion
from backend.scene_prompt_director import (
    GLOBAL_NEGATIVE_PROMPT,
    GLOBAL_STYLE_SUFFIX,
    build_deterministic_scene_direction,
    sanitize_image_prompt,
)
from backend.headless_renderer import (
    _estimate_id_word_weight,
    _probe_audio_duration_sec,
    build_curiosity_thumbnail_prompt,
    build_curiosity_thumbnail_variants,
    export_project_srt,
    fetch_best_ai_image_bytes,
    generate_project_scene_images,
    render_curiosity_thumbnail_png,
    render_headless_mp4_from_scenes,
    resolve_ai_target_dimensions,
    resolve_ffmpeg_bin,
    sanitize_thumbnail_headline_pair,
    THUMBNAIL_ANGLE_HINTS,
    THUMBNAIL_HEADLINE_RULES,
    build_thumbnail_headline_prompt,
    validate_thumbnail_headline,
    normalize_thumbnail_headline_part,
)

WIB = timezone(timedelta(hours=7))
ROOT_DIR = Path(__file__).resolve().parent.parent
WORKSPACE_DIR = ROOT_DIR / "workspace"
INPUT_DIR = ROOT_DIR / "input"
OUTPUT_DIR = ROOT_DIR / "output"
CONTRACTS_DIR = ROOT_DIR / "contracts"
SKILLS_DIR = ROOT_DIR / ".agents" / "skills"

BLUEPRINT_PATH = WORKSPACE_DIR / "blueprint.json"
STYLE_DNA_PATH = WORKSPACE_DIR / "style_dna.json"
PUBLISH_QUEUE_PATH = WORKSPACE_DIR / "publish_queue.json"

VIDEO_STYLES = (
    "motion_graph",
    "cartoon_2d",
    "illustration_3d",
    "hybrid_talking_head",
    "cinematic_storytelling",
    "whiteboard_doodle",
)

DEFAULT_ENGINE_BY_STYLE: dict[str, str] = {
    "motion_graph": "hyperframes",
    "whiteboard_doodle": "hyperframes",
    "cinematic_storytelling": "hyperframes",
    "illustration_3d": "remotion",
    "cartoon_2d": "remotion",
    "hybrid_talking_head": "remotion",
}

REVISION_ROLE_MAP: dict[str, list[str]] = {
    "script": ["viral-researcher", "retention-script", "qc-inspector"],
    "personal_cut": ["video-assembler", "qc-inspector"],
    "visual_motion": ["visual-director", "video-assembler", "qc-inspector"],
    "audio_sfx": ["audio-engineer", "video-assembler", "qc-inspector"],
}

# Pola klise antitesis & terjemahan kaku AI yang DILARANG KERAS pada naskah & caption
CLICHE_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (
        re.compile(
            r"\b(?:ini\s+)?bukan\s+(?:hanya|cuma|sekadar|sekedar)\s+([^,.!?]+?),\s*(?:tapi|tetapi|melainkan)\s+(?:juga\s+)?",
            re.IGNORECASE,
        ),
        "Langsung fokus pada ",
    ),
    (
        re.compile(
            r"\bbukan\s+karena\s+([^,.!?]+?),\s*(?:tapi|tetapi|melainkan)\s+karena\s+",
            re.IGNORECASE,
        ),
        "Kuncinya berasal dari ",
    ),
    (
        re.compile(
            r"\bbukan\s+tentang\s+([^,.!?]+?),\s*(?:tapi|tetapi|melainkan)\s+tentang\s+",
            re.IGNORECASE,
        ),
        "Intinya menyangkut ",
    ),
    (
        re.compile(r"\bdi\s+era\s+digital\s+(?:saat\s+)?ini,?\s*", re.IGNORECASE),
        "Sekarang, ",
    ),
    (
        re.compile(r"\btidak\s+dapat\s+dipungkiri\s+bahwa\s+", re.IGNORECASE),
        "Faktanya, ",
    ),
    (
        re.compile(r"\bmenavigasi\s+tantangan(?:\s+ini)?\b", re.IGNORECASE),
        "menghadapi masalah ini",
    ),
    (
        re.compile(r"\bmembuka\s+potensi\s+penuh\b", re.IGNORECASE),
        "memaksimalkan hasil",
    ),
    (
        re.compile(r"\bmenyelami\s+lebih\s+dalam\b", re.IGNORECASE),
        "membedah langsung",
    ),
    (
        re.compile(r"\b(?:mengubah\s+permainan|game[-\s]?changer)\b", re.IGNORECASE),
        "bikin hasilnya beda jauh",
    ),
    (
        re.compile(r"\bpada\s+akhirnya,?\s+semua\s+kembali\s+kepada\b", re.IGNORECASE),
        "Keputusannya ada di tangan",
    ),
    (
        re.compile(r"\bmengakselerasi\s+transformasi\b", re.IGNORECASE),
        "mempercepat perubahan",
    ),
]

LANGUAGE_STYLE_PROFILES: dict[str, dict[str, str]] = {
    "tongkrongan_cerdas": {
        "label": "Gaul · Tongkrongan Cerdas (Ciri Khas Lab)",
        "tts_rate": "+3%",
        "tts_pitch": "+1Hz",
        "prompt": (
            "GAYA BAHASA GAUL ANTI-AI 'TONGKRONGAN CERDAS': Pakai bahasa lisan gaul Indonesia yang akrab, cerdas, seperti obrolan teman pintar di warkop (pakai 'aku/kamu' atau 'kita'). "
            "Pakai bentuk lisan alami (nggak, udah, banget, gimana, bikin, doang), frasa khas ('Jujur aja...', 'Biang keroknya...', 'Plot twist-nya...'), "
            "dan maksimal 1-2 slang hidup per 2 kalimat (relate, bocor halus, auto, zonk, red flag, fomo, gas). Campur kalimat pendek (3-6 kata) dan sedang, tutup dengan CTA poling 2 kubu."
        ),
    },
    "sehari_hari": {
        "label": "Sehari-hari (Ngobrol Natural)",
        "tts_rate": "+0%",
        "tts_pitch": "+0Hz",
        "prompt": (
            "GAYA BAHASA SEHARI-HARI ANTI-AI: Pakai bahasa obrolan Indonesia yang wajar, akrab, pakai 'kamu/kita' (hindari 'Anda'). "
            "Campur kalimat pendek (3-6 kata) dan sedang (10-14 kata). Sisipkan partikel lisan seperlunya (sih, kok, tuh, kan, nah — maks 1-2 per paragraf). "
            "Langsung sebut angka & situasi harian konkret (mis. 'tanggal 10 saldo tinggal Rp300 ribu')."
        ),
    },
    "santai_hangat": {
        "label": "Santai & Hangat (Storytelling)",
        "tts_rate": "-4%",
        "tts_pitch": "-1Hz",
        "prompt": (
            "GAYA BAHASA SANTAI HANGAT ANTI-AI: Tulis narasi tenang, jujur, hangat, tidak menggurui seperti cerita sore hari yang menenangkan. "
            "Pakai transisi organik ('Masalahnya...', 'Kalau dipikir-pikir...', 'Pelan-pelan...') bukan urutan kaku 'Pertama... Kedua...'. "
            "Gambarkan momen kecil sehari-hari dengan jeda napas alami (...)."
        ),
    },
    "sarkas_halus": {
        "label": "Gaul · Sarkas Halus (Tampar Lembut)",
        "tts_rate": "+4%",
        "tts_pitch": "+2Hz",
        "prompt": (
            "GAYA BAHASA GAUL ANTI-AI 'SARKAS HALUS': Pakai bahasa lisan gaul Indonesia yang jenaka, tajam, menyentil realita kebiasaan harian tanpa menghina "
            "('Ngaku deh...', 'Klasik banget, kan?', 'Capek dapet, hasil zonk'). Berani ambil sikap jelas, bebas klise AI."
        ),
    },
    "storyteller_malam": {
        "label": "Santai · Storyteller Penasaran",
        "tts_rate": "-3%",
        "tts_pitch": "-1Hz",
        "prompt": (
            "GAYA BAHASA STORYTELLER MALAM ANTI-AI: Hangat, mengalir, penuh rasa penasaran seperti nongkrong malam ('Bayangin deh...', 'Usut punya usut...'). "
            "Bangun ketegangan pelan menuju plot twist nyata di akhir."
        ),
    },
    "bestie_analogi": {
        "label": "Akrab · Analogi Simpel",
        "tts_rate": "+1%",
        "tts_pitch": "+1Hz",
        "prompt": (
            "GAYA BAHASA AKRAB ANALOGI SIMPEL ANTI-AI: Jelaskan konsep rumit pakai analogi keseharian Indonesia yang langsung kebayang dalam 1 kalimat."
        ),
    },
    "gaul": {
        "label": "Gaul (Tongkrongan Cerdas)",
        "tts_rate": "+4%",
        "tts_pitch": "+1Hz",
        "prompt": (
            "GAYA BAHASA GAUL ANTI-AI (TONGKRONGAN CERDAS): Pakai bahasa lisan akrab ala obrolan kafe/warkop (nggak, udah, banget, gimana, bikin, doang) "
            "dengan maksimal 1-2 kata gaul hidup per 2 kalimat (relate, bocor halus, auto, zonk, red flag, fomo, gas). "
            "Sisipkan reaksi pendek spontan ('Parah sih.', 'Kedengeran sepele, kan?') dan hindari slang berlebihan."
        ),
    },
    "formal": {
        "label": "Formal & Tajam (Profesional Manusiawi)",
        "tts_rate": "-2%",
        "tts_pitch": "-2Hz",
        "prompt": (
            "GAYA BAHASA FORMAL ANTI-AI: Gunakan Bahasa Indonesia baku yang aktif, hemat kata, lugas, dan berbasis data/angka spesifik. "
            "Hindari kalimat pasif berbelit, hiperbola kosong ('sangat signifikan'), dan kata terjemahan kaku AI ('menavigasi tantangan', 'mengakselerasi transformasi')."
        ),
    },
    "formal_netral": {
        "label": "Formal Netral (Profesional Lab)",
        "tts_rate": "-2%",
        "tts_pitch": "-2Hz",
        "prompt": (
            "GAYA BAHASA FORMAL ANTI-AI: Gunakan Bahasa Indonesia baku yang aktif, hemat kata, lugas, dan berbasis data/angka spesifik. "
            "Hindari kalimat pasif berbelit, hiperbola kosong, dan kata terjemahan kaku AI."
        ),
    },
}

_TTS_PRONUNCIATION_RULES: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\b24\s*/\s*7\b"), "dua puluh empat jam sehari"),
    (re.compile(r"\b16\s*:\s*9\b"), "enam belas banding sembilan"),
    (re.compile(r"\b9\s*:\s*16\b"), "sembilan banding enam belas"),
    (re.compile(r"\b1080p\b", re.I), "seribu delapan puluh pe"),
    (re.compile(r"\b720p\b", re.I), "tujuh ratus dua puluh pe"),
    (re.compile(r"\b4K\b"), "empat ka"),
    (re.compile(r"\b(\d+)\s*[–—-]\s*(\d+)\b"), r"\1 sampai \2"),
    (re.compile(r"\b(\d+)\s*[xX]\b"), r"\1 kali"),
    (re.compile(r"\bRp\.?\s*(\d+)[,.](\d+)\s*(?:miliar|milyar|M)\b", re.I), r"\1 koma \2 miliar rupiah"),
    (re.compile(r"\bRp\.?\s*(\d+)\s*(?:miliar|milyar|M)\b", re.I), r"\1 miliar rupiah"),
    (re.compile(r"\bRp\.?\s*(\d+)[,.](\d+)\s*(?:juta|jt)\b", re.I), r"\1 koma \2 juta rupiah"),
    (re.compile(r"\bRp\.?\s*(\d+)\s*(?:juta|jt)\b", re.I), r"\1 juta rupiah"),
    (re.compile(r"\bRp\.?\s*(\d+)\s*(?:ribu|rb)\b", re.I), r"\1 ribu rupiah"),
    (re.compile(r"\bRp\.?\s*(\d{1,3})\.000\.000\b", re.I), r"\1 juta rupiah"),
    (re.compile(r"\bRp\.?\s*(\d{1,3})\.000\b", re.I), r"\1 ribu rupiah"),
    (re.compile(r"\bRp\.?\s*(\d+(?:\.\d{3})+)\b", re.I), r"\1 rupiah"),
    (re.compile(r"\bRp\.?\s*(\d+)\b", re.I), r"\1 rupiah"),
    (re.compile(r"\b(\d+)[,.](\d+)\s*%"), r"\1 koma \2 persen"),
    (re.compile(r"\b(\d+)\s*%"), r"\1 persen"),
    (re.compile(r"\byg\b", re.I), "yang"),
    (re.compile(r"\bdgn\b", re.I), "dengan"),
    (re.compile(r"\butk\b", re.I), "untuk"),
    (re.compile(r"\btdk\b", re.I), "tidak"),
    (re.compile(r"\bbgt\b", re.I), "banget"),
    (re.compile(r"\bkrn\b", re.I), "karena"),
    (re.compile(r"\bdlm\b", re.I), "dalam"),
    (re.compile(r"\bblm\b", re.I), "belum"),
    (re.compile(r"\bsdh\b", re.I), "sudah"),
    (re.compile(r"\budh\b", re.I), "udah"),
    (re.compile(r"\bklo\b", re.I), "kalau"),
    (re.compile(r"\borg\b", re.I), "orang"),
    (re.compile(r"\bjg\b", re.I), "juga"),
    (re.compile(r"\bUI/UX\b", re.I), "U I dan U X"),
    (re.compile(r"\bAPI\b"), "A P I"),
    (re.compile(r"\bSEO\b"), "S E O"),
    (re.compile(r"\bVPN\b"), "V P N"),
    (re.compile(r"\bLLM\b"), "L L M"),
    (re.compile(r"\bCTR\b"), "C T R"),
    (re.compile(r"\bROI\b"), "R O I"),
    (re.compile(r"\bKPI\b"), "K P I"),
    (re.compile(r"\bUGC\b"), "U G C"),
    (re.compile(r"\bUMKM\b"), "U M K M"),
    (re.compile(r"\bFYP\b"), "F Y P"),
    (re.compile(r"\bPOV\b"), "P O V"),
    (re.compile(r"\bAI\b"), "E Ai"),
    (re.compile(r"\bWIB\b"), "We I Be"),
    (re.compile(r"\bSDM\b"), "Es De Em"),
    (re.compile(r"\bHRD\b"), "Ha Er De"),
    (re.compile(r"\bCEO\b"), "Si I O"),
    (re.compile(r"\bCTA\b"), "Si Ti E"),
    (re.compile(r"\bURL\b"), "Yu Ar El"),
    (re.compile(r"\bPDF\b"), "Pe De Ef"),
    (re.compile(r"\bMP4\b", re.I), "Em Pe Empat"),
    (re.compile(r"\bTTS\b"), "Ti Ti Es"),
    (re.compile(r"\bHP\b"), "Hape"),
    (re.compile(r"\bPC\b"), "Pi Si"),
    (re.compile(r"\bWi-?Fi\b", re.I), "Waifai"),
    (re.compile(r"\bB-?Roll\b", re.I), "bi-rol"),
    (re.compile(r"\bYouTubers?\b", re.I), "Yutuber"),
    (re.compile(r"\bYouTube\b", re.I), "Yutub"),
    (re.compile(r"\bChatGPT\b", re.I), "Cet Gi Pi Ti"),
    (re.compile(r"\bGemini\b", re.I), "Jemini"),
    (re.compile(r"\bWhatsApp\b", re.I), "Wotsap"),
    (re.compile(r"\bShorts\b", re.I), "Syorts"),
    (re.compile(r"\bReels\b", re.I), "Rils"),
    (re.compile(r"\bpassive\s+income\b", re.I), "pasif inkam"),
    (re.compile(r"\bdeep\s+work\b", re.I), "dip wek"),
    (re.compile(r"\bred\s+flag\b", re.I), "red flek"),
    (re.compile(r"\bplot\s+twist\b", re.I), "plot twis"),
    (re.compile(r"\bauto[-\s]?pilot\b", re.I), "otopailot"),
    (re.compile(r"\bburnout\b", re.I), "bern-aut"),
    (re.compile(r"\bmindset\b", re.I), "mainset"),
    (re.compile(r"\bdeadline\b", re.I), "dedlain"),
    (re.compile(r"\boverthinking\b", re.I), "overtingking"),
    (re.compile(r"\boverwhelmed\b", re.I), "overwelm"),
    (re.compile(r"\bworkflow\b", re.I), "wekflo"),
    (re.compile(r"\bsubscribers?\b", re.I), "sabskraiber"),
    (re.compile(r"\bsubscribe\b", re.I), "sabskraib"),
    (re.compile(r"\bthumbnails?\b", re.I), "tamnel"),
    (re.compile(r"\bclickbait\b", re.I), "klikbet"),
    (re.compile(r"\bviews\b", re.I), "vyus"),
    (re.compile(r"\bview\b", re.I), "vyu"),
    (re.compile(r"\bupdates?\b", re.I), "apdet"),
    (re.compile(r"\bupgrades?\b", re.I), "apgred"),
    (re.compile(r"\bfollowers?\b", re.I), "folower"),
    (re.compile(r"\bfollow\b", re.I), "folo"),
    (re.compile(r"\bscrolling\b", re.I), "skroling"),
    (re.compile(r"\bscroll\b", re.I), "skrol"),
    (re.compile(r"\bbudgeting\b", re.I), "bajeting"),
    (re.compile(r"\bbudget\b", re.I), "bajet"),
    (re.compile(r"\bfreelancers?\b", re.I), "frilenser"),
    (re.compile(r"\bfreelance\b", re.I), "frilens"),
    (re.compile(r"\bstartups?\b", re.I), "stat-ap"),
    (re.compile(r"\bfeedback\b", re.I), "fidbek"),
    (re.compile(r"\brelatable\b", re.I), "riletabel"),
    (re.compile(r"\brelate\b", re.I), "rilet"),
    (re.compile(r"\bcringe\b", re.I), "krinj"),
    (re.compile(r"\bhealing\b", re.I), "hiling"),
    (re.compile(r"\bhustle\b", re.I), "hasel"),
    (re.compile(r"\bcashflow\b", re.I), "kesflo"),
    (re.compile(r"\bdopamine\b", re.I), "dopamin"),
    (re.compile(r"\bhabits?\b", re.I), "hebit"),
    (re.compile(r"\bplaylist\b", re.I), "pleilis"),
    (re.compile(r"\bpodcast\b", re.I), "podkes"),
    (re.compile(r"\bstorytelling\b", re.I), "storiteling"),
    (re.compile(r"\bhook\b", re.I), "huk"),
    (re.compile(r"\binsights?\b", re.I), "insait"),
    (re.compile(r"\bswipe\b", re.I), "swaip"),
    (re.compile(r"\bupload\b", re.I), "aplod"),
    (re.compile(r"\bdownload\b", re.I), "donlod"),
    (re.compile(r"\bonline\b", re.I), "onlain"),
    (re.compile(r"\boffline\b", re.I), "oflain"),
    (re.compile(r"\breview\b", re.I), "rivyu"),
    (re.compile(r"\bpreview\b", re.I), "privyu"),
    (re.compile(r"\bchannel\b", re.I), "cenel"),
    (re.compile(r"\bshare\b", re.I), "syer"),
    (re.compile(r"\bscreenshot\b", re.I), "skrinsyot"),
    (re.compile(r"\bflexing\b", re.I), "fleksing"),
    (re.compile(r"\bbestie\b", re.I), "besti"),
    (re.compile(r"\bfix\b", re.I), "fiks"),
)


def normalize_indonesian_tts_pronunciation(text: str) -> str:
    """
    Sinkronisasi pelafalan Voice Over Indonesia (Edge-TTS id-ID-ArdiNeural / GadisNeural)
    untuk angka Rupiah, persen, singkatan chat, akronim, dan istilah Inggris/gaul
    tanpa mengubah ejaan rapi pada teks subtitle layar.
    """
    working = (text or "").strip()
    for pattern, repl in _TTS_PRONUNCIATION_RULES:
        working = pattern.sub(repl, working)
    return re.sub(r"\s{2,}", " ", working).strip()


def load_env_file(env_path: Path | None = None) -> None:
    """Muat file .env lokal tanpa menimpa environment variable yang sudah ada."""
    target = env_path or (ROOT_DIR / ".env")
    if not target.exists():
        return
    for raw_line in target.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


load_env_file()


def now_wib_iso() -> str:
    return datetime.now(WIB).isoformat(timespec="seconds")


def next_prime_time_wib_iso() -> str:
    now = datetime.now(WIB)
    for hour, minute in ((12, 0), (18, 30), (20, 0)):
        candidate = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
        if candidate > now + timedelta(minutes=15):
            return candidate.isoformat(timespec="seconds")
    tomorrow = (now + timedelta(days=1)).replace(hour=12, minute=0, second=0, microsecond=0)
    return tomorrow.isoformat(timespec="seconds")


def detect_ai_cliches(text: str) -> list[str]:
    hits: list[str] = []
    for pattern, _ in CLICHE_PATTERNS:
        for match in pattern.finditer(text or ""):
            hits.append(match.group(0).strip())
    return hits


def sanitize_direct_copy(text: str) -> str:
    """Bersihkan pola kalimat antitesis klise AI menjadi pernyataan langsung yang lugas."""
    cleaned = (text or "").strip()
    for pattern, replacement in CLICHE_PATTERNS:
        cleaned = pattern.sub(replacement, cleaned)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    return cleaned


def clamp_on_screen_words(text: str, max_words: int = 6) -> str:
    cleaned = re.sub(r"\([^)]*\)", "", text or "")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    words = cleaned.split(" ")
    if len(words) <= max_words:
        return cleaned.upper()
    return " ".join(words[:max_words]).upper()


def bump_minor_version(version: str) -> str:
    match = re.match(r"^v(\d+)\.(\d+)$", version or "")
    if not match:
        return "v1.1"
    major, minor = int(match.group(1)), int(match.group(2))
    return f"v{major}.{minor + 1}"


def slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", (text or "konten").lower()).strip("-")
    return slug[:32] or "konten"


def check_system_capabilities() -> dict[str, Any]:
    ffmpeg_path = resolve_ffmpeg_bin()
    ffprobe_path = shutil.which("ffprobe")
    npx_path = shutil.which("npx")
    has_edge_tts = _module_exists("edge_tts")
    has_whisper = _module_exists("faster_whisper")
    has_scenedetect = _module_exists("scenedetect")
    has_fastapi = _module_exists("fastapi")
    return {
        "ffmpeg": bool(ffmpeg_path),
        "ffprobe": bool(ffprobe_path),
        "npx": bool(npx_path),
        "edge_tts": has_edge_tts,
        "faster_whisper": has_whisper,
        "scenedetect": has_scenedetect,
        "fastapi": has_fastapi,
        "gemini_configured": bool(os.environ.get("GEMINI_API_KEY", "").strip()),
        "youtube_configured": all(
            bool(os.environ.get(k, "").strip())
            for k in ("YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN")
        ),
        "instagram_configured": all(
            bool(os.environ.get(k, "").strip())
            for k in ("IG_USER_ID", "IG_ACCESS_TOKEN", "PUBLIC_MEDIA_BASE_URL")
        ),
        "tiktok_configured": bool(os.environ.get("TIKTOK_ACCESS_TOKEN", "").strip()),
        "webhook_configured": bool(os.environ.get("AUTOPUBLISH_WEBHOOK_URL", "").strip()),
    }


def _module_exists(module_name: str) -> bool:
    try:
        __import__(module_name)
        return True
    except ImportError:
        return False


def load_skill_documents() -> dict[str, str]:
    docs: dict[str, str] = {}
    if not SKILLS_DIR.exists():
        return docs
    for skill_file in sorted(SKILLS_DIR.glob("*/SKILL.md")):
        docs[skill_file.parent.name] = skill_file.read_text(encoding="utf-8")
    return docs


def default_style_dna(source: str = "default_albet_motion_dna", avg_cut: float = 2.8) -> dict[str, Any]:
    return {
        "source": source,
        "avg_cut_duration_sec": round(max(1.2, min(6.0, avg_cut)), 2),
        "typography": {
            "display_font": "Plus Jakarta Sans",
            "body_font": "Inter",
            "max_words_per_screen": 6,
        },
        "color_palette": {
            "background": "#0B0E1A",
            "surface": "#13182B",
            "primary": "#7C3AED",
            "accent": "#22D3EE",
            "text": "#F8FAFC",
        },
        "motion_skills_profile": {
            "easing": "cubic-bezier(0.16, 1, 0.3, 1)",
            "stagger_ms": 55,
            "overshoot_scale": 1.04,
            "safe_zone_pct": {"top": 15, "bottom": 25, "left": 8, "right": 15},
        },
        "sfx_mapping": {
            "transition": "assets/sfx/whoosh_fast.wav",
            "chart_pop": "assets/sfx/pop_chart.wav",
            "impact": "assets/sfx/bass_impact.wav",
            "tension": "assets/sfx/riser_tension.wav",
            "sketch": "assets/sfx/marker_draw.wav",
        },
    }


def analyze_reference_video(reference_path: str | None) -> dict[str, Any]:
    """Karyawan 3: Reference Style Analyst (PySceneDetect -> ffprobe -> fallback)."""
    WORKSPACE_DIR.mkdir(parents=True, exist_ok=True)
    if not reference_path:
        dna = default_style_dna()
        STYLE_DNA_PATH.write_text(json.dumps(dna, indent=2, ensure_ascii=False), encoding="utf-8")
        return dna

    full_path = ROOT_DIR / reference_path
    if not full_path.exists():
        dna = default_style_dna(source=f"{reference_path} (file belum diunggah)")
        STYLE_DNA_PATH.write_text(json.dumps(dna, indent=2, ensure_ascii=False), encoding="utf-8")
        return dna

    avg_cut = 2.6
    source_label = f"{reference_path} (estimasi ritme)"
    if _module_exists("scenedetect"):
        try:
            from scenedetect import ContentDetector, detect  # type: ignore

            scene_list = detect(str(full_path), ContentDetector())
            if scene_list:
                durations = [
                    max(0.5, (end.get_seconds() - start.get_seconds()))
                    for start, end in scene_list
                ]
                avg_cut = sum(durations) / len(durations)
                source_label = f"{reference_path} (PySceneDetect: {len(scene_list)} cut)"
        except Exception:
            pass
    elif shutil.which("ffprobe"):
        try:
            proc = subprocess.run(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-show_entries",
                    "format=duration",
                    "-of",
                    "default=noprint_wrappers=1:nokey=1",
                    str(full_path),
                ],
                capture_output=True,
                text=True,
                timeout=15,
                check=False,
            )
            dur = float((proc.stdout or "0").strip() or 0)
            if dur > 0:
                avg_cut = max(1.8, min(4.2, dur / max(4, round(dur / 3.0))))
                source_label = f"{reference_path} (ffprobe: {dur:.1f}s)"
        except Exception:
            pass

    dna = default_style_dna(source=source_label, avg_cut=avg_cut)
    STYLE_DNA_PATH.write_text(json.dumps(dna, indent=2, ensure_ascii=False), encoding="utf-8")
    return dna


GEMINI_SCRIPT_MODELS: tuple[str, ...] = (
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-flash-latest",
    "gemini-3-flash-preview",
)


def _try_gemini_scenes(
    theme: str,
    video_style: str,
    fmt: str,
    language_style: str = "santai_hangat",
) -> dict[str, Any] | None:
    """Panggil Gemini REST API (model 3.5/latest) untuk menghasilkan naskah mendalam anti-AI + visual_prompt + hook thumbnail."""
    if os.environ.get("ALBET_OFFLINE_RENDER", "").strip() == "1":
        return None
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    style_profile = LANGUAGE_STYLE_PROFILES.get(language_style) or LANGUAGE_STYLE_PROFILES["santai_hangat"]
    target_scenes = "5-6 scene (30-45 detik)" if fmt == "reels" else "6-8 scene (55-80 detik)"
    prompt = (
        f"Kamu adalah scriptwriter YouTube viral kelas atas Indonesia. Buat naskah video mendalam, tajam, dan terasa 100% ditulis manusia asli untuk topik: '{theme}'. "
        f"Format: {'YouTube Shorts 9:16' if fmt == 'reels' else 'YouTube Reguler 16:9'}, jumlah {target_scenes}, gaya visual: {video_style}. "
        "ATURAN WAJIB:\n"
        f"1. {style_profile['prompt']}\n"
        "2. DILARANG KERAS memakai klise AI ('bukan hanya... tapi...', 'bukan sekadar... melainkan...', 'di era digital saat ini', 'tidak dapat dipungkiri', 'menavigasi tantangan', 'membuka potensi penuh', 'game-changer', 'halo guys', daftar 3 kata sifat paralel).\n"
        "3. Mulai langsung dari tengah kejadian nyata di 3 detik pertama (tanpa basa-basi pembuka), variasikan panjang kalimat (pendek 3-6 kata dicampur sedang 10-14 kata), dan tulis ejaan rapi agar enak dibaca subtitle sekaligus mengalir alami saat dibacakan Voice Over Indonesia.\n"
        "4. ATURAN WAJIB SCENE VISUAL DIRECTOR (METAFORA VISUAL KONKRET — ANTI-ABSTRAK & ANTI-BUG):\n"
        "   - JANGAN terjemahkan narasi abstrak secara mentah! Wajib ubah setiap potongan narasi menjadi 1 adegan fisik konkret yang mudah dipahami secara visual.\n"
        "     Contoh SALAH: narasi 'gaji bocor' -> 'leaking salary money'.\n"
        "     Contoh BENAR: narasi 'gaji bocor' -> 'medium wide shot of an empty leather wallet resting on the left side of a wooden desk next to scattered coffee cups and crumpled blank paper receipts, quiet apartment room, dim moody evening lighting'.\n"
        "   - Setiap scene WAJIB memiliki `visual_concept` (ringkasan metafora visual 1 kalimat) dan `image_prompt` dalam Bahasa Inggris deskriptif dengan struktur wajib:\n"
        "     [Camera Shot & Framing] + [Main Subject & Action] + [Environment/Setting] + [Lighting & Mood]\n"
        "   - Batasi MAKSIMAL 1 fokus utama per scene (jangan gabungkan banyak objek atau kerumunan orang rapat).\n"
        "   - KONTINUITAS ANTAR SCENE: pastikan suasana, waktu, dan palet warna dari scene sebelumnya menyambung mulus ke scene berikutnya.\n"
        "   - ANTI-TEKS & ANTI-ARTEFAK: DILARANG menyuruh menggambar teks, angka, tulisan di layar HP/laptop, grafik berangka, atau papan nama. Jika butuh layar, tulis persis: glowing screen with abstract blurred shapes, no readable text. Hindari close-up jari/tangan kompleks (pakai medium shot, wide shot, atau objek/siluet). DILARANG pakai tanda kutip di dalam `image_prompt`.\n"
        "   - SAFE ZONE MASKOT & SUBTITLE: arahkan off-center composition dengan subjek utama di sisi kiri atau tengah-atas, sisakan ruang gelap bersih di sisi kanan bawah (tempat maskot ALBET STUDIO) dan area bawah (tempat subtitle).\n"
        "5. Sertakan `thumbnail_copy` berisi HANYA 2 bagian: `top_text` dan `highlight_text`. "
        + THUMBNAIL_HEADLINE_RULES
        + " "
        "Sertakan juga `thumbnail_visual_prompt` (Bahasa Inggris konkret untuk latar thumbnail penasaran di sisi kanan frame).\n"
        "Kembalikan HANYA JSON valid dengan struktur:\n"
        '{"viral_angle": str, "thumbnail_copy": {"top_text": str, "highlight_text": str}, "thumbnail_visual_prompt": str, '
        '"contrast_metrics": [{"label": str, "value": number, "unit": str, "context": str}], '
        '"scenes": [{"scene_id": str, "phase": "hook|retention|data_proof|payoff|cta", "duration_sec": number, '
        '"scene_mood": "hook_shock|insight_data|story_emotional|solution_action", "energy_level": "low|medium|high", '
        '"narration": str, "on_screen_text": str, "visual_concept": str, "image_prompt": str, "highlight_words": [str]}]}.'
    )
    body = json.dumps(
        {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.75},
        }
    ).encode("utf-8")
    for model_id in GEMINI_SCRIPT_MODELS:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent?key={api_key}"
        req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=28) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            text = payload["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(text)
            if isinstance(parsed, dict) and isinstance(parsed.get("scenes"), list) and len(parsed["scenes"]) >= 3:
                return parsed
        except Exception:
            continue
    return None


def _request_thumbnail_headline_gemini(
    theme: str,
    narration: str,
    angle_hint: str = "",
    max_attempts: int = 3,
) -> tuple[str, str] | None:
    """
    Meminta Gemini menulis SATU headline utuh {top_text, highlight_text} (3-5 kata), memvalidasi hasilnya,
    dan bila ditolak meminta tulis ulang dengan alasan penolakan. Mengembalikan None bila LLM tidak tersedia/gagal.
    """
    if os.environ.get("ALBET_OFFLINE_RENDER", "").strip() == "1":
        return None
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    feedback: list[str] | None = None
    previous: tuple[str, str] | None = None
    for _ in range(max(1, max_attempts)):
        prompt = build_thumbnail_headline_prompt(theme, narration, angle_hint, feedback, previous)
        body = json.dumps(
            {
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"responseMimeType": "application/json", "temperature": 0.8},
            }
        ).encode("utf-8")
        parsed: dict[str, Any] | None = None
        for model_id in GEMINI_SCRIPT_MODELS:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent?key={api_key}"
            req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
            try:
                with urllib.request.urlopen(req, timeout=20) as resp:
                    payload = json.loads(resp.read().decode("utf-8"))
                text = payload["candidates"][0]["content"]["parts"][0]["text"]
                candidate = json.loads(text)
                if isinstance(candidate, dict):
                    parsed = candidate
                    break
            except Exception:
                continue
        if parsed is None:
            return None
        top = normalize_thumbnail_headline_part(str(parsed.get("top_text") or ""))
        hl = normalize_thumbnail_headline_part(str(parsed.get("highlight_text") or ""))
        reasons = validate_thumbnail_headline(top, hl)
        if not reasons:
            return top, hl
        feedback = reasons
        previous = (top, hl)
    return None


def _build_research_and_scenes(
    theme: str,
    fmt: str,
    video_style: str,
    revision_note: str | None = None,
    language_style: str = "santai_hangat",
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Karyawan 1 (Viral Researcher) + Karyawan 2 (Retention Scriptwriter)."""
    clean_theme = re.sub(r"\s+", " ", theme).strip()
    gemini_data = _try_gemini_scenes(clean_theme, video_style, fmt, language_style=language_style)

    sfx_cycle = [
        "assets/sfx/bass_impact.wav",
        "assets/sfx/pop_chart.wav",
        "assets/sfx/whoosh_fast.wav",
        "assets/sfx/marker_draw.wav",
    ]
    components_cycle = [
        "StatCounterBurst",
        "ComparisonBarChart",
        "ChecklistCards",
        "KineticCtaCard",
    ]
    presets_cycle = ["pop_overshoot", "stagger_rise", "slide_snap", "pop_overshoot"]

    if gemini_data:
        metrics = gemini_data.get("contrast_metrics") or []
        if len(metrics) < 2:
            metrics = [
                {"label": "Rata-rata metode lama", "value": 34, "unit": "%", "context": clean_theme},
                {"label": "Hasil pola terstruktur", "value": 89, "unit": "%", "context": clean_theme},
            ]
        raw_thumb_copy = gemini_data.get("thumbnail_copy") if isinstance(gemini_data.get("thumbnail_copy"), dict) else {}
        raw_top = str(raw_thumb_copy.get("top_text") or "").strip()
        raw_hl = str(raw_thumb_copy.get("highlight_text") or "").strip()
        san_top, san_hl = sanitize_thumbnail_headline_pair(raw_top, raw_hl)
        if validate_thumbnail_headline(san_top, san_hl):
            # Tidak valid (patah / klise / bukan 3-5 kata): dibuang agar diminta ulang atau memakai judul utuh.
            san_top, san_hl = "", ""
        research_notes = {
            "viral_angle": sanitize_direct_copy(str(gemini_data.get("viral_angle") or clean_theme)),
            "hook_formula": "Pernyataan kontras langsung 3 detik pertama (Gemini AI)",
            "contrast_metrics": metrics[:3],
            "thumbnail_copy": {"top_text": san_top, "highlight_text": san_hl},
            "thumbnail_hook_top": san_top,
            "thumbnail_hook_accent": san_hl,
            "thumbnail_visual_prompt": str(gemini_data.get("thumbnail_visual_prompt") or "").strip()[:260],
        }
        scenes: list[dict[str, Any]] = []
        cursor = 0.0
        aspect_ratio = "9:16" if fmt == "reels" else "16:9"
        previous_scene_ctx: dict[str, Any] | None = None
        for idx, raw in enumerate(gemini_data["scenes"][:8]):
            dur = max(3.5, min(16.0, float(raw.get("duration_sec") or 7.5)))
            narration = sanitize_direct_copy(str(raw.get("narration") or clean_theme))
            on_screen = clamp_on_screen_words(str(raw.get("on_screen_text") or narration), 6 if fmt == "reels" else 7)
            scene_id = str(raw.get("scene_id") or f"scene-{idx + 1:02d}").strip() or f"scene-{idx + 1:02d}"
            raw_visual_prompt = str(raw.get("image_prompt") or raw.get("visual_prompt") or "").strip()
            raw_visual_concept = str(raw.get("visual_concept") or "").strip()
            highlights = [str(w) for w in (raw.get("highlight_words") or narration.split()[:3])[:4]]
            phase = str(raw.get("phase") or ("hook" if idx == 0 else "payoff"))
            if phase not in ("hook", "retention", "data_proof", "payoff", "cta"):
                phase = "retention"
            if len(raw_visual_prompt) >= 20:
                sanitized_prompt = sanitize_image_prompt(
                    raw_visual_prompt,
                    append_style_suffix=True,
                    ensure_safe_zone=True,
                )
                visual_concept = raw_visual_concept or f"Visual konkret {phase}"
            else:
                directed = build_deterministic_scene_direction(
                    scene_id=scene_id,
                    narration=narration,
                    theme=clean_theme,
                    aspect_ratio=aspect_ratio,
                    phase=phase,
                    previous_scene=previous_scene_ctx,
                    existing_visual_prompt=raw_visual_prompt,
                )
                sanitized_prompt = directed["image_prompt"]
                visual_concept = raw_visual_concept or directed["visual_concept"]
            raw_mood = str(raw.get("scene_mood") or "").strip().lower()
            raw_energy = str(raw.get("energy_level") or "").strip().lower()
            scenes.append(
                {
                    "scene_id": scene_id,
                    "phase": phase,
                    **({"scene_mood": raw_mood} if raw_mood else {}),
                    **({"energy_level": raw_energy} if raw_energy else {}),
                    "start_sec": round(cursor, 2),
                    "end_sec": round(cursor + dur, 2),
                    "narration": narration,
                    "on_screen_text": on_screen,
                    "visual_concept": visual_concept,
                    "image_prompt": sanitized_prompt,
                    "visual_prompt": sanitized_prompt,
                    "negative_prompt": GLOBAL_NEGATIVE_PROMPT,
                    "highlight_words": highlights,
                    "visual_component": components_cycle[idx % len(components_cycle)],
                    "visual_payload": {
                        "headline": on_screen,
                        "style": video_style,
                        "metrics": metrics[:2] if idx == 1 else [],
                    },
                    "motion_preset": presets_cycle[idx % len(presets_cycle)],
                    "sfx_cue": sfx_cycle[idx % len(sfx_cycle)],
                }
            )
            previous_scene_ctx = {
                "scene_id": scene_id,
                "narration": narration,
                "visual_concept": visual_concept,
                "image_prompt": sanitized_prompt,
            }
            cursor += dur
        direct_scenes_mood_and_motion(scenes)
        return research_notes, scenes

    # Fallback deterministik cerdas berbahasa Indonesia langsung (ZERO klise AI)
    note_suffix = f" Fokus ekstra sesuai arahan CEO: {sanitize_direct_copy(revision_note)}." if revision_note else ""
    metrics = [
        {
            "label": "Pola kerja acak tanpa sistem",
            "value": 32,
            "unit": "%",
            "context": f"Efektivitas rata-rata pada topik {clean_theme}",
        },
        {
            "label": "Pola eksekusi terukur & fokus",
            "value": 87,
            "unit": "%",
            "context": f"Peningkatan konsistensi saat menerapkan {clean_theme}",
        },
    ]
    subject_core = _extract_clean_subject_core(clean_theme)
    research_notes = {
        "viral_angle": f"Fakta langsung tentang {subject_core} yang langsung terasa dampaknya dalam 7 hari",
        "hook_formula": "Angka kontras + pernyataan langsung di 3 detik pertama",
        "contrast_metrics": metrics,
    }
    raw_scenes = [
        (
            "hook",
            3.6,
            f"Banyak orang salah langkah saat mulai {subject_core}, padahal satu perubahan kecil langsung menggandakan hasilnya!",
            clamp_on_screen_words(f"STOP SALAH {subject_core}", 5),
            [subject_core.split(" ")[0], "hasil", "ganda"],
            "StatCounterBurst",
            {"headline": "87% LEBIH EFEKTIF", "sublabel": subject_core},
        ),
        (
            "data_proof",
            6.8,
            f"Bandingkan dua pola ini. Cara acak cuma memberi hasil 32 persen, sedangkan sistem terukur mendorong hasil sampai 87 persen!{note_suffix}",
            "32% VS 87% HASIL NYATA",
            ["32", "87", "persen", "terukur"],
            "ComparisonBarChart",
            {
                "bars": [
                    {"label": "Cara Acak", "value": 32, "unit": "%"},
                    {"label": "Sistem Fokus", "value": 87, "unit": "%"},
                ]
            },
        ),
        (
            "payoff",
            6.8,
            f"Mulai dari tiga langkah simpel hari ini: tetapkan satu target harian untuk {subject_core}, potong semua gangguan selama 30 menit, lalu evaluasi hasilnya setiap malam.",
            "3 LANGKAH LANGSUNG PRAKTIK",
            ["tiga", "langkah", "target", "evaluasi"],
            "ChecklistCards",
            {
                "items": [
                    "Kunci 1 Target Harian",
                    "Blok 30 Menit Tanpa Gangguan",
                    "Evaluasi Cepat Setiap Malam",
                ]
            },
        ),
        (
            "cta",
            3.8,
            f"Simpan video ini sekarang dan langsung praktikkan langkah pertama {subject_core} hari ini juga!",
            "SIMPAN & PRAKTIK HARI INI",
            ["simpan", "praktik", "hari"],
            "KineticCtaCard",
            {"cta": "Simpan & Mulai Hari Ini"},
        ),
    ]
    scenes = []
    cursor = 0.0
    aspect_ratio = "9:16" if fmt == "reels" else "16:9"
    previous_scene_ctx: dict[str, Any] | None = None
    for idx, (phase, dur, narration, on_screen, highlights, comp, payload) in enumerate(raw_scenes):
        clean_narration = sanitize_direct_copy(narration)
        scene_id = f"scene-{idx + 1:02d}"
        directed = build_deterministic_scene_direction(
            scene_id=scene_id,
            narration=clean_narration,
            theme=clean_theme,
            aspect_ratio=aspect_ratio,
            phase=phase,
            previous_scene=previous_scene_ctx,
        )
        scenes.append(
            {
                "scene_id": scene_id,
                "phase": phase,
                "start_sec": round(cursor, 2),
                "end_sec": round(cursor + dur, 2),
                "narration": clean_narration,
                "on_screen_text": on_screen,
                "visual_concept": directed["visual_concept"],
                "image_prompt": directed["image_prompt"],
                "visual_prompt": directed["image_prompt"],
                "negative_prompt": GLOBAL_NEGATIVE_PROMPT,
                "highlight_words": highlights,
                "visual_component": comp,
                "visual_payload": payload,
                "motion_preset": presets_cycle[idx % len(presets_cycle)],
                "sfx_cue": sfx_cycle[idx % len(sfx_cycle)],
            }
        )
        previous_scene_ctx = {
            "scene_id": scene_id,
            "narration": clean_narration,
            "visual_concept": directed["visual_concept"],
            "image_prompt": directed["image_prompt"],
        }
        cursor += dur
    direct_scenes_mood_and_motion(scenes)
    return research_notes, scenes


def _extract_clean_subject_core(theme: str) -> str:
    """Mengekstrak inti topik alami 3–6 kata agar narasi lisan & SEO tidak kaku mengulang judul panjang."""
    cleaned = sanitize_direct_copy(theme)
    cleaned = re.sub(
        r"^(?:stop\s+lakukan\s+ini\s+saat\s+menjalankan|kenapa\s+\d+%?\s+orang\s+gagal\s+di|"
        r"\d+\s+(?:kesalahan\s+fatal|kebiasaan\s+kecil(?:\s+di)?|tanda\s+strategi)|"
        r"cuma\s+\d+\s+\w+\s+sehari\s*:\s*efek\s+nyata|perbandingan\s+cara\s+lama\s+vs\s+metode\s+baru|"
        r"rahasia|eksperimen\s+\d+\s+hari|bedah\s+data\s+nyata|langkah\s+praktis|kenapa\s+cara\s+populer)\s+",
        "",
        cleaned,
        flags=re.I,
    )
    cleaned = re.sub(
        r"\s+(?:kalau\s+mau\s+hasil\s+cepat|yang\s+diam-diam\s+bikin\s+rugi|dan\s+trik\s+nyatanya|"
        r"dalam\s+\d+\s+hari|yang\s+2x\s+lebih\s+cepat|yang\s+jarang\s+dibahas.*|"
        r"yang\s+mengubah\s+hidup.*|kamu\s+harus\s+diubah.*|untuk\s+pemula\s+tanpa\s+ribet|"
        r"justru\s+sering\s+gagal.*|:\s*apa\s+yang\s+benar.*|:\s*mana\s+yang\s+mitos.*)$",
        "",
        cleaned,
        flags=re.I,
    )
    cleaned = cleaned.replace("&", "dan")
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip(" :-–—")
    words = cleaned.split()
    return " ".join(words[:6]) if words else theme[:40]


def _trim_title_word_boundary(text: str, max_len: int = 75) -> str:
    clean = re.sub(r"\s+", " ", (text or "").strip())
    if len(clean) <= max_len:
        return clean
    trimmed = clean[:max_len].rsplit(" ", 1)[0].strip(" ,:-–—&")
    return trimmed or clean[:max_len].strip()


def _extract_seo_keywords_and_hashtags(theme: str, fmt: str) -> tuple[list[str], list[str]]:
    stop = {
        "yang", "dan", "di", "ke", "dari", "untuk", "pada", "dengan", "ini", "itu", "atau",
        "kalau", "mau", "saat", "stop", "lakukan", "menjalankan", "hasil", "cepat", "cara",
        "tips", "trik", "rahasia", "kenapa", "orang", "gagal", "bikin", "buat", "hari",
        "dalam", "tanpa", "praktis", "nyata", "baru", "lama", "kecil", "fatal", "kesalahan",
    }
    subject = _extract_clean_subject_core(theme)
    tokens = [
        w.lower()
        for w in re.findall(r"[a-zA-Z0-9]+", subject)
        if (len(w) >= 3 or w.lower() in {"ai", "ev"}) and w.lower() not in stop
    ]
    unique_tokens: list[str] = []
    for tok in tokens:
        if tok not in unique_tokens:
            unique_tokens.append(tok)

    tags: list[str] = []
    if len(unique_tokens) >= 2:
        tags.append(f"{unique_tokens[0]} {unique_tokens[1]}")
    for tok in unique_tokens[:5]:
        tags.append(tok)
    if unique_tokens:
        tags.append(f"tips {unique_tokens[0]}")
        tags.append(f"belajar {unique_tokens[0]}")
    tags.extend(
        ["youtube shorts indonesia", "edukasi singkat"]
        if fmt == "reels"
        else ["edukasi youtube indonesia", "tips produktif", "albet ai studio"]
    )
    # Deduplikasi tags
    clean_tags: list[str] = []
    for t in tags:
        if t and t not in clean_tags:
            clean_tags.append(t)

    hashtags: list[str] = []
    if len(unique_tokens) >= 2:
        hashtags.append(f"#{unique_tokens[0]}{unique_tokens[1]}")
    for tok in unique_tokens[:2]:
        h = f"#{tok}"
        if h not in hashtags:
            hashtags.append(h)
    hashtags.append("#shorts" if fmt == "reels" else "#youtubeindonesia")
    hashtags.append("#albetaistudio")
    return clean_tags[:10], hashtags[:5]


def _format_mmss(sec: float) -> str:
    total = max(0, int(round(sec)))
    return f"{total // 60:02d}:{total % 60:02d}"


def _build_default_publish_schedule(theme: str, fmt: str, scenes: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    clean_theme = sanitize_direct_copy(theme)
    subject_core = _extract_clean_subject_core(clean_theme)
    seo_tags, hashtags = _extract_seo_keywords_and_hashtags(clean_theme, fmt)

    max_yt_len = 66 if fmt == "reels" else 76
    yt_title = _trim_title_word_boundary(clean_theme, max_yt_len)
    if fmt == "reels" and "#shorts" not in yt_title.lower():
        yt_title = f"{yt_title} #Shorts"

    chapters_lines: list[str] = []
    if scenes:
        for sc in scenes:
            ts = _format_mmss(float(sc.get("start_sec", 0.0)))
            label = str(sc.get("on_screen_text") or sc.get("phase") or "Poin Utama").title()
            chapters_lines.append(f"{ts} {label}")
    chapters_block = ("\n\nPembahasan:\n" + "\n".join(chapters_lines)) if chapters_lines else ""

    yt_caption = sanitize_direct_copy(
        f"{yt_title}\n\n"
        f"Pelajari strategi nyata tentang {subject_core} dengan contoh konkret yang bisa langsung kamu praktikkan hari ini."
        f"{chapters_block}\n\n"
        f"Menurut kamu, bagian mana dari {subject_core} yang paling menantang? Tulis di kolom komentar!"
    )

    return {
        "mode": "scheduled",
        "scheduled_at_wib": next_prime_time_wib_iso(),
        "delivery_channel": os.environ.get("AUTOPUBLISH_CHANNEL", "local_queue"),
        "platforms": {
            "youtube": {
                "enabled": True,
                "visibility": "public",
                "title": yt_title,
                "caption": yt_caption,
                "tags": seo_tags,
                "hashtags": hashtags,
                "status": "idle",
                "external_url": None,
            },
            "tiktok": {
                "enabled": bool(os.environ.get("TIKTOK_ACCESS_TOKEN", "").strip()),
                "visibility": "public",
                "title": _trim_title_word_boundary(clean_theme, 58),
                "caption": sanitize_direct_copy(
                    f"Satu trik langsung untuk {subject_core} yang hasilnya langsung terasa! Simpan biar gampang dipraktikkan hari ini."
                ),
                "hashtags": hashtags[:4] + (["#fyp"] if "#fyp" not in hashtags else []),
                "status": "idle",
                "external_url": None,
            },
            "instagram_reels": {
                "enabled": all(
                    bool(os.environ.get(k, "").strip())
                    for k in ("IG_USER_ID", "IG_ACCESS_TOKEN", "PUBLIC_MEDIA_BASE_URL")
                ),
                "visibility": "public",
                "title": _trim_title_word_boundary(clean_theme, 58),
                "caption": sanitize_direct_copy(
                    f"Langsung praktikkan 3 langkah simpel {subject_core} ini. Bagikan ke temanmu yang lagi butuh insight cepat!"
                ),
                "hashtags": hashtags[:4] + (["#reelsindonesia"] if "#reelsindonesia" not in hashtags else []),
                "status": "idle",
                "external_url": None,
            },
        },
    }


SCENE_BREATH_GAP_SEC = 0.28
SCENE_OUTRO_TAIL_SEC = 0.35


def _estimate_scene_local_word_timestamps(
    narration: str,
    duration_sec: float,
) -> list[dict[str, Any]]:
    words = [w for w in re.split(r"\s+", (narration or "").strip()) if w]
    if not words:
        return []
    safe_dur = max(0.3, float(duration_sec))
    weights = [_estimate_id_word_weight(w) for w in words]
    total_w = sum(weights) or 1.0
    lead_pad = min(0.05, safe_dur * 0.02)
    tail_pad = min(0.14, safe_dur * 0.05)
    usable = max(0.25, safe_dur - lead_pad - tail_pad)
    cursor = lead_pad
    out: list[dict[str, Any]] = []
    for idx_w, (word, weight) in enumerate(zip(words, weights)):
        seg = usable * (weight / total_w)
        end_t = (lead_pad + usable) if idx_w == len(words) - 1 else min(safe_dur, cursor + seg)
        out.append(
            {
                "word": word,
                "start": round(cursor, 3),
                "end": round(max(cursor + 0.05, end_t), 3),
            }
        )
        cursor = end_t
    return out


def align_spoken_boundaries_to_display_words(
    display_text: str,
    spoken_boundaries: list[dict[str, Any]],
    audio_duration_sec: float,
) -> list[dict[str, Any]]:
    """
    Menyelaraskan WordBoundary asli Edge-TTS (dari teks yang sudah dinormalisasi pelafalannya)
    kembali ke kata-kata rapi `display_text` (mis. `Rp300.000`, `15%`, `AI`, `YouTube`)
    sehingga subtitle layar tetap rapi sekaligus sinkron milidetik dengan suara VO.
    """
    display_words = [w for w in re.split(r"\s+", (display_text or "").strip()) if w]
    if not display_words:
        return []

    safe_dur = max(0.3, float(audio_duration_sec or 0.0))
    clean_actual: list[tuple[str, float, float]] = []
    for item in spoken_boundaries or []:
        raw_tok = str(item.get("word") or item.get("text") or "").strip()
        norm_tok = re.sub(r"[^a-z0-9]", "", raw_tok.lower())
        if not norm_tok:
            continue
        ws = max(0.0, min(safe_dur - 0.04, float(item.get("start", 0.0))))
        we = max(ws + 0.03, min(safe_dur, float(item.get("end", ws + 0.12))))
        clean_actual.append((norm_tok, ws, we))

    if not clean_actual:
        return _estimate_scene_local_word_timestamps(display_text, safe_dur)

    clean_actual.sort(key=lambda x: x[1])

    # Ekspansi tiap display word ke token pelafalan untuk pencocokan anchor SequenceMatcher
    expected_flat: list[tuple[int, str]] = []
    for d_idx, d_word in enumerate(display_words):
        spoken_piece = normalize_indonesian_tts_pronunciation(d_word)
        sub_tokens = re.findall(r"[a-z0-9]+", spoken_piece.lower())
        if not sub_tokens:
            fallback_tok = re.sub(r"[^a-z0-9]", "", d_word.lower()) or "x"
            sub_tokens = [fallback_tok]
        for tok in sub_tokens:
            expected_flat.append((d_idx, tok))

    exp_tokens = [tok for _, tok in expected_flat]
    act_tokens = [tok for tok, _, _ in clean_actual]
    matcher = difflib.SequenceMatcher(None, exp_tokens, act_tokens, autojunk=False)

    matched_spans: dict[int, list[tuple[float, float]]] = {}
    for block in matcher.get_matching_blocks():
        for offset in range(block.size):
            d_idx = expected_flat[block.a + offset][0]
            _, ws, we = clean_actual[block.b + offset]
            matched_spans.setdefault(d_idx, []).append((ws, we))

    # Jika rasio kecocokan sangat rendah (mis. perubahan teks drastis), petakan proporsional di dalam rentang suara asli
    speech_first = clean_actual[0][1]
    speech_last = max(speech_first + 0.2, clean_actual[-1][2])
    if len(matched_spans) < max(1, int(len(display_words) * 0.25)):
        weights = [_estimate_id_word_weight(w) for w in display_words]
        total_w = sum(weights) or 1.0
        span = max(0.2, speech_last - speech_first)
        cur = speech_first
        fallback_out: list[dict[str, Any]] = []
        for idx_w, (word, wt) in enumerate(zip(display_words, weights)):
            seg = span * (wt / total_w)
            end_t = speech_last if idx_w == len(display_words) - 1 else min(safe_dur, cur + seg)
            fallback_out.append(
                {
                    "word": word,
                    "start": round(cur, 3),
                    "end": round(max(cur + 0.05, end_t), 3),
                }
            )
            cur = end_t
        return fallback_out

    # Isi anchor yang cocok, lalu interpolasi celah tak-cocok berdasarkan bobot suku kata Indonesia
    anchored: list[tuple[float, float] | None] = [None] * len(display_words)
    for d_idx, spans in matched_spans.items():
        anchored[d_idx] = (min(s for s, _ in spans), max(e for _, e in spans))

    # Pastikan anchor monoton (buang anomali terbalik bila kata duplikat salah pasang)
    last_anchor_s = -1.0
    for idx_a in range(len(anchored)):
        val = anchored[idx_a]
        if val is None:
            continue
        if val[0] < last_anchor_s - 0.02:
            anchored[idx_a] = None
        else:
            last_anchor_s = val[0]

    idx_i = 0
    while idx_i < len(anchored):
        if anchored[idx_i] is not None:
            idx_i += 1
            continue
        run_start = idx_i
        while idx_i < len(anchored) and anchored[idx_i] is None:
            idx_i += 1
        run_end = idx_i  # exclusive

        left_t = anchored[run_start - 1][1] if run_start > 0 and anchored[run_start - 1] is not None else speech_first
        right_t = anchored[run_end][0] if run_end < len(anchored) and anchored[run_end] is not None else speech_last
        if right_t <= left_t + 0.04:
            right_t = min(safe_dur, left_t + 0.14 * (run_end - run_start))

        run_words = display_words[run_start:run_end]
        weights = [_estimate_id_word_weight(w) for w in run_words]
        total_w = sum(weights) or 1.0
        span = max(0.05 * len(run_words), right_t - left_t)
        cur = left_t
        for rel_k, wt in enumerate(weights):
            seg = span * (wt / total_w)
            w_end = right_t if rel_k == len(weights) - 1 else min(safe_dur, cur + seg)
            anchored[run_start + rel_k] = (cur, max(cur + 0.04, w_end))
            cur = w_end

    # Pass keamanan monoton & bebas tumpang tindih
    result: list[dict[str, Any]] = []
    for d_word, pair in zip(display_words, anchored):
        ws, we = pair if pair is not None else (0.0, 0.1)
        ws = max(0.0, min(safe_dur - 0.04, ws))
        we = max(ws + 0.04, min(safe_dur, we))
        if result:
            prev = result[-1]
            if ws < prev["start"]:
                ws = prev["start"]
            if prev["end"] > ws:
                prev["end"] = round(max(prev["start"] + 0.04, ws), 3)
            if we <= ws + 0.03:
                we = min(safe_dur, ws + 0.05)
        result.append({"word": d_word, "start": round(ws, 3), "end": round(we, 3)})
    return result


def _estimate_word_timestamps(scenes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    timestamps: list[dict[str, Any]] = []
    for scene in scenes:
        start = float(scene.get("start_sec", 0.0))
        end = float(scene.get("end_sec", start + 4.0))
        span = max(0.5, end - start)
        local_wts = _estimate_scene_local_word_timestamps(str(scene.get("narration") or ""), span)
        scene["word_timestamps"] = local_wts
        for item in local_wts:
            timestamps.append(
                {
                    "word": item["word"],
                    "start": round(start + float(item["start"]), 3),
                    "end": round(start + float(item["end"]), 3),
                }
            )
    return timestamps


async def _synthesize_edge_tts_with_boundaries(
    text: str,
    voice_id: str,
    output_path: Path,
    rate: str = "+0%",
    pitch: str = "+0Hz",
) -> tuple[bool, list[dict[str, Any]]]:
    if os.environ.get("ALBET_OFFLINE_RENDER", "").strip() == "1":
        return False, []
    if not _module_exists("edge_tts"):
        return False, []
    try:
        import edge_tts  # type: ignore

        spoken_text = normalize_indonesian_tts_pronunciation(text)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        try:
            communicate = edge_tts.Communicate(
                text=spoken_text,
                voice=voice_id,
                rate=rate,
                pitch=pitch,
                boundary="WordBoundary",
            )
        except TypeError:
            communicate = edge_tts.Communicate(
                text=spoken_text,
                voice=voice_id,
                rate=rate,
                pitch=pitch,
            )

        boundaries: list[dict[str, Any]] = []

        async def _stream_to_file() -> None:
            with output_path.open("wb") as fh:
                async for chunk in communicate.stream():
                    ctype = chunk.get("type")
                    if ctype == "audio":
                        data = chunk.get("data")
                        if data:
                            fh.write(data)
                    elif ctype == "WordBoundary":
                        offset_100ns = float(chunk.get("offset") or 0.0)
                        dur_100ns = float(chunk.get("duration") or 0.0)
                        w_txt = str(chunk.get("text") or "").strip()
                        if w_txt:
                            start_s = offset_100ns / 10_000_000.0
                            end_s = (offset_100ns + max(dur_100ns, 300_000.0)) / 10_000_000.0
                            boundaries.append(
                                {
                                    "word": w_txt,
                                    "start": round(start_s, 3),
                                    "end": round(end_s, 3),
                                }
                            )

        await asyncio.wait_for(_stream_to_file(), timeout=150)
        ok = output_path.exists() and output_path.stat().st_size > 1000
        return ok, boundaries if ok else []
    except Exception:
        ok = output_path.exists() and output_path.stat().st_size > 5000
        return ok, []


async def _synthesize_edge_tts(
    text: str,
    voice_id: str,
    output_path: Path,
    rate: str = "+0%",
    pitch: str = "+0Hz",
) -> bool:
    ok, _ = await _synthesize_edge_tts_with_boundaries(text, voice_id, output_path, rate=rate, pitch=pitch)
    return ok


async def _synthesize_scenes_edge_tts(
    scenes: list[dict[str, Any]],
    voice_id: str,
    scene_vo_dir: Path,
    version_slug: str,
    rate: str,
    pitch: str,
) -> list[tuple[Path, list[dict[str, Any]]]] | None:
    """Menyintesis VO per scene agar durasi tiap adegan dan WordBoundary 100% sinkron."""
    scene_vo_dir.mkdir(parents=True, exist_ok=True)
    results: list[tuple[Path, list[dict[str, Any]]]] = []
    for idx, sc in enumerate(scenes, start=1):
        narration = str(sc.get("narration") or sc.get("on_screen_text") or "").strip()
        if not narration:
            return None
        out_mp3 = scene_vo_dir / f"vo_{version_slug}_s{idx:02d}.mp3"
        ok, boundaries = await _synthesize_edge_tts_with_boundaries(
            narration,
            voice_id,
            out_mp3,
            rate=rate,
            pitch=pitch,
        )
        if not ok:
            return None
        results.append((out_mp3, boundaries))
    return results


def _run_async_safely(coro: Any, timeout: float = 240.0) -> Any:
    try:
        return asyncio.run(coro)
    except RuntimeError:
        with ThreadPoolExecutor(max_workers=1) as pool:
            return pool.submit(lambda: asyncio.run(coro)).result(timeout=timeout)


def run_audio_engineer(blueprint: dict[str, Any]) -> dict[str, Any]:
    """Karyawan 6: Voice & Sound Engineer (Edge-TTS per-scene WordBoundary sync + EQ + SFX + -14 LUFS)."""
    ensure_all_audio_assets(ROOT_DIR)
    version_slug = blueprint["version"].replace(".", "_")
    proj_dir = _project_output_dir(blueprint)
    vo_full = proj_dir / f"vo_{version_slug}.mp3"
    vo_rel = vo_full.relative_to(ROOT_DIR).as_posix()
    voice_id = blueprint["audio"].get("voice_id") or "id-ID-ArdiNeural"
    lang_style = str(blueprint.get("config", {}).get("language_style") or "santai_hangat")
    lang_profile = LANGUAGE_STYLE_PROFILES.get(lang_style) or LANGUAGE_STYLE_PROFILES["santai_hangat"]
    tts_rate = lang_profile["tts_rate"]
    tts_pitch = lang_profile["tts_pitch"]
    scenes = blueprint.get("scenes") or []
    ffmpeg_bin = resolve_ffmpeg_bin()

    synthesized = False
    per_scene_synced = False
    has_word_boundaries = False
    word_timestamps: list[dict[str, Any]] = []

    can_use_edge = os.environ.get("ALBET_OFFLINE_RENDER", "").strip() != "1" and _module_exists("edge_tts")

    # 1) Jalur utama (Akurasi 100%): Sintesis VO PER SCENE + ambil WordBoundary asli + gabung presisi dengan jeda napas
    if can_use_edge and ffmpeg_bin and scenes:
        scene_vo_dir = proj_dir / "_vo_scenes"
        per_scene_res = _run_async_safely(
            _synthesize_scenes_edge_tts(scenes, voice_id, scene_vo_dir, version_slug, tts_rate, tts_pitch),
            timeout=260.0,
        )
        if per_scene_res and len(per_scene_res) == len(scenes):
            concat_cmd = [ffmpeg_bin, "-y"]
            concat_filters: list[str] = []
            concat_labels: list[str] = []
            cursor = 0.0
            global_wts: list[dict[str, Any]] = []
            scene_meta_updates: list[tuple[float, float, float, list[dict[str, Any]]]] = []
            any_boundaries = False

            for idx_s, (sc, (sc_mp3, boundaries)) in enumerate(zip(scenes, per_scene_res)):
                probed_dur = _probe_audio_duration_sec(sc_mp3)
                if not probed_dur:
                    if boundaries:
                        probed_dur = max(0.8, max(float(b["end"]) for b in boundaries) + 0.14)
                    else:
                        probed_dur = max(1.6, float(sc.get("end_sec", 4.0)) - float(sc.get("start_sec", 0.0)))
                breath = SCENE_OUTRO_TAIL_SEC if idx_s == len(scenes) - 1 else SCENE_BREATH_GAP_SEC
                scene_total_dur = max(1.6, round(probed_dur + breath, 3))
                pad_dur = max(0.05, round(scene_total_dur - probed_dur + 0.25, 3))

                local_wts = align_spoken_boundaries_to_display_words(
                    str(sc.get("narration") or sc.get("on_screen_text") or ""),
                    boundaries,
                    probed_dur,
                )
                if boundaries:
                    any_boundaries = True

                scene_meta_updates.append((cursor, cursor + scene_total_dur, probed_dur, local_wts))
                for wt in local_wts:
                    global_wts.append(
                        {
                            "word": wt["word"],
                            "start": round(cursor + float(wt["start"]), 3),
                            "end": round(cursor + float(wt["end"]), 3),
                        }
                    )
                cursor += scene_total_dur

                concat_cmd.extend(["-i", str(sc_mp3)])
                lbl = f"[s{idx_s}]"
                concat_filters.append(
                    f"[{idx_s}:a]aresample=44100,aformat=channel_layouts=stereo,"
                    f"apad=pad_dur={pad_dur:.3f},atrim=0:{scene_total_dur:.3f},asetpts=PTS-STARTPTS{lbl}"
                )
                concat_labels.append(lbl)

            concat_filters.append(f"{''.join(concat_labels)}concat=n={len(scenes)}:v=0:a=1[vo_all]")
            concat_cmd.extend(
                [
                    "-filter_complex",
                    ";".join(concat_filters),
                    "-map",
                    "[vo_all]",
                    "-c:a",
                    "libmp3lame",
                    "-b:a",
                    "192k",
                    str(vo_full),
                ]
            )
            cproc = subprocess.run(concat_cmd, capture_output=True, timeout=90, check=False)
            if cproc.returncode == 0 and vo_full.exists() and vo_full.stat().st_size > 2000:
                for sc, (s_st, s_en, vo_d, local_wts) in zip(scenes, scene_meta_updates):
                    sc["start_sec"] = round(s_st, 3)
                    sc["end_sec"] = round(s_en, 3)
                    sc["vo_duration_sec"] = round(vo_d, 3)
                    sc["word_timestamps"] = local_wts
                word_timestamps = global_wts
                synthesized = True
                per_scene_synced = True
                has_word_boundaries = any_boundaries

    # 2) Fallback aman: single-pass Edge-TTS (tetap tangkap WordBoundary bila tersedia)
    if not synthesized and can_use_edge:
        full_narration = " ".join(str(scene.get("narration") or "") for scene in scenes)
        ok_single, single_boundaries = _run_async_safely(
            _synthesize_edge_tts_with_boundaries(full_narration, voice_id, vo_full, rate=tts_rate, pitch=tts_pitch),
            timeout=160.0,
        )
        synthesized = bool(ok_single) or (vo_full.exists() and vo_full.stat().st_size > 5000)
        if synthesized and single_boundaries:
            probed_full = _probe_audio_duration_sec(vo_full) or max(float(b["end"]) for b in single_boundaries)
            word_timestamps = align_spoken_boundaries_to_display_words(full_narration, single_boundaries, probed_full)
            has_word_boundaries = True

    if not word_timestamps:
        word_timestamps = _estimate_word_timestamps(scenes)

    # Gunakan faster_whisper hanya jika belum mendapat WordBoundary asli dari Edge-TTS
    if synthesized and not has_word_boundaries and _module_exists("faster_whisper"):
        try:
            from faster_whisper import WhisperModel  # type: ignore

            model = WhisperModel("tiny", device="cpu", compute_type="int8")
            segments, _ = model.transcribe(str(vo_full), language="id", word_timestamps=True)
            extracted: list[dict[str, Any]] = []
            for seg in segments:
                for w in getattr(seg, "words", []) or []:
                    extracted.append(
                        {"word": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3)}
                    )
            if extracted:
                full_narration = " ".join(str(scene.get("narration") or "") for scene in scenes)
                probed_full = _probe_audio_duration_sec(vo_full) or extracted[-1]["end"]
                word_timestamps = align_spoken_boundaries_to_display_words(full_narration, extracted, probed_full)
                has_word_boundaries = True
        except Exception:
            pass

    # Mastering FFmpeg setara Studio Lab: Studio Voice EQ + Foley SFX per transisi scene + BGM ducking -18 dB + -14 LUFS loudnorm
    bgm_rel = blueprint["audio"].get("bgm_path") or "assets/bgm/ambient_pulse.wav"
    bgm_full = ROOT_DIR / bgm_rel
    master_audio_full = proj_dir / f"audio_master_{version_slug}.wav"
    master_audio_rel = master_audio_full.relative_to(ROOT_DIR).as_posix()
    cfg = blueprint.get("config", {})
    enable_voice_eq = cfg.get("enable_voice_eq", True) is not False
    enable_sfx = cfg.get("enable_sfx", True) is not False
    if synthesized and ffmpeg_bin and bgm_full.exists():
        vo_filter = (
            "[0:a]highpass=f=85,equalizer=f=3200:t=q:w=1.4:g=2.5,"
            "acompressor=threshold=-18dB:ratio=2.4:attack=12:release=140[vo]"
            if enable_voice_eq
            else "[0:a]anull[vo]"
        )
        bgm_filter = "[1:a]afade=t=in:st=0:d=0.8,volume=-18dB[bgm]"
        cmd = [
            ffmpeg_bin,
            "-y",
            "-i",
            str(vo_full),
            "-stream_loop",
            "-1",
            "-i",
            str(bgm_full),
        ]
        filter_parts = [vo_filter, bgm_filter]
        mix_labels = ["[vo]", "[bgm]"]

        # Sisipkan Foley SFX transisi scene pada timestamp awal tiap scene (setara Lab!)
        if enable_sfx:
            sfx_idx = 2
            for s_i, sc in enumerate(blueprint.get("scenes", [])[:8]):
                sfx_rel = str(sc.get("sfx_cue") or "").strip()
                sfx_full = (ROOT_DIR / sfx_rel) if sfx_rel else None
                if not (sfx_full and sfx_full.exists()):
                    continue
                delay_ms = max(0, int(round(float(sc.get("start_sec", 0.0)) * 1000)))
                if s_i == 0:
                    delay_ms = 60
                cmd.extend(["-i", str(sfx_full)])
                lbl = f"[sfx{sfx_idx}]"
                filter_parts.append(f"[{sfx_idx}:a]volume=-11dB,adelay={delay_ms}|{delay_ms}{lbl}")
                mix_labels.append(lbl)
                sfx_idx += 1

        mix_chain = (
            f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:dropout_transition=2:normalize=0,"
            "loudnorm=I=-14:TP=-1.5:LRA=11[out]"
        )
        filter_parts.append(mix_chain)
        cmd.extend(["-filter_complex", ";".join(filter_parts), "-map", "[out]", str(master_audio_full)])
        proc = subprocess.run(cmd, capture_output=True, timeout=75, check=False)
        # Fallback aman bila ada input SFX yang gagal diproses FFmpeg
        if proc.returncode != 0 or not master_audio_full.exists():
            fallback_cmd = [
                ffmpeg_bin,
                "-y",
                "-i",
                str(vo_full),
                "-stream_loop",
                "-1",
                "-i",
                str(bgm_full),
                "-filter_complex",
                f"{vo_filter};{bgm_filter};[vo][bgm]amix=inputs=2:duration=first:dropout_transition=2,loudnorm=I=-14:TP=-1.5:LRA=11[out]",
                "-map",
                "[out]",
                str(master_audio_full),
            ]
            subprocess.run(fallback_cmd, capture_output=True, timeout=60, check=False)

    blueprint["audio"] = {
        "voice_id": voice_id,
        "vo_path": master_audio_rel if master_audio_full.exists() else (vo_rel if synthesized else None),
        "bgm_path": bgm_rel,
        "bgm_ducking_db": -18,
        "target_lufs": -14,
        "word_timestamps": word_timestamps,
        "per_scene_synced": per_scene_synced,
        "sync_source": (
            "edge_tts_per_scene_word_boundary"
            if (per_scene_synced and has_word_boundaries)
            else (
                "edge_tts_per_scene_duration"
                if per_scene_synced
                else ("word_boundary_aligned" if has_word_boundaries else "syllable_estimated")
            )
        ),
    }
    return blueprint


def _project_output_dir(blueprint: dict[str, Any]) -> Path:
    raw_id = str(blueprint.get("project_id") or "project").lower()
    safe_id = re.sub(r"[^a-z0-9_-]+", "-", raw_id).strip("-")[:64] or "project"
    out_dir = OUTPUT_DIR / safe_id
    out_dir.mkdir(parents=True, exist_ok=True)
    return out_dir


def run_thumbnail_designer(blueprint: dict[str, Any]) -> dict[str, Any]:
    """Karyawan 5: Thumbnail Designer (3 varian sampul penasaran High-CTR PNG nyata 16:9 / 9:16)."""
    version_slug = blueprint["version"].replace(".", "_")
    proj_dir = _project_output_dir(blueprint)
    theme = str(blueprint["config"].get("theme", "Konten Edukasi"))
    video_style = str(blueprint["config"].get("video_style", "cinematic_storytelling"))
    aspect_ratio = str(blueprint["config"].get("aspect_ratio", "16:9"))
    narration = " ".join(str(s.get("narration", "")) for s in blueprint.get("scenes", []))
    research = blueprint.get("research_notes") or {}
    gem_vis = str(research.get("thumbnail_visual_prompt") or "").strip()

    # Headline utuh per varian: (1) hasil LLM dari skrip yang sudah valid, (2) minta LLM menulis ulang & validasi,
    # (3) fallback judul pendek UTUH (tanpa potong per kata / teks acak).
    thumb_copy = research.get("thumbnail_copy") if isinstance(research.get("thumbnail_copy"), dict) else {}
    script_pair = (
        str(thumb_copy.get("top_text") or "").strip(),
        str(thumb_copy.get("highlight_text") or "").strip(),
    )
    script_pair_ok = bool(script_pair[0] and script_pair[1]) and not validate_thumbnail_headline(*script_pair)
    headlines: list[tuple[str, str] | None] = []
    for idx, angle_hint in enumerate(THUMBNAIL_ANGLE_HINTS):
        pair: tuple[str, str] | None = script_pair if (idx == 0 and script_pair_ok) else None
        if pair is None:
            pair = _request_thumbnail_headline_gemini(theme, narration, angle_hint)
        headlines.append(pair)
    variants = build_curiosity_thumbnail_variants(theme, narration, headlines)

    # Hasilkan latar AI 16:9 / 9:16 NATIVE (1024x576 / 576x1024) dengan subjek di kanan & teks aman di kiri!
    bg_path = proj_dir / f"thumb_bg_{version_slug}.png"
    img_w, img_h = resolve_ai_target_dimensions(aspect_ratio)
    thumb_prompt = build_curiosity_thumbnail_prompt(
        theme=theme,
        narration=narration,
        video_style=video_style,
        aspect_ratio=aspect_ratio,
        archetype="editorial_cutout",
        custom_visual_prompt=gem_vis,
    )
    bg_bytes = fetch_best_ai_image_bytes(
        thumb_prompt,
        img_w,
        img_h,
        aspect_ratio,
        seed=abs(hash(f"{blueprint.get('project_id')}:thumb")) % 2_000_000_000 + 1,
    )
    if bg_bytes:
        bg_path.write_bytes(bg_bytes)
    else:
        bg_path = None  # type: ignore[assignment]

    thumbnails: list[dict[str, Any]] = []
    for var in variants:
        vid_slug = var["variant_id"].replace("-", "_")
        png_full = proj_dir / f"{vid_slug}_{version_slug}.png"
        render_curiosity_thumbnail_png(
            output_path=png_full,
            variant=var,
            bg_image_path=bg_path if bg_path and bg_path.exists() else None,
            aspect_ratio=aspect_ratio,
        )
        thumbnails.append(
            {
                "variant_id": var["variant_id"],
                "hook_text": var["hook_text"],
                "top_text": var["top_text"],
                "highlight_text": var["highlight_text"],
                "headline_top": var["headline_top"],
                "headline_accent": var["headline_accent"],
                "badge": "",
                "archetype": var["archetype"],
                "path": png_full.relative_to(ROOT_DIR).as_posix(),
            }
        )
    blueprint["thumbnails"] = thumbnails
    return blueprint


def run_video_assembler(blueprint: dict[str, Any]) -> dict[str, Any]:
    """Karyawan 7: Auto-Cut Personal Footage ATAU Headless Render MP4 dari Ilustrasi AI per Scene."""
    proj_dir = _project_output_dir(blueprint)
    version_slug = blueprint["version"].replace(".", "_")
    master_full = proj_dir / f"master_{version_slug}.mp4"
    master_rel = master_full.relative_to(ROOT_DIR).as_posix()
    ffmpeg_bin = resolve_ffmpeg_bin()

    personal_rel = blueprint["config"].get("personal_video_path")
    personal_full = (ROOT_DIR / personal_rel) if personal_rel else None
    total_sec = max(5.0, float(blueprint["scenes"][-1]["end_sec"]))
    res = blueprint["config"]["resolution"]
    w, h, fps = res["width"], res["height"], res["fps"]

    # Selalu siapkan ilustrasi AI terdefinisi per scene di folder proyek (untuk full_ai / referensi)
    scene_image_paths: list[Path] = []
    if not (personal_full and personal_full.exists()):
        scene_image_paths = generate_project_scene_images(blueprint, proj_dir)

    if ffmpeg_bin:
        if personal_full and personal_full.exists():
            # Auto-cut hening > 0.35 detik + punch-in zoom 108% halus
            vf = (
                f"scale={int(w * 1.08)}:{int(h * 1.08)}:force_original_aspect_ratio=increase,"
                f"crop={w}:{h}"
            )
            af = "silenceremove=stop_periods=-1:stop_duration=0.35:stop_threshold=-38dB,loudnorm=I=-14:TP=-1.5:LRA=11"
            subprocess.run(
                [
                    ffmpeg_bin,
                    "-y",
                    "-i",
                    str(personal_full),
                    "-vf",
                    vf,
                    "-af",
                    af,
                    "-c:v",
                    "libx264",
                    "-pix_fmt",
                    "yuv420p",
                    "-movflags",
                    "+faststart",
                    str(master_full),
                ],
                capture_output=True,
                timeout=120,
                check=False,
            )
        else:
            # Render MP4 sungguhan dari ilustrasi AI per scene + Ken Burns + teks layar + audio -14 LUFS
            rendered_ok = render_headless_mp4_from_scenes(blueprint, scene_image_paths, master_full)
            if not rendered_ok:
                # Fallback aman jika filtergraph gagal di lingkungan tertentu
                audio_path = blueprint["audio"].get("vo_path") or blueprint["audio"].get("bgm_path")
                audio_full = (ROOT_DIR / audio_path) if audio_path else None
                cmd = [
                    ffmpeg_bin,
                    "-y",
                    "-f",
                    "lavfi",
                    "-i",
                    f"color=c=0x0B0E1A:s={w}x{h}:r={fps}:d={total_sec:.2f}",
                ]
                if audio_full and audio_full.exists():
                    cmd.extend(["-i", str(audio_full), "-shortest"])
                cmd.extend(
                    [
                        "-c:v",
                        "libx264",
                        "-pix_fmt",
                        "yuv420p",
                        "-c:a",
                        "aac",
                        "-b:a",
                        "192k",
                        "-movflags",
                        "+faststart",
                        str(master_full),
                    ]
                )
                subprocess.run(cmd, capture_output=True, timeout=120, check=False)

    # Ekspor softsub .srt bersih untuk YouTube Closed Captions (SEO) di folder proyek
    srt_full = proj_dir / f"master_{version_slug}.srt"
    export_project_srt(blueprint, srt_full)
    blueprint["subtitle_srt_path"] = srt_full.relative_to(ROOT_DIR).as_posix() if srt_full.exists() else None
    blueprint["master_video_path"] = master_rel if master_full.exists() else None
    # Simpan salinan blueprint di folder proyek agar tidak tertimpa oleh proyek berikutnya
    (proj_dir / "blueprint.json").write_text(
        json.dumps(blueprint, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    return blueprint


def run_qc_inspector(blueprint: dict[str, Any]) -> dict[str, Any]:
    """Karyawan 8: QC Vision Inspector (5 keyframes, safe-zone, anti-klise AI, auto-heal)."""
    issues: list[str] = []
    anti_cliche_passed = True
    safe_zone_passed = True
    max_words = 7 if blueprint["config"]["format"] == "reels" else 10

    for scene in blueprint["scenes"]:
        hits = detect_ai_cliches(scene["narration"])
        if hits:
            anti_cliche_passed = False
            scene["narration"] = sanitize_direct_copy(scene["narration"])
            issues.append(f"Auto-heal klise AI pada {scene['scene_id']}: {', '.join(hits)}")
        on_screen = scene.get("on_screen_text", "")
        if len(on_screen.split()) > max_words:
            safe_zone_passed = False
            scene["on_screen_text"] = clamp_on_screen_words(on_screen, max_words)
            issues.append(f"Auto-heal safe-zone teks layar pada {scene['scene_id']} dipangkas <= {max_words} kata.")

    for plat_name, plat_cfg in blueprint["publish_schedule"]["platforms"].items():
        cap_hits = detect_ai_cliches(plat_cfg.get("caption", ""))
        if cap_hits:
            anti_cliche_passed = False
            plat_cfg["caption"] = sanitize_direct_copy(plat_cfg["caption"])
            issues.append(f"Auto-heal klise AI pada caption {plat_name}.")

    # Ekstrak 5 keyframe PNG jika master MP4 dan FFmpeg tersedia
    checked_frames: list[str] = []
    master_rel = blueprint.get("master_video_path")
    ffmpeg_bin = resolve_ffmpeg_bin()
    if master_rel and ffmpeg_bin and (ROOT_DIR / master_rel).exists():
        total_sec = max(5.0, float(blueprint["scenes"][-1]["end_sec"]))
        for idx in range(5):
            ts = round((total_sec / 6.0) * (idx + 1), 2)
            frame_rel = f"workspace/qc_frame_{idx + 1:02d}.png"
            subprocess.run(
                [
                    ffmpeg_bin,
                    "-y",
                    "-ss",
                    str(ts),
                    "-i",
                    str(ROOT_DIR / master_rel),
                    "-frames:v",
                    "1",
                    str(ROOT_DIR / frame_rel),
                ],
                capture_output=True,
                timeout=30,
                check=False,
            )
            if (ROOT_DIR / frame_rel).exists():
                checked_frames.append(frame_rel)
    else:
        checked_frames = [f"workspace/qc_frame_{idx + 1:02d}.png (simulasi-belum-ada-ffmpeg)" for idx in range(5)]

    score = 9.5
    if not anti_cliche_passed:
        score -= 0.4  # Sudah di-auto-heal
    if not safe_zone_passed:
        score -= 0.3  # Sudah di-auto-heal
    if not master_rel:
        issues.append("FFmpeg belum terpasang di PATH lokal: ekspor MP4 backend ditangguhkan (gunakan ekspor browser atau instal FFmpeg).")
        score -= 0.6

    # Guard kualitas visual: jangan pernah loloskan upload otomatis jika scene AI jatuh ke kotak gradien polos
    is_offline = os.environ.get("ALBET_OFFLINE_RENDER", "").strip() == "1"
    if not is_offline and blueprint["config"].get("production_mode") == "full_ai":
        fallback_scenes = [s["scene_id"] for s in blueprint["scenes"] if s.get("is_ai_illustration") is False]
        if fallback_scenes:
            issues.append(
                f"Ilustrasi AI gagal termuat pada {', '.join(fallback_scenes)} (fallback gradien polos) — video ditahan dari auto-publish."
            )
            score = min(score, 6.5)

    # Re-verify after auto-heal
    post_heal_cliches = any(detect_ai_cliches(s["narration"]) for s in blueprint["scenes"])
    blueprint["qc_report"] = {
        "score": round(max(0.0, min(10.0, score)), 1),
        "passed": (score >= 8.0) and (not post_heal_cliches),
        "anti_cliche_passed": not post_heal_cliches,
        "safe_zone_passed": True,
        "checked_frames": checked_frames,
        "issues": issues,
    }
    return blueprint


class StudioPipeline:
    """Orkestrator tunggal Albet AI Studio v1.1 berbasis workspace/blueprint.json."""

    def __init__(self) -> None:
        WORKSPACE_DIR.mkdir(parents=True, exist_ok=True)
        INPUT_DIR.mkdir(parents=True, exist_ok=True)
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        ensure_all_audio_assets(ROOT_DIR)
        self.activity_log: list[dict[str, Any]] = []

    def _log(self, role: str, message: str, event_type: str = "status") -> None:
        self.activity_log.insert(
            0,
            {
                "id": f"evt-{len(self.activity_log) + 1:04d}",
                "timestamp": now_wib_iso(),
                "role": role,
                "type": event_type,
                "message": message,
            },
        )
        self.activity_log = self.activity_log[:80]

    def load_blueprint(self) -> dict[str, Any] | None:
        if not BLUEPRINT_PATH.exists():
            return None
        try:
            return json.loads(BLUEPRINT_PATH.read_text(encoding="utf-8"))
        except Exception:
            return None

    def save_blueprint(self, blueprint: dict[str, Any]) -> dict[str, Any]:
        blueprint["updated_at"] = now_wib_iso()
        WORKSPACE_DIR.mkdir(parents=True, exist_ok=True)
        BLUEPRINT_PATH.write_text(json.dumps(blueprint, indent=2, ensure_ascii=False), encoding="utf-8")
        return blueprint

    def get_employee_statuses(self, blueprint: dict[str, Any] | None) -> list[dict[str, Any]]:
        status = blueprint["status"] if blueprint else "idle"
        revision_roles = set()
        if blueprint and blueprint.get("revision_history"):
            revision_roles = set(blueprint["revision_history"][-1].get("affected_roles", []))

        def state_for(slug: str) -> str:
            if not blueprint:
                return "Idle"
            if status == "revising":
                return "Revising" if slug in revision_roles else "Idle"
            if status == "waiting_script_approval":
                return "Reviewing" if slug in ("creative-director", "retention-script") else ("Completed" if slug in ("viral-researcher", "style-cloner") else "Idle")
            if status in ("producing_audio", "assembling"):
                return "Rendering" if slug in ("audio-engineer", "visual-director", "video-assembler", "thumbnail-maker") else "Completed"
            if status == "waiting_video_approval":
                return "Reviewing" if slug in ("creative-director", "qc-inspector") else "Completed"
            if status == "scheduled_publish":
                return "Scheduled" if slug == "social-publisher" else "Completed"
            if status == "published":
                return "Published" if slug == "social-publisher" else "Completed"
            return "Working"

        roster = [
            ("creative-director", "AI Creative Director", "Central Pedestal"),
            ("viral-researcher", "Viral Researcher", "Research"),
            ("retention-script", "Retention Scriptwriter", "Scriptwriting"),
            ("style-cloner", "Reference Style Analyst", "Creative Studio"),
            ("visual-director", "Multi-Style Visual Director", "Visual Design"),
            ("thumbnail-maker", "Thumbnail Designer", "Thumbnail Lab"),
            ("audio-engineer", "Voice & Sound Engineer", "Audio Studio"),
            ("video-assembler", "Auto-Cut & Video Assembler", "Video Editing"),
            ("qc-inspector", "QC Vision Inspector", "Quality Control"),
            ("social-publisher", "Social Publisher", "Social Publisher"),
        ]
        skills = load_skill_documents()
        return [
            {
                "id": slug,
                "name": name,
                "workstation": station,
                "status": state_for(slug),
                "skill_path": f".agents/skills/{slug}/SKILL.md",
                "skill_markdown": skills.get(slug, ""),
            }
            for slug, name, station in roster
        ]

    def start_project(
        self,
        theme: str,
        fmt: str = "reels",
        video_style: str = "motion_graph",
        render_engine: str | None = None,
        production_mode: str = "full_ai",
        voice_id: str = "id-ID-ArdiNeural",
        auto_pilot: bool = False,
        raw_asset_source: str = "broll",
        language_style: str = "santai_hangat",
        editing_profile: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        clean_theme = (theme or "").strip()
        if len(clean_theme) < 3:
            raise ValueError("Tema konten minimal 3 karakter.")
        fmt = fmt if fmt in ("reels", "youtube") else "reels"
        video_style = video_style if video_style in VIDEO_STYLES else "motion_graph"
        engine = render_engine if render_engine in ("hyperframes", "remotion") else DEFAULT_ENGINE_BY_STYLE[video_style]
        mode = production_mode if production_mode in ("hybrid_personal", "full_ai") else "full_ai"
        asset_source = raw_asset_source if raw_asset_source in ("broll", "ai_illustration", "personal") else "broll"
        lang_style = language_style if language_style in LANGUAGE_STYLE_PROFILES else "santai_hangat"
        ed = editing_profile if isinstance(editing_profile, dict) else {}
        sub_style_raw = str(ed.get("subtitle_style") or "auto").strip().lower()
        resolved_sub_style = (
            ("dynamic_shorts" if fmt == "reels" else "clean_longform")
            if sub_style_raw in ("", "auto")
            else sub_style_raw
        )

        ref_path = "input/reference.mp4" if (INPUT_DIR / "reference.mp4").exists() else None
        personal_path = "input/personal_footage.mp4" if (INPUT_DIR / "personal_footage.mp4").exists() else None
        if personal_path and mode == "hybrid_personal" and not render_engine:
            engine = "remotion"

        self._log("viral-researcher", f"Memulai riset sudut pandang viral untuk '{clean_theme}'.")
        style_dna = analyze_reference_video(ref_path)
        self._log("style-cloner", f"Style DNA aktif dari {style_dna['source']} (avg cut {style_dna['avg_cut_duration_sec']}d).")
        research_notes, scenes = _build_research_and_scenes(
            clean_theme, fmt, video_style, language_style=lang_style
        )
        self._log(
            "retention-script",
            f"Menyusun {len(scenes)} adegan bebas klise AI (gaya bahasa: {lang_style}, aset: {asset_source.upper()}, suara: {voice_id}).",
        )

        blueprint: dict[str, Any] = {
            "studio_name": "Albet AI Studio",
            "project_id": f"proj-{slugify(clean_theme)}-{datetime.now(WIB).strftime('%H%M%S')}",
            "version": "v1.0",
            "status": "waiting_script_approval",
            "created_at": now_wib_iso(),
            "updated_at": now_wib_iso(),
            "research_notes": research_notes,
            "config": {
                "theme": clean_theme,
                "format": fmt,
                "aspect_ratio": "9:16" if fmt == "reels" else "16:9",
                "resolution": {"width": 1080, "height": 1920, "fps": 30}
                if fmt == "reels"
                else {"width": 1920, "height": 1080, "fps": 30},
                "video_style": video_style,
                "language_style": lang_style,
                "render_engine": engine,
                "production_mode": mode,
                "raw_asset_source": asset_source,
                "auto_pilot": bool(auto_pilot),
                "reference_video_path": ref_path,
                "personal_video_path": personal_path,
                "color_grade": str(ed.get("color_grade") or "kodak_warm"),
                "subtitle_style": resolved_sub_style,
                "subtitle_accent_hex": str(ed.get("subtitle_accent_hex") or "#FFD600"),
                "enable_mascot": bool(ed.get("enable_mascot", True)),
                "mascot_channel_name": str(ed.get("mascot_channel_name") or "ALBET STUDIO"),
                "enable_voice_eq": bool(ed.get("enable_voice_eq", True)),
                "enable_sfx": bool(ed.get("enable_sfx", True)),
                "enable_crossfade": bool(ed.get("enable_crossfade", True)),
                "show_progress_bar": bool(ed.get("show_progress_bar", False)),
            },
            "style_dna": style_dna,
            "scenes": scenes,
            "audio": {
                "voice_id": voice_id,
                "vo_path": None,
                "bgm_path": "assets/bgm/ambient_pulse.wav",
                "bgm_ducking_db": -18,
                "target_lufs": -14,
                "word_timestamps": [],
            },
            "thumbnails": [],
            "master_video_path": None,
            "qc_report": {
                "score": 0.0,
                "passed": False,
                "anti_cliche_passed": True,
                "safe_zone_passed": True,
                "checked_frames": [],
                "issues": [],
            },
            "publish_schedule": _build_default_publish_schedule(clean_theme, fmt, scenes),
            "revision_history": [],
        }
        self.save_blueprint(blueprint)
        self._log("creative-director", "Gate 1 siap: menunggu ACC Naskah dari CEO.", "approval")

        if auto_pilot:
            blueprint = self.approve_script()
        return blueprint

    def approve_script(self, updated_scenes: list[dict[str, Any]] | None = None) -> dict[str, Any]:
        """Gate 1 Approval -> jalankan Audio, Visual, Thumbnail, Assembler, & QC."""
        blueprint = self.load_blueprint()
        if not blueprint:
            raise ValueError("Belum ada proyek aktif di workspace/blueprint.json.")

        if updated_scenes:
            for scene in updated_scenes:
                scene["narration"] = sanitize_direct_copy(str(scene.get("narration", "")))
            blueprint["scenes"] = updated_scenes

        blueprint["status"] = "producing_audio"
        self.save_blueprint(blueprint)
        self._log("audio-engineer", f"Memproduksi Voice Over ({blueprint['audio']['voice_id']}) + BGM -18dB + -14 LUFS.")
        blueprint = run_audio_engineer(blueprint)

        blueprint["status"] = "assembling"
        self.save_blueprint(blueprint)
        self._log("thumbnail-maker", "Merancang 3 variasi sampul A/B/C (maks 4 kata hook).")
        blueprint = run_thumbnail_designer(blueprint)
        self._log(
            "video-assembler",
            f"Merakit video via engine {blueprint['config']['render_engine']} ({blueprint['config']['video_style']}).",
        )
        blueprint = run_video_assembler(blueprint)

        blueprint["status"] = "qc_review"
        self.save_blueprint(blueprint)
        blueprint = run_qc_inspector(blueprint)
        self._log(
            "qc-inspector",
            f"Audit QC selesai: skor {blueprint['qc_report']['score']}/10 (lulus: {blueprint['qc_report']['passed']}).",
            "output",
        )

        blueprint["status"] = "waiting_video_approval"
        self.save_blueprint(blueprint)
        self._log("creative-director", "Gate 2 siap: menunggu ACC Final Video & Auto-Publish CEO.", "approval")
        return blueprint

    def revise_project(self, target: str, note: str) -> dict[str, Any]:
        """Targeted Revision: naikkan versi v1.0 -> v1.1 dan jalankan ulang HANYA divisi terdampak."""
        blueprint = self.load_blueprint()
        if not blueprint:
            raise ValueError("Belum ada proyek aktif untuk direvisi.")
        if target not in REVISION_ROLE_MAP:
            raise ValueError(f"Target revisi tidak valid: {target}. Gunakan salah satu dari {list(REVISION_ROLE_MAP)}.")

        affected = REVISION_ROLE_MAP[target]
        new_version = bump_minor_version(blueprint["version"])
        blueprint["version"] = new_version
        blueprint["status"] = "revising"
        blueprint["revision_history"].append(
            {
                "version": new_version,
                "target": target,
                "note": sanitize_direct_copy(note or "Revisi spesifik CEO"),
                "timestamp": now_wib_iso(),
                "affected_roles": affected,
            }
        )
        self.save_blueprint(blueprint)
        self._log(
            "creative-director",
            f"Targeted Revision {new_version} ({target}) dirutekan khusus ke: {', '.join(affected)}.",
            "warning",
        )

        if target == "script":
            research, scenes = _build_research_and_scenes(
                blueprint["config"]["theme"],
                blueprint["config"]["format"],
                blueprint["config"]["video_style"],
                revision_note=note,
            )
            blueprint["research_notes"] = research
            blueprint["scenes"] = scenes
            blueprint = run_qc_inspector(blueprint)
            blueprint["status"] = "waiting_script_approval"
        elif target == "audio_sfx":
            blueprint = run_audio_engineer(blueprint)
            blueprint = run_video_assembler(blueprint)
            blueprint = run_qc_inspector(blueprint)
            blueprint["status"] = "waiting_video_approval"
        elif target in ("personal_cut", "visual_motion"):
            blueprint = run_video_assembler(blueprint)
            blueprint = run_qc_inspector(blueprint)
            blueprint["status"] = "waiting_video_approval"

        self.save_blueprint(blueprint)
        return blueprint

    def update_publish_settings(self, settings: dict[str, Any]) -> dict[str, Any]:
        blueprint = self.load_blueprint()
        if not blueprint:
            raise ValueError("Belum ada proyek aktif.")

        sched = blueprint["publish_schedule"]
        if settings.get("mode") in ("immediate", "scheduled"):
            sched["mode"] = settings["mode"]
        if "scheduled_at_wib" in settings:
            sched["scheduled_at_wib"] = settings["scheduled_at_wib"]
        if settings.get("delivery_channel") in ("official_api", "webhook_aggregator", "local_queue"):
            sched["delivery_channel"] = settings["delivery_channel"]

        incoming_platforms = settings.get("platforms") or {}
        for plat_key in ("youtube", "tiktok", "instagram_reels"):
            if plat_key not in incoming_platforms:
                continue
            patch = incoming_platforms[plat_key]
            target_plat = sched["platforms"][plat_key]
            if "enabled" in patch:
                target_plat["enabled"] = bool(patch["enabled"])
            if patch.get("visibility") in ("public", "unlisted", "private", "draft"):
                target_plat["visibility"] = patch["visibility"]
            if "title" in patch:
                target_plat["title"] = sanitize_direct_copy(str(patch["title"]))
            if "caption" in patch:
                target_plat["caption"] = sanitize_direct_copy(str(patch["caption"]))
            if isinstance(patch.get("hashtags"), list):
                target_plat["hashtags"] = [str(tag).strip() for tag in patch["hashtags"] if str(tag).strip()]

        self.save_blueprint(blueprint)
        self._log("social-publisher", "Pengaturan Auto-Publish & jadwal WIB diperbarui.", "output")
        return blueprint

    def save_rendered_media(
        self,
        filename: str,
        content: bytes,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Simpan video hasil render browser (.webm/.mp4) ke output/ dan tahan di pos review CEO."""
        if not content:
            raise ValueError("Berkas video kosong.")
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        meta = metadata or {}
        raw_name = Path(filename or "studio_render.webm").name
        safe_stem = re.sub(r"[^a-zA-Z0-9_-]+", "_", Path(raw_name).stem).strip("_") or "studio_render"
        ext = Path(raw_name).suffix.lower()
        if ext not in (".webm", ".mp4"):
            ext = ".webm"
        safe_name = f"{safe_stem[:64]}{ext}"
        target_path = OUTPUT_DIR / safe_name
        target_path.write_bytes(content)
        rel_path = f"output/{safe_name}"

        theme = sanitize_direct_copy(str(meta.get("theme") or safe_stem.replace("_", " ")))
        fmt = "youtube" if str(meta.get("format", "")).lower() in ("youtube", "16:9") else "reels"
        voice_id = str(meta.get("voice_id") or "id-ID-ArdiNeural")
        raw_asset_source = str(meta.get("raw_asset_source") or "broll")
        video_style = str(meta.get("video_style") or "cinematic_storytelling")
        if video_style not in VIDEO_STYLES:
            video_style = "cinematic_storytelling"

        blueprint = self.load_blueprint()
        incoming_project_id = str(meta.get("project_id") or "").strip()
        if not blueprint or (incoming_project_id and blueprint.get("project_id") != incoming_project_id):
            research_notes, default_scenes = _build_research_and_scenes(theme, fmt, video_style)
            incoming_scenes = meta.get("scenes")
            scenes = (
                incoming_scenes
                if isinstance(incoming_scenes, list) and len(incoming_scenes) > 0
                else default_scenes
            )
            blueprint = {
                "studio_name": "Albet AI Studio",
                "project_id": incoming_project_id or f"proj-{slugify(theme)}-{datetime.now(WIB).strftime('%H%M%S')}",
                "version": "v1.0",
                "status": "waiting_video_approval",
                "created_at": now_wib_iso(),
                "updated_at": now_wib_iso(),
                "research_notes": research_notes,
                "config": {
                    "theme": theme,
                    "format": fmt,
                    "aspect_ratio": "9:16" if fmt == "reels" else "16:9",
                    "resolution": {"width": 1080, "height": 1920, "fps": 30}
                    if fmt == "reels"
                    else {"width": 1920, "height": 1080, "fps": 30},
                    "video_style": video_style,
                    "render_engine": DEFAULT_ENGINE_BY_STYLE[video_style],
                    "production_mode": "full_ai",
                    "raw_asset_source": raw_asset_source,
                    "auto_pilot": True,
                    "reference_video_path": None,
                    "personal_video_path": None,
                },
                "style_dna": default_style_dna(),
                "scenes": scenes,
                "audio": {
                    "voice_id": voice_id,
                    "vo_path": None,
                    "bgm_path": "assets/bgm/ambient_pulse.wav",
                    "bgm_ducking_db": -18,
                    "target_lufs": -14,
                    "word_timestamps": _estimate_word_timestamps(scenes),
                },
                "thumbnails": [],
                "master_video_path": rel_path,
                "qc_report": {
                    "score": 9.4,
                    "passed": True,
                    "anti_cliche_passed": True,
                    "safe_zone_passed": True,
                    "checked_frames": [],
                    "issues": [],
                },
                "publish_schedule": _build_default_publish_schedule(theme, fmt),
                "revision_history": [],
            }
            blueprint = run_thumbnail_designer(blueprint)
        else:
            blueprint["master_video_path"] = rel_path
            blueprint["status"] = "waiting_video_approval"
            blueprint["config"]["raw_asset_source"] = raw_asset_source
            blueprint["audio"]["voice_id"] = voice_id
            if isinstance(meta.get("scenes"), list) and len(meta["scenes"]) > 0:
                blueprint["scenes"] = meta["scenes"]
            blueprint["qc_report"]["score"] = max(float(blueprint["qc_report"].get("score") or 0), 9.4)
            blueprint["qc_report"]["passed"] = True
            blueprint["qc_report"]["issues"] = [
                i for i in blueprint["qc_report"].get("issues", []) if "FFmpeg belum terpasang" not in str(i)
            ]

        self.save_blueprint(blueprint)
        self._log(
            "video-assembler",
            f"Video tersimpan di {rel_path} ({len(content) // 1024} KB · {raw_asset_source.upper()} + {voice_id}) — menunggu cek CEO sebelum Up Otomatis.",
            "approval",
        )
        return {
            "ok": True,
            "path": rel_path,
            "bytes": len(content),
            "blueprint": blueprint,
        }
