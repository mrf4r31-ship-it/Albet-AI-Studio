import {
  BANNED_AI_CLICHES,
  compactSafeZoneOnScreenText,
  polishScenesAntiAi,
  toSpokenTtsText,
} from "./anti-ai-rules.ts";
import {
  COLOR_GRADE_OPTIONS,
  DEFAULT_BRAND_MASCOT_CONFIG,
  DEFAULT_CINEMATIC_CONFIG,
  EDITING_STYLE_OPTIONS,
  MASCOT_CHARACTER_OPTIONS,
  VISUAL_STYLE_OPTIONS,
  isValidColorGradePreset,
  isValidEditingStylePreset,
  isValidVisualStyleMode,
  normalizeBrandMascotConfig,
  normalizeCinematicConfig,
  resolveActiveMascotCharacter,
  resolveEditingStyleBehavior,
} from "./cinematic-types.ts";
import { CONTENT_PRESETS, getContentPresetById } from "./content-presets.ts";
import {
  clearDiscoveredGeminiModelsCache,
  generateScriptWithGemini,
} from "./gemini-client.ts";
import { buildGeminiTtsStyleInstruction } from "./gemini-tts-client.ts";
import { TaskEventLog } from "./task-event-log.ts";
import { TaskOrchestrator } from "./task-orchestrator.ts";
import { TaskStore } from "./task-store.ts";
import {
  buildEdgeSsmlBody,
  normalizeIndonesianTtsPronunciation,
  parseVoiceDirectionCues,
} from "./voice-emotion.ts";
import { buildHookAlternatives } from "./workers/scriptwriter.worker.ts";
import { getSceneGradientPreset } from "../features/office/video-canvas-renderer.ts";

