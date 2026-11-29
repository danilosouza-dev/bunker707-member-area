"use client";

import { Bell, ChevronDown, Lock, Play, ShoppingCart } from "lucide-react";
import Image from "next/image";
import { useRef } from "react";
import { cardActionClassName } from "@/components/card-action-style";
import { ContentNoticePill } from "@/components/content-notice-pill";
import { useNavigationFeedbackRouter } from "@/components/navigation-feedback";
import { SavedItemButton } from "@/components/saved-item-button";
import { withAccessPreviewParam } from "@/lib/access-preview";
import { usePlatformLogoImage } from "@/components/platform-branding";
import { ProgressRing } from "@/components/member/progress-ring";
import { getReleaseRuleNotice } from "@/lib/release-rules";
import { getSavedTargetTypeForContentKind } from "@/lib/saved-items";
import { canOptimizeImageSrc } from "@/lib/image-hosts";
import type { KeyboardEvent, MouseEvent, TouchEvent } from "react";
import type { AccessPreviewMode } from "@/lib/access-preview";
import { cssImageUrl } from "@/lib/css-url";
import type { ContentItem } from "@/lib/platform-types";

type CardProps = {
  accessPreviewMode?: AccessPreviewMode;
  item: ContentItem;
  onOpenDetails?: (item: ContentItem) => void;
};

function getContentHref(item: ContentItem, accessPreviewMode?: AccessPreviewMode) {
  return withAccessPreviewParam(item.href ?? `/conteudo/${item.id}`, accessPreviewMode);
}

function usesTouchCardMode() {
  if (typeof window === "undefined") {
    return false;
  }

  return window.matchMedia("(max-width: 1023px)").matches;
}

export function ContinueWatchingCard({ accessPreviewMode, item }: CardProps) {
  const router = useNavigationFeedbackRouter();
  const contentHref = getContentHref(item, accessPreviewMode);

  function prefetchContentPage() {
    router.prefetch(contentHref);
  }

  return (
    <article className="member-row-card-wide group relative shrink-0 overflow-visible hover:z-[80]">
      <button
        aria-label={`Continuar ${item.title}`}
        className="relative block aspect-video w-full text-left"
        onClick={() => router.push(contentHref)}
        onFocus={prefetchContentPage}
        onMouseEnter={prefetchContentPage}
        onTouchStart={prefetchContentPage}
        type="button"
      >
        <div className="absolute inset-0 z-0 w-full origin-center overflow-hidden rounded-[var(--member-cover-radius)] bg-[#181818] shadow-xl shadow-black/35">
          <div
            className="continue-watching-card-image absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: cssImageUrl(item.image) }}
          />
          <div className="continue-watching-card-overlay absolute inset-0" />
          <span className="absolute left-1/2 top-1/2 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/92 text-black opacity-0 shadow-xl shadow-black/40 transition-opacity duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:opacity-100">
            <Play className="h-5 w-5 fill-current" />
          </span>
          <div className="absolute bottom-0 left-0 h-1 w-full bg-white/20">
            <div className="h-full bg-[var(--accent)]" style={{ width: `${item.progress}%` }} />
          </div>
        </div>
      </button>
      <div className="relative z-10 mt-3">
        <h3 className="line-clamp-1 text-sm font-semibold text-white">{item.title}</h3>
        <div className="mt-1 flex items-center justify-between gap-3 text-xs text-zinc-400">
          <span className="line-clamp-1">{item.eyebrow}</span>
          <span>{item.lessons}</span>
        </div>
        <p className="mt-1 text-xs font-semibold text-emerald-400">{Math.round(item.progress)}% assistido</p>
      </div>
    </article>
  );
}

