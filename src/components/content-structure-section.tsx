"use client";

import { Lock, Play } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { cardActionClassName } from "@/components/card-action-style";
import { ContentNoticePill } from "@/components/content-notice-pill";
import { useNavigationFeedbackRouter } from "@/components/navigation-feedback";
import { usePlatformLogoImage } from "@/components/platform-branding";
import {
  CarouselEdgeControls,
  CarouselPaginationIndicator,
  getCarouselMetrics
} from "@/components/carousel-navigation";
import { withAccessPreviewParam } from "@/lib/access-preview";
import { getReleaseRuleNotice, type ReleaseRuleNotice } from "@/lib/release-rules";
import type { AccessPreviewMode } from "@/lib/access-preview";
import { cssImageUrl } from "@/lib/css-url";
import { canOptimizeImageSrc } from "@/lib/image-hosts";
import type {
  ContentItem,
  CourseModule,
  FormationCourseOpenMode,
  InternalCardActionMode
} from "@/lib/platform-types";

type ContentStructureSectionProps = {
  accessPreviewMode?: AccessPreviewMode;
  formationCourseOpenMode: FormationCourseOpenMode;
  formationCourses: ContentItem[];
  internalCardActionMode: InternalCardActionMode;
  item: ContentItem;
  modules: CourseModule[];
  showLockedStates?: boolean;
};

type InternalPosterCardProps = {
  actionLabel?: string;
  description?: string;
  href: string;
  image: string;
  isLocked?: boolean;
  lockedDetail?: string;
  lockedTitle?: string;
  meta?: string;
  progress?: number;
  /** Selo de liberacao no canto do card ("Liberação em 08/01", "Em breve"...); so quando a liberacao fecha o card. */
  /** `plain`: liberação "sem data" (Em breve, Em gravação...): capa colorida e so o selo, sem cadeado. */
  releaseLabel?: { clockDependent?: boolean; plain?: boolean; text: string };
  showAction?: boolean;
  showProgress?: boolean;
  title: string;
};

/** O selo do card a partir do aviso de liberacao (so quando ele fecha o card). */
function releaseLabelOf(notice: ReleaseRuleNotice | null | undefined) {
  return notice?.isLocked
    ? { clockDependent: notice.isClockDependent, plain: notice.kind === "no_date", text: notice.shortLabel }
    : undefined;
}

function ProgressBar({ value }: { value: number }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-white/20">
      <div
        className="h-full rounded-full bg-[var(--accent)]"
        style={{ width: `${Math.min(Math.max(value, 0), 100)}%` }}
      />
    </div>
  );
}

