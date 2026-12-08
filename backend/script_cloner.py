"""
Albet AI Studio — Multi-Platform Video Link Script Extractor & Cloner.

Mendukung referensi link dari YouTube, YouTube Shorts, TikTok, Instagram Reels,
Facebook, X/Twitter, dan URL video publik lainnya:
1. Validasi URL & proteksi anti-SSRF ketat.
2. Ekstraksi metadata + transkrip berlapis:
   - Jalur 1 (YouTube fast-path): oEmbed + captionTracks (`timedtext` ID/EN) tanpa unduh video.
   - Jalur 2 (Multi-platform `yt-dlp`): metadata + subtitle/auto-caption (TikTok/IG/YouTube/dll.),
     atau unduh audio ringan (< 12MB) lalu transkripsi via Gemini Audio Multimodal API / faster-whisper.
   - Jalur 3 (Fallback aman): oEmbed / OpenGraph meta (`og:title`, `og:description`) + dukungan
     tempel transkrip manual bila video private/diblokir platform.
"""

from __future__ import annotations

import base64
import html
import ipaddress
import json
import os
import re
import socket
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

MAX_TRANSCRIPT_CHARS = 14_000
MAX_AUDIO_BYTES = 12 * 1024 * 1024  # 12 MB batas aman inline Gemini Audio


def detect_video_platform(url: str) -> str:
    try:
        host = (urllib.parse.urlparse(url).hostname or "").lower()
    except Exception:
        return "other"
    if any(d in host for d in ("youtube.com", "youtu.be", "youtube-nocookie.com")):
        return "youtube"
    if "tiktok.com" in host:
        return "tiktok"
    if "instagram.com" in host or "instagr.am" in host:
        return "instagram"
    if "facebook.com" in host or "fb.watch" in host or "fb.com" in host:
        return "facebook"
    if host in ("x.com", "www.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com"):
        return "x"
    return "other"


def is_safe_public_video_url(raw_url: str) -> tuple[bool, str]:
    url = (raw_url or "").strip()
    if not url or len(url) > 2048:
        return False, "URL video tidak valid atau terlalu panjang."
    try:
        parsed = urllib.parse.urlparse(url)
    except Exception:
        return False, "Format URL tidak dapat dibaca."
    if parsed.scheme not in ("http", "https"):
        return False, "URL wajib diawali http:// atau https://."
    host = (parsed.hostname or "").strip().lower()
    if not host or host in ("localhost", "0.0.0.0", "::1") or host.endswith((".local", ".internal", ".localhost")):
        return False, "URL lokal/privat tidak diizinkan demi keamanan."
    try:
        ip = ipaddress.ip_address(host.strip("[]"))
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            return False, "Alamat IP privat tidak diizinkan."
    except ValueError:
        pass
    # Resolusi DNS tambahan (best-effort) untuk mencegah DNS rebinding ke IP lokal
    try:
        infos = socket.getaddrinfo(host, None, proto=socket.IPPROTO_TCP)
        for info in infos[:4]:
            addr = info[4][0]
            try:
                ip = ipaddress.ip_address(addr)
                if ip.is_private or ip.is_loopback or ip.is_link_local:
                    return False, "Host mengarah ke jaringan privat."
            except ValueError:
                continue
    except Exception:
        # Biarkan lanjut jika DNS offline/mocked; request HTTP akan tetap menangani error
        pass
    return True, url


def extract_youtube_video_id(url: str) -> str | None:
    try:
        parsed = urllib.parse.urlparse(url)
    except Exception:
        return None
    host = (parsed.hostname or "").lower()
    path = parsed.path or ""
    if "youtu.be" in host:
        vid = path.strip("/").split("/")[0]
        return vid if re.fullmatch(r"[A-Za-z0-9_-]{11}", vid) else None
    if "youtube.com" in host or "youtube-nocookie.com" in host:
        qs = urllib.parse.parse_qs(parsed.query)
        if "v" in qs and qs["v"]:
            vid = qs["v"][0]
            if re.fullmatch(r"[A-Za-z0-9_-]{11}", vid):
                return vid
        m = re.search(r"/(?:shorts|embed|live|v)/([A-Za-z0-9_-]{11})", path)
        if m:
            return m.group(1)
    return None


