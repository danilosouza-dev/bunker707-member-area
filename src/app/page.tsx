import { AppShell } from "@/components/app-shell";
import { ContentRow } from "@/components/content-row";
import { HeroSection } from "@/components/hero-section";
import { FeaturedStructureHomeSection } from "@/components/featured-structure-home-section";
import { MemberFooter } from "@/components/member-footer";
import { HomeLivesRow } from "@/components/member/webinars/home-lives-row";
import { normalizeAccessPreviewMode } from "@/lib/access-preview";
import { getAppShellData, getHomePageData } from "@/server/db/platform-store";
import { requireStudentPageUser } from "@/server/auth/guards";
import { pageKeyOfRoute } from "@/server/member-area/page-visit-model";
import { trackMemberPageVisit } from "@/server/member-area/page-visits";
import { isHeroVisible, resolveHomeHero } from "@/server/member-area/home-hero-model";
import { getHomeWebinars } from "@/server/webinars/student-queries";
import { WEBINARS_FEATURE, featureVisible } from "@/server/licensing/features";

export const dynamic = "force-dynamic";

type HomeProps = {
  searchParams?: Promise<{
    accessPreview?: string | string[];
  }>;
};

export default async function Home({ searchParams }: HomeProps) {
  const resolvedSearchParams = await searchParams;
  const requestedAccessPreviewMode = normalizeAccessPreviewMode(resolvedSearchParams?.accessPreview);
  const user = await requireStudentPageUser("/");
  const shellData = await getAppShellData(user);
  const accessPreviewMode = shellData.canUseAccessPreview ? requestedAccessPreviewMode : undefined;
  // O card "Proxima live" (docs/30 §1.1) vem em paralelo e nunca derruba a pagina. A faixa "Ao vivo agora" e "Comeca em
  // 1 h: Entrar" saiu daqui: ela fica no topo de todas as paginas (AppShell, live-now-banner.tsx). Sem o modulo dos
  // Webinarios na licenca (docs/32 §11.8), nem le as lives: a fileira some. Onde a fileira "Lives" fica, e se fica, a
  // equipe decide na Vitrine como qualquer outra fileira (a linha `variant: "lives"` de homeRows, na ordem publicada).
  const webinarsOn = featureVisible(WEBINARS_FEATURE, shellData.disabledFeatures);
  const [{ hero: storedHero, homeRows, modalStructures }, lives] = await Promise.all([
    getHomePageData(accessPreviewMode, user),
    webinarsOn ? getHomeWebinars(user.id, undefined, { accessPreviewMode }) : null
  ]);
  // Destaque gravado em Área de membros > Destaque: normalizado e com o botão conferido (link seguro).
  const hero = resolveHomeHero(storedHero);
  const heroVisible = isHeroVisible(hero);
  await trackMemberPageVisit({ accessPreviewMode, pageKey: pageKeyOfRoute("/"), userId: user.id });

  return (
    <AppShell
      accessPreviewMode={accessPreviewMode}
      branding={shellData.branding}
      canUseAccessPreview={shellData.canUseAccessPreview}
      disabledFeatures={shellData.disabledFeatures}
      student={shellData.student}
    >
      <HeroSection accessPreviewMode={accessPreviewMode} hero={hero} />
      <div className={`relative z-20 space-y-20 pb-24 ${heroVisible ? "mt-[var(--member-hero-overlap)]" : "pt-24"}`}>
        {homeRows.map((row) => {
          if (row.variant === "lives") {
            // Sem live nem replay para este aluno (ou sem o modulo), a fileira nao aparece.
            return lives?.card ? (
              <HomeLivesRow accessPreviewMode={accessPreviewMode} card={lives.card} key={row.id} serverNow={lives.now} title={row.title} />
            ) : null;
          }

          if (row.variant === "course_modules" && row.course && row.modules) {
            return (
              <FeaturedStructureHomeSection
                accessPreviewMode={accessPreviewMode}
                key={row.id}
                media={modalStructures[row.course.id]?.media}
                modalStructures={modalStructures}
                row={row}
              />
            );
          }

          return (
            <ContentRow
              accessPreviewMode={accessPreviewMode}
              items={row.items}
              key={row.id}
              modalStructures={modalStructures}
              subtitle={row.subtitle}
              title={row.title}
              variant={row.variant === "continue" ? "continue" : "vertical"}
            />
          );
        })}
      </div>
      <MemberFooter branding={shellData.branding} />
    </AppShell>
  );
}
