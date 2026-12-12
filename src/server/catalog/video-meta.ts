// Titulo, miniatura e duracao sugeridos pelo provedor do video (docs/17 §1.6.4: "Título, miniatura e
// duração são preenchidos automaticamente"). Usa os oEmbed oficiais e publicos do YouTube e do Vimeo
// e, para a Bunny, a API da biblioteca (GET .../videos/<id>, com a chave que so o servidor tem), com
// tempo maximo de 3 s e resposta limitada; qualquer falha devolve nulls, nunca erro.
// Isomorfico e sem "server-only" para tests/catalog-server.test.mjs testar o parser sem rede; so as
// Server Actions de ./content-actions.ts chamam a busca.

import type { LessonVideoConfig } from "@/lib/platform-types";
import { formatClockDuration } from "./mappers";

export type VideoMetadata = {
  durationLabel: string | null;
  durationSeconds: number | null;
  suggestedTitle: string | null;
  thumbnailUrl: string | null;
};

export const EMPTY_VIDEO_METADATA: VideoMetadata = {
  durationLabel: null,
  durationSeconds: null,
  suggestedTitle: null,
  thumbnailUrl: null
};

const OEMBED_TIMEOUT_MS = 3_000;
const OEMBED_MAX_BYTES = 64 * 1024;
/** A resposta da Bunny traz legendas, capitulos e etiquetas do video: cabe mais que a de um oEmbed. */
const BUNNY_VIDEO_MAX_BYTES = 512 * 1024;
const THUMBNAIL_TIMEOUT_MS = 5_000;
/** Teto do arquivo da miniatura baixada do provedor (as da Bunny ficam bem abaixo disso). */
export const THUMBNAIL_MAX_BYTES = 2 * 1024 * 1024;

const BUNNY_STREAM_API = "https://video.bunnycdn.com";

/** A chave e a biblioteca da Bunny Stream deste ambiente (as mesmas do job das gravacoes). */
export type BunnyCredentials = { apiKey: string; libraryId: string };

/**
 * BUNNY_STREAM_API_KEY + BUNNY_STREAM_LIBRARY_ID conferidas (mesmo formato de
 * src/server/webinars/bunny-stream.ts). Faltando ou invalida qualquer uma: nulo, e a aula da Bunny
 * fica sem sugestao, como antes.
 */
export function bunnyCredentialsFrom(env: Record<string, string | undefined>): BunnyCredentials | null {
  const apiKey = (env.BUNNY_STREAM_API_KEY ?? "").trim();
  const libraryId = (env.BUNNY_STREAM_LIBRARY_ID ?? "").trim();

  return /^[A-Za-z0-9-]{16,128}$/.test(apiKey) && /^\d{1,12}$/.test(libraryId) ? { apiKey, libraryId } : null;
}

/** Biblioteca e video de uma aula da Bunny, lidos do endereco de incorporacao gravado (video-detect.ts). */
export function bunnyVideoRefOf(config: LessonVideoConfig | null | undefined) {
  if (config?.provider !== "bunny" || !config.url) {
    return null;
  }

  const match = /^https:\/\/(?:iframe|player)\.mediadelivery\.net\/(?:embed|play)\/(\d{1,12})\/([0-9A-Za-z-]{8,80})(?:[/?#]|$)/.exec(config.url);

  return match ? { libraryId: match[1], videoId: match[2] } : null;
}

/** Endereco do oEmbed oficial para o video; null para provedores sem oEmbed publico. */
export function oEmbedUrlFor(config: LessonVideoConfig | null | undefined) {
  if (!config) {
    return null;
  }

  if (config.provider === "youtube") {
    const id = config.assetId && /^[A-Za-z0-9_-]{11}$/.test(config.assetId) ? config.assetId : null;
    const watchUrl = id ? `https://www.youtube.com/watch?v=${id}` : config.url;

    return watchUrl ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl)}` : null;
  }

  if (config.provider === "vimeo") {
    const videoUrl = config.url ?? (config.assetId ? `https://vimeo.com/${config.assetId}` : null);

    return videoUrl ? `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(videoUrl)}` : null;
  }

  return null;
}

function safeHttpsUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 2_048) {
    return null;
  }

  try {
    const url = new URL(value);

    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Resposta oEmbed -> sugestoes. Campos ausentes, de tipo errado ou fora do https viram null. */
export function parseOEmbedPayload(payload: unknown): VideoMetadata {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return EMPTY_VIDEO_METADATA;
  }

  const record = payload as Record<string, unknown>;
  const title = typeof record.title === "string" ? record.title.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  const duration = typeof record.duration === "number" && Number.isFinite(record.duration) && record.duration > 0
    ? Math.round(record.duration)
    : null;

  return {
    durationLabel: formatClockDuration(duration),
    durationSeconds: duration,
    suggestedTitle: title || null,
    thumbnailUrl: safeHttpsUrl(record.thumbnail_url)
  };
}

/** Resposta de GET .../videos/<id> da Bunny -> sugestoes (`length` em segundos, `thumbnailUrl` no CDN). */
export function parseBunnyVideoPayload(payload: unknown): VideoMetadata {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return EMPTY_VIDEO_METADATA;
  }

  const record = payload as Record<string, unknown>;
  const title = typeof record.title === "string" ? record.title.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  const duration = typeof record.length === "number" && Number.isFinite(record.length) && record.length > 0
    ? Math.round(record.length)
    : null;

  return {
    durationLabel: formatClockDuration(duration),
    durationSeconds: duration,
    suggestedTitle: title || null,
    thumbnailUrl: safeHttpsUrl(record.thumbnailUrl)
  };
}

