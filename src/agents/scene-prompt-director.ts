/**
 * Albet AI Studio — LLM Scene Director, Visual Metaphor Translator, & Prompt Sanitizer (TypeScript).
 *
 * Menyelaraskan seluruh ilustrasi scene dengan narasi dan estetika maskot Manhwa ALBET STUDIO:
 * 1. Penerjemah narasi abstrak -> 1 adegan fisik konkret (metafora visual) dengan struktur wajib:
 *    [Camera Shot & Framing] + [Main Subject & Action] + [Environment/Setting] + [Lighting & Mood]
 * 2. Kontinuitas antar-scene: menyertakan konteks 1 scene sebelumnya saat membuat prompt scene berikutnya.
 * 3. Anti-bug & anti-artefak: nol teks/angka/grafik berangka, hindari close-up tangan/jari & kerumunan rapat,
 *    safe-zone off-center (subjek utama kiri/tengah-atas, ruang gelap bersih kanan-bawah untuk maskot
 *    dan area bawah untuk subtitle).
 * 4. Global Style Lock (GLOBAL_STYLE_SUFFIX) & Negative Prompt (GLOBAL_NEGATIVE_PROMPT) otomatis.
 * 5. Validasi JSON ketat ({"scene_id", "visual_concept", "image_prompt"}) + sanitasi tanda kutip & panjang prompt.
 */

import {
  DEFAULT_GEMINI_MODEL,
  GEMINI_API_BASE_URL,
  getGeminiApiKey,
  type GeminiStorageLike,
} from "./gemini-client.ts";
import { resolveSafeFetch } from "./safe-fetch.ts";
import type { VideoAspectRatio } from "./workers/scriptwriter.worker.ts";

// Suffix kualitas netral (tanpa paksaan gaya manhwa/dark moody agar tidak menimpa pilihan dropdown user)
export const GLOBAL_STYLE_SUFFIX =
  ", clean composition, high detail, no text, no watermark";

export const GLOBAL_NEGATIVE_PROMPT =
  "text, letters, numbers, watermark, signature, logo, gibberish text, deformed hands, extra fingers, mutated anatomy, extra limbs, distorted face, blurry, lowres, cluttered composition, split screen, collage, bad perspective";

export const SAFE_ZONE_COMPOSITION_DIRECTIVE =
  "off-center composition with the single main focal subject placed on the left or upper-center, leaving clean unobstructed negative space in the bottom-right corner and bottom area";

export const SCENE_DIRECTOR_MIN_PROMPT_CHARS = 55;
export const SCENE_DIRECTOR_MAX_BODY_CHARS = 580;

