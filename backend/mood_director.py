"""
Albet AI Studio — Context-Aware Mood Director & Pacing Engine (Python Backend).

Menyelaraskan `scene_mood`, `energy_level`, gerak kamera, transisi FFmpeg `xfade`,
durasi transisi, dan motion graphics berdasarkan emosi & konteks narasi tiap scene
dengan aturan anti-repetisi serta kurva dinamika video (tanpa pemilihan acak).
"""

from __future__ import annotations

import re
from typing import Any

VALID_SCENE_MOODS = ("hook_shock", "insight_data", "story_emotional", "solution_action")
VALID_ENERGY_LEVELS = ("low", "medium", "high")

HOOK_SHOCK_RE = re.compile(
    r"\b(bahaya|awas|peringatan|warning|jebakan|kesalahan\s+fatal|salah\s+besar|gagal|"
    r"hancur|rugi|bocor|krisis|terancam|jangan\s+pernah|stop\s+lakukan|mengejutkan|"
    r"shock|kaget|parah|fatal|mencekam|horor|misteri|teror|kontras|masalah\s+krusial|"
    r"hambatan\s+terbesar|plot\s*twist|ludes|bangkrut)\b",
    re.IGNORECASE,
)

INSIGHT_DATA_RE = re.compile(
    r"\b(data|angka|persen|statistik|riset|studi\s+kasus|perbandingan|dibanding|vs|"
    r"langkah|tahap|pilar|tips|strategi|kerangka|metrik|diagram|grafik|sistem|"
    r"struktur|checklist|alur|pola|fakta|alasan|mengapa|kenapa|bagaimana|analisis|"
    r"rumus|metode)\b",
    re.IGNORECASE,
)

NUMBER_DATA_RE = re.compile(
    r"\b\d+(?:[.,]\d+)?\s*(?:%|persen|x|kali|juta|ribu|miliar|menit|detik|hari|jam|tahun|langkah|tahap|pilar|cara)\b",
    re.IGNORECASE,
)

STORY_EMOTIONAL_RE = re.compile(
    r"\b(bayangkan|kisah|cerita|analogi|refleksi|renungkan|pernahkah|ingatkah|"
    r"suatu\s+hari|malam\s+itu|perjalanan|pengalaman|perasaan|hati|tenang|damai|"
    r"sunyi|rindu|haru|pesan\s+moral|makna\s+hidup|hidup\s+ini|sendiri|lelah|"
    r"burnout|overthinking|kesimpulan\s+mendalam)\b",
    re.IGNORECASE,
)

SOLUTION_ACTION_RE = re.compile(
    r"\b(solusi|trik\s+jitu|kunci\s+utama|kunci\s+sukses|berhasil|pencapaian|"
    r"terbukti|hasil\s+nyata|mulai\s+sekarang|mulai\s+hari\s+ini|terapkan|praktikkan|"
    r"coba\s+sekarang|simpan|bagikan|subscribe|komentar|ikuti|follow|klik|cta|"
    r"rencana\s+aksi|langkah\s+pertama|berubah|hemat|cuan|menang|sukses|tuntas)\b",
    re.IGNORECASE,
)

MOOD_TRANSITION_POOLS: dict[str, tuple[tuple[str, str, float], ...]] = {
    # (logical_name, ffmpeg_xfade_name, duration_sec)
    "hook_shock": (
        ("zoom_punch", "zoomin", 0.20),
        ("micro_glitch", "pixelize", 0.20),
    ),
    "insight_data": (
        ("whip_pan", "wipeleft", 0.35),
        ("diagonal_wipe", "diagtl", 0.35),
        ("whip_pan_right", "wiperight", 0.35),
    ),
    "story_emotional": (
        ("light_flash", "fadewhite", 0.60),
        ("crossfade", "fade", 0.60),
    ),
    "solution_action": (
        ("diagonal_wipe", "diagbr", 0.32),
        ("slide_up", "slideup", 0.32),
    ),
}

MOOD_CAMERA_POOLS: dict[str, tuple[str, ...]] = {
    "hook_shock": ("fast_zoom_shake", "ken_burns_in"),
    "insight_data": ("pan_right", "pan_left", "ken_burns_in"),
    "story_emotional": ("slow_ken_burns", "ken_burns_out"),
    "solution_action": ("ken_burns_in", "pan_right", "ken_burns_out"),
}

MOOD_GRAPHICS_MAP: dict[str, dict[str, Any]] = {
    "hook_shock": {
        "callout_style": "warning_badge",
        "accent_icon": "warning_exclamation",
        "accent_primary": "#FACC15",
        "accent_secondary": "#EF4444",
        "avoid_sudden_popup": False,
        "camera_shake": True,
    },
    "insight_data": {
        "callout_style": "keyword_callout_card",
        "accent_icon": "insight_spark",
        "accent_primary": "#00E5FF",
        "accent_secondary": "#3B82F6",
        "animated_underline": True,
        "avoid_sudden_popup": False,
        "camera_shake": False,
    },
    "story_emotional": {
        "callout_style": "ambient_motion_layer",
        "accent_icon": "none",
        "accent_primary": "#C4B5FD",
        "accent_secondary": "#FDE68A",
        "ambient_particles": True,
        "ambient_dark_vignette": True,
        "avoid_sudden_popup": True,
        "camera_shake": False,
    },
    "solution_action": {
        "callout_style": "highlighter_badge",
        "accent_icon": "check_arrow_up",
        "accent_primary": "#14B8A6",
        "accent_secondary": "#38BDF8",
        "highlighter_mark": True,
        "avoid_sudden_popup": False,
        "camera_shake": False,
    },
}