let passed = 0;
let failed = 0;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function runCase(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

await runCase(
  "Preset visual & color grade baru (golden_cinema, vibrant_pop, noir_thriller) dan profil FX lengkap di seluruh 13 preset",
  () => {
    assert(
      isValidColorGradePreset("golden_cinema") &&
        isValidColorGradePreset("vibrant_pop") &&
        isValidColorGradePreset("noir_thriller"),
      "3 color grade sinematik baru harus valid",
    );
    assert(
      COLOR_GRADE_OPTIONS.length === 8,
      `Harus ada 8 opsi color grade (7 grade + none), aktual: ${COLOR_GRADE_OPTIONS.length}`,
    );

    assert(
      getSceneGradientPreset(0, "crimson-noir").id === "crimson-noir" &&
        getSceneGradientPreset(0, "golden-archive").id === "golden-archive" &&
        getSceneGradientPreset(0, "studio-coral").id === "studio-coral",
      "3 gradien visual baru harus tersedia di SCENE_GRADIENT_PRESETS",
    );

    for (const preset of CONTENT_PRESETS) {
      assert(
        isValidColorGradePreset(preset.colorGrade),
        `Color grade preset ${preset.id} harus valid`,
      );
      assert(
        preset.visualFxProfile.handheldStrength >= 0.25 &&
          preset.visualFxProfile.filmGrainStrength >= 0.15 &&
          preset.visualFxProfile.jCutOverlapMs >= 100,
        `visualFxProfile preset ${preset.id} harus berada pada nilai organik berkualitas`,
      );
      assert(
        Boolean(preset.recommendedSubtitleStyle) &&
          Boolean(preset.recommendedGeminiVoice) &&
          Boolean(preset.recommendedNeuralVoice),
        `Preset ${preset.id} harus mendefinisikan subtitleStyle & rekomendasi karakter suara`,
      );
    }

    const log = new TaskEventLog();
    const store = new TaskStore(log);
    const orchestrator = new TaskOrchestrator(store);
    const plan = orchestrator.createProductionPlan({
      topic: "Misteri Pintu Kos Nomor 13",
      durationSeconds: 60,
      tone: "storytelling",
      format: "voice",
      contentPresetId: "horor_misteri",
    });

    const media = orchestrator.getProjectArtifacts(plan.projectId)?.mediaConfig;
    const horor = getContentPresetById("horor_misteri")!;
    assert(
      media?.cinematic?.colorGrade === "noir_thriller" &&
        media?.cinematic?.subtitleStyle === horor.recommendedSubtitleStyle &&
        media?.cinematic?.filmGrainStrength === horor.visualFxProfile.filmGrainStrength &&
        media?.geminiVoiceName === "Charon" &&
        media?.neuralVoiceId === "id-ID-ArdiNeural",
      "TaskOrchestrator harus menerapkan seluruh profil visual & suara preset ke mediaConfig",
    );
  },
);

await runCase(
  "Peningkatan Anti-AI Rules: klise baru, Safe Zone <= 7 kata, diversifikasi layout, & fonetik kreator Indonesia",
  () => {
    assert(
      BANNED_AI_CLICHES.length >= 35,
      `Daftar klise AI Indonesia harus diperkaya >= 35 pola, aktual: ${BANNED_AI_CLICHES.length}`,
    );
    assert(
      compactSafeZoneOnScreenText("Satu dua tiga empat lima enam tujuh delapan", 6) ===
        "Satu dua tiga empat lima enam",
      "compactSafeZoneOnScreenText harus memadatkan teks layar ke batas aman",
    );

    const spoken = toSpokenTtsText("Optimasi CTR, API, dan B-Roll naik 3x lipat!");
    assert(
      spoken.includes("C T R") &&
        spoken.includes("A P I") &&
        spoken.includes("bi-rol") &&
        spoken.includes("3 kali"),
      `Fonetik TTS kreator harus ramah pelafalan: "${spoken}"`,
    );

    const polished = polishScenesAntiAi([
      {
        sceneNumber: 1,
        label: "Hook",
        durationSeconds: 4,
        narration: "Di dunia yang serba cepat, hal ini dikarenakan kita lupa fokus.",
        onScreenText: "Ini Adalah Teks Layar Yang Terlalu Panjang Sekali Untuk Safe Zone",
        visualCue: "Hook",
        layoutType: "fullscreen",
      },
      {
        sceneNumber: 2,
        label: "Isi",
        durationSeconds: 10,
        narration: "Langkah cepat: matikan notifikasi, pakai timer 25 menit, catat hasil.",
        onScreenText: "Fokus Kerja",
        visualCue: "Isi",
        layoutType: "fullscreen",
      },
      {
        sceneNumber: 3,
        label: "Penutup",
        durationSeconds: 6,
        narration: "Sebagai penutup, coba langkah pertama hari ini!",
        onScreenText: "Coba Hari Ini",
        visualCue: "CTA",
        layoutType: "fullscreen",
      },
    ]);

    assert(
      polished.totalClichesFixed >= 3 &&
        polished.safeZoneFixedCount === 1 &&
        polished.layoutDiversified === true,
      `polishScenesAntiAi harus memperbaiki klise, Safe Zone, dan variasi layout (${JSON.stringify(polished)})`,
    );
    const distinctLayouts = new Set(polished.scenes.map((s) => s.layoutType));
    assert(
      distinctLayouts.size >= 2,
      "Setelah polish, video >= 3 scene wajib memiliki minimal 2 variasi layout",
    );
  },
);

await runCase(
  "Gemini Scriptwriter mem-parse field kreatif per-scene (voiceEmotion, layoutType, slidePoints, sfxTrigger) & menyaring klise otomatis",
  async () => {
    clearDiscoveredGeminiModelsCache();
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/models")) {
        return new Response(
          JSON.stringify({
            models: [
              {
                name: "models/gemini-2.5-flash",
                supportedGenerationMethods: ["generateContent"],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      const payload = {
        hooks: [
          {
            id: "hook_1",
            angle: "Open loop",
            text: "Kenapa otak langsung lelah setelah 5 menit scroll?",
            estimatedSeconds: 4,
          },
          {
            id: "hook_2",
            angle: "Kontras",
            text: "Bukan malas—ini mekanisme dopamin yang jarang dibahas.",
            estimatedSeconds: 4,
          },
          {
            id: "hook_3",
            angle: "Janji hasil",
            text: "3 langkah 2 menit untuk reset fokusmu hari ini.",
            estimatedSeconds: 4,
          },
        ],
        scenes: [
          {
            sceneNumber: 1,
            label: "Hook Pembuka",
            durationSeconds: 5,
            narration: "Di era digital saat ini, kenapa otak gampang lelah saat scroll?",
            onScreenText: "Otak Lelah Karena Kebanyakan Scroll Tanpa Henti Setiap Hari",
            visualCue: "Close-up seseorang menatap layar ponsel malam hari (person smartphone glow night)",
            voiceEmotion: "curious",
            voiceDirection: "Penasaran dengan intonasi naik di pertanyaan",
            layoutType: "fullscreen",
            sfxTrigger: "sub_drop",
          },
          {
            sceneNumber: 2,
            label: "Mekanisme Otak",
            durationSeconds: 15,
            narration: "Setiap guliran memberi lonjakan dopamin singkat yang menguras fokus.",
            onScreenText: "Efek Dopamin Instan",
            visualCue: "Ilustrasi otak dengan kilatan sinyal cepat (brain neural sparks)",
            voiceEmotion: "conversational",
            voiceDirection: "Santai menjelaskan analogi harian",
            layoutType: "infographic_slide",
            slidePoints: ["Dopamin naik cepat", "Fokus turun drastis", "Solusi jeda 2 menit"],
            sfxTrigger: "soft_pop",
          },
          {
            sceneNumber: 3,
            label: "Payoff & Diskusi",
            durationSeconds: 10,
            narration: "Taruh ponsel di luar jangkauan 20 menit. Jam berapa kamu paling sering ke-distract?",
            onScreenText: "Reset Fokus 20 Menit",
            visualCue: "Meja kerja rapi tanpa ponsel (clean desk workspace)",
            voiceEmotion: "authoritative",
            voiceDirection: "Tegas hangat saat menutup",
            layoutType: "notes_callout",
            sfxTrigger: "sparkle_chime",
          },
        ],
      };

      return new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: JSON.stringify(payload) }] } },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const result = await generateScriptWithGemini(
      {
        topic: "Kenapa Otak Lelah Saat Scroll",
        durationSeconds: 30,
        tone: "edukatif",
        format: "voice",
        contentPresetId: "animasi_edukasi",
      },
      { apiKey: "AIzaSyQualityUpgradeTestKey12345", fetchImpl: mockFetch },
    );

    assert(
      !result.scenes[0].narration.toLowerCase().includes("di era digital saat ini"),
      "Narasi hasil Gemini harus otomatis bersih dari klise AI",
    );
    assert(
      result.scenes[0].onScreenText.split(/\s+/).length <= 7,
      "onScreenText hasil Gemini harus dipadatkan ke Safe Zone <= 7 kata",
    );
    assert(
      result.scenes[1].layoutType === "infographic_slide" &&
        result.scenes[1].slidePoints?.length === 3 &&
        result.scenes[1].voiceEmotion === "conversational" &&
        result.scenes[1].sfxTrigger === "soft_pop",
      "Field kreatif per-scene (layoutType, slidePoints, voiceEmotion, sfxTrigger) harus ter-parse utuh",
    );

    // Cek hook preset-aware di scriptwriter DEMO
    const hororHooks = buildHookAlternatives({
      topic: "Ketukan Pintu Jam 3",
      durationSeconds: 60,
      tone: "storytelling",
      format: "voice",
      contentPresetId: "horor_misteri",
    });
    assert(
      hororHooks.length === 3 &&
        hororHooks[0].angle.toLowerCase().includes("misteri"),
      "buildHookAlternatives harus menghasilkan hook khusus sesuai preset",
    );
  },
);

await runCase(
  "Voice Over: pelafalan SSML Indonesia, jeda mikro em-dash/semicolon, cue arah suara genre, & prompt Gemini TTS",
  () => {
    const pron = normalizeIndonesianTtsPronunciation(
      "Pakai API dan B-Roll biar CTR UMKM naik 2x!",
    );
    assert(
      pron.includes("A P I") &&
        pron.includes("bi-rol") &&
        pron.includes("C T R") &&
        pron.includes("U M K M") &&
        pron.includes("2 kali"),
      `normalizeIndonesianTtsPronunciation tidak sesuai: "${pron}"`,
    );

    const ssml = buildEdgeSsmlBody(
      "Awalnya santai — eh malah makin seru; lihat B-Roll ini!",
      "enthusiastic",
      true,
      "Spontan dengan jeda sebelum punchline",
    );
    assert(
      ssml.includes('<break time="') && ssml.includes("bi-rol"),
      `buildEdgeSsmlBody harus menyisipkan break untuk em-dash/semicolon dan merapikan pelafalan: "${ssml}"`,
    );

    const horrorCues = parseVoiceDirectionCues("Misterius mencekam penuh jeda");
    assert(
      horrorCues.slowOrCalm && horrorCues.extraPause,
      "parseVoiceDirectionCues harus mengenali kata kunci genre horor/misterius",
    );

    const instruction = buildGeminiTtsStyleInstruction(
      "storytelling",
      "curious",
      "Pelan penuh jeda dramatis",
    );
    assert(
      instruction.includes("ritme napas") &&
        instruction.includes("tanpa terburu-buru"),
      "Instruksi Gemini TTS harus menyertakan arahan ritme napas & artikulasi akhir kalimat",
    );
  },
);

await runCase(
  "Gaya Visual (6 opsi) & Gaya Editing (7 opsi termasuk Komik Maskot) tervalidasi, tersimpan normal, & menghasilkan perilaku bersih anti-tabrakan",
  () => {
    assert(
      VISUAL_STYLE_OPTIONS.length === 6 && EDITING_STYLE_OPTIONS.length === 7,
      "Harus ada 6 Gaya Visual dan 7 Gaya Editing",
    );
    assert(
      isValidVisualStyleMode("ai_illustration") &&
        isValidVisualStyleMode("pexels_broll") &&
        isValidEditingStylePreset("clean_viral") &&
        isValidEditingStylePreset("story_illustration") &&
        isValidEditingStylePreset("comic_mascot"),
      "Validator Gaya Visual & Gaya Editing harus menerima nilai valid",
    );

    const cfg = normalizeCinematicConfig({
      visualStyle: "ai_illustration",
      editingStyle: "comic_mascot",
      puppetPreset: "chibi_comic",
      brandMascot: {
        channelName: "ilmu lidi",
        shirtColor: "#2563EB",
        hairColor: "#111827",
        accessory: "backpack",
        viralLetterboxFrame: true,
        partLabel: "part 4",
      },
    });
    assert(
      cfg.visualStyle === "ai_illustration" &&
        cfg.editingStyle === "comic_mascot" &&
        cfg.puppetPreset === "chibi_comic" &&
        cfg.brandMascot?.channelName === "ILMU LIDI" &&
        cfg.brandMascot?.partLabel === "PART 4" &&
        cfg.brandMascot?.viralLetterboxFrame === true,
      "normalizeCinematicConfig harus mempertahankan visualStyle, comic_mascot, chibi_comic & brandMascot",
    );

    const cleanViral = resolveEditingStyleBehavior("clean_viral", "pexels_broll");
    assert(
      cleanViral.framelessHeadline &&
        cleanViral.framelessSubtitle &&
        !cleanViral.showTopChapterTag &&
        !cleanViral.showWatermarkInVideo &&
        cleanViral.suppressParticlesOnMedia,
      "Gaya Clean Viral harus bersih tanpa kotak berat, tanpa HUD debug, dan bebas partikel di atas video",
    );

    const story = resolveEditingStyleBehavior("story_illustration", "ai_illustration");
    assert(
      story.hideMiddleSceneHeadline && story.framelessSubtitle,
      "Gaya Fokus Ilustrasi harus menyembunyikan judul di scene tengah agar gambar ilustrasi tampil penuh",
    );

    // Verifikasi Sistem Pemilih Karakter (Default: Karakter 1 Albet Manhwa Baru vs Karakter 2 Albet Classic Lama)
    assert(
      MASCOT_CHARACTER_OPTIONS.length === 2 &&
        MASCOT_CHARACTER_OPTIONS[0].id === "manhwa" &&
        MASCOT_CHARACTER_OPTIONS[1].id === "classic",
      "MASCOT_CHARACTER_OPTIONS wajib menyediakan 2 opsi: manhwa (Default) dan classic (Lama)",
    );
    assert(
      DEFAULT_BRAND_MASCOT_CONFIG.characterId === "manhwa" &&
        DEFAULT_CINEMATIC_CONFIG.puppetPreset === "chibi_comic" &&
        resolveActiveMascotCharacter(DEFAULT_CINEMATIC_CONFIG) === "manhwa",
      "Default proyek baru wajib memakai Karakter 1: Albet Manhwa (Baru)",
    );
    const classicByPreset = normalizeCinematicConfig({
      puppetPreset: "creator_hoodie",
      brandMascot: { ...DEFAULT_BRAND_MASCOT_CONFIG, characterId: "classic" },
    });
    assert(
      resolveActiveMascotCharacter(classicByPreset) === "classic" &&
        normalizeBrandMascotConfig({ characterId: "classic" }).characterId === "classic" &&
        normalizeBrandMascotConfig({}).characterId === "manhwa",
      "Switching antara Karakter 1 (Manhwa) dan Karakter 2 (Classic) harus tervalidasi & tersimpan di state",
    );
  },
);

console.log(
  `\nRingkasan verifikasi Peningkatan Preset Visual, Naskah & Voice Over: ${passed} lulus, ${failed} gagal.`,
);
if (failed > 0) {
  throw new Error(`${failed} kasus uji quality-upgrades gagal.`);
}
