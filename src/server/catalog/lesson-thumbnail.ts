// A miniatura da aula no servidor (docs/17 §1.6.4): de onde ela vem para cada provedor e a copia que
// guardamos da que a Bunny entrega.
//
// - YouTube: o endereco oficial da miniatura, montado pelo id do video (lessonThumbnailOf).
// - Vimeo: o endereco que o oEmbed informa.
// - Bunny: o endereco que a API da biblioteca informa pode exigir assinatura e vencer (com a
//   autenticacao por token do CDN ligada) e leva o id do video. Por isso o servidor baixa a imagem na
//   hora e guarda uma copia no nosso Storage, na pasta LESSON_VIDEO_THUMBNAIL_FOLDER: a aula passa a
//   apontar para um endereco nosso, que nao vence nem mostra o video a quem nao pode assistir.
//
// Qualquer falha (sem a chave da Bunny, video de outra biblioteca, rede, imagem recusada) devolve nulo:
// a aula fica sem miniatura, como antes, e o produtor pode enviar a dele no painel.

import "server-only";

import type { LessonVideoConfig } from "@/lib/platform-types";
import { persistImageAsset } from "@/server/db/media-assets";
import { LESSON_VIDEO_THUMBNAIL_FOLDER, lessonThumbnailOf } from "./mappers";
import {
  bunnyCredentialsFrom,
  downloadProviderThumbnail,
  fetchVideoMetadata,
  fetchVideoMetadataBatch,
  type VideoMetadata
} from "./video-meta";

/** Sugestoes do provedor para um video, com a chave da Bunny deste ambiente. */
export function fetchLessonVideoMetadata(config: LessonVideoConfig | null | undefined) {
  return fetchVideoMetadata(config, fetch, bunnyCredentialsFrom(process.env));
}

/** O mesmo para varias aulas de uma vez (colar varias linhas). */
export function fetchLessonVideoMetadataBatch(configs: readonly (LessonVideoConfig | null)[]) {
  return fetchVideoMetadataBatch(configs, 6, fetch, bunnyCredentialsFrom(process.env));
}

/** Baixa a miniatura do provedor e devolve o endereco da nossa copia; nulo quando nao deu. */
async function storeProviderThumbnail(url: string | null): Promise<string | null> {
  const downloaded = await downloadProviderThumbnail(url);

  if (!downloaded) {
    return null;
  }

  try {
    const dataUrl = `data:${downloaded.mimeType};base64,${Buffer.from(downloaded.bytes).toString("base64")}`;
    const stored = (await persistImageAsset(dataUrl, LESSON_VIDEO_THUMBNAIL_FOLDER)).trim();

    return /^https:\/\//i.test(stored) ? stored : null;
  } catch {
    return null;
  }
}

/**
 * O que gravar em lessons.image para a miniatura "do vídeo". `metadata` = o que ja foi buscado para este
 * video (evita um segundo pedido ao provedor); ausente, busca aqui.
 */
export async function providerThumbnailFor(
  config: LessonVideoConfig | null | undefined,
  metadata?: VideoMetadata
): Promise<string | null> {
  if (!config) {
    return null;
  }

  if (config.provider === "bunny") {
    return storeProviderThumbnail((metadata ?? (await fetchLessonVideoMetadata(config))).thumbnailUrl);
  }

  if (config.provider === "vimeo") {
    return lessonThumbnailOf((metadata ?? (await fetchLessonVideoMetadata(config))).thumbnailUrl, config);
  }

  return lessonThumbnailOf(metadata?.thumbnailUrl, config);
}