def _clean_subtitle_text(raw: str) -> str:
    """Membersihkan format VTT / SRT / XML timedtext menjadi paragraf transkrip bersih."""
    if not raw:
        return ""
    text = raw
    # XML timedtext (<text start="...">...</text>)
    if "<text" in text or "<p " in text:
        chunks = re.findall(r"<(?:text|p|s)[^>]*>([\s\S]*?)</(?:text|p|s)>", text)
        if chunks:
            text = "\n".join(html.unescape(re.sub(r"<[^>]+>", " ", c)).strip() for c in chunks if c.strip())
    # Hapus header WEBVTT, nomor cue SRT, & timestamp 00:00:01.000 --> 00:00:04.000
    text = re.sub(r"^WEBVTT[^\n]*\n?", "", text, flags=re.I)
    text = re.sub(r"(?m)^\s*(?:Kind|Language|NOTE|STYLE|REGION):.*$", "", text)
    text = re.sub(
        r"(?m)^\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}[^\n]*$",
        "",
        text,
    )
    text = re.sub(r"(?m)^\s*\d+\s*$", "", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text)
    # Gabungkan baris & deduplikasi baris berulang khas auto-caption YouTube
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in text.splitlines() if ln.strip()]
    deduped: list[str] = []
    for ln in lines:
        if not deduped or deduped[-1].lower() != ln.lower():
            deduped.append(ln)
    joined = re.sub(r"\s+", " ", " ".join(deduped)).strip()
    return joined[:MAX_TRANSCRIPT_CHARS]


def _http_get_text(url: str, timeout: int = 12) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
        },
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def _extract_youtube_fast(url: str, video_id: str) -> dict[str, Any]:
    title = ""
    author = ""
    duration_sec = 0
    description = ""
    transcript = ""
    source = "none"

    # 1. oEmbed resmi YouTube (sangat cepat & stabil untuk judul + channel)
    try:
        oembed_url = (
            "https://www.youtube.com/oembed?"
            + urllib.parse.urlencode({"url": f"https://www.youtube.com/watch?v={video_id}", "format": "json"})
        )
        oembed = json.loads(_http_get_text(oembed_url, timeout=8))
        title = str(oembed.get("title") or "").strip()
        author = str(oembed.get("author_name") or "").strip()
    except Exception:
        pass

    # 2. Ambil captionTracks dari halaman watch YouTube (tanpa download video)
    try:
        watch_html = _http_get_text(f"https://www.youtube.com/watch?v={video_id}&hl=id", timeout=12)
        if not title:
            m_title = re.search(r'<meta\s+property="og:title"\s+content="([^"]+)"', watch_html)
            if m_title:
                title = html.unescape(m_title.group(1)).strip()
        m_desc = re.search(r'<meta\s+property="og:description"\s+content="([^"]+)"', watch_html)
        if m_desc:
            description = html.unescape(m_desc.group(1)).strip()
        m_dur = re.search(r'"lengthSeconds"\s*:\s*"(\d+)"', watch_html)
        if m_dur:
            duration_sec = int(m_dur.group(1))

        m_tracks = re.search(r'"captionTracks"\s*:\s*(\[[\s\S]*?\])\s*,\s*"(?:audioTracks|translationLanguages|defaultAudioTrackIndex)"', watch_html)
        if m_tracks:
            tracks = json.loads(m_tracks.group(1))
            if isinstance(tracks, list) and tracks:
                # Prioritaskan Bahasa Indonesia (id) -> English (en) -> track pertama
                def _track_score(tr: dict[str, Any]) -> int:
                    lang = str(tr.get("languageCode") or "").lower()
                    is_asr = str(tr.get("kind") or "").lower() == "asr"
                    if lang.startswith("id"):
                        return 0 if not is_asr else 1
                    if lang.startswith("en"):
                        return 2 if not is_asr else 3
                    return 4

                tracks.sort(key=lambda t: _track_score(t) if isinstance(t, dict) else 9)
                base_url = str(tracks[0].get("baseUrl") or "").strip()
                if base_url:
                    raw_xml = _http_get_text(base_url, timeout=10)
                    cleaned = _clean_subtitle_text(raw_xml)
                    if len(cleaned) >= 20:
                        transcript = cleaned
                        source = "youtube_captions"
    except Exception:
        pass

    return {
        "title": title,
        "author": author,
        "duration_sec": duration_sec,
        "description": description,
        "transcript": transcript,
        "transcript_source": source,
    }