export const SCENE_DIRECTOR_SYSTEM_PROMPT = [
  "You are the Lead Visual Scene Director for ALBET STUDIO.",
  "Translate each Indonesian narration segment and video topic into ONE concrete, visually evocative physical scene in English that directly reflects the topic and matches the user's selected art style and lighting mood.",
  "",
  "MANDATORY RULES:",
  "1. VISUAL METAPHOR & CONCRETE PHYSICAL SCENE ONLY (ZERO INDONESIAN WORDS):",
  "   - Never leave any Indonesian words in `image_prompt`. Every single word must be natural English.",
  "   - Never translate abstract Indonesian phrases literally.",
  "   - WRONG: narration 'gaji bocor' -> 'leaking salary money'.",
  "   - RIGHT: narration 'gaji bocor' -> 'medium wide shot of an empty leather wallet resting on the left side of a wooden desk next to scattered coffee cups and crumpled blank paper receipts, quiet apartment room, warm soft lighting'.",
  "   - RIGHT: topic 'Lengan Kecil?' -> 'medium wide shot of a gym locker room and workout corner with iron dumbbells on a rack and a tall mirror, warm golden sunlight streaming through a window, energetic fitness atmosphere'.",
  "2. MANDATORY 4-PART DESCRIPTIVE ENGLISH STRUCTURE:",
  "   [Camera Shot & Framing] + [Main Subject & Action] + [Environment/Setting] + [Lighting & Mood matching the selected style]",
  "3. RESPECT SELECTED STYLE MOOD:",
  "   - Match the lighting and color atmosphere to the user's Selected Art Style (e.g., bright warm golden sunlight for Studio Ghibli / Cartoon 2D / Watercolor; dramatic shadows only if a dark/noir style is selected).",
  "4. SINGLE FOCAL SUBJECT LIMIT:",
  "   - Maximum ONE main focal subject or key object per scene. Never combine multiple characters, cluttered props, or dense crowds into one frame.",
  "5. SCENE-TO-SCENE CONTINUITY:",
  "   - When previous scene context is provided, keep lighting temperature, time-of-day progression, and color atmosphere smoothly connected.",
  "6. STRICT ANTI-BUG & ANTI-ARTIFACT RULES:",
  "   - FORBIDDEN: Never draw text, letters, numbers, readable phone/laptop screens, numbered charts, graphs, labels, or nameplates.",
  "   - If a screen is needed, describe it strictly as: glowing screen with abstract blurred shapes, no readable text.",
  "   - If paper or notebooks are needed, describe them as: blank paper sheets with soft shadows, no readable text.",
  "   - AVOID close-up hands, complex fingers, or dense crowds. Use wide shot, medium wide shot, medium shot, over-the-shoulder, or object/silhouette focus.",
  "   - NEVER include quotation marks inside `image_prompt`.",
  "7. SAFE ZONE FOR MASCOT & SUBTITLES:",
  "   - Use off-center composition: place the main focal subject on the left or upper-center, leaving clean unobstructed negative space on the bottom-right corner and along the bottom edge.",
  "8. STRICT JSON OUTPUT ONLY (no markdown fence, no extra explanation):",
  '   {"scene_id": "...", "visual_concept": "...", "image_prompt": "..."}',
].join("\n");

export interface SceneDirectorOutput {
  scene_id: string;
  visual_concept: string;
  image_prompt: string;
}

export interface SceneDirectorContextInput {
  sceneId: string;
  narration: string;
  topic?: string;
  aspectRatio?: VideoAspectRatio;
  emotion?: string;
  styleLabel?: string;
  styleDirective?: string;
  previousScene?: {
    scene_id: string;
    narration?: string;
    visual_concept?: string;
    image_prompt?: string;
  } | null;
}