function InternalPosterCard({
  actionLabel = "Acessar",
  description,
  href,
  image,
  isLocked,
  lockedDetail,
  lockedTitle,
  meta,
  progress = 0,
  releaseLabel,
  showAction = true,
  showProgress = true,
  title
}: InternalPosterCardProps) {
  const router = useNavigationFeedbackRouter();
  const logoImage = usePlatformLogoImage();
  const showLockLook = isLocked && !releaseLabel?.plain;
  const imageStateClass = showLockLook
    ? "grayscale saturate-0 contrast-110 brightness-75 group-hover:grayscale-0 group-hover:saturate-100 group-hover:contrast-100 group-hover:brightness-100"
    : "";
  const lockedAccessibilityDetail =
    isLocked ? (lockedDetail ?? lockedTitle ?? "Conteudo bloqueado") : undefined;

  // Sem prefetch cheio no Link: o destino e por aluno (aula com progresso) e o Next guardaria uma copia
  // por ate 5 min no navegador, mostrando estado velho ao clicar. O router.prefetch abaixo so aquece a rota.
  function prefetchPosterDestination() {
    if (!isLocked) {
      router.prefetch(href);
    }
  }

  return (
    <Link
      aria-label={lockedAccessibilityDetail ? `${title}. ${lockedAccessibilityDetail}` : `Abrir ${title}`}
      className="home-cover-card internal-poster-card member-row-card group relative aspect-[2/3] shrink-0 cursor-pointer overflow-visible outline-none hover:z-[120] focus-visible:ring-2 focus-visible:ring-white/70"
      data-navigation-feedback={isLocked ? "false" : undefined}
      href={href}
      onClick={(event) => {
        if (isLocked) {
          event.preventDefault();
        }
      }}
      onFocus={prefetchPosterDestination}
      onMouseEnter={prefetchPosterDestination}
      onTouchStart={prefetchPosterDestination}
    >
      <div className="home-cover-card-surface absolute inset-0 z-0 w-full shadow-2xl shadow-black/35 group-hover:z-[120] group-hover:shadow-[0_42px_130px_rgba(0,0,0,0.82)]">
        <div className="relative h-full w-full">
          <div
            className={`home-cover-card-image absolute inset-0 bg-cover bg-center ${imageStateClass}`}
            style={{ backgroundImage: cssImageUrl(image) }}
          />
          {showLockLook ? (
            <div className="absolute right-2.5 top-2.5 z-20 grid h-8 w-8 place-items-center rounded-full bg-black/65 text-white shadow-[0_10px_24px_rgba(0,0,0,0.45)] ring-1 ring-white/10 backdrop-blur-[2px] sm:right-3 sm:top-3 sm:h-9 sm:w-9 md:h-10 md:w-10 lg:right-4 lg:top-4 lg:h-11 lg:w-11">
              <Lock className="h-3.5 w-3.5 stroke-[3] sm:h-4 sm:w-4 md:h-[1.1rem] md:w-[1.1rem] lg:h-5 lg:w-5" aria-hidden="true" />
              <span className="sr-only">{lockedTitle ?? "Conteudo bloqueado"}</span>
            </div>
          ) : null}
          <div className="home-cover-card-overlay absolute inset-0" />
          <div className="home-cover-card-gradient absolute inset-x-0 bottom-0 h-[78%] bg-gradient-to-t from-black via-black/92 to-transparent" />
          <div className="home-cover-card-content absolute inset-x-0 bottom-3 p-3 sm:bottom-4 sm:p-4 lg:bottom-5 lg:p-5">
            <h3 className="line-clamp-2 text-sm font-bold leading-tight text-white drop-shadow sm:text-base lg:text-lg">
              {title}
            </h3>
            {description ? (
              <p className="mt-2 line-clamp-2 text-[11px] leading-4 text-zinc-200 drop-shadow sm:mt-3 sm:line-clamp-3 sm:text-xs sm:leading-5">
                {description}
              </p>
            ) : null}
            {showAction ? (
              <div className="mt-2 flex items-center gap-1.5 sm:mt-3 sm:gap-2 lg:mt-4">
                <span className={`${cardActionClassName} bg-white text-black hover:bg-zinc-200`}>
                  <Play className="h-3.5 w-3.5 fill-current sm:h-4 sm:w-4" />
                  {actionLabel}
                </span>
              </div>
            ) : null}
            {showProgress ? (
              <div className="mt-3">
                <div className="mb-2 flex items-center justify-between gap-3 text-[11px] font-medium text-zinc-300 sm:text-xs">
                  <span className="line-clamp-1">{meta ?? "Progresso"}</span>
                  <span className="shrink-0 text-white">{Math.round(progress)}%</span>
                </div>
                <ProgressBar value={progress} />
              </div>
            ) : meta ? (
              <p className="mt-3 line-clamp-1 text-[11px] font-semibold text-zinc-300 sm:text-xs">
                {meta}
              </p>
            ) : null}
          </div>
          {/* Selo de liberacao: visivel sem passar o mouse (titulo e botao so aparecem no hover); no lugar da logo. */}
          {releaseLabel ? (
            <ContentNoticePill
              className="pointer-events-none absolute left-2 top-2 z-30 max-w-[calc(100%-3.75rem)] sm:left-3.5 sm:top-3.5 lg:left-4 lg:top-4 lg:max-w-[calc(100%-5.25rem)]"
              clockDependent={releaseLabel.clockDependent}
              label={releaseLabel.text}
            />
          ) : null}
          {/* Logo da escola dentro da superficie (ver VerticalCoverCard). */}
          {logoImage && !releaseLabel ? (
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
    </Link>
  );
}

type InternalPosterRowProps = {
  children: React.ReactNode;
  description?: string;
  title: string;
};

function InternalPosterRow({ children, description, title }: InternalPosterRowProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [hasHorizontalOverflow, setHasHorizontalOverflow] = useState(false);
  const [currentPage, setCurrentPage] = useState(0);
  const [pageCount, setPageCount] = useState(1);

  const updateScrollState = useCallback(() => {
    const row = rowRef.current;

    if (!row) {
      return;
    }

    const metrics = getCarouselMetrics(row, {
      minScrollDistance: 320,
      scrollFraction: 0.78
    });

    setHasHorizontalOverflow(metrics.hasOverflow);
    setCanScrollLeft(metrics.canScrollLeft);
    setCanScrollRight(metrics.canScrollRight);
    setCurrentPage(metrics.currentPage);
    setPageCount(metrics.pageCount);
  }, []);

  useEffect(() => {
    const row = rowRef.current;

    updateScrollState();

    if (!row) {
      return;
    }

    row.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", updateScrollState);

    const timeout = window.setTimeout(updateScrollState, 250);

    return () => {
      row.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
      window.clearTimeout(timeout);
    };
  }, [updateScrollState]);

  function scrollRow(direction: "left" | "right") {
    const row = rowRef.current;

    if (!row) {
      return;
    }

    const { scrollDistance } = getCarouselMetrics(row, {
      minScrollDistance: 320,
      scrollFraction: 0.78
    });
    row.scrollBy({
      behavior: "smooth",
      left: direction === "right" ? scrollDistance : -scrollDistance
    });

    window.setTimeout(updateScrollState, 420);
  }

  return (
    <section className="relative" id="conteudos">
      <div className="mb-4 flex items-end justify-between gap-4 px-[var(--member-row-inset)]">
        <div>
          <h2 className="text-2xl font-black text-white sm:text-3xl">{title}</h2>
          {description ? (
            <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-400">{description}</p>
          ) : null}
        </div>
        {hasHorizontalOverflow ? (
          <CarouselPaginationIndicator
            currentPage={currentPage}
            label={`Posicao do carrossel ${title}`}
            pageCount={pageCount}
          />
        ) : null}
      </div>
      <div className="relative">
        <div
          className="member-row-scroller scrollbar-hidden flex scroll-smooth gap-[0.75rem] [--member-row-gap:0.75rem] overflow-x-auto overflow-y-hidden overscroll-x-contain px-[var(--member-row-inset)] py-4"
          ref={rowRef}
        >
          {children}
        </div>
        <CarouselEdgeControls
          canScrollLeft={canScrollLeft}
          canScrollRight={canScrollRight}
          nextLabel={`Ver proximos cards de ${title}`}
          onNext={() => scrollRow("right")}
          onPrevious={() => scrollRow("left")}
          previousLabel={`Ver cards anteriores de ${title}`}
          verticalInset="internal"
        />
      </div>
    </section>
  );
}

export function ContentStructureSection({
  accessPreviewMode,
  formationCourseOpenMode,
  formationCourses,
  internalCardActionMode,
  item,
  modules,
  showLockedStates = true
}: ContentStructureSectionProps) {
  const isFormation = item.kind === "Formacao";
  const isCourseLike = ["Curso", "Bootcamp", "Mentoria", "Webinario", "Produto"].includes(item.kind);
  const totalLessons = modules.reduce((total, module) => total + module.lessons.length, 0);
  const showInternalCardActions = internalCardActionMode === "button";
  const firstModule = modules[0];
  const moduleRowTitle =
    item.kind === "Bootcamp"
      ? "Modulos do bootcamp"
      : item.kind === "Mentoria"
        ? "Modulos da mentoria"
        : item.kind === "Webinario"
          ? "Modulos do webinario"
          : item.kind === "Produto"
            ? "Modulos do produto"
            : "Modulos do curso";

  if (isFormation) {
    return (
      <div className="pb-24">
        <InternalPosterRow
          description={`${formationCourses.length} cursos organizados para a jornada de ${item.title}.`}
          title="Cursos da formacao"
        >
          {formationCourses.map((course) => {
            const href = formationCourseOpenMode === "course_lesson_format" && firstModule
              ? `/conteudo/${course.id}/aulas/${firstModule.id}`
              : `/conteudo/${course.id}`;
            const releaseNotice = getReleaseRuleNotice(course.releaseRule, "curso", course.releaseState);
            const isLocked = showLockedStates && Boolean(item.isLocked || course.isLocked || releaseNotice?.isLocked);
            const lockedDetail = item.isLocked
              ? "Este curso faz parte de um conteudo que ainda nao esta liberado para este aluno."
              : releaseNotice?.detail;

            return (
              <InternalPosterCard
                actionLabel={formationCourseOpenMode === "course_lesson_format" ? "Ver aulas" : "Ver curso"}
                description={course.description}
                href={withAccessPreviewParam(href, accessPreviewMode)}
                image={course.image}
                isLocked={isLocked}
                key={course.id}
                lockedDetail={lockedDetail}
                lockedTitle={item.isLocked ? "Acesso pendente" : releaseNotice?.title}
                meta={course.durationLabel ?? course.lessons}
                releaseLabel={releaseLabelOf(item.isLocked || course.isLocked ? null : releaseNotice)}
                progress={course.progress}
                showAction={showInternalCardActions}
                showProgress={false}
                title={course.title}
              />
            );
          })}
        </InternalPosterRow>
      </div>
    );
  }

  if (isCourseLike) {
    return (
      <div className="pb-24">
        <InternalPosterRow
          description={`${modules.length} modulos e ${totalLessons} aulas para seguir em ordem.`}
          title={moduleRowTitle}
        >
          {modules.map((module) => {
            const releaseNotice = getReleaseRuleNotice(module.releaseRule, "modulo", module.releaseState);
            const hasLessons = module.lessons.length > 0;
            const isLocked = Boolean((showLockedStates && (item.isLocked || releaseNotice?.isLocked)) || !hasLessons);
            const lockedDetail = item.isLocked
              ? "Este modulo fica disponivel quando o aluno tiver acesso ao conteudo."
              : !hasLessons
                ? "Este modulo ainda nao tem aulas publicadas."
                : releaseNotice?.detail;
            const lockedTitle = item.isLocked
              ? "Acesso pendente"
              : !hasLessons
                ? "Aulas em preparação"
                : releaseNotice?.title;

            return (
              <InternalPosterCard
                actionLabel="Ver aulas"
                description={module.description}
                href={withAccessPreviewParam(`/conteudo/${item.id}/aulas/${module.id}`, accessPreviewMode)}
                image={module.image}
                isLocked={isLocked}
                key={module.id}
                lockedDetail={lockedDetail}
                lockedTitle={lockedTitle}
                meta={module.meta}
                releaseLabel={releaseLabelOf(item.isLocked ? null : releaseNotice)}
                progress={module.progress}
                showAction={showInternalCardActions && !isLocked && hasLessons}
                title={module.title}
              />
            );
          })}
        </InternalPosterRow>
      </div>
    );
  }

  return null;
}
