"""End-to-End HTTP test suite untuk Albet AI Studio v1.1 backend."""

from __future__ import annotations

import json
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def http_req(
    path: str,
    method: str = "GET",
    body: dict | bytes | None = None,
    headers: dict[str, str] | None = None,
    port: int = 8099,
) -> tuple[int, dict]:
    h = dict(headers or {})
    data: bytes | None = None
    if isinstance(body, dict):
        data = json.dumps(body).encode("utf-8")
        h.setdefault("Content-Type", "application/json")
    elif isinstance(body, bytes):
        data = body
    req = urllib.request.Request(
        f"http://127.0.0.1:{port}{path}",
        data=data,
        headers=h,
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read().decode("utf-8"))


def main() -> None:
    port = 8099
    env = dict(**__import__("os").environ, PORT=str(port))
    proc = subprocess.Popen(
        [sys.executable, "-m", "backend.server"],
        cwd=str(ROOT),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    time.sleep(1.5)
    bugs: list[str] = []
    watched_files = (
        ROOT / "input" / "reference.mp4",
        ROOT / "workspace" / "blueprint.json",
        ROOT / "workspace" / "style_dna.json",
        ROOT / "workspace" / "publish_queue.json",
    )
    backups: dict[Path, bytes | None] = {
        f: f.read_bytes() if f.exists() else None for f in watched_files
    }
    preexisting_vo = set((ROOT / "workspace").glob("vo_*.mp3"))
    try:
        # 1. GET /api/status
        code, st = http_req("/api/status", port=port)
        assert code == 200 and st["studio_name"] == "Albet AI Studio", f"GET /api/status gagal: {code}"
        print("E2E 1 PASS: GET /api/status")

        # 2. Invalid theme -> 400
        code, _ = http_req("/api/project/start", "POST", {"theme": "ab"}, port=port)
        assert code == 400, f"Expected 400 for short theme, got {code}"
        print("E2E 2 PASS: POST /api/project/start menolak tema terlalu pendek (400)")

        # 3. Unknown endpoint -> 404
        code, _ = http_req("/api/tidak-ada", "GET", port=port)
        assert code == 404, f"Expected 404, got {code}"
        print("E2E 3 PASS: Endpoint tidak dikenal mengembalikan 404")

        # 4. Start project -> Gate 1
        code, s1 = http_req(
            "/api/project/start",
            "POST",
            {
                "theme": "Cara Mengatur Fokus Kerja 45 Menit Anti Distraksi",
                "format": "reels",
                "video_style": "motion_graph",
                "production_mode": "full_ai",
                "auto_pilot": False,
            },
            port=port,
        )
        assert code == 200 and s1["blueprint"]["status"] == "waiting_script_approval"
        print("E2E 4 PASS: POST /api/project/start -> waiting_script_approval")

        # 5. Approve Script -> Gate 2
        code, s2 = http_req("/api/approve/script", "POST", {}, port=port)
        assert code == 200 and s2["blueprint"]["status"] == "waiting_video_approval"
        assert s2["blueprint"]["qc_report"]["anti_cliche_passed"] is True
        print("E2E 5 PASS: POST /api/approve/script -> waiting_video_approval, QC:", s2["blueprint"]["qc_report"]["score"])

        # 6. Targeted Revision v1.0 -> v1.1
        code, s3 = http_req(
            "/api/revise",
            "POST",
            {"target": "audio_sfx", "note": "Tambahkan punch bass pada hook"},
            port=port,
        )
        assert code == 200 and s3["blueprint"]["version"] == "v1.1"
        assert s3["blueprint"]["revision_history"][-1]["affected_roles"] == [
            "audio-engineer",
            "video-assembler",
            "qc-inspector",
        ]
        print("E2E 6 PASS: POST /api/revise -> v1.1 (audio_sfx only)")

        # 7. Publish settings anti-cliché sanitization
        code, s4 = http_req(
            "/api/publish/settings",
            "POST",
            {
                "mode": "scheduled",
                "delivery_channel": "local_queue",
                "platforms": {
                    "youtube": {
                        "enabled": True,
                        "caption": "Ini bukan hanya soal waktu, tapi soal energi harianmu!",
                    }
                },
            },
            port=port,
        )
        assert code == 200
        yt_cap = s4["blueprint"]["publish_schedule"]["platforms"]["youtube"]["caption"]
        assert "bukan hanya" not in yt_cap.lower(), f"Klise AI tidak tersanitasi: {yt_cap}"
        print("E2E 7 PASS: POST /api/publish/settings menyaring klise AI:", yt_cap)

        # 8. Gate 2 Approve Video & Auto-Publish Queue
        code, s5 = http_req("/api/approve/video", "POST", {}, port=port)
        assert code == 200 and s5["blueprint"]["status"] == "scheduled_publish"
        assert len(s5["publish_queue"]) >= 1
        print("E2E 8 PASS: POST /api/approve/video -> scheduled_publish")

        # 9. Multipart upload check (reference.mp4)
        boundary = "----AlbetTestBoundary"
        payload = b"FAKE_MP4_PAYLOAD_BYTES"
        mp_body = (
            f"--{boundary}\r\n"
            'Content-Disposition: form-data; name="file"; filename="ref.mp4"\r\n'
            "Content-Type: video/mp4\r\n\r\n"
        ).encode("utf-8") + payload + f"\r\n--{boundary}--\r\n".encode("utf-8")
        code, up = http_req(
            "/api/upload/reference",
            "POST",
            mp_body,
            {"Content-Type": f"multipart/form-data; boundary={boundary}"},
            port=port,
        )
        assert code == 200 and up["ok"] is True
        saved = (ROOT / "input" / "reference.mp4").read_bytes()
        if saved != payload:
            bugs.append(f"Multipart upload corruption: expected {len(payload)} bytes, saved {len(saved)} bytes")
            print("BUG FOUND #1:", bugs[-1])
        else:
            print("E2E 9 PASS: Multipart upload extracts exact file bytes")

        # 10. Auto-pilot end-to-end check
        code, s6 = http_req(
            "/api/project/start",
            "POST",
            {
                "theme": "3 Trik Cepat Belajar Coding Setiap Malam",
                "format": "youtube",
                "video_style": "illustration_3d",
                "production_mode": "full_ai",
                "auto_pilot": True,
            },
            port=port,
        )
        assert code == 200 and s6["blueprint"]["config"]["render_engine"] == "remotion"
        assert s6["blueprint"]["status"] == "scheduled_publish"
        print("E2E 10 PASS: Auto-Pilot end-to-end -> scheduled_publish (remotion)")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
        # Restore pre-existing user files instead of blindly deleting them
        for f, original_bytes in backups.items():
            if original_bytes is not None:
                f.write_bytes(original_bytes)
            elif f.exists():
                f.unlink()
        for vo in (ROOT / "workspace").glob("vo_*.mp3"):
            if vo not in preexisting_vo:
                vo.unlink()

    if bugs:
        print("\nBUGS DETECTED:")
        for b in bugs:
            print(" -", b)
        sys.exit(1)
    print("\nALL 10 BACKEND HTTP E2E TESTS PASSED!")


if __name__ == "__main__":
    main()