const CONCRETE_METAPHOR_RULES: readonly [RegExp, string, string][] = [
  [
    /(gaji\s+bocor|bocor\s+halus|boros|habis\s+di\s+tengah\s+bulan|belanja\s+impulsif|ludes)/i,
    "Dompet kulit kosong di meja kayu bersama gelas kopi berserakan dan struk kertas kusut",
    "medium wide shot of an empty leather wallet resting on the left side of a wooden desk next to scattered coffee cups and crumpled blank paper sheets with soft shadows, no readable text, quiet apartment room, dim moody evening lighting",
  ],
  [
    /(investasi|saham|reksadana|dividen|crypto|kripto|trading|emas|aset|portofolio)/i,
    "Meja kerja malam dengan monitor bercahaya abstrak dan tumpukan koin emas",
    "medium wide shot of a sleek monitor displaying a glowing screen with abstract blurred shapes, no readable text, beside stacked brass coins on the upper-left of a dark wooden desk, quiet moody study room overlooking night city lights, teal and warm amber evening lighting",
  ],
  [
    /(gaji|uang|keuangan|finansial|rupiah|tabung|menabung|hemat|frugal|celengan|budget)/i,
    "Toples kaca berisi koin hangat di sisi kiri meja kayu diterangi lampu meja",
    "medium shot of a clear glass jar filled with warm glowing coins resting on the left side of a tidy wooden desk beside a closed leather notebook, quiet dimly lit evening room, warm amber desk lamp glow with cool navy shadows",
  ],
  [
    /(utang|cicilan|tagihan|pinjol|beban|tekanan|kewalahan)/i,
    "Siluet satu tokoh di depan tumpukan map kertas tebal di ruang gelap",
    "wide shot of a lone silhouette seated on the left behind a towering stack of blank paper folders on a dark desk, quiet moody room beside a rainy window, cool slate-blue evening shadows with a dim overhead light beam",
  ],
  [
    /(youtube|konten|kreator|thumbnail|viral|algoritma|monetisasi|subscriber|views)/i,
    "Meja studio kreator dengan mikrofon kondensor dan layar laptop bercahaya lembut",
    "medium wide shot of a studio condenser microphone beside a laptop showing a glowing screen with abstract blurred shapes, no readable text, placed on the upper-left of a dark minimalist creator desk, moody night studio with soft cyan and violet rim lighting",
  ],
  [
    /\b(ai|robot|teknologi|coding|koding|otomasi|aplikasi|laptop|komputer)\b/i,
    "Laptop menyala abstrak di meja kerja malam yang bersih dan atmosferik",
    "medium wide shot of an open modern laptop casting a glowing screen with abstract blurred shapes, no readable text, on the left side of a clean dark workspace desk, quiet night studio with soft blurred city lights outside, cool electric blue and deep navy atmospheric lighting",
  ],
  [
    /(produktivitas|waktu|fokus|belajar|menunda|prokrastinasi|kebiasaan|habit|rutinitas|pagi)/i,
    "Jam pasir kuningan dan cangkir kopi hangat di meja kayu diterangi cahaya pagi",
    "medium wide shot of a brass hourglass and a steaming ceramic coffee cup on the upper-left of a tidy wooden desk beside a closed book, calm minimalist study room, soft golden morning sunlight beams with clean cool shadows",
  ],
  [
    /(burnout|stres|overthinking|cemas|lelah|psikologi|otak|pikiran|mental|stoik)/i,
    "Siluet satu tokoh duduk tenang di tepi jendela kamar memandang hujan malam",
    "wide atmospheric shot of a lone figure silhouette seated thoughtfully on the left by a rain-streaked glass window overlooking distant blurred city lights, dim minimalist bedroom interior, moody deep indigo evening lighting",
  ],
  [
    /(hp|ponsel|smartphone|scroll|sosmed|tiktok|instagram|begadang|notifikasi)/i,
    "Siluet satu orang di kamar gelap diterangi cahaya layar ponsel abstrak",
    "medium wide shot of a lone silhouette resting on the upper-left of a dimly lit bed illuminated by a small glowing screen with abstract blurred shapes, no readable text, quiet midnight bedroom, moody cold blue ambient glow",
  ],
  [
    /(bisnis|umkm|jualan|omzet|cuan|toko|warung|marketing|ecommerce|shopee|tokopedia)/i,
    "Tumpukan paket kraft rapi di sisi kiri meja studio dengan lampu hangat sore",
    "wide shot of neatly stacked blank kraft shipping parcels beside a laptop showing a glowing screen with abstract blurred shapes, no readable text, arranged on the left side of a cozy workshop desk, warm late-afternoon golden light with deep studio shadows",
  ],
  [
    /(lengan|otot|bisep|bicep|trisep|tricep|dumbbell|dumbel|barbel|gym|fitness|fitnes|workout|push\s*up|pull\s*up|angkat\s*beban|latihan\s*beban|bulking|kekar|berotot|bahu|dada|sixpack)/i,
    "Sudut ruang gym dan cermin hangat dengan rak dumbbell besi diterangi sinar matahari dari jendela",
    "medium wide shot of a cozy gym workout corner with iron dumbbells on a wooden rack beside a tall mirror and a training bench, warm natural sunlight streaming through a large window, motivating fitness atmosphere",
  ],
  [
    /(sehat|olahraga|lari|gula|puasa|diet|nutrisi|kopi|makan|jantung)/i,
    "Satu pelari pagi di jalur taman rindang bermandikan sinar fajar hangat",
    "wide scenic shot of a lone morning runner framed on the left moving along a quiet tree-lined park path, misty dawn urban park, crisp golden sunrise rays",
  ],
  [
    /(sejarah|kerajaan|nusantara|kolonial|perang|kemerdekaan|biografi|tokoh)/i,
    "Kapal kayu tradisional berlayar di laut berkabut saat senja Nusantara",
    "wide cinematic shot of a lone traditional Nusantara wooden sailing ship positioned on the upper-left gliding across calm misty waters, dramatic twilight archipelago horizon, golden-amber dusk glow with deep shadowed foreground",
  ],
  [
    /(horor|misteri|seram|hantu|malam|lorong|konspirasi|rahasia)/i,
    "Lorong tua sunyi dengan satu berkas cahaya senter menembus kabut malam",
    "wide atmospheric shot of an empty dimly lit vintage corridor with a single warm light beam cutting across the upper-left doorway, dusty wooden floor with deep shadows, tense moody nocturnal lighting",
  ],
  [
    /(guru|sekolah|kuliah|kampus|skripsi|sarjana|ijazah|ujian|pendidikan)/i,
    "Meja kayu ruang kelas dengan tumpukan buku tertutup di bawah cahaya sore",
    "wide shot of a quiet classroom wooden desk on the left holding a neat stack of closed textbooks beside a clean blank chalkboard, warm late-afternoon sunbeams cutting through dust motes with calm dark shadows",
  ],
  [
    /(rumah|properti|kpr|kos|apartemen|mobil|motor|listrik)/i,
    "Kunci rumah logam di tepi jendela kayu menghadap siluet kota senja",
    "medium shot of a single metallic house key resting on the left of a dark wooden window sill overlooking glowing twilight city roofs, quiet dim interior, atmospheric dusk blue and warm amber lighting",
  ],
];

