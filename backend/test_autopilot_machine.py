"""
Verifikasi end-to-end Mesin Konten Tanpa Batas + Headless Renderer + Resumable YouTube Uploader.
Jalankan: python -m unittest backend.test_autopilot_machine -v
"""

from __future__ import annotations

import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest import mock

os.environ["ALBET_OFFLINE_RENDER"] = "1"

from backend.autopilot_daemon import (
    UnlimitedAutopilotEngine,
    next_available_prime_slot_wib,
)
from backend.headless_renderer import (
    FORBIDDEN_THUMBNAIL_CLICHES_RE,
    build_curiosity_thumbnail_prompt,
    build_curiosity_thumbnail_variants,
    build_scene_illustration_prompt,
    is_valid_raster_image_bytes,
    render_curiosity_thumbnail_png,
    sanitize_thumbnail_headline_pair,
    validate_thumbnail_headline,
)
from backend.pipeline import OUTPUT_DIR, ROOT_DIR, StudioPipeline
from backend.scheduler import SocialPublishScheduler, _publish_youtube_official


class TestAutopilotMachine(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = Path(tempfile.mkdtemp(prefix="albet_test_"))

    def tearDown(self) -> None:
        shutil.rmtree(self._tmp, ignore_errors=True)

    def test_raster_magic_bytes_validation(self) -> None:
        self.assertTrue(is_valid_raster_image_bytes(b"\x89PNG\r\n\x1a\n" + b"\x00" * 20))
        self.assertTrue(is_valid_raster_image_bytes(b"\xff\xd8\xff\xe0" + b"\x00" * 20))
        self.assertTrue(is_valid_raster_image_bytes(b"RIFF1234WEBP" + b"\x00" * 20))
        self.assertFalse(is_valid_raster_image_bytes(b"<!DOCTYPE html><html>502</html>"))
        self.assertFalse(is_valid_raster_image_bytes(b'{"error":"quota"}'))

    def test_scene_and_curiosity_thumbnail_prompts_and_png(self) -> None:
        scene_prompt = build_scene_illustration_prompt(
            theme="Cara Mengatur Gaji 5 Juta Anti Bocor Halus",
            scene={"scene_type": "hook", "narration": "Gaji bocor habis tanpa sadar di minggu kedua.", "on_screen_text": "GAJI BOCOR"},
            video_style="cinematic_storytelling",
            aspect_ratio="16:9",
        )
        self.assertIn("16:9 widescreen", scene_prompt)
        self.assertIn("empty leather wallet", scene_prompt.lower())
        self.assertIn("off-center composition", scene_prompt.lower())
        self.assertIn("bottom-right corner", scene_prompt.lower())
        self.assertIn("modern korean manhwa webtoon background art style", scene_prompt.lower())
        self.assertNotIn("five-finger hands", scene_prompt.lower())
        self.assertIn("no text", scene_prompt.lower())

        variants = build_curiosity_thumbnail_variants(
            "Cara Mengatur Gaji 5 Juta Anti Bocor Halus",
            "Ternyata 90% orang gagal menabung tiap bulan.",
        )
        self.assertEqual(len(variants), 3)
        self.assertEqual(variants[1]["archetype"], "split_vs")
        self.assertEqual(variants[2]["archetype"], "proof_magnifier")
        self.assertIn("GAJI", variants[0]["headline_top"])
        self.assertEqual(variants[0]["mascot_emotion"], "shocked")
        self.assertEqual(variants[1]["mascot_emotion"], "authoritative")
        self.assertEqual(variants[2]["mascot_emotion"], "curious")
        for var in variants:
            self.assertEqual(var.get("badge", ""), "")
            self.assertTrue(var.get("top_text"))
            self.assertTrue(var.get("highlight_text"))
            combined = f"{var['top_text']} {var['highlight_text']}"
            self.assertIsNone(
                FORBIDDEN_THUMBNAIL_CLICHES_RE.search(combined),
                f"Klise AI ditemukan pada thumbnail: {combined}",
            )
            self.assertNotIn("BIKIN KAGET", combined)
            self.assertNotIn("JARANG DIBAHAS", combined)

        # Regression: judul "5 Hal yang Harus Kamu Tahu Sebelum Umur 25" tidak boleh patah jadi "HAL HARUS"
        hal_vars = build_curiosity_thumbnail_variants("5 Hal yang Harus Kamu Tahu Sebelum Umur 25")
        self.assertNotEqual(hal_vars[0]["top_text"], "HAL HARUS")
        self.assertFalse(hal_vars[0]["top_text"].endswith(("YANG", "HARUS", "BISA", "AKAN", "UNTUK", "DENGAN", "DARI", "DI", "KE")))

        # Validator menolak kata sambung menggantung & menerima 3-5 kata utuh
        self.assertTrue(validate_thumbnail_headline("HAL YANG HARUS", "KAMU TAHU"))
        self.assertEqual(validate_thumbnail_headline("GAJI 5 JUTA", "CEPAT LUDES?"), [])

        clean_top, clean_hl = sanitize_thumbnail_headline_pair(
            "Bongkar Fakta Rahasia Gaji 5 Juta",
            "Ternyata Bukti Nyata Ludes?!",
        )
        self.assertIsNone(FORBIDDEN_THUMBNAIL_CLICHES_RE.search(f"{clean_top} {clean_hl}"))
        self.assertEqual(clean_top, "GAJI 5 JUTA")
        self.assertEqual(clean_hl, "LUDES?!")

        thumb_prompt = build_curiosity_thumbnail_prompt(
            theme="Cara Mengatur Gaji 5 Juta Anti Bocor Halus",
            narration="Ternyata 90% orang gagal menabung.",
            video_style="cinematic_storytelling",
            aspect_ratio="16:9",
            archetype="editorial_cutout",
        )
        self.assertIn("zero text", thumb_prompt.lower())
        self.assertIn("negative space", thumb_prompt.lower())

        for idx, var in enumerate(variants):
            png_out = self._tmp / f"thumb_test_{idx}.png"
            render_curiosity_thumbnail_png(png_out, var, bg_image_path=None, aspect_ratio="16:9")
            self.assertTrue(png_out.exists())
            self.assertTrue(is_valid_raster_image_bytes(png_out.read_bytes()))

    def test_youtube_resumable_upload_and_auto_thumbnail(self) -> None:
        fake_video = self._tmp / "master.mp4"
        fake_video.write_bytes(b"\x00\x00\x00\x18ftypmp42" + b"A" * 4096)
        fake_thumb = self._tmp / "thumb.png"
        fake_thumb.write_bytes(b"\x89PNG\r\n\x1a\n" + b"\x00" * 64)

        calls: list[str] = []

        class _FakeResp:
            def __init__(self, status: int, body: str, headers: dict[str, str] | None = None) -> None:
                self.status = status
                self._body = body.encode("utf-8")
                self.headers = headers or {}

            def read(self) -> bytes:
                return self._body

            def __enter__(self) -> "_FakeResp":
                return self

            def __exit__(self, *args: object) -> None:
                return None

        def _fake_urlopen(req, timeout=30):  # noqa: ANN001
            url = req.full_url
            calls.append(url)
            if "oauth2.googleapis.com/token" in url:
                return _FakeResp(200, json.dumps({"access_token": "ya29.mock_token"}))
            if "uploadType=resumable" in url:
                return _FakeResp(200, "", {"Location": "https://upload.example.test/session123"})
            if "upload.example.test/session123" in url:
                return _FakeResp(200, json.dumps({"id": "YT_VID_999"}))
            if "thumbnails/set" in url:
                return _FakeResp(200, json.dumps({"items": [{"default": {}}]}))
            raise AssertionError(f"Unexpected URL: {url}")

        with mock.patch.dict(
            os.environ,
            {
                "YOUTUBE_CLIENT_ID": "cid",
                "YOUTUBE_CLIENT_SECRET": "csec",
                "YOUTUBE_REFRESH_TOKEN": "rtok",
            },
        ), mock.patch("urllib.request.urlopen", side_effect=_fake_urlopen):
            ok, msg, url = _publish_youtube_official(
                fake_video,
                {"title": "Test Video Penasaran", "caption": "Deskripsi singkat", "hashtags": ["#edukasi"], "visibility": "public"},
                scheduled_at_wib=None,
                thumbnail_path=fake_thumb,
            )

        self.assertTrue(ok, msg)
        self.assertEqual(url, "https://youtube.com/watch?v=YT_VID_999")
        self.assertIn("Resumable", msg)
        self.assertIn("berhasil dipasang", msg)
        self.assertTrue(any("thumbnails/set" in u for u in calls))

    def test_unlimited_topic_refill_and_isolated_project_cycle(self) -> None:
        pipe = StudioPipeline()
        sched = SocialPublishScheduler(pipe)
        engine = UnlimitedAutopilotEngine(pipe, sched)

        # Pastikan slot prime time menghindari bentrok
        slot1 = next_available_prime_slot_wib([])
        slot2 = next_available_prime_slot_wib([{"status": "scheduled", "scheduled_at_wib": slot1}])
        self.assertNotEqual(slot1[:16], slot2[:16])

        # Jalankan 1 siklus penuh (offline mode) dan cek folder terisolasi + 3 PNG thumbnail + ilustrasi scene
        res = engine.run_one_production_cycle(force=True)
        self.assertTrue(res.get("ok"), str(res))
        rec = res["record"]
        proj_id = rec["project_id"]
        thumb_rel = rec["thumbnail_path"]
        self.assertTrue(thumb_rel and (ROOT_DIR / thumb_rel).exists())
        self.assertTrue(is_valid_raster_image_bytes((ROOT_DIR / thumb_rel).read_bytes()))

        proj_dir = OUTPUT_DIR / proj_id
        self.assertTrue((proj_dir / "blueprint.json").exists())
        scene_files = list((proj_dir / "scenes").glob("scene_*.*"))
        self.assertGreaterEqual(len(scene_files), 4)
        self.assertEqual(rec["video_style"], "cinematic_storytelling")

        # Bersihkan folder test output agar workspace tetap rapi
        shutil.rmtree(proj_dir, ignore_errors=True)

    def test_chibi_mascot_overlay_and_karaoke_ass_generation(self) -> None:
        from PIL import Image
        from backend.headless_renderer import _build_scene_karaoke_ass, _compact_pollinations_prompt
        from backend.mascot_overlay import (
            MANHWA_GESTURE_NAMES,
            MANHWA_MASCOT_CHROMA_KEY_HEX,
            build_chibi_mascot_animation_apng,
            compute_natural_blink_amount,
            compute_organic_speech_mouth_level,
            get_manhwa_mascot_prompt_pack,
            render_chibi_mascot_frame,
            resolve_manhwa_gesture,
            smooth_mouth_envelope,
        )

        # Verifikasi kurva kedipan asimetris & smoothing lip-sync natural
        self.assertEqual(compute_natural_blink_amount(1.0), 0.0)
        self.assertGreater(compute_natural_blink_amount(3.325), 0.85)
        self.assertGreater(compute_natural_blink_amount(15.10), 0.60)
        self.assertGreater(compute_organic_speech_mouth_level(0.45), 0.10)
        self.assertLess(compute_organic_speech_mouth_level(1.61), 0.08)
        smoothed = smooth_mouth_envelope([0.0, 0.9, 0.9, 0.0, 0.0, 0.0])
        self.assertGreater(smoothed[1], 0.45)  # Attack cepat
        self.assertGreater(smoothed[3], 0.35)  # Release lembut (tidak langsung jatuh 0)
        self.assertLess(smoothed[5], smoothed[3])

        # Verifikasi 6 gesture dinamis anti-monoton (point, crossed, thinking, idea, thumbsup, shocked)
        self.assertEqual(len(MANHWA_GESTURE_NAMES), 6)
        self.assertEqual(resolve_manhwa_gesture("shocked"), "shocked")
        self.assertEqual(resolve_manhwa_gesture("curious"), "thinking")
        self.assertEqual(resolve_manhwa_gesture("idea"), "idea")
        self.assertEqual(resolve_manhwa_gesture("authoritative", 0), "crossed")
        self.assertEqual(resolve_manhwa_gesture("enthusiastic", 0), "thumbsup")
        for g in MANHWA_GESTURE_NAMES:
            gf = render_chibi_mascot_frame(size_w=240, size_h=320, gesture=g)
            self.assertEqual(gf.size, (240, 320))
            self.assertEqual(gf.mode, "RGBA")

        # Verifikasi paket prompt AI Image/Video Korean Manhwa v4.0
        pack = get_manhwa_mascot_prompt_pack("ALBET STUDIO", motion_strength=0.40)
        self.assertEqual(pack["style"], "korean_manhwa_v4")
        self.assertIn("High-end Korean manhwa webtoon character art", pack["base_image_prompt"])
        self.assertIn("ALBET STUDIO", pack["base_image_prompt"])
        self.assertIn("chibi, big head, childish, blush", pack["negative_prompt"])
        self.assertIn("fluid 24fps motion", pack["motion_prompt"])
        self.assertGreaterEqual(pack["motion_strength"], 0.30)
        self.assertLessEqual(pack["motion_strength"], 0.50)
        self.assertEqual(pack["fps"], 24)
        self.assertEqual(pack["chroma_key_hex"], MANHWA_MASCOT_CHROMA_KEY_HEX)

        frame = render_chibi_mascot_frame(size_w=320, size_h=410, emotion="enthusiastic", mouth_level=0.8)
        self.assertEqual(frame.size, (320, 410))
        self.assertEqual(frame.mode, "RGBA")

        chroma_frame = render_chibi_mascot_frame(
            size_w=320,
            size_h=410,
            emotion="conversational",
            mouth_level=0.0,
            chroma_bg_hex=MANHWA_MASCOT_CHROMA_KEY_HEX,
        )
        self.assertEqual(chroma_frame.getpixel((2, 2))[:3], (0, 177, 64))

        apng_path = build_chibi_mascot_animation_apng(
            self._tmp / "mascot_test.png",
            emotion="curious",
            facing_dir=-1,
            channel_name="ALBET STUDIO",
            size_w=260,
            size_h=332,
            fps=24,
        )
        self.assertIsNotNone(apng_path)
        assert apng_path is not None
        self.assertTrue(apng_path.exists())
        self.assertTrue(is_valid_raster_image_bytes(apng_path.read_bytes()))
        with Image.open(apng_path) as anim_im:
            self.assertEqual(getattr(anim_im, "n_frames", 1), 24)

        from backend.headless_renderer import (
            _build_scene_karaoke_ass,
            _compact_pollinations_prompt,
            export_project_srt,
        )
        ass_path = _build_scene_karaoke_ass(
            self._tmp / "karaoke_test.ass",
            "Ini contoh subtitle karaoke kuning yang sinkron dengan narasi Ghibli",
            duration_sec=6.0,
            width=1920,
            height=1080,
            subtitle_style="clean_longform",
            accent_hex="#FFD600",
        )
        ass_text = ass_path.read_text(encoding="utf-8")
        self.assertIn("Style: Karaoke", ass_text)
        self.assertIn("&H0000D6FF", ass_text)  # #FFD600 dalam ASS BGR
        self.assertIn("\\k", ass_text)

        # Uji preset dynamic_shorts (9:16, huruf kapital, safe-zone >20% bawah, scale pulse 110%)
        shorts_ass = _build_scene_karaoke_ass(
            self._tmp / "karaoke_shorts.ass",
            "Gaji lima juta cepat habis kalau bocor halus setiap hari",
            duration_sec=4.5,
            width=1080,
            height=1920,
            subtitle_style="dynamic_shorts",
            accent_hex="#00E5FF",
        )
        shorts_text = shorts_ass.read_text(encoding="utf-8")
        self.assertIn("&H00FFE500", shorts_text)  # #00E5FF cyan ALBET STUDIO
        self.assertIn("\\fscx110\\fscy110", shorts_text)

        # Uji ekspor softsub .srt bersih untuk YouTube Closed Captions
        srt_out = export_project_srt(
            {
                "config": {"resolution": {"width": 1920, "height": 1080}, "subtitle_style": "clean_longform"},
                "audio": {"word_timestamps": []},
                "scenes": [
                    {
                        "start_sec": 0.0,
                        "end_sec": 4.2,
                        "narration": "Cara mengatur gaji lima juta agar tidak habis sebelum akhir bulan.",
                    }
                ],
            },
            self._tmp / "captions.srt",
        )
        srt_text = srt_out.read_text(encoding="utf-8")
        self.assertIn("1\n00:00:00,000 --> ", srt_text)
        self.assertNotIn("{\\k", srt_text)

        compact = _compact_pollinations_prompt("Single full-bleed standalone 16:9 widescreen illustration. Art style: Studio Ghibli warm golden hour. " + ("detail " * 100))
        self.assertLessEqual(len(compact), 460)
        self.assertIn("no text", compact.lower())

    def test_language_styles_and_indonesian_vo_pronunciation_sync(self) -> None:
        from backend.pipeline import (
            LANGUAGE_STYLE_PROFILES,
            normalize_indonesian_tts_pronunciation,
            sanitize_direct_copy,
        )

        for key in ("sehari_hari", "santai_hangat", "gaul", "formal"):
            self.assertIn(key, LANGUAGE_STYLE_PROFILES)
            self.assertTrue(LANGUAGE_STYLE_PROFILES[key]["tts_rate"])
            self.assertTrue(LANGUAGE_STYLE_PROFILES[key]["tts_pitch"])

        spoken = normalize_indonesian_tts_pronunciation(
            "Saldo Rp300.000 tinggal 15% krn scroll YouTube, AI, burnout, mindset & deadline 24/7."
        )
        self.assertIn("300 ribu rupiah", spoken)
        self.assertIn("15 persen", spoken)
        self.assertIn("karena", spoken)
        self.assertIn("skrol Yutub", spoken)
        self.assertIn("E Ai", spoken)
        self.assertIn("bern-aut", spoken)
        self.assertIn("mainset", spoken)
        self.assertIn("dedlain", spoken)
        self.assertIn("dua puluh empat jam sehari", spoken)

        cleaned = sanitize_direct_copy(
            "Di era digital saat ini, kita menavigasi tantangan bukan hanya soal uang, tapi juga mindset."
        )
        self.assertNotIn("di era digital", cleaned.lower())
        self.assertNotIn("menavigasi tantangan", cleaned.lower())
        self.assertNotIn("bukan hanya", cleaned.lower())

    def test_scene_prompt_director_sanitizer_and_global_locks(self) -> None:
        from backend.scene_prompt_director import (
            GLOBAL_NEGATIVE_PROMPT,
            GLOBAL_STYLE_SUFFIX,
            SCENE_DIRECTOR_SYSTEM_PROMPT,
            build_deterministic_scene_direction,
            parse_and_validate_scene_director_json,
            sanitize_image_prompt,
        )

        # 1. System prompt harus memuat aturan metafora konkret, struktur 4 bagian, safe-zone, dan anti-teks
        self.assertIn("gaji bocor", SCENE_DIRECTOR_SYSTEM_PROMPT.lower())
        self.assertIn("glowing screen with abstract blurred shapes, no readable text", SCENE_DIRECTOR_SYSTEM_PROMPT)
        self.assertIn("bottom-right corner", SCENE_DIRECTOR_SYSTEM_PROMPT.lower())

        # 2. Global style suffix & negative prompt persis sesuai spesifikasi
        self.assertTrue(GLOBAL_STYLE_SUFFIX.startswith(", modern Korean manhwa webtoon background art style"))
        self.assertIn("gibberish text", GLOBAL_NEGATIVE_PROMPT)
        self.assertIn("deformed hands, extra fingers", GLOBAL_NEGATIVE_PROMPT)
        self.assertIn("split screen, collage", GLOBAL_NEGATIVE_PROMPT)

        # 3. Sanitizer menghapus tanda kutip, mengganti chart/close-up tangan, menjaga panjang, & menempel GLOBAL_STYLE_SUFFIX
        dirty = 'Close-up of hands holding "GAJI BOCOR" next to a glowing financial chart monitor'
        sanitized = sanitize_image_prompt(dirty)
        self.assertNotIn('"', sanitized)
        self.assertNotIn("financial chart monitor", sanitized.lower())
        self.assertIn("glowing screen with abstract blurred shapes, no readable text", sanitized.lower())
        self.assertTrue(sanitized.endswith(GLOBAL_STYLE_SUFFIX))
        self.assertIn("off-center composition", sanitized.lower())

        # 4. Validator JSON Scene Director
        raw_llm = '```json\n{"scene_id": "scene-02", "visual_concept": "Dompet kosong", "image_prompt": "medium wide shot of an empty wallet on wooden desk, dim lighting"}\n```'
        parsed = parse_and_validate_scene_director_json(raw_llm)
        self.assertIsNotNone(parsed)
        assert parsed is not None
        self.assertEqual(parsed["scene_id"], "scene-02")
        self.assertEqual(parsed["visual_concept"], "Dompet kosong")
        self.assertIn("empty wallet", parsed["image_prompt"])
        self.assertIsNone(parse_and_validate_scene_director_json("not valid json"))

        # 5. Kontinuitas 1 scene sebelumnya
        s1 = build_deterministic_scene_direction("scene-01", "Pagi yang cerah saat produktivitas mulai terjaga", "Produktivitas Pagi", "16:9", "hook")
        s2 = build_deterministic_scene_direction("scene-02", "Langkah kecil harian mulai terasa hasilnya", "Produktivitas Pagi", "16:9", "payoff", previous_scene=s1)
        self.assertIn("morning", s2["image_prompt"].lower())
        self.assertTrue(s2["image_prompt"].endswith(GLOBAL_STYLE_SUFFIX))

    def test_autopilot_24h_matches_studio_lab_quality_profile(self) -> None:
        from backend.autopilot_daemon import DEFAULT_AUTOPILOT_CONFIG
        from backend.pipeline import LANGUAGE_STYLE_PROFILES
        from backend.scene_prompt_director import GLOBAL_STYLE_SUFFIX

        # Semua gaya bahasa Lab tersedia di backend 24 Jam
        for key in ("tongkrongan_cerdas", "sehari_hari", "santai_hangat", "sarkas_halus", "storyteller_malam", "bestie_analogi", "formal_netral"):
            self.assertIn(key, LANGUAGE_STYLE_PROFILES)

        # Default config 24 Jam identik kualitasnya dengan Studio Lab
        self.assertEqual(DEFAULT_AUTOPILOT_CONFIG["color_grade"], "kodak_warm")
        self.assertEqual(DEFAULT_AUTOPILOT_CONFIG["subtitle_accent_hex"], "#FFD600")
        self.assertTrue(DEFAULT_AUTOPILOT_CONFIG["enable_mascot"])
        self.assertTrue(DEFAULT_AUTOPILOT_CONFIG["enable_voice_eq"])
        self.assertTrue(DEFAULT_AUTOPILOT_CONFIG["enable_sfx"])
        self.assertTrue(DEFAULT_AUTOPILOT_CONFIG["enable_crossfade"])
        self.assertFalse(DEFAULT_AUTOPILOT_CONFIG["show_progress_bar"])

        # Prompt thumbnail 24 Jam juga terkunci GLOBAL_STYLE_SUFFIX agar seragam dengan maskot Manhwa Lab
        t_prompt = build_curiosity_thumbnail_prompt(
            theme="Cara Mengatur Gaji 5 Juta Anti Bocor Halus",
            narration="Gaji bocor halus tiap bulan.",
            video_style="cinematic_storytelling",
            aspect_ratio="16:9",
        )
        self.assertTrue(t_prompt.endswith(GLOBAL_STYLE_SUFFIX))

    def test_video_link_script_cloner_validation_and_parsers(self) -> None:
        from backend.script_cloner import (
            _clean_subtitle_text,
            detect_video_platform,
            extract_youtube_video_id,
            is_safe_public_video_url,
        )

        self.assertEqual(detect_video_platform("https://www.youtube.com/shorts/aBcDeFgHiJk"), "youtube")
        self.assertEqual(detect_video_platform("https://www.tiktok.com/@albet/video/12345"), "tiktok")
        self.assertEqual(detect_video_platform("https://www.instagram.com/reel/XYZ999/"), "instagram")
        self.assertEqual(extract_youtube_video_id("https://youtu.be/aBcDeFgHiJk"), "aBcDeFgHiJk")

        ok_pub, _ = is_safe_public_video_url("https://www.youtube.com/watch?v=aBcDeFgHiJk")
        ok_loc, _ = is_safe_public_video_url("http://127.0.0.1:8000/internal")
        ok_priv, _ = is_safe_public_video_url("http://192.168.1.10/video.mp4")
        self.assertTrue(ok_pub)
        self.assertFalse(ok_loc)
        self.assertFalse(ok_priv)

        xml = '<transcript><text start="0">Gaji &amp; tabungan</text><text start="2">Gaji &amp; tabungan</text><text start="3">bocor halus</text></transcript>'
        self.assertEqual(_clean_subtitle_text(xml), "Gaji & tabungan bocor halus")

    def test_subtitle_vo_sync_alignment_karaoke_gaps_and_zero_drift_xfade(self) -> None:
        from backend.headless_renderer import (
            _build_scene_karaoke_ass,
            _estimate_id_word_weight,
            compute_zero_drift_xfade_plan,
        )
        from backend.pipeline import align_spoken_boundaries_to_display_words

        # 1) Bobot suku kata Indonesia akurat untuk Rupiah, persen, rasio, & akronim
        self.assertGreater(_estimate_id_word_weight("Rp300.000"), _estimate_id_word_weight("gaji") * 2.5)
        self.assertGreater(_estimate_id_word_weight("15%"), _estimate_id_word_weight("dua"))
        self.assertGreater(_estimate_id_word_weight("UMKM"), _estimate_id_word_weight("dan"))

        # 2) Penyelarasan WordBoundary (teks pelafalan) kembali ke teks layar rapi (Rp300.000, 15%, AI)
        display_text = "Gaji Rp300.000 habis 15% untuk AI."
        spoken_bounds = [
            {"word": "Gaji", "start": 0.10, "end": 0.42},
            {"word": "300", "start": 0.46, "end": 0.80},
            {"word": "ribu", "start": 0.82, "end": 1.05},
            {"word": "rupiah", "start": 1.06, "end": 1.48},
            {"word": "habis", "start": 1.55, "end": 1.90},
            {"word": "15", "start": 1.95, "end": 2.30},
            {"word": "persen", "start": 2.32, "end": 2.70},
            {"word": "untuk", "start": 2.75, "end": 3.05},
            {"word": "E", "start": 3.08, "end": 3.22},
            {"word": "Ai", "start": 3.24, "end": 3.55},
        ]
        aligned = align_spoken_boundaries_to_display_words(display_text, spoken_bounds, 3.80)
        self.assertEqual([w["word"] for w in aligned], ["Gaji", "Rp300.000", "habis", "15%", "untuk", "AI."])
        # Rp300.000 harus mencakup rentang "300 ribu rupiah" (0.46..1.48)
        self.assertAlmostEqual(aligned[1]["start"], 0.46, places=2)
        self.assertAlmostEqual(aligned[1]["end"], 1.48, places=2)
        # AI. harus mencakup rentang "E Ai" (3.08..3.55)
        self.assertAlmostEqual(aligned[5]["start"], 3.08, places=2)
        self.assertAlmostEqual(aligned[5]["end"], 3.55, places=2)
        # Monoton & tidak tumpang tindih
        for i in range(1, len(aligned)):
            self.assertGreaterEqual(aligned[i]["start"], aligned[i - 1]["end"])

        # 3) Karaoke ASS menghormati jeda napas antar-kata dan tidak membuat chunk bertabrakan
        gapped_wts = [
            {"word": "Stop", "start": 0.10, "end": 0.40},
            {"word": "boros,", "start": 0.42, "end": 0.78},
            {"word": "mulai", "start": 1.45, "end": 1.80},  # Jeda 0.67s -> pecah chunk baru!
            {"word": "nabung", "start": 2.10, "end": 2.50},  # Jeda 0.30s dalam 1 chunk -> tag {\k30}
            {"word": "sekarang.", "start": 2.52, "end": 3.10},
        ]
        ass_path = _build_scene_karaoke_ass(
            self._tmp / "synced_gap_test.ass",
            "Stop boros, mulai nabung sekarang.",
            duration_sec=3.5,
            width=1080,
            height=1920,
            subtitle_style="dynamic_shorts",
            word_timestamps=gapped_wts,
        )
        dialogues = [
            ln for ln in ass_path.read_text(encoding="utf-8").splitlines() if ln.startswith("Dialogue:")
        ]
        self.assertGreaterEqual(len(dialogues), 2)
        # Chunk kedua harus menyisipkan gap tag {\k30} sebelum "NABUNG"
        self.assertTrue(any("{\\k30}" in d for d in dialogues), f"Tag jeda karaoke tidak ditemukan: {dialogues}")

        # 4) Rencana xfade nol-drift (total durasi & offset scene 100% akurat 0ms drift)
        plan = compute_zero_drift_xfade_plan([4.0, 5.0, 3.5], xfade_dur=0.28)
        self.assertTrue(plan["use_xfade"])
        self.assertEqual(plan["clip_render_durs"], [4.28, 5.28, 3.5])
        self.assertEqual(plan["offsets"], [4.0, 9.0])
        self.assertEqual(plan["expected_total_dur"], 12.5)
        # Verifikasi total durasi aktual rantai xfade = offset_terakhir + clip_terakhir
        actual_xfade_total = plan["offsets"][-1] + plan["clip_render_durs"][-1]
        self.assertAlmostEqual(actual_xfade_total, 12.5, places=3)


if __name__ == "__main__":
    unittest.main()