def classify_scene_mood(
    scene: dict[str, Any],
    scene_index: int,
    total_scenes: int,
) -> tuple[str, str]:
    """Mengklasifikasikan (scene_mood, energy_level) berdasarkan narasi, phase, dan posisi scene."""
    is_first = scene_index == 0
    is_last = total_scenes > 1 and scene_index == total_scenes - 1

    explicit_mood = str(scene.get("scene_mood") or "").strip().lower()
    explicit_energy = str(scene.get("energy_level") or "").strip().lower()
    if explicit_mood in VALID_SCENE_MOODS:
        if explicit_energy in VALID_ENERGY_LEVELS:
            return explicit_mood, ("high" if is_first and not explicit_energy else explicit_energy)
        default_e = (
            "high"
            if is_first or explicit_mood in ("hook_shock", "solution_action")
            else ("low" if explicit_mood == "story_emotional" else "medium")
        )
        return explicit_mood, default_e

    phase = str(scene.get("phase") or "").strip().lower()
    narration = str(scene.get("narration") or "")
    on_screen = str(scene.get("on_screen_text") or "")
    combined = f"{phase} {on_screen} {narration}"

    scores = {
        "hook_shock": 0.0,
        "insight_data": 0.0,
        "story_emotional": 0.0,
        "solution_action": 0.0,
    }

    if is_first or phase == "hook":
        scores["hook_shock"] += 4.5
    if phase == "data_proof":
        scores["insight_data"] += 3.2
    if phase in ("payoff", "cta") or is_last:
        scores["solution_action"] += 3.2

    if HOOK_SHOCK_RE.search(combined):
        scores["hook_shock"] += 3.6
    if INSIGHT_DATA_RE.search(combined):
        scores["insight_data"] += 3.4
    if NUMBER_DATA_RE.search(combined):
        scores["insight_data"] += 2.4
    if STORY_EMOTIONAL_RE.search(combined):
        scores["story_emotional"] += 3.6
    if SOLUTION_ACTION_RE.search(combined):
        scores["solution_action"] += 3.5

    best_mood = "hook_shock" if is_first else ("solution_action" if is_last else "insight_data")
    best_score = scores[best_mood]
    for cand in VALID_SCENE_MOODS:
        if scores[cand] > best_score:
            best_score = scores[cand]
            best_mood = cand

    if is_first:
        energy = "high"
    elif best_mood == "hook_shock":
        energy = "high"
    elif best_mood == "insight_data":
        energy = "medium"
    elif best_mood == "story_emotional":
        energy = "low"
    else:
        energy = "high" if is_last or SOLUTION_ACTION_RE.search(combined) else "medium"

    return best_mood, energy


def direct_scenes_mood_and_motion(scenes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """
    Memperkaya daftar scene dengan metadata Context-Aware Mood Director & Pacing Engine:
    - `scene_mood` & `energy_level`
    - `transition_type`, `ffmpeg_xfade_transition`, `transition_duration_sec`
    - `camera_motion` & `motion_graphics`
    Menerapkan aturan anti-repetisi jika 2 scene berurutan bermood/transisi sama
    serta kurva dinamika (Scene 1 energi tinggi, penutup tuntas elegan).
    """
    total = len(scenes)
    prev_transition: str | None = None
    prev_camera: str | None = None

    for idx, sc in enumerate(scenes):
        is_last = total > 1 and idx == total - 1
        mood, energy = classify_scene_mood(sc, idx, total)
        trans_pool = MOOD_TRANSITION_POOLS[mood]
        cam_pool = MOOD_CAMERA_POOLS[mood]

        if is_last:
            t_name, xf_name, t_dur = (
                ("light_flash", "fadewhite", 0.60)
                if prev_transition == "crossfade"
                else ("crossfade", "fade", 0.60)
            )
            cam_motion = "slow_ken_burns" if mood == "story_emotional" else "ken_burns_out"
        else:
            t_name, xf_name, t_dur = trans_pool[idx % len(trans_pool)]
            if prev_transition == t_name:
                for alt_name, alt_xf, alt_dur in trans_pool:
                    if alt_name != prev_transition:
                        t_name, xf_name, t_dur = alt_name, alt_xf, alt_dur
                        break
            cam_motion = "fast_zoom_shake" if (idx == 0 and mood == "hook_shock") else cam_pool[idx % len(cam_pool)]
            if prev_camera == cam_motion:
                for alt_cam in cam_pool:
                    if alt_cam != prev_camera:
                        cam_motion = alt_cam
                        break

        sc["scene_mood"] = mood
        sc["energy_level"] = energy
        sc["transition_type"] = t_name
        sc["ffmpeg_xfade_transition"] = xf_name
        sc["transition_duration_sec"] = t_dur
        sc["camera_motion"] = cam_motion
        sc["motion_preset"] = cam_motion
        sc["motion_graphics"] = dict(MOOD_GRAPHICS_MAP[mood])

        if not sc.get("sfx_cue"):
            sc["sfx_cue"] = (
                "impact_whoosh"
                if mood == "hook_shock"
                else ("pop_click" if mood == "insight_data" else ("none" if mood == "story_emotional" else "chime_up"))
            )

        prev_transition = t_name
        prev_camera = cam_motion

    return scenes