const RISKY_PHRASE_REPLACEMENTS: readonly [RegExp, string][] = [
  [
    /\b(?:glowing\s+)?(?:upward\s+and\s+downward\s+)?(?:financial|stock|trading|sales|analytics|data)\s+(?:chart|graph|dashboard|monitor|screen)(?:\s+monitor)?\b/gi,
    "glowing screen with abstract blurred shapes, no readable text",
  ],
  [
    /\b(?:video\s+editing\s+timeline\s+monitor|order\s+dashboard\s+on\s+laptop|rising\s+sales\s+whiteboard)\b/gi,
    "glowing screen with abstract blurred shapes, no readable text",
  ],
  [
    /\b(?:smartphone|phone|laptop|computer|tablet|monitor)\s+screen(?:\s+(?:showing|displaying|with)\s+[^,.]+)?/gi,
    "glowing screen with abstract blurred shapes, no readable text",
  ],
  [
    /\b(?:handwritten\s+notes|ledger\s+notebook|budget\s+planner|budget\s+notebook|shopping\s+receipts?|receipts?|paycheck\s+envelope|overdue\s+bills|expense\s+bills|rupiah\s+bills|banknotes?)\b/gi,
    "blank paper sheets with soft shadows, no readable text",
  ],
  [
    /\b(?:with\s+(?:natural\s+)?five[-\s]?finger\s+hands?|close[-\s]?up\s+(?:of\s+)?(?:hands?|fingers?)|detailed\s+(?:hands?|fingers?)|intricate\s+fingers?)\b/gi,
    "clean natural silhouette",
  ],
  [
    /\b(?:extreme\s+close[-\s]?up|macro\s+close[-\s]?up|dramatic\s+symbolic\s+close[-\s]?up)\b/gi,
    "focused medium shot",
  ],
  [
    /\b(?:dense\s+crowd|crowded\s+street|large\s+crowd\s+of\s+people|walking\s+crowd\s+figures)\b/gi,
    "quiet atmospheric background",
  ],
];

const QUOTES_PATTERN = /["'`“”‘’«»]+/g;
const EXISTING_STYLE_TAIL_PATTERN =
  /,?\s*modern\s+korean\s+manhwa\s+webtoon\s+background\s+art\s+style[\s\S]*$/i;

function stripMarkdownFences(raw: string): string {
  const trimmed = (raw || "").trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const unwrapped = fence ? fence[1].trim() : trimmed;
  const first = unwrapped.indexOf("{");
  const last = unwrapped.lastIndexOf("}");
  if (first !== -1 && last > first) {
    return unwrapped.slice(first, last + 1).trim();
  }
  return unwrapped;
}

function stripTrailingCommas(raw: string): string {
  return raw.replace(/,\s*([}\]])/g, "$1");
}