def _transcribe_audio_with_gemini(audio_path: Path) -> str:
    """Transkripsi file audio pendek (<12MB) memakai Gemini Audio Multimodal API."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key or not audio_path.exists():
        return ""
    raw_bytes = audio_path.read_bytes()
    if not raw_bytes or len(raw_bytes) > MAX_AUDIO_BYTES:
        return ""
    ext = audio_path.suffix.lower()
    mime = {
        ".mp3": "audio/mpeg",
        ".m4a": "audio/mp4",
        ".webm": "audio/webm",
        ".ogg": "audio/ogg",
        ".opus": "audio/ogg",
        ".wav": "audio/wav",
    }.get(ext, "audio/mpeg")
    b64 = base64.b64encode(raw_bytes).decode("ascii")
    body = json.dumps(
        {
            "contents": [
                {
                    "parts": [
                        {
                            "text": (
                                "Transkripsikan ucapan pada audio video ini secara akurat dan rapi apa adanya "
                                "(pertahankan bahasa aslinya, tanpa timestamp, tanpa komentar tambahan)."
                            )
                        },
                        {"inlineData": {"mimeType": mime, "data": b64}},
                    ]
                }
            ],
            "generationConfig": {"temperature": 0.1},
        }
    ).encode("utf-8")

    for model_id in ("gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"):
        endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent?key={api_key}"
        req = urllib.request.Request(
            endpoint,
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                payload = json.loads(resp.read().decode("utf-8", errors="replace"))
            parts = payload.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            text = " ".join(
                str(p.get("text") or "").strip()
                for p in parts
                if isinstance(p, dict) and not p.get("thought")
            ).strip()
            if len(text) >= 15:
                return text[:MAX_TRANSCRIPT_CHARS]
        except Exception:
            continue
    return ""


def _extract_with_yt_dlp(url: str) -> dict[str, Any]:
    """Ekstraksi multi-platform (TikTok, IG Reels, YouTube, Facebook, X, dll.) via yt-dlp."""
    try:
        import yt_dlp  # type: ignore
    except Exception:
        return {}

    title = ""
    author = ""
    duration_sec = 0
    description = ""
    transcript = ""
    source = "none"

    with tempfile.TemporaryDirectory(prefix="albet_clone_") as tmpdir:
        tmp = Path(tmpdir)
        ydl_opts: dict[str, Any] = {
            "quiet": True,
            "no_warnings": True,
            "skip_download": True,
            "writesubtitles": True,
            "writeautomaticsub": True,
            "subtitleslangs": ["id", "id-ID", "en", "en-US"],
            "subtitlesformat": "vtt/srt/best",
            "outtmpl": str(tmp / "ref.%(ext)s"),
            "socket_timeout": 15,
            "noplaylist": True,
        }
        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(url, download=True)
            if isinstance(info, dict):
                title = str(info.get("title") or "").strip()
                author = str(info.get("uploader") or info.get("channel") or info.get("creator") or "").strip()
                duration_sec = int(info.get("duration") or 0)
                description = str(info.get("description") or "").strip()[:1200]
            # Baca file subtitle bila berhasil terunduh
            for sub_file in sorted(tmp.glob("ref.*")):
                if sub_file.suffix.lower() in (".vtt", ".srt", ".ttml", ".srv3", ".json3"):
                    cleaned = _clean_subtitle_text(sub_file.read_text(encoding="utf-8", errors="replace"))
                    if len(cleaned) >= 20:
                        transcript = cleaned
                        source = "yt_dlp_subtitles"
                        break
        except Exception:
            pass

        # Jika belum ada subtitle dan GEMINI_API_KEY ada (durasi <= 8 menit), unduh audio ringan lalu transkripsi
        if not transcript and os.environ.get("GEMINI_API_KEY", "").strip() and (duration_sec == 0 or duration_sec <= 480):
            audio_opts: dict[str, Any] = {
                "quiet": True,
                "no_warnings": True,
                "format": "worstaudio[filesize<12M]/bestaudio[filesize<12M]/worstaudio/best[filesize<12M]",
                "outtmpl": str(tmp / "audio.%(ext)s"),
                "socket_timeout": 18,
                "noplaylist": True,
                "max_filesize": MAX_AUDIO_BYTES,
            }
            try:
                with yt_dlp.YoutubeDL(audio_opts) as ydl:
                    info2 = ydl.extract_info(url, download=True)
                if isinstance(info2, dict) and not title:
                    title = str(info2.get("title") or "").strip()
                    author = str(info2.get("uploader") or info2.get("channel") or "").strip()
                    duration_sec = int(info2.get("duration") or 0)
                    description = str(info2.get("description") or "").strip()[:1200]
                for af in sorted(tmp.glob("audio.*")):
                    if af.is_file() and af.stat().st_size > 1024:
                        transcribed = _transcribe_audio_with_gemini(af)
                        if transcribed:
                            transcript = transcribed
                            source = "gemini_audio_transcription"
                            break
            except Exception:
                pass

    return {
        "title": title,
        "author": author,
        "duration_sec": duration_sec,
        "description": description,
        "transcript": transcript,
        "transcript_source": source,
    }


def _extract_oembed_or_meta(url: str, platform: str) -> dict[str, Any]:
    title = ""
    author = ""
    description = ""
    if platform == "tiktok":
        try:
            oe = json.loads(
                _http_get_text(
                    "https://www.tiktok.com/oembed?" + urllib.parse.urlencode({"url": url}),
                    timeout=8,
                )
            )
            title = str(oe.get("title") or "").strip()
            author = str(oe.get("author_name") or "").strip()
        except Exception:
            pass
    if not title:
        try:
            page = _http_get_text(url, timeout=10)
            mt = re.search(r'<meta\s+(?:property|name)="(?:og:title|twitter:title)"\s+content="([^"]+)"', page, re.I)
            if mt:
                title = html.unescape(mt.group(1)).strip()
            elif (m_tag := re.search(r"<title[^>]*>([\s\S]*?)</title>", page, re.I)):
                title = html.unescape(re.sub(r"\s+", " ", m_tag.group(1))).strip()
            md = re.search(r'<meta\s+(?:property|name)="(?:og:description|description)"\s+content="([^"]+)"', page, re.I)
            if md:
                description = html.unescape(md.group(1)).strip()[:1000]
        except Exception:
            pass
    return {
        "title": title,
        "author": author,
        "duration_sec": 0,
        "description": description,
        "transcript": "",
        "transcript_source": "metadata_only" if (title or description) else "none",
    }


def extract_video_script_from_url(raw_url: str, manual_transcript: str = "") -> dict[str, Any]:
    """
    Titik masuk utama ekstraksi link video (YouTube / Shorts / TikTok / IG Reels / lainnya).
    Selalu mengembalikan dict terstruktur tanpa crash.
    """
    ok, result_or_err = is_safe_public_video_url(raw_url)
    if not ok:
        return {
            "ok": False,
            "error": result_or_err,
            "platform": "other",
            "url": raw_url,
            "title": "",
            "author": "",
            "duration_sec": 0,
            "description": "",
            "transcript": "",
            "transcript_source": "none",
            "needs_manual_transcript": True,
        }

    url = result_or_err
    platform = detect_video_platform(url)
    data: dict[str, Any] = {
        "title": "",
        "author": "",
        "duration_sec": 0,
        "description": "",
        "transcript": "",
        "transcript_source": "none",
    }

    if manual_transcript.strip():
        data["transcript"] = manual_transcript.strip()[:MAX_TRANSCRIPT_CHARS]
        data["transcript_source"] = "manual"

    if platform == "youtube":
        vid = extract_youtube_video_id(url)
        if vid:
            yt = _extract_youtube_fast(url, vid)
            for k, v in yt.items():
                if v and not data.get(k):
                    data[k] = v

    if not data["transcript"] or not data["title"]:
        yd = _extract_with_yt_dlp(url)
        for k, v in yd.items():
            if v and not data.get(k):
                data[k] = v

    if not data["title"] and not data["description"]:
        fb = _extract_oembed_or_meta(url, platform)
        for k, v in fb.items():
            if v and not data.get(k):
                data[k] = v

    # Jika transkrip masih kosong namun ada judul/deskripsi caption panjang (sering terjadi di IG/TikTok), gunakan sebagai konteks awal
    warning = ""
    needs_manual = False
    if not data["transcript"]:
        if len(data["description"]) >= 40:
            data["transcript"] = data["description"]
            data["transcript_source"] = "caption_description"
            warning = (
                "Video ini tidak menyediakan subtitle publik; caption/deskripsi video berhasil ditarik. "
                "Anda bisa langsung lanjut buat ulang atau tempel transkrip lengkap bila ingin lebih detail."
            )
        else:
            needs_manual = True
            warning = (
                "Platform membatasi ekstraksi audio/subtitle langsung pada link ini. "
                "Tempel ringkasan atau transkrip singkat di bawah agar AI tetap bisa mengkloning polanya."
            )

    return {
        "ok": True,
        "platform": platform,
        "url": url,
        "title": data["title"] or f"Referensi Video {platform.upper()}",
        "author": data["author"],
        "duration_sec": int(data["duration_sec"] or 0),
        "description": data["description"],
        "transcript": data["transcript"],
        "transcript_source": data["transcript_source"],
        "needs_manual_transcript": needs_manual,
        "warning": warning,
    }
