"""
Albet AI Studio v1.2 — Unlimited Content Machine & 24/7 Background Daemon.
Mengelola:
1. Antrean topik tanpa batas (`workspace/topic_queue.json`) + deduplikasi permanen (`workspace/published_topics.json`).
2. Auto-Refill topik tak terbatas lewat Gemini API (atau matriks sudut penasaran deterministik saat offline).
3. Rotasi gaya visual otomatis + QC Gate >= 8.0 + batas aman kuota harian YouTube API (default 3 video/hari, maks 6).
4. Background daemon 24/7 yang otomatis memproduksi video & mengeksekusi jadwal tayang WIB (`scheduler.process_due_jobs`).

Dapat dijalankan di dalam `backend/server.py` ATAU standalone via CLI / Windows Task Scheduler:
  python -m backend.autopilot_daemon --once
  python -m backend.autopilot_daemon --daemon
"""

from __future__ import annotations

import argparse
import json
import os
import re
import signal
import threading
import time
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from backend.pipeline import (
    ROOT_DIR,
    VIDEO_STYLES,
    WIB,
    WORKSPACE_DIR,
    StudioPipeline,
    now_wib_iso,
    sanitize_direct_copy,
)
from backend.scheduler import SocialPublishScheduler

AUTOPILOT_CONFIG_PATH = WORKSPACE_DIR / "autopilot_config.json"
TOPIC_QUEUE_PATH = WORKSPACE_DIR / "topic_queue.json"
PUBLISHED_TOPICS_PATH = WORKSPACE_DIR / "published_topics.json"
AUTOPILOT_HISTORY_PATH = WORKSPACE_DIR / "autopilot_history.json"
AUTOPILOT_PID_PATH = WORKSPACE_DIR / "autopilot_24h.pid"

PRIME_SLOTS_WIB: tuple[tuple[int, int], ...] = ((12, 0), (18, 30), (20, 0))

DEFAULT_AUTOPILOT_CONFIG: dict[str, Any] = {
    "enabled": False,
    "niche_pillars": [
        "Strategi Produktivitas & Fokus Belajar Tanpa Burnout",
        "Cara Mengatur Keuangan & Gaji Bulanan Anti Bocor Halus",
        "Psikologi Kebiasaan Harian & Cara Kerja Otak Modern",
        "Tips Konten YouTube & Automasi AI Praktis",
    ],
    "format": "youtube",  # "youtube" (16:9) | "reels" (9:16 Shorts)
    "voice_id": "id-ID-ArdiNeural",
    "max_videos_per_day": 3,  # Aman untuk kuota YouTube Data API v3 (1.600 unit/upload, maks ~6/hari)
    "interval_minutes": 240,  # Produksi 1 video tiap 4 jam sampai mencapai kuota harian
    "publish_poll_seconds": 60,  # Cek jadwal upload WIB tiap 60 detik
    "min_qc_score": 8.0,
    "youtube_visibility": "public",  # "public" | "private" | "unlisted"
    "publish_mode": "scheduled",  # "scheduled" (slot prime-time WIB) | "immediate"
    "rotate_styles": False,
    "default_video_style": "cinematic_storytelling",  # Kunci ke estetika Manhwa/Anime 2D seragam dengan Maskot ALBET STUDIO
    "language_style": "tongkrongan_cerdas",  # Sama persis dengan default gaya bahasa Studio Lab
    "color_grade": "kodak_warm",  # Color grading sinematik identik dengan DEFAULT_CINEMATIC_CONFIG di Lab
    "subtitle_style": "auto",  # auto -> clean_longform (16:9) / dynamic_shorts (9:16)
    "subtitle_accent_hex": "#FFD600",  # Warna highlight kata aktif identik dengan Lab
    "enable_mascot": True,
    "mascot_channel_name": "ALBET STUDIO",
    "enable_voice_eq": True,
    "enable_sfx": True,
    "enable_crossfade": True,
    "show_progress_bar": False,  # Default OFF sesuai preferensi terbaru
}