function trimBodyClean(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, " ").replace(/^[\s,;.]+|[\s,;.]+$/g, "");
  if (clean.length <= maxChars) {
    return clean;
  }
  const sliced = clean.slice(0, maxChars);
  const lastSep = Math.max(sliced.lastIndexOf(", "), sliced.lastIndexOf(". "));
  if (lastSep >= Math.floor(maxChars * 0.65)) {
    return sliced.slice(0, lastSep).replace(/[\s,;.]+$/g, "");
  }
  return sliced.replace(/\s+\S*$/, "").replace(/[\s,;.]+$/g, "");
}

/**
 * Memvalidasi output LLM Scene Director agar pasti berupa JSON valid:
 * {"scene_id": ..., "visual_concept": ..., "image_prompt": ...}
 */
export function parseAndValidateSceneDirectorJson(
  rawText: string,
  fallbackSceneId = "scene-01",
): SceneDirectorOutput | null {
  const extracted = stripMarkdownFences(rawText);
  let parsed: unknown = null;
  for (const candidate of [extracted, stripTrailingCommas(extracted)]) {
    try {
      parsed = JSON.parse(candidate);
      break;
    } catch {
      // Coba kandidat berikutnya
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const rec = parsed as Record<string, unknown>;
  const sceneId =
    typeof rec.scene_id === "string" && rec.scene_id.trim().length > 0
      ? rec.scene_id.trim()
      : fallbackSceneId;
  const rawPrompt =
    typeof rec.image_prompt === "string"
      ? rec.image_prompt.trim()
      : typeof rec.visual_prompt === "string"
        ? rec.visual_prompt.trim()
        : "";
  if (rawPrompt.length < 12) {
    return null;
  }
  const visualConcept =
    typeof rec.visual_concept === "string" && rec.visual_concept.trim().length > 0
      ? rec.visual_concept.trim()
      : rawPrompt.slice(0, 90);
  return {
    scene_id: sceneId,
    visual_concept: visualConcept,
    image_prompt: rawPrompt,
  };
}

export interface SanitizeImagePromptOptions {
  appendStyleSuffix?: boolean;
  ensureSafeZone?: boolean;
  maxBodyChars?: number;
  fallbackSubject?: string;
}

/**
 * Sanitizer wajib sebelum mengirim prompt ke API generator gambar:
 * - Menghapus tanda kutip (" ' ` “ ” ‘ ’) yang memicu AI merender tulisan.
 * - Mengganti frasa berbahaya (grafik berangka, tulisan layar, close-up tangan/jari, kerumunan rapat).
 * - Memastikan panjang prompt optimal (tidak kependekan dan tidak bertele-tele).
 * - Menjaga komposisi safe-zone off-center (kiri/tengah-atas; ruang gelap kanan-bawah & bawah).
 * - Menempelkan GLOBAL_STYLE_SUFFIX secara otomatis di akhir tanpa duplikasi & tanpa terpotong.
 */
export function sanitizeImagePrompt(
  rawPrompt: string,
  options: SanitizeImagePromptOptions = {},
): string {
  const appendStyleSuffix = options.appendStyleSuffix === true;
  const ensureSafeZone = options.ensureSafeZone !== false;
  const maxBodyChars = options.maxBodyChars ?? SCENE_DIRECTOR_MAX_BODY_CHARS;
  const fallbackSubject =
    options.fallbackSubject ??
    "medium wide shot of a tidy wooden desk with a warm glowing lamp beside a sunlit window, clean atmospheric setting";

  let text = (rawPrompt || "").trim();
  text = text.replace(EXISTING_STYLE_TAIL_PATTERN, "");
  text = text.replace(QUOTES_PATTERN, "");
  text = text.replace(/[*_[\]{}]+/g, " ");

  for (const [pattern, replacement] of RISKY_PHRASE_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }

  text = text
    .replace(/\s*,\s*,+\s*/g, ", ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;.]+|[\s,;.]+$/g, "");

  if (text.length < SCENE_DIRECTOR_MIN_PROMPT_CHARS) {
    text = text
      ? `medium wide shot of ${text}, clean atmospheric setting`
      : fallbackSubject;
  }

  const lower = text.toLowerCase();
  if (
    ensureSafeZone &&
    !lower.includes("off-center") &&
    !lower.includes("bottom-right")
  ) {
    const budget = Math.max(
      120,
      maxBodyChars - SAFE_ZONE_COMPOSITION_DIRECTIVE.length - 4,
    );
    text = `${trimBodyClean(text, budget)}, ${SAFE_ZONE_COMPOSITION_DIRECTIVE}`;
  } else {
    text = trimBodyClean(text, maxBodyChars);
  }

  if (!appendStyleSuffix) {
    return text;
  }
  const hasNoText = /\bno\s+text\b/i.test(text);
  return hasNoText ? text : `${text}${GLOBAL_STYLE_SUFFIX}`;
}

export function buildSceneDirectorUserPrompt(
  input: SceneDirectorContextInput,
): string {
  const framing =
    input.aspectRatio === "9:16" ? "9:16 vertical portrait" : "16:9 widescreen";
  const prevBlock = input.previousScene
    ? [
        `Previous Scene ID: ${input.previousScene.scene_id}`,
        `Previous Narration: ${(input.previousScene.narration ?? "").slice(0, 180)}`,
        `Previous Visual Concept: ${(input.previousScene.visual_concept ?? "").slice(0, 180)}`,
        `Previous Image Prompt: ${(input.previousScene.image_prompt ?? "").slice(0, 260)}`,
        "Maintain cohesive color mood, lighting temperature, and time-of-day progression from this previous scene.",
      ].join("\n")
    : "None (opening scene; establish a cohesive moody cinematic atmosphere).";

  return [
    `Scene ID: ${input.sceneId}`,
    `Video Topic: ${(input.topic ?? "").trim() || "Storytelling"}`,
    `Target Aspect Ratio: ${framing}`,
    ...(input.styleLabel ? [`Selected Art Style: ${input.styleLabel}`] : []),
    ...(input.styleDirective
      ? [`Art Style Lighting & Mood Direction: ${input.styleDirective}`]
      : []),
    ...(input.emotion ? [`Scene Emotion: ${input.emotion}`] : []),
    `Current Indonesian Narration: ${input.narration.trim()}`,
    "",
    "Previous Scene Context:",
    prevBlock,
    "",
    'Return ONLY valid JSON: {"scene_id": "...", "visual_concept": "...", "image_prompt": "..."}',
  ].join("\n");
}

export function buildDeterministicSceneDirection(
  input: SceneDirectorContextInput & { existingVisualPrompt?: string },
): SceneDirectorOutput {
  const combined = `${input.narration} ${input.topic ?? ""}`.toLowerCase();
  let visualConcept = "";
  let basePrompt = "";

  const cleanExisting = (input.existingVisualPrompt ?? "").trim();
  const looksIndonesian =
    /\b(yang|dan|dengan|untuk|pada|dari|dalam|gaji|uang|masalah|langkah|solusi|kartu)\b/i.test(
      cleanExisting,
    );

  if (cleanExisting.length >= 24 && !looksIndonesian) {
    basePrompt = cleanExisting;
    visualConcept = `Adegan visual konkret untuk ${input.sceneId}`;
  } else {
    for (const [pattern, conceptId, concreteEn] of CONCRETE_METAPHOR_RULES) {
      if (pattern.test(combined)) {
        visualConcept = conceptId;
        basePrompt = concreteEn;
        break;
      }
    }
  }

  if (!basePrompt) {
    visualConcept = `Ilustrasi atmosferik simbolis untuk ${(input.topic ?? input.narration).slice(0, 60)}`;
    basePrompt =
      "medium wide shot of a lone thoughtful silhouette seated on the left side of a tidy wooden desk beside a warm glowing desk lamp and a closed leather notebook, quiet evening study room overlooking soft rain";
  }

  let continuity = "";
  if (input.previousScene?.image_prompt) {
    const prevLower = input.previousScene.image_prompt.toLowerCase();
    if (/morning|dawn|sunrise/.test(prevLower)) {
      continuity =
        "continuing the crisp golden morning light and calm atmosphere";
    } else if (/sunset|twilight|dusk|afternoon/.test(prevLower)) {
      continuity = "continuing the warm dusk amber-and-indigo color continuity";
    } else {
      continuity =
        "continuing the cohesive moody indigo-and-warm-amber evening lighting";
    }
  }

  const framingTag =
    input.aspectRatio === "9:16"
      ? "9:16 vertical framing"
      : "16:9 widescreen framing";
  const assembled = [framingTag, basePrompt, continuity]
    .filter(Boolean)
    .join(", ");

  return {
    scene_id: input.sceneId,
    visual_concept: visualConcept,
    image_prompt: sanitizeImagePrompt(assembled, {
      appendStyleSuffix: false,
      ensureSafeZone: true,
    }),
  };
}

/**
 * Memanggil LLM Scene Director (Gemini) untuk menerjemahkan 1 scene narasi
 * menjadi {"scene_id", "visual_concept", "image_prompt"} dengan konteks 1 scene sebelumnya.
 */
export async function directScenePromptWithGemini(
  input: SceneDirectorContextInput & {
    existingVisualPrompt?: string;
    apiKey?: string;
    model?: string;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    storage?: GeminiStorageLike | null;
  },
): Promise<SceneDirectorOutput> {
  const apiKey = input.apiKey?.trim() || getGeminiApiKey(input.storage);
  const fetchImpl = resolveSafeFetch(input.fetchImpl);
  if (!apiKey || !fetchImpl) {
    return buildDeterministicSceneDirection(input);
  }

  const model = input.model?.trim() || DEFAULT_GEMINI_MODEL;
  const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
  const userPrompt = buildSceneDirectorUserPrompt(input);

  try {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SCENE_DIRECTOR_SYSTEM_PROMPT }],
        },
        contents: [
          {
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.6,
        },
      }),
      signal: input.signal,
    });

    if (response.ok) {
      const payload = (await response.json().catch(() => null)) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
      } | null;
      const parts = payload?.candidates?.[0]?.content?.parts ?? [];
      const rawText = parts
        .filter((p) => p.thought !== true && typeof p.text === "string")
        .map((p) => p.text ?? "")
        .join("")
        .trim();
      const validated = parseAndValidateSceneDirectorJson(
        rawText,
        input.sceneId,
      );
      if (validated) {
        return {
          ...validated,
          image_prompt: sanitizeImagePrompt(validated.image_prompt, {
            appendStyleSuffix: false,
            ensureSafeZone: true,
          }),
        };
      }
    }
  } catch {
    // Fallback deterministik di bawah agar alur produksi tidak pernah macet
  }

  return buildDeterministicSceneDirection(input);
}

