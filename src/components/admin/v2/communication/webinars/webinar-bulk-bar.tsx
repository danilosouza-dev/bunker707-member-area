"use client";

import { Archive, ArchiveRestore, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { Button } from "@/components/ui/button";
import { settleAction } from "@/lib/action-result";
import { archiveWebinars, unarchiveWebinars } from "@/server/webinars/actions";
import { WEBINAR_ADMIN_COPY } from "@/server/webinars/editor-model";
import { ErrorBanner } from "../../error-banner";
import { ConfirmDialog } from "../../settings/kit";
import { adminToast } from "../../toast";

// Barra "N selecionados" da lista de Webinários (pedido do produtor de 28/11/2026): no rodape, no mesmo desenho da
// barra dos Alunos, com Arquivar (o encerrado e o cancelado, com a confirmacao no plural) e Desarquivar (o arquivado,
// sem confirmacao: so desfaz). Cada webinario passa no servidor pelas mesmas regras do menu "…"; o que nao pode ficar
// de fora num banner com o titulo e o motivo, que fica na tela ate ser fechado (nunca em toast).

export type WebinarBulkItem = { action: "archive" | "unarchive"; id: string; title: string; updatedAt: string };

type BulkAction = WebinarBulkItem["action"];

type Failure = { action: BulkAction; rows: { error: string; title: string }[] } | { message: string };

const floatingBar =
  "sticky bottom-4 z-30 flex min-w-0 flex-wrap items-center gap-3 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-3)] px-4 py-3 shadow-[0_16px_40px_rgba(0,0,0,0.45)] animate-in fade-in slide-in-from-bottom-2 duration-200 ease-[var(--ease-admin)] motion-reduce:animate-none";

type WebinarBulkBarProps = {
  /** Os selecionados desta pagina que entram numa acao em lote. */
  items: readonly WebinarBulkItem[];
  onClear: () => void;
  /** Os que mudaram: saem da selecao. */
  onDone: (ids: readonly string[]) => void;
};

export function WebinarBulkBar({ items, onClear, onDone }: WebinarBulkBarProps) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<BulkAction | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const copy = WEBINAR_ADMIN_COPY.bulk;
  const toArchive = items.filter((item) => item.action === "archive");
  const toUnarchive = items.filter((item) => item.action === "unarchive");

  async function run(action: BulkAction) {
    const targets = action === "archive" ? toArchive : toUnarchive;

    if (targets.length === 0 || busy) {
      return;
    }

    const titles = new Map(targets.map((item) => [item.id, item.title]));
    const input = { items: targets.map((item) => ({ expectedUpdatedAt: item.updatedAt, id: item.id })) };

    setBusy(action);
    setFailure(null);

    try {
      const result = await settleAction(() => (action === "archive" ? archiveWebinars(input) : unarchiveWebinars(input)));

      if (!result.ok) {
        setFailure({ message: result.error });
        return;
      }

      const { done, failed } = result.data;

      if (done.length > 0) {
        adminToast.success(copy.toast(action, done.length));
        onDone(done.map((item) => item.id));
      }

      if (failed.length > 0) {
        setFailure({ action, rows: failed.map((item) => ({ error: item.error, title: titles.get(item.id) ?? item.id.slice(0, 8) })) });
      }

      // O que mudou sai da lista (ou volta para ela): a pagina e buscada de novo numa transicao.
      startTransition(() => router.refresh());
    } finally {
      setBusy(null);
      setConfirming(false);
    }
  }

  const banner = failure ? (
    <ErrorBanner
      action={
        <Button className="px-3 text-[var(--text-secondary)]" onClick={() => setFailure(null)} type="button" variant="ghost">
          Fechar
        </Button>
      }
      title={"rows" in failure ? copy.failedTitle(failure.action, failure.rows.length) : WEBINAR_ADMIN_COPY.failures.generic}
    >
      {"rows" in failure ? (
        <ul className="flex flex-col gap-1" data-bulk-failures="">
          {failure.rows.map((row, index) => (
            <li key={`${index}:${row.title}`}>
              <span className="font-medium text-[var(--text-primary)]">{row.title}</span>: {row.error}
            </li>
          ))}
        </ul>
      ) : (
        failure.message
      )}
    </ErrorBanner>
  ) : null;

  if (items.length === 0) {
    return banner;
  }

  return (
    <>
      {banner}
      <div aria-label={copy.barLabel} className={floatingBar} data-webinar-bulk-bar="" role="region">
        <span className="text-sm font-medium text-[var(--text-primary)]" aria-live="polite">
          {copy.selected(items.length)}
        </span>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {toUnarchive.length > 0 ? (
            <Button className="px-3" disabled={busy !== null} onClick={() => void run("unarchive")} type="button" variant="secondary">
              <ArchiveRestore aria-hidden="true" className="size-4" />
              {busy === "unarchive" ? copy.working.unarchive : toArchive.length > 0 ? `${copy.unarchive} (${toUnarchive.length})` : copy.unarchive}
            </Button>
          ) : null}
          {toArchive.length > 0 ? (
            <Button className="px-3" disabled={busy !== null} onClick={() => setConfirming(true)} type="button">
              <Archive aria-hidden="true" className="size-4" />
              {toUnarchive.length > 0 ? `${copy.archive} (${toArchive.length})` : copy.archive}
            </Button>
          ) : null}
          <Button className="px-2 text-[var(--text-secondary)]" disabled={busy !== null} onClick={onClear} type="button" variant="ghost">
            <X aria-hidden="true" className="size-4" />
            <span className="max-sm:sr-only">{copy.clear}</span>
          </Button>
        </span>
      </div>
      <ConfirmDialog
        busy={busy === "archive"}
        confirmLabel={busy === "archive" ? copy.working.archive : copy.archive}
        description={copy.archiveConfirm.description}
        onConfirm={() => void run("archive")}
        onOpenChange={setConfirming}
        open={confirming}
        title={copy.archiveConfirm.title(toArchive.length)}
      />
    </>
  );
}