export function VerticalCoverCard({ accessPreviewMode, item, onOpenDetails }: CardProps) {
  const router = useNavigationFeedbackRouter();
  const touchStateRef = useRef({
    moved: false,
    startX: 0,
    startY: 0
  });
  const description = item.description ?? item.eyebrow;
  const releaseNotice = getReleaseRuleNotice(item.releaseRule, item.kind.toLowerCase(), item.releaseState);
  const isReleaseLocked = Boolean(releaseNotice?.isLocked);
  const isLocked = Boolean(item.isLocked || isReleaseLocked);
  // Liberação "sem data" (Em breve, Em gravação...): a capa fica colorida e o aviso vira um selo no canto, sem
  // cadeado nem quadro por cima, com ou sem acesso. Continua fechado: o clique abre os detalhes, e quem nao
  // tem acesso continua vendo o botao de compra.
  const noticeLabel = releaseNotice?.kind === "no_date" ? releaseNotice.shortLabel : null;
  // Curso vencido sem link de compra: fechado so com a frase (o botao abre os detalhes, nao oferece compra).
  const endedWithoutPurchase = Boolean(item.isLocked && item.accessEndedLabel && !item.purchaseUrl);
  // Quem nao tem acesso continua com o botao de compra, mesmo com o aviso "sem data".
  const defaultActionLabel = item.isLocked ? item.purchaseLabel ?? "Comprar" : noticeLabel ?? (isReleaseLocked ? "Bloqueado" : "Acessar");
  const actionLabel = endedWithoutPurchase ? "Detalhes" : defaultActionLabel;
  const ActionIcon = endedWithoutPurchase ? Lock : item.status === "Em breve" || isReleaseLocked ? Bell : item.isLocked ? ShoppingCart : Play;
  const actionClass = endedWithoutPurchase
    ? "bg-white/15 text-white hover:bg-white/20"
    : item.isLocked
    ? "bg-emerald-600 text-white shadow-[0_18px_42px_rgba(5,150,105,0.32)] hover:bg-emerald-500"
    : isReleaseLocked
      ? "bg-white/15 text-white hover:bg-white/20"
    : "bg-white text-black hover:bg-zinc-200";
  const imageStateClass = isLocked && !noticeLabel
    ? "grayscale saturate-0 contrast-110 brightness-75 group-hover:grayscale-0 group-hover:saturate-100 group-hover:contrast-100 group-hover:brightness-100"
    : "";
  const contentHref = getContentHref(item, accessPreviewMode);
  const hasCover = Boolean(item.image.trim());
  const logoImage = usePlatformLogoImage();
  // Anel de progresso no hover (canto de cima, a direita): so para quem ja comecou e tem acesso.
  const showProgressRing = hasCover && !isLocked && item.progress > 0;

  function prefetchContentPage() {
    if (!isLocked) {
      router.prefetch(contentHref);
    }
  }

  function openContentPage() {
    router.push(contentHref);
  }

  function openDetailsOrContentPage() {
    if (isLocked && onOpenDetails) {
      onOpenDetails(item);
      return;
    }

    openContentPage();
  }

  function openCardDestination() {
    if (isLocked && onOpenDetails) {
      onOpenDetails(item);
      return;
    }

    if (onOpenDetails && usesTouchCardMode()) {
      onOpenDetails(item);
      return;
    }

    openContentPage();
  }

  function handleCardKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openCardDestination();
    }
  }

  function handleDetailsClick(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    onOpenDetails?.(item);
  }

  function handleTouchStart(event: TouchEvent<HTMLElement>) {
    if (!usesTouchCardMode() || event.touches.length !== 1) {
      return;
    }

    const touch = event.touches[0];

    touchStateRef.current = {
      moved: false,
      startX: touch.clientX,
      startY: touch.clientY
    };
  }

  function handleTouchMove(event: TouchEvent<HTMLElement>) {
    if (!usesTouchCardMode() || event.touches.length !== 1) {
      return;
    }

    const touch = event.touches[0];
    const deltaX = Math.abs(touch.clientX - touchStateRef.current.startX);
    const deltaY = Math.abs(touch.clientY - touchStateRef.current.startY);

    if (deltaX > 10 || deltaY > 10) {
      touchStateRef.current.moved = true;
    }
  }

  function handleTouchEnd(event: TouchEvent<HTMLElement>) {
    if (!usesTouchCardMode() || touchStateRef.current.moved) {
      return;
    }

    if ((event.target as HTMLElement).closest("button")) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    openCardDestination();
  }

  return (
    <article
      aria-label={`Abrir ${item.title}`}
      className="home-cover-card home-row-cover-card member-row-card group relative aspect-[2/3] shrink-0 cursor-pointer overflow-visible hover:z-[120]"
      data-home-row-card
      onClick={openCardDestination}
      onFocus={prefetchContentPage}
      onKeyDown={handleCardKeyDown}
      onMouseEnter={prefetchContentPage}
      onTouchEnd={handleTouchEnd}
      onTouchMove={handleTouchMove}
      onTouchStart={(event) => {
        prefetchContentPage();
        handleTouchStart(event);
      }}
      role="link"
      tabIndex={0}
    >
      {/* Mesma superficie do card de modulo: sombra fixa e sem trocar o z-index no hover. Sombra animada junto
          com a escala fazia o Chrome re-rasterizar o texto a cada quadro (titulo, descricao e botao "piscavam"). */}
      <div className="home-cover-card-surface absolute inset-0 z-0 w-full shadow-2xl shadow-black/35">
        <div className="relative h-full w-full">
          {hasCover ? (
            <div
              className={`home-cover-card-image absolute inset-0 bg-cover bg-center ${imageStateClass}`}
              style={{ backgroundImage: cssImageUrl(item.image) }}
            />
          ) : (
            <div className="absolute inset-0 bg-[linear-gradient(145deg,#27272a_0%,#18181b_48%,#09090b_100%)]" />
          )}
          {isLocked && hasCover && !noticeLabel ? (
            <div className="home-cover-card-lock-badge absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-full bg-black/65 text-white shadow-[0_12px_28px_rgba(0,0,0,0.45)] ring-1 ring-white/10 backdrop-blur-[2px] sm:right-3.5 sm:top-3.5 sm:h-10 sm:w-10">
              <Lock className="h-4 w-4 stroke-[3] sm:h-[1.125rem] sm:w-[1.125rem]" aria-hidden="true" />
              <span className="sr-only">Conteudo bloqueado</span>
            </div>
          ) : null}
          {noticeLabel && hasCover ? (
            <ContentNoticePill
              className="pointer-events-none absolute left-3 top-3 z-20 max-w-[calc(100%-1.5rem)] sm:left-3.5 sm:top-3.5 lg:left-4 lg:top-4"
              label={noticeLabel}
            />
          ) : null}
          {isReleaseLocked && hasCover && !noticeLabel ? (
            <div className="absolute inset-x-3 top-3 z-20 rounded-[8px] border border-white/12 bg-black/72 px-3 py-3 text-center shadow-2xl shadow-black/45 backdrop-blur-sm sm:inset-x-4 sm:top-4">
              <Lock className="mx-auto h-5 w-5 stroke-[3] text-white" />
              <p className="mt-2 text-[11px] font-black leading-tight text-white sm:text-xs">
                {releaseNotice?.title ?? "Este conteúdo será liberado"}
              </p>
              <p className="mt-1 line-clamp-2 text-[10px] font-semibold leading-4 text-zinc-300 sm:text-[11px]" suppressHydrationWarning>
                {releaseNotice?.detail ?? "Disponível de acordo com a regra de entrega."}
              </p>
            </div>
          ) : null}
          {hasCover ? <div className="home-cover-card-overlay absolute inset-0 z-10" /> : null}
          {hasCover ? <div className="home-cover-card-gradient absolute inset-x-0 bottom-0 z-10 h-[78%] bg-gradient-to-t from-black via-black/92 to-transparent" /> : null}
          <div className={hasCover
            ? "home-cover-card-content absolute inset-x-0 bottom-3 z-20 p-3 sm:bottom-3.5 sm:p-3.5 lg:bottom-4 lg:p-4"
            : "absolute inset-0 grid place-items-center p-5 text-center"
          }>
            <h3 className="line-clamp-2 text-[13px] font-bold leading-tight text-white drop-shadow sm:text-sm lg:text-base">{item.title}</h3>
            {item.isLocked && item.accessEndedLabel ? (
              <p className="mt-1.5 line-clamp-2 text-[11px] font-bold leading-4 text-orange-200 drop-shadow sm:mt-2 sm:text-xs sm:leading-[1.125rem]" data-access-ended="">
                {item.accessEndedLabel}
              </p>
            ) : hasCover ? <p className="mt-1.5 line-clamp-2 text-[11px] leading-4 text-zinc-200 drop-shadow sm:mt-2 sm:line-clamp-3 sm:text-xs sm:leading-[1.125rem]">{description}</p> : null}
            {hasCover ? <div className="mt-2 flex items-center gap-1.5 sm:mt-2.5 sm:gap-2 lg:mt-3">
              <button
                className={`${cardActionClassName} ${actionClass}`}
                onClick={(event) => {
                  event.stopPropagation();
                  openDetailsOrContentPage();
                }}
                type="button"
              >
                <ActionIcon className="hidden shrink-0 fill-current md:block md:h-3.5 md:w-3.5 lg:h-4 lg:w-4" />
                {actionLabel}
              </button>
              {!isLocked ? (
                <SavedItemButton
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 transition md:h-9 md:w-9"
                  iconClassName="h-3.5 w-3.5 md:h-4 md:w-4"
                  initialSaved={item.isSaved}
                  targetId={item.id}
                  targetTitle={item.title}
                  targetType={getSavedTargetTypeForContentKind(item.kind)}
                />
              ) : null}
              <button
                aria-label={`Ver detalhes de ${item.title}`}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-[1.5px] border-zinc-300/80 bg-black/30 text-white transition hover:border-white hover:bg-white/10 md:h-9 md:w-9"
                onClick={handleDetailsClick}
                type="button"
              >
                <ChevronDown className="h-3.5 w-3.5 md:h-4 md:w-4" />
              </button>
            </div> : null}
          </div>
          {showProgressRing ? (
            <div className="home-cover-card-progress pointer-events-none absolute right-3 top-3 z-30 sm:right-3.5 sm:top-3.5 lg:right-4 lg:top-4">
              <ProgressRing value={item.progress} />
            </div>
          ) : null}
          {/* Logo da escola dentro da superficie: cresce junto com o card e e rasterizada uma vez, no tamanho
              final (fora da superficie ficava pequena, deslocada por conta propria e serrilhada). */}
          {hasCover && !isReleaseLocked && logoImage ? (
            <div className="home-cover-card-logo pointer-events-none absolute left-3 top-3 z-30 w-[56%] max-w-[11rem] opacity-0 sm:left-3.5 sm:top-3.5 lg:left-4 lg:top-4">
              <Image
                alt=""
                aria-hidden="true"
                className="h-auto max-h-11 w-full object-contain object-left drop-shadow-[0_4px_10px_rgba(0,0,0,0.75)]"
                height={35}
                sizes="200px"
                src={logoImage}
                unoptimized={!canOptimizeImageSrc(logoImage)}
                width={306}
              />
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}