CURIOSITY_TOPIC_TEMPLATES: tuple[str, ...] = (
    "Kenapa 90% Orang Gagal di {pillar} dan Trik Nyatanya",
    "5 Kesalahan Fatal {pillar} yang Diam-Diam Bikin Rugi",
    "Cuma 15 Menit Sehari: Efek Nyata {pillar} dalam 30 Hari",
    "Perbandingan Cara Lama vs Metode Baru {pillar} yang 2x Lebih Cepat",
    "Rahasia {pillar} yang Jarang Dibahas tapi Hasilnya Terasa",
    "Eksperimen 14 Hari {pillar}: Apa yang Benar-Benar Berubah?",
    "3 Kebiasaan Kecil di {pillar} yang Mengubah Hidup Lebih Tenang",
    "Stop Lakukan Ini Saat Menjalankan {pillar} Kalau Mau Hasil Cepat",
    "7 Tanda Strategi {pillar} Kamu Harus Diubah Hari Ini",
    "Bedah Data Nyata {pillar}: Mana yang Mitos dan Mana yang Terbukti",
    "Langkah Praktis {pillar} untuk Pemula Tanpa Ribet",
    "Kenapa Cara Populer {pillar} Justru Sering Gagal di Lapangan?",
)


def _read_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


def _normalize_topic_key(topic: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s]", " ", (topic or "").lower())).strip()


def _generate_topics_with_gemini(pillars: list[str], existing_keys: set[str], count: int = 8) -> list[str]:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key or os.environ.get("ALBET_OFFLINE_RENDER", "").strip() == "1":
        return []
    prompt = (
        f"Hasilkan TEPAT {count} judul topik video YouTube Bahasa Indonesia yang memicu rasa penasaran tinggi "
        f"(High-CTR, spesifik, mengandung angka/kontras nyata, bebas klise AI seperti 'bukan hanya X tapi Y' atau 'di era digital'). "
        f"Pilar niche: {', '.join(pillars[:6])}. "
        'Kembalikan HANYA JSON array string murni tanpa markdown, contoh: ["Judul 1", "Judul 2"].'
    )
    for model_id in ("gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-flash-latest"):
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent?key={api_key}"
        req = urllib.request.Request(
            url,
            data=json.dumps(
                {
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"temperature": 0.9, "responseMimeType": "application/json"},
                }
            ).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=22) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
                text = payload["candidates"][0]["content"]["parts"][0]["text"]
                parsed = json.loads(text)
                if not isinstance(parsed, list):
                    continue
                fresh: list[str] = []
                for item in parsed:
                    cleaned = sanitize_direct_copy(str(item).strip())
                    key = _normalize_topic_key(cleaned)
                    if len(cleaned) >= 8 and key not in existing_keys:
                        existing_keys.add(key)
                        fresh.append(cleaned)
                if fresh:
                    return fresh
        except Exception:
            continue
    return []


def next_available_prime_slot_wib(existing_queue: list[dict[str, Any]]) -> str:
    """Memilih slot prime-time WIB (12:00 / 18:30 / 20:00) berikutnya yang belum dipakai di antrean."""
    now = datetime.now(WIB)
    taken = {str(job.get("scheduled_at_wib", ""))[:16] for job in existing_queue if job.get("status") in ("scheduled", "processing")}
    for day_offset in range(0, 14):
        day = now + timedelta(days=day_offset)
        for hour, minute in PRIME_SLOTS_WIB:
            cand = day.replace(hour=hour, minute=minute, second=0, microsecond=0)
            if cand <= now + timedelta(minutes=10):
                continue
            iso_str = cand.isoformat(timespec="seconds")
            if iso_str[:16] not in taken:
                return iso_str
    return (now + timedelta(hours=2)).isoformat(timespec="seconds")