async function readBoundedBytes(response: Response, maxBytes: number) {
  if (!response.body) {
    return new Uint8Array();
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();

    if (done || !value) {
      break;
    }

    received += value.byteLength;

    if (received > maxBytes) {
      await reader.cancel();
      throw new Error("provider response too large");
    }

    chunks.push(value);
  }

  const merged = new Uint8Array(received);
  let offset = 0;

  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return merged;
}

async function readBoundedText(response: Response, maxBytes: number) {
  return new TextDecoder().decode(await readBoundedBytes(response, maxBytes));
}

/**
 * Aula da Bunny: titulo, duracao e miniatura pela API da biblioteca. So consulta quando o video e da
 * biblioteca configurada (a chave e por biblioteca: em outra, a Bunny recusaria e a chave teria ido a
 * toa); sem chave, de outra biblioteca ou com qualquer falha = nulls.
 */
async function fetchBunnyVideoMetadata(
  config: LessonVideoConfig,
  bunny: BunnyCredentials | null,
  fetchImpl: typeof fetch
): Promise<VideoMetadata> {
  const ref = bunnyVideoRefOf(config);

  if (!ref || !bunny || ref.libraryId !== bunny.libraryId) {
    return EMPTY_VIDEO_METADATA;
  }

  try {
    const response = await fetchImpl(`${BUNNY_STREAM_API}/library/${ref.libraryId}/videos/${ref.videoId}`, {
      cache: "no-store",
      headers: { accept: "application/json", AccessKey: bunny.apiKey },
      signal: AbortSignal.timeout(OEMBED_TIMEOUT_MS)
    });

    if (!response.ok) {
      return EMPTY_VIDEO_METADATA;
    }

    return parseBunnyVideoPayload(JSON.parse(await readBoundedText(response, BUNNY_VIDEO_MAX_BYTES)));
  } catch {
    return EMPTY_VIDEO_METADATA;
  }
}

/**
 * Busca as sugestoes do provedor; sem fonte (oEmbed ou a API da Bunny com `bunny`), erro de rede, tempo
 * esgotado ou resposta ruim = nulls.
 */
export async function fetchVideoMetadata(
  config: LessonVideoConfig | null | undefined,
  fetchImpl: typeof fetch = fetch,
  bunny: BunnyCredentials | null = null
): Promise<VideoMetadata> {
  if (config?.provider === "bunny") {
    return fetchBunnyVideoMetadata(config, bunny, fetchImpl);
  }

  const endpoint = oEmbedUrlFor(config);

  if (!endpoint) {
    return EMPTY_VIDEO_METADATA;
  }

  try {
    const response = await fetchImpl(endpoint, {
      cache: "no-store",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(OEMBED_TIMEOUT_MS)
    });

    if (!response.ok) {
      return EMPTY_VIDEO_METADATA;
    }

    return parseOEmbedPayload(JSON.parse(await readBoundedText(response, OEMBED_MAX_BYTES)));
  } catch {
    return EMPTY_VIDEO_METADATA;
  }
}

export type DownloadedThumbnail = { bytes: Uint8Array; mimeType: "image/jpeg" | "image/png" | "image/webp" };

/** O tipo da imagem pelos primeiros bytes do arquivo (nunca pelo cabecalho da resposta). */
function imageTypeOf(bytes: Uint8Array): DownloadedThumbnail["mimeType"] | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }

  const ascii = (start: number) => String.fromCharCode(...bytes.subarray(start, start + 4));

  return bytes.length > 12 && ascii(0) === "RIFF" && ascii(8) === "WEBP" ? "image/webp" : null;
}

/**
 * Baixa a miniatura que o provedor informou, para o servidor guardar uma copia nossa (a aula nao fica
 * dependendo de um endereco do provedor que pode exigir assinatura ou vencer). So https, sem seguir
 * redirecionamento, ate 5 s e 2 MB, e so JPG, PNG ou WebP de verdade; qualquer outra coisa = nulo.
 */
export async function downloadProviderThumbnail(
  url: string | null | undefined,
  fetchImpl: typeof fetch = fetch
): Promise<DownloadedThumbnail | null> {
  const safeUrl = safeHttpsUrl(url);

  if (!safeUrl) {
    return null;
  }

  try {
    const response = await fetchImpl(safeUrl, {
      cache: "no-store",
      headers: { accept: "image/jpeg,image/png,image/webp" },
      redirect: "error",
      signal: AbortSignal.timeout(THUMBNAIL_TIMEOUT_MS)
    });

    if (!response.ok) {
      return null;
    }

    const bytes = await readBoundedBytes(response, THUMBNAIL_MAX_BYTES);
    const mimeType = imageTypeOf(bytes);

    return mimeType ? { bytes, mimeType } : null;
  } catch {
    return null;
  }
}

/** Busca varias de uma vez com no maximo `concurrency` pedidos simultaneos (colar varias aulas). */
export async function fetchVideoMetadataBatch(
  configs: readonly (LessonVideoConfig | null)[],
  concurrency = 6,
  fetchImpl: typeof fetch = fetch,
  bunny: BunnyCredentials | null = null
): Promise<VideoMetadata[]> {
  const results: VideoMetadata[] = configs.map(() => EMPTY_VIDEO_METADATA);
  let cursor = 0;

  async function worker() {
    while (cursor < configs.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await fetchVideoMetadata(configs[index], fetchImpl, bunny);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, configs.length) }, () => worker()));

  return results;
}
