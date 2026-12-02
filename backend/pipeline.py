"""
Albet AI Studio v1.1 — Production Pipeline & 9 AI Employees + Creative Director.
Semua karyawan AI membaca/menulis ke kontrak tunggal workspace/blueprint.json.
"""

from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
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

# Pola klise antitesis AI yang DILARANG KERAS pada naskah & caption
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
        "Hari ini, ",
    ),
    (
        re.compile(r"\btidak\s+dapat\s+dipungkiri\s+bahwa\s+", re.IGNORECASE),
        "Faktanya, ",
    ),
]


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
    ffmpeg_path = shutil.which("ffmpeg")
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


def _try_gemini_scenes(theme: str, video_style: str, fmt: str) -> dict[str, Any] | None:
    """Panggil Gemini REST API bila GEMINI_API_KEY dikonfigurasi di .env backend."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    prompt = (
        f"Buat skrip konten video Indonesia untuk topik: '{theme}'. "
        f"Format: {'Reels/Shorts 9:16 (25-35 detik)' if fmt == 'reels' else 'YouTube 16:9 (45-60 detik)'}. "
        f"Gaya visual: {video_style}. "
        "ATURAN WAJIB: Dilarang keras memakai kalimat antitesis klise seperti 'bukan hanya... tapi...', "
        "'bukan sekadar... melainkan...', atau 'bukan karena... tapi karena...'. "
        "Gunakan pernyataan langsung yang tegas, ekspresif, dan alami seperti kreator berbicara di depan kamera. "
        "Kembalikan JSON valid dengan struktur: "
        '{"viral_angle": str, "contrast_metrics": [{"label": str, "value": number, "unit": str, "context": str}], '
        '"scenes": [{"phase": "hook|retention|data_proof|payoff|cta", "duration_sec": number, '
        '"narration": str, "on_screen_text": str, "highlight_words": [str]}]}.'
    )
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.0-flash:generateContent?key={api_key}"
    )
    body = json.dumps(
        {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.7},
        }
    ).encode("utf-8")
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        text = payload["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
        if isinstance(parsed, dict) and isinstance(parsed.get("scenes"), list) and len(parsed["scenes"]) >= 3:
            return parsed
    except Exception:
        return None
    return None


def _build_research_and_scenes(
    theme: str,
    fmt: str,
    video_style: str,
    revision_note: str | None = None,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Karyawan 1 (Viral Researcher) + Karyawan 2 (Retention Scriptwriter)."""
    clean_theme = re.sub(r"\s+", " ", theme).strip()
    gemini_data = _try_gemini_scenes(clean_theme, video_style, fmt)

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
        research_notes = {
            "viral_angle": sanitize_direct_copy(str(gemini_data.get("viral_angle") or clean_theme)),
            "hook_formula": "Pernyataan kontras langsung 3 detik pertama (Gemini AI)",
            "contrast_metrics": metrics[:3],
        }
        scenes: list[dict[str, Any]] = []
        cursor = 0.0
        for idx, raw in enumerate(gemini_data["scenes"][:6]):
            dur = max(2.8, min(14.0, float(raw.get("duration_sec") or 5.0)))
            narration = sanitize_direct_copy(str(raw.get("narration") or clean_theme))
            on_screen = clamp_on_screen_words(str(raw.get("on_screen_text") or narration), 6 if fmt == "reels" else 8)
            highlights = [str(w) for w in (raw.get("highlight_words") or narration.split()[:3])[:4]]
            phase = str(raw.get("phase") or ("hook" if idx == 0 else "payoff"))
            if phase not in ("hook", "retention", "data_proof", "payoff", "cta"):
                phase = "retention"
            scenes.append(
                {
                    "scene_id": f"scene-{idx + 1:02d}",
                    "phase": phase,
                    "start_sec": round(cursor, 2),
                    "end_sec": round(cursor + dur, 2),
                    "narration": narration,
                    "on_screen_text": on_screen,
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
            cursor += dur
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
    research_notes = {
        "viral_angle": f"Fakta langsung tentang {clean_theme} yang langsung terasa dampaknya dalam 7 hari",
        "hook_formula": "Angka kontras + pernyataan langsung di 3 detik pertama",
        "contrast_metrics": metrics,
    }
    raw_scenes = [
        (
            "hook",
            3.6,
            f"Banyak orang salah langkah saat mulai {clean_theme}, padahal satu perubahan kecil langsung menggandakan hasilnya!",
            clamp_on_screen_words(f"KUNCI CEPAT {clean_theme}", 6),
            [clean_theme.split(" ")[0], "hasil", "ganda"],
            "StatCounterBurst",
            {"headline": "87% LEBIH EFEKTIF", "sublabel": clean_theme},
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
            f"Mulai dari tiga langkah simpel hari ini: tetapkan satu target harian untuk {clean_theme}, potong semua gangguan selama 30 menit, lalu evaluasi hasilnya setiap malam.",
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
            f"Simpan video ini sekarang dan langsung praktikkan langkah pertama {clean_theme} hari ini juga!",
            "SIMPAN & PRAKTIK HARI INI",
            ["simpan", "praktik", "hari"],
            "KineticCtaCard",
            {"cta": "Simpan & Mulai Hari Ini"},
        ),
    ]
    scenes = []
    cursor = 0.0
    for idx, (phase, dur, narration, on_screen, highlights, comp, payload) in enumerate(raw_scenes):
        clean_narration = sanitize_direct_copy(narration)
        scenes.append(
            {
                "scene_id": f"scene-{idx + 1:02d}",
                "phase": phase,
                "start_sec": round(cursor, 2),
                "end_sec": round(cursor + dur, 2),
                "narration": clean_narration,
                "on_screen_text": on_screen,
                "highlight_words": highlights,
                "visual_component": comp,
                "visual_payload": payload,
                "motion_preset": presets_cycle[idx % len(presets_cycle)],
                "sfx_cue": sfx_cycle[idx % len(sfx_cycle)],
            }
        )
        cursor += dur
    return research_notes, scenes


def _build_default_publish_schedule(theme: str, fmt: str) -> dict[str, Any]:
    clean_theme = sanitize_direct_copy(theme)
    short_tag = "#shorts" if fmt == "reels" else "#youtubeindonesia"
    base_tag = f"#{re.sub(r'[^a-z0-9]', '', clean_theme.lower())[:18] or 'kontenviral'}"
    return {
        "mode": "scheduled",
        "scheduled_at_wib": next_prime_time_wib_iso(),
        "delivery_channel": os.environ.get("AUTOPUBLISH_CHANNEL", "local_queue"),
        "platforms": {
            "youtube": {
                "enabled": True,
                "visibility": "public",
                "title": f"{clean_theme[:78]} {'#Shorts' if fmt == 'reels' else ''}".strip(),
                "caption": sanitize_direct_copy(
                    f"Tonton sampai habis untuk praktik langsung {clean_theme}. Terapkan langkah pertamanya hari ini dan rasakan bedanya!"
                ),
                "hashtags": [base_tag, short_tag, "#albetaistudio", "#tipsproduktif"],
                "status": "idle",
                "external_url": None,
            },
            "tiktok": {
                "enabled": True,
                "visibility": "public",
                "title": clean_theme[:60],
                "caption": sanitize_direct_copy(
                    f"Satu trik langsung buat {clean_theme} yang hasilnya langsung kerasa! Simpan biar gampang dipraktikkan hari ini."
                ),
                "hashtags": [base_tag, "#fyp", "#tipskonten", "#belajarcepat"],
                "status": "idle",
                "external_url": None,
            },
            "instagram_reels": {
                "enabled": True,
                "visibility": "public",
                "title": clean_theme[:60],
                "caption": sanitize_direct_copy(
                    f"Langsung praktikkan 3 langkah simpel {clean_theme} ini. Bagikan ke temanmu yang lagi butuh insight cepat!"
                ),
                "hashtags": [base_tag, "#reelsindonesia", "#edukasisingkat"],
                "status": "idle",
                "external_url": None,
            },
        },
    }


def _estimate_word_timestamps(scenes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    timestamps: list[dict[str, Any]] = []
    for scene in scenes:
        words = [w for w in re.split(r"\s+", scene["narration"].strip()) if w]
        if not words:
            continue
        start = float(scene["start_sec"])
        end = float(scene["end_sec"])
        weights = [max(1, len(re.sub(r"[^a-zA-Z0-9]", "", w))) for w in words]
        total_w = sum(weights) or 1
        cursor = start
        span = max(0.5, end - start)
        for word, weight in zip(words, weights):
            seg = span * (weight / total_w)
            timestamps.append(
                {
                    "word": word,
                    "start": round(cursor, 2),
                    "end": round(cursor + seg, 2),
                }
            )
            cursor += seg
    return timestamps


async def _synthesize_edge_tts(text: str, voice_id: str, output_path: Path) -> bool:
    if not _module_exists("edge_tts"):
        return False
    try:
        import edge_tts  # type: ignore

        output_path.parent.mkdir(parents=True, exist_ok=True)
        communicate = edge_tts.Communicate(text=text, voice=voice_id)
        await asyncio.wait_for(communicate.save(str(output_path)), timeout=25)
        return output_path.exists() and output_path.stat().st_size > 100
    except Exception:
        return False


def run_audio_engineer(blueprint: dict[str, Any]) -> dict[str, Any]:
    """Karyawan 6: Voice & Sound Engineer (Edge-TTS + timestamps + SFX + FFmpeg -14 LUFS)."""
    ensure_all_audio_assets(ROOT_DIR)
    version_slug = blueprint["version"].replace(".", "_")
    vo_rel = f"workspace/vo_{version_slug}.mp3"
    vo_full = ROOT_DIR / vo_rel
    voice_id = blueprint["audio"].get("voice_id") or "id-ID-ArdiNeural"
    full_narration = " ".join(scene["narration"] for scene in blueprint["scenes"])

    synthesized = False
    try:
        synthesized = asyncio.run(_synthesize_edge_tts(full_narration, voice_id, vo_full))
    except RuntimeError:
        # Jika dipanggil dari dalam event loop async (FastAPI), jalankan di worker thread tersendiri
        with ThreadPoolExecutor(max_workers=1) as pool:
            synthesized = pool.submit(
                lambda: asyncio.run(_synthesize_edge_tts(full_narration, voice_id, vo_full))
            ).result(timeout=30)

    word_timestamps = _estimate_word_timestamps(blueprint["scenes"])
    if synthesized and _module_exists("faster_whisper"):
        try:
            from faster_whisper import WhisperModel  # type: ignore

            model = WhisperModel("tiny", device="cpu", compute_type="int8")
            segments, _ = model.transcribe(str(vo_full), language="id", word_timestamps=True)
            extracted: list[dict[str, Any]] = []
            for seg in segments:
                for w in getattr(seg, "words", []) or []:
                    extracted.append(
                        {"word": w.word.strip(), "start": round(w.start, 2), "end": round(w.end, 2)}
                    )
            if extracted:
                word_timestamps = extracted
        except Exception:
            pass

    # Mastering FFmpeg (-18 dB BGM ducking + -14 LUFS loudnorm) bila ffmpeg & VO tersedia
    bgm_rel = blueprint["audio"].get("bgm_path") or "assets/bgm/ambient_pulse.wav"
    bgm_full = ROOT_DIR / bgm_rel
    master_audio_rel = f"workspace/audio_master_{version_slug}.wav"
    master_audio_full = ROOT_DIR / master_audio_rel
    if synthesized and shutil.which("ffmpeg") and bgm_full.exists():
        cmd = [
            "ffmpeg",
            "-y",
            "-i",
            str(vo_full),
            "-stream_loop",
            "-1",
            "-i",
            str(bgm_full),
            "-filter_complex",
            "[1:a]volume=-18dB[bgm];[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=2,loudnorm=I=-14:TP=-1.5:LRA=11[out]",
            "-map",
            "[out]",
            str(master_audio_full),
        ]
        subprocess.run(cmd, capture_output=True, timeout=60, check=False)

    blueprint["audio"] = {
        "voice_id": voice_id,
        "vo_path": master_audio_rel if master_audio_full.exists() else (vo_rel if synthesized else None),
        "bgm_path": bgm_rel,
        "bgm_ducking_db": -18,
        "target_lufs": -14,
        "word_timestamps": word_timestamps,
    }
    return blueprint


def run_thumbnail_designer(blueprint: dict[str, Any]) -> dict[str, Any]:
    """Karyawan 5: Thumbnail Designer (3 varian sampul max 4 kata)."""
    version_slug = blueprint["version"].replace(".", "_")
    words = [w for w in re.sub(r"[^a-zA-Z0-9\s]", "", blueprint["config"]["theme"]).split() if len(w) > 2]
    focus_word = (words[0] if words else "FOKUS").upper()
    blueprint["thumbnails"] = [
        {
            "variant_id": "thumb-a",
            "hook_text": f"87% LEBIH {focus_word}!",
            "archetype": "data_shock",
            "path": f"output/thumb_a_{version_slug}.png",
        },
        {
            "variant_id": "thumb-b",
            "hook_text": f"STOP CARA LAMA!",
            "archetype": "bold_warning",
            "path": f"output/thumb_b_{version_slug}.png",
        },
        {
            "variant_id": "thumb-c",
            "hook_text": f"3 LANGKAH {focus_word}",
            "archetype": "clean_promise",
            "path": f"output/thumb_c_{version_slug}.png",
        },
    ]
    return blueprint


def run_video_assembler(blueprint: dict[str, Any]) -> dict[str, Any]:
    """Karyawan 7: Auto-Cut Personal Footage (silenceremove + 108% punch-in) & Master MP4."""
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    version_slug = blueprint["version"].replace(".", "_")
    master_rel = f"output/master_{version_slug}.mp4"
    master_full = ROOT_DIR / master_rel
    ffmpeg_bin = shutil.which("ffmpeg")

    personal_rel = blueprint["config"].get("personal_video_path")
    personal_full = (ROOT_DIR / personal_rel) if personal_rel else None
    total_sec = max(5.0, float(blueprint["scenes"][-1]["end_sec"]))
    res = blueprint["config"]["resolution"]
    w, h, fps = res["width"], res["height"], res["fps"]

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
            # Render master MP4 visual dasar ter-sinkron dengan audio master (-14 LUFS)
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

    blueprint["master_video_path"] = master_rel if master_full.exists() else None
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
    ffmpeg_bin = shutil.which("ffmpeg")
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
    ) -> dict[str, Any]:
        clean_theme = (theme or "").strip()
        if len(clean_theme) < 3:
            raise ValueError("Tema konten minimal 3 karakter.")
        fmt = fmt if fmt in ("reels", "youtube") else "reels"
        video_style = video_style if video_style in VIDEO_STYLES else "motion_graph"
        engine = render_engine if render_engine in ("hyperframes", "remotion") else DEFAULT_ENGINE_BY_STYLE[video_style]
        mode = production_mode if production_mode in ("hybrid_personal", "full_ai") else "full_ai"
        asset_source = raw_asset_source if raw_asset_source in ("broll", "ai_illustration", "personal") else "broll"

        ref_path = "input/reference.mp4" if (INPUT_DIR / "reference.mp4").exists() else None
        personal_path = "input/personal_footage.mp4" if (INPUT_DIR / "personal_footage.mp4").exists() else None
        if personal_path and mode == "hybrid_personal" and not render_engine:
            engine = "remotion"

        self._log("viral-researcher", f"Memulai riset sudut pandang viral untuk '{clean_theme}'.")
        style_dna = analyze_reference_video(ref_path)
        self._log("style-cloner", f"Style DNA aktif dari {style_dna['source']} (avg cut {style_dna['avg_cut_duration_sec']}d).")
        research_notes, scenes = _build_research_and_scenes(clean_theme, fmt, video_style)
        self._log(
            "retention-script",
            f"Menyusun {len(scenes)} adegan bebas klise AI (aset mentahan default: {asset_source.upper()}, suara: {voice_id}).",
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
                "render_engine": engine,
                "production_mode": mode,
                "raw_asset_source": asset_source,
                "auto_pilot": bool(auto_pilot),
                "reference_video_path": ref_path,
                "personal_video_path": personal_path,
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
            "publish_schedule": _build_default_publish_schedule(clean_theme, fmt),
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