class UnlimitedAutopilotEngine:
    """Mesin konten tanpa batas 24/7 + penggerak jadwal upload otomatis YouTube."""

    def __init__(self, pipeline: StudioPipeline, scheduler: SocialPublishScheduler) -> None:
        self.pipeline = pipeline
        self.scheduler = scheduler
        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._is_producing = False
        self._last_cycle_at: float = 0.0
        self._last_error: str | None = None
        WORKSPACE_DIR.mkdir(parents=True, exist_ok=True)

    def load_config(self) -> dict[str, Any]:
        saved = _read_json(AUTOPILOT_CONFIG_PATH, {})
        cfg = dict(DEFAULT_AUTOPILOT_CONFIG)
        if isinstance(saved, dict):
            cfg.update(saved)
        cfg["max_videos_per_day"] = max(1, min(6, int(cfg.get("max_videos_per_day", 3))))
        cfg["interval_minutes"] = max(15, min(1440, int(cfg.get("interval_minutes", 240))))
        cfg["min_qc_score"] = max(5.0, min(10.0, float(cfg.get("min_qc_score", 8.0))))
        return cfg

    def save_config(self, updates: dict[str, Any]) -> dict[str, Any]:
        cfg = self.load_config()
        for key in DEFAULT_AUTOPILOT_CONFIG:
            if key in updates and updates[key] is not None:
                cfg[key] = updates[key]
        if isinstance(cfg.get("niche_pillars"), str):
            cfg["niche_pillars"] = [line.strip() for line in cfg["niche_pillars"].splitlines() if line.strip()]
        cfg["max_videos_per_day"] = max(1, min(6, int(cfg.get("max_videos_per_day", 3))))
        _write_json(AUTOPILOT_CONFIG_PATH, cfg)
        if cfg.get("enabled"):
            self.start_background_daemon()
        return cfg

    def load_topic_queue(self) -> list[str]:
        raw = _read_json(TOPIC_QUEUE_PATH, [])
        return [str(t).strip() for t in raw if str(t).strip()] if isinstance(raw, list) else []

    def save_topic_queue(self, topics: list[str]) -> list[str]:
        deduped: list[str] = []
        seen: set[str] = set()
        for t in topics:
            clean = sanitize_direct_copy(str(t).strip())
            key = _normalize_topic_key(clean)
            if len(clean) >= 5 and key not in seen:
                seen.add(key)
                deduped.append(clean)
        _write_json(TOPIC_QUEUE_PATH, deduped)
        return deduped

    def add_topics(self, topics: list[str]) -> list[str]:
        published_keys = {_normalize_topic_key(t) for t in self.load_published_topics()}
        current = self.load_topic_queue()
        combined = list(current)
        for t in topics:
            clean = sanitize_direct_copy(str(t).strip())
            if clean and _normalize_topic_key(clean) not in published_keys:
                combined.append(clean)
        return self.save_topic_queue(combined)

    def load_published_topics(self) -> list[str]:
        raw = _read_json(PUBLISHED_TOPICS_PATH, [])
        return [str(t).strip() for t in raw if str(t).strip()] if isinstance(raw, list) else []

    def _record_published_topic(self, topic: str) -> None:
        existing = self.load_published_topics()
        key = _normalize_topic_key(topic)
        if not any(_normalize_topic_key(t) == key for t in existing):
            existing.insert(0, topic)
            _write_json(PUBLISHED_TOPICS_PATH, existing[:2000])

    def load_history(self) -> list[dict[str, Any]]:
        raw = _read_json(AUTOPILOT_HISTORY_PATH, [])
        return raw if isinstance(raw, list) else []

    def _append_history(self, entry: dict[str, Any]) -> None:
        hist = self.load_history()
        hist.insert(0, entry)
        _write_json(AUTOPILOT_HISTORY_PATH, hist[:200])

    def count_produced_today(self) -> int:
        today_prefix = datetime.now(WIB).strftime("%Y-%m-%d")
        return sum(
            1
            for item in self.load_history()
            if str(item.get("created_at_wib", "")).startswith(today_prefix)
            and item.get("status") in ("queued_youtube", "published", "completed_review")
        )

    def refill_topic_queue(self, min_buffer: int = 10) -> list[str]:
        """Mengisi ulang antrean topik tanpa batas secara otomatis (Gemini -> Matriks Sudut Penasaran)."""
        queue = self.load_topic_queue()
        if len(queue) >= min_buffer:
            return queue
        cfg = self.load_config()
        pillars = [str(p).strip() for p in cfg.get("niche_pillars") or [] if str(p).strip()]
        if not pillars:
            pillars = list(DEFAULT_AUTOPILOT_CONFIG["niche_pillars"])

        existing_keys = {_normalize_topic_key(t) for t in queue} | {
            _normalize_topic_key(t) for t in self.load_published_topics()
        }
        needed = max(6, min_buffer - len(queue))

        # 1) Coba Gemini API untuk ide topik segar & variatif
        gemini_topics = _generate_topics_with_gemini(pillars, existing_keys, count=needed)
        queue.extend(gemini_topics)

        # 2) Lengkapi dengan matriks sudut penasaran deterministik (selalu unik, 0 duplikat)
        cycle_idx = len(self.load_published_topics()) + len(queue)
        attempt = 0
        while len(queue) < min_buffer and attempt < 120:
            pillar = pillars[(cycle_idx + attempt) % len(pillars)]
            template = CURIOSITY_TOPIC_TEMPLATES[(cycle_idx // max(1, len(pillars)) + attempt) % len(CURIOSITY_TOPIC_TEMPLATES)]
            candidate = template.format(pillar=pillar)
            if _normalize_topic_key(candidate) in existing_keys:
                edition = (cycle_idx + attempt) // len(CURIOSITY_TOPIC_TEMPLATES) + 2
                candidate = f"{candidate} (Edisi #{edition})"
            key = _normalize_topic_key(candidate)
            if key not in existing_keys:
                existing_keys.add(key)
                queue.append(candidate)
            attempt += 1

        return self.save_topic_queue(queue)

    def pop_next_topic(self) -> str:
        queue = self.refill_topic_queue(min_buffer=8)
        if not queue:
            return f"Strategi Produktivitas Harian ({datetime.now(WIB).strftime('%d %b')})"
        topic = queue[0]
        self.save_topic_queue(queue[1:])
        return topic

    def run_one_production_cycle(self, force: bool = False) -> dict[str, Any]:
        """
        Menjalankan 1 siklus produksi end-to-end:
        Pop Topik Unik -> Riset & Naskah -> Ilustrasi AI -> Suara Ardi TTS -> Thumbnail PNG Penasaran ->
        Render MP4 Headless -> QC Inspector >= 8.0 -> Antrean Auto-Upload YouTube WIB!
        """
        with self._lock:
            if self._is_producing:
                return {"ok": False, "skipped": True, "reason": "Siklus produksi lain sedang berjalan."}
            self._is_producing = True

        try:
            cfg = self.load_config()
            today_count = self.count_produced_today()
            if not force and today_count >= int(cfg["max_videos_per_day"]):
                return {
                    "ok": True,
                    "skipped": True,
                    "reason": f"Batas aman harian tercapai ({today_count}/{cfg['max_videos_per_day']} video hari ini).",
                }

            topic = self.pop_next_topic()
            hist_len = len(self.load_history())
            video_style = (
                VIDEO_STYLES[hist_len % len(VIDEO_STYLES)]
                if cfg.get("rotate_styles", True)
                else str(cfg.get("default_video_style", "cinematic_storytelling"))
            )
            fmt = "reels" if cfg.get("format") == "reels" else "youtube"

            bp = self.pipeline.start_project(
                theme=topic,
                fmt=fmt,
                video_style=video_style,
                production_mode="full_ai",
                voice_id=str(cfg.get("voice_id") or "id-ID-ArdiNeural"),
                auto_pilot=True,
                raw_asset_source="ai_illustration",
                language_style=str(cfg.get("language_style") or "tongkrongan_cerdas"),
                editing_profile={
                    "color_grade": cfg.get("color_grade", "kodak_warm"),
                    "subtitle_style": cfg.get("subtitle_style", "auto"),
                    "subtitle_accent_hex": cfg.get("subtitle_accent_hex", "#FFD600"),
                    "enable_mascot": cfg.get("enable_mascot", True),
                    "mascot_channel_name": cfg.get("mascot_channel_name", "ALBET STUDIO"),
                    "enable_voice_eq": cfg.get("enable_voice_eq", True),
                    "enable_sfx": cfg.get("enable_sfx", True),
                    "enable_crossfade": cfg.get("enable_crossfade", True),
                    "show_progress_bar": cfg.get("show_progress_bar", False),
                },
            )

            # Konfigurasi jadwal & visibilitas YouTube otomatis
            slot_wib = next_available_prime_slot_wib(self.scheduler.load_queue())
            yt_channel = os.environ.get("AUTOPUBLISH_CHANNEL", "").strip()
            if not yt_channel:
                has_yt_creds = all(
                    bool(os.environ.get(k, "").strip())
                    for k in ("YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN")
                )
                yt_channel = "official_api" if has_yt_creds else "local_queue"

            self.pipeline.update_publish_settings(
                {
                    "mode": cfg.get("publish_mode", "scheduled"),
                    "delivery_channel": yt_channel,
                    "scheduled_at_wib": slot_wib,
                    "platforms": {
                        "youtube": {
                            "enabled": True,
                            "visibility": cfg.get("youtube_visibility", "public"),
                        }
                    },
                }
            )
            bp = self.pipeline.load_blueprint() or bp
            qc_score = float((bp.get("qc_report") or {}).get("score", 0.0))
            min_qc = float(cfg.get("min_qc_score", 8.0))

            publish_job: dict[str, Any] | None = None
            cycle_status = "completed_review"
            if qc_score >= min_qc:
                publish_job = self.scheduler.enqueue_from_blueprint(bp)
                cycle_status = "published" if publish_job.get("status") == "published" else "queued_youtube"
            else:
                self.pipeline._log(
                    "qc-inspector",
                    f"Video ditahan untuk review CEO karena skor QC {qc_score}/10 < minimum {min_qc}/10.",
                    "warning",
                )

            self._record_published_topic(topic)
            self._last_cycle_at = time.time()
            self._last_error = None

            record = {
                "cycle_id": f"auto-{datetime.now(WIB).strftime('%Y%m%d-%H%M%S')}",
                "project_id": bp["project_id"],
                "topic": topic,
                "format": fmt,
                "video_style": video_style,
                "qc_score": qc_score,
                "master_video_path": bp.get("master_video_path"),
                "thumbnail_path": (bp.get("thumbnails") or [{}])[0].get("path"),
                "scheduled_at_wib": slot_wib,
                "delivery_channel": yt_channel,
                "publish_job_id": publish_job.get("job_id") if publish_job else None,
                "publish_status": publish_job.get("status") if publish_job else "held_low_qc",
                "status": cycle_status,
                "created_at_wib": now_wib_iso(),
            }
            self._append_history(record)
            return {"ok": True, "record": record}
        except Exception as exc:
            self._last_error = str(exc)
            self._append_history(
                {
                    "cycle_id": f"auto-err-{datetime.now(WIB).strftime('%Y%m%d-%H%M%S')}",
                    "status": "failed",
                    "error": str(exc),
                    "created_at_wib": now_wib_iso(),
                }
            )
            return {"ok": False, "error": str(exc)}
        finally:
            with self._lock:
                self._is_producing = False

    def _daemon_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                # 1) Selalu cek antrean jadwal upload YouTube yang sudah jatuh tempo WIB
                due_jobs = self.scheduler.process_due_jobs()
                if due_jobs:
                    print(
                        f"[{now_wib_iso()}] [SCHEDULER] Mengeksekusi {len(due_jobs)} jadwal upload jatuh tempo.",
                        flush=True,
                    )

                # 2) Jika autopilot aktif dan interval sudah tercapai, produksi video berikutnya
                cfg = self.load_config()
                if cfg.get("enabled"):
                    interval_sec = int(cfg.get("interval_minutes", 240)) * 60
                    elapsed = time.time() - self._last_cycle_at
                    if self._last_cycle_at == 0.0 or elapsed >= interval_sec:
                        produced_today = self.count_produced_today()
                        max_day = int(cfg.get("max_videos_per_day", 3))
                        if produced_today < max_day:
                            print(
                                f"[{now_wib_iso()}] [AUTOPILOT] Memulai produksi video ({produced_today + 1}/{max_day} hari ini)...",
                                flush=True,
                            )
                            res = self.run_one_production_cycle(force=False)
                            rec = res.get("record") or {}
                            if res.get("ok") and rec:
                                print(
                                    f"[{now_wib_iso()}] [SELESAI] {rec.get('project_id')} | Gaya: {rec.get('video_style')} | "
                                    f"QC: {rec.get('qc_score')}/10 | Status: {rec.get('publish_status')} | Jadwal WIB: {rec.get('scheduled_at_wib')}",
                                    flush=True,
                                )
                            elif not res.get("skipped"):
                                print(
                                    f"[{now_wib_iso()}] [PERINGATAN] Siklus gagal: {res.get('error')}",
                                    flush=True,
                                )
                poll_sec = max(15, int(cfg.get("publish_poll_seconds", 60)))
            except Exception as exc:
                self._last_error = str(exc)
                print(f"[{now_wib_iso()}] [ERROR] Loop daemon: {exc}", flush=True)
                poll_sec = 60
            self._stop_event.wait(poll_sec)

    def start_background_daemon(self) -> bool:
        if self._thread and self._thread.is_alive():
            return False
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._daemon_loop, name="albet-autopilot-24h", daemon=True)
        self._thread.start()
        return True

    def stop_background_daemon(self) -> None:
        self._stop_event.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)

    def get_status(self) -> dict[str, Any]:
        cfg = self.load_config()
        return {
            "daemon_alive": bool(self._thread and self._thread.is_alive()),
            "is_producing": self._is_producing,
            "produced_today": self.count_produced_today(),
            "max_videos_per_day": cfg["max_videos_per_day"],
            "queue_remaining": len(self.load_topic_queue()),
            "topic_queue": self.load_topic_queue()[:20],
            "published_topics_count": len(self.load_published_topics()),
            "last_error": self._last_error,
            "config": cfg,
            "history": self.load_history()[:15],
            "server_time_wib": now_wib_iso(),
        }


