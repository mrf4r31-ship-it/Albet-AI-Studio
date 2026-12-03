import { Readable } from "node:stream";
import {
  DEFAULT_EDGE_TTS_VOICE,
  EDGE_TTS_INTERNAL_TIMEOUT_MS,
  streamEdgeTtsAudio,
  synthesizeEdgeTtsBuffer,
  type EdgeTtsClientLike,
} from "./tts.ts";

let passed = 0;
let failed = 0;

interface RegisteredTest {
  name: string;
  fn: () => void | Promise<void>;
}

const tests: RegisteredTest[] = [];

function test(name: string, fn: () => void | Promise<void>): void {
  tests.push({ name, fn });
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

test("api/tts.ts memakai batas timeout internal 18 detik, membersihkan stream & socket saat hang, lalu fallback ke teks polos tanpa <break>", async () => {
  assert(
    EDGE_TTS_INTERNAL_TIMEOUT_MS === 18_000,
    `EDGE_TTS_INTERNAL_TIMEOUT_MS harus 18000 ms, aktual: ${EDGE_TTS_INTERNAL_TIMEOUT_MS}`,
  );

  const capturedInputs: string[] = [];
  let closedCount = 0;
  let firstStreamDestroyed = false;

  const createMockClient = (): EdgeTtsClientLike => {
    let activeStream: Readable | null = null;
    return {
      async setMetadata() {
        // Koneksi siap.
      },
      toStream(input: string) {
        capturedInputs.push(input);
        const isSsmlWithBreak = /<break\b/i.test(input);
        if (isSsmlWithBreak) {
          // Simulasi stream SSML <break> hang (tidak pernah mengirim data/end).
          const hangingStream = new Readable({
            read() {},
          });
          hangingStream.on("close", () => {
            firstStreamDestroyed = hangingStream.destroyed;
          });
          activeStream = hangingStream;
          return { audioStream: hangingStream, metadataStream: null };
        }

        // Fallback teks polos tanpa <break> langsung berhasil mengembalikan MP3.
        const okStream = new Readable({
          read() {
            this.push(Buffer.from([0x49, 0x44, 0x33, 0xaa, 0xbb]));
            this.push(null);
          },
        });
        activeStream = okStream;
        return { audioStream: okStream, metadataStream: null };
      },
      close() {
        closedCount += 1;
        if (activeStream && !activeStream.destroyed) {
          activeStream.destroy();
        }
      },
    };
  };

  const audioBuffer = await synthesizeEdgeTtsBuffer({
    text: "Halo kreator. Mari mulai sekarang!",
    voice: "id-ID-GadisNeural",
    rate: 1.0,
    emotion: "conversational",
    timeoutMs: 40,
    createTtsClient: createMockClient,
  });

  assert(
    capturedInputs.length === 2 &&
      capturedInputs[0].includes("<break ") &&
      !capturedInputs[1].includes("<break"),
    `Percobaan pertama harus SSML dengan <break> lalu fallback ke teks polos tanpa <break>, aktual: ${JSON.stringify(capturedInputs)}`,
  );
  assert(
    audioBuffer.byteLength === 5 && closedCount === 2 && firstStreamDestroyed,
    `Stream hang harus dibersihkan, socket ditutup (2x), dan fallback mengembalikan 5 byte audio. Aktual bytes=${audioBuffer.byteLength}, closed=${closedCount}, destroyed=${firstStreamDestroyed}`,
  );
});

test("streamEdgeTtsAudio menutup socket & menolak dengan pesan batas waktu bila setMetadata hang atau stream error", async () => {
  // 1. Timeout saat setMetadata hang
  let hangClosed = false;
  let hangErrMsg = "";
  try {
    await streamEdgeTtsAudio(
      "id-ID-GadisNeural",
      "Halo tanpa break",
      { pitch: "+0Hz", rate: "+0%" },
      {
        timeoutMs: 30,
        createTtsClient: () => ({
          setMetadata: () => new Promise<void>(() => {}),
          toStream: () => ({
            audioStream: new Readable({ read() {} }),
          }),
          close: () => {
            hangClosed = true;
          },
        }),
      },
    );
  } catch (error) {
    hangErrMsg = error instanceof Error ? error.message : String(error);
  }
  assert(
    hangClosed && /batas waktu/i.test(hangErrMsg),
    `Timeout setMetadata harus menutup socket dan mengembalikan pesan batas waktu, aktual closed=${hangClosed}, msg=${hangErrMsg}`,
  );

  // 2. Fallback teks polos juga terpanggil jika SSML dengan <break> melempar stream error langsung
  const errorInputs: string[] = [];
  let errorCloseCount = 0;
  const recoveredBuffer = await synthesizeEdgeTtsBuffer({
    text: "Kenapa sering gagal? Yuk perbaiki.",
    voice: "id-ID-ArdiNeural",
    rate: 1.0,
    emotion: "curious",
    timeoutMs: 100,
    createTtsClient: () => ({
      async setMetadata() {},
      toStream(input: string) {
        errorInputs.push(input);
        if (/<break\b/i.test(input)) {
          const failingStream = new Readable({
            read() {
              process.nextTick(() => {
                this.destroy(new Error("SSML break rejected"));
              });
            },
          });
          return { audioStream: failingStream, metadataStream: null };
        }
        const okStream = new Readable({
          read() {
            this.push(Buffer.from([0x49, 0x44, 0x33, 0x01]));
            this.push(null);
          },
        });
        return { audioStream: okStream, metadataStream: null };
      },
      close() {
        errorCloseCount += 1;
      },
    }),
  });

  assert(
    recoveredBuffer.byteLength === 4 &&
      errorInputs.length === 2 &&
      errorInputs[0].includes("<break ") &&
      !errorInputs[1].includes("<break") &&
      errorCloseCount === 2,
    `Error stream pada SSML harus menutup socket dan fallback ke teks polos tanpa <break>, aktual len=${recoveredBuffer.byteLength}, closeCount=${errorCloseCount}`,
  );
});

test("DEFAULT_EDGE_TTS_VOICE dan fallback voice default memakai Ardi (id-ID-ArdiNeural)", async () => {
  assert(
    DEFAULT_EDGE_TTS_VOICE === "id-ID-ArdiNeural",
    `DEFAULT_EDGE_TTS_VOICE harus id-ID-ArdiNeural, aktual: ${DEFAULT_EDGE_TTS_VOICE}`,
  );
  let capturedVoice = "";
  const audioBuffer = await synthesizeEdgeTtsBuffer({
    text: "Tes suara default Ardi Edge TTS.",
    timeoutMs: 100,
    createTtsClient: () => ({
      async setMetadata(voiceName: string) {
        capturedVoice = voiceName;
      },
      toStream() {
        const okStream = new Readable({
          read() {
            this.push(Buffer.from([0x49, 0x44, 0x33, 0x02]));
            this.push(null);
          },
        });
        return { audioStream: okStream, metadataStream: null };
      },
      close() {},
    }),
  });
  assert(
    capturedVoice === "id-ID-ArdiNeural" && audioBuffer.byteLength === 4,
    `Synthesize tanpa parameter voice harus memakai id-ID-ArdiNeural, aktual: ${capturedVoice}`,
  );
});

async function runAll(): Promise<void> {
  for (const item of tests) {
    try {
      await item.fn();
      passed += 1;
      console.log(`PASS: ${item.name}`);
    } catch (error) {
      failed += 1;
      console.error(`FAIL: ${item.name}`);
      console.error(" ", error instanceof Error ? error.message : error);
    }
  }

  console.log(
    `\nRingkasan verifikasi api/tts.ts: ${passed} lulus, ${failed} gagal.`,
  );
  if (failed > 0) {
    throw new Error(`${failed} pengujian gagal.`);
  }
}

await runAll();