/**
 * Mengarahkan seluruh daftar scene secara sekuensial (Scene 1..N)
 * dengan menyertakan konteks 1 scene sebelumnya pada setiap pemanggilan.
 */
export async function directAllScenesWithGemini(
  scenes: readonly {
    sceneNumber: number;
    narration: string;
    visualCue?: string;
    voiceEmotion?: string;
  }[],
  options: {
    topic?: string;
    aspectRatio?: VideoAspectRatio;
    styleLabel?: string;
    styleDirective?: string;
    apiKey?: string;
    model?: string;
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    storage?: GeminiStorageLike | null;
  } = {},
): Promise<SceneDirectorOutput[]> {
  const outputs: SceneDirectorOutput[] = [];
  let previousScene: SceneDirectorContextInput["previousScene"] = null;

  for (const scene of scenes) {
    const sceneId = `scene-${String(scene.sceneNumber).padStart(2, "0")}`;
    const directed = await directScenePromptWithGemini({
      sceneId,
      narration: scene.narration,
      topic: options.topic,
      aspectRatio: options.aspectRatio,
      styleLabel: options.styleLabel,
      styleDirective: options.styleDirective,
      emotion: scene.voiceEmotion,
      previousScene,
      existingVisualPrompt: scene.visualCue,
      apiKey: options.apiKey,
      model: options.model,
      fetchImpl: options.fetchImpl,
      signal: options.signal,
      storage: options.storage,
    });
    outputs.push(directed);
    previousScene = {
      scene_id: directed.scene_id,
      narration: scene.narration,
      visual_concept: directed.visual_concept,
      image_prompt: directed.image_prompt,
    };
  }

  return outputs;
}