def _is_pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    if os.name == "nt":
        try:
            import ctypes

            handle = ctypes.windll.kernel32.OpenProcess(0x1000, False, pid)
            if not handle:
                return False
            try:
                exit_code = ctypes.c_ulong()
                if ctypes.windll.kernel32.GetExitCodeProcess(handle, ctypes.byref(exit_code)):
                    return exit_code.value == 259  # STILL_ACTIVE
                return False
            finally:
                ctypes.windll.kernel32.CloseHandle(handle)
        except Exception:
            return False
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def main() -> None:
    parser = argparse.ArgumentParser(description="Albet AI Studio 24/7 Unlimited Content Machine Daemon")
    parser.add_argument("--once", action="store_true", help="Jalankan 1 siklus produksi + cek upload due lalu keluar.")
    parser.add_argument("--daemon", action="store_true", help="Jalankan daemon 24/7 terus-menerus.")
    parser.add_argument("--publish-due", action="store_true", help="Hanya eksekusi antrean upload yang jatuh tempo WIB.")
    args = parser.parse_args()

    pipe = StudioPipeline()
    sched = SocialPublishScheduler(pipe)
    engine = UnlimitedAutopilotEngine(pipe, sched)

    if args.publish_due:
        processed = sched.process_due_jobs()
        print(json.dumps({"processed": len(processed), "jobs": processed}, indent=2, ensure_ascii=False))
        return

    if args.daemon:
        WORKSPACE_DIR.mkdir(parents=True, exist_ok=True)
        if AUTOPILOT_PID_PATH.exists():
            try:
                old_pid = int(AUTOPILOT_PID_PATH.read_text(encoding="utf-8").strip())
                if old_pid != os.getpid() and _is_pid_alive(old_pid):
                    print(
                        f"[{now_wib_iso()}] Mesin Albet AI Studio 24/7 sudah aktif (PID {old_pid}). Tidak membuat duplikat.",
                        flush=True,
                    )
                    return
            except Exception:
                pass

        AUTOPILOT_PID_PATH.write_text(str(os.getpid()), encoding="utf-8")
        engine.save_config({"enabled": True})
        cfg = engine.load_config()
        print(
            f"[{now_wib_iso()}] Albet AI Studio 24/7 Daemon AKTIF (PID {os.getpid()}) | "
            f"Gaya: {cfg.get('default_video_style')} | Target: {cfg.get('max_videos_per_day')} video/hari | "
            f"Mode: {cfg.get('publish_mode')} ({cfg.get('youtube_visibility')}).",
            flush=True,
        )

        stop_flag = threading.Event()

        def _handle_term(signum: int, frame: Any) -> None:  # noqa: ARG001
            stop_flag.set()

        for sig in (signal.SIGINT, signal.SIGTERM):
            try:
                signal.signal(sig, _handle_term)
            except Exception:
                pass

        engine.start_background_daemon()
        try:
            while not stop_flag.is_set():
                time.sleep(2)
        except KeyboardInterrupt:
            pass
        finally:
            engine.stop_background_daemon()
            try:
                if AUTOPILOT_PID_PATH.exists() and AUTOPILOT_PID_PATH.read_text(encoding="utf-8").strip() == str(os.getpid()):
                    AUTOPILOT_PID_PATH.unlink(missing_ok=True)
            except Exception:
                pass
            print(f"[{now_wib_iso()}] Daemon Albet AI Studio 24/7 dihentikan dengan aman.", flush=True)
        return

    # Default / --once
    res = engine.run_one_production_cycle(force=True)
    due = sched.process_due_jobs()
    print(json.dumps({"cycle": res, "due_published": len(due)}, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
