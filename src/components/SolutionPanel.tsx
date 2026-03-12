// src/components/SolutionPanel.tsx
import { useState } from "react";
import { Loader2, ChevronDown, ChevronUp, Check } from "lucide-react";
import { toast } from "sonner";
import type { JobCard, SolveModelId } from "@/types/jobcard";
import { SOLVE_MODELS } from "@/types/jobcard";
import { useJobCardStore } from "@/stores/useJobCardStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { streamCompletion } from "@/services/zenmux-stream";
import { buildSolvePrompt, buildAuditPrompt } from "@/services/vision-ocr";
import { MathMarkdown } from "./MathMarkdown";
import { useTranslation } from "react-i18next";

interface Props {
  card: JobCard;
  onOpenFollowUp: () => void;
}

export function SolutionPanel({ card, onOpenFollowUp }: Props) {
  const { t, i18n: i18nInstance } = useTranslation();
  const [collapsed, setCollapsed] = useState(false);
  const [solvingModels, setSolvingModels] = useState<Set<SolveModelId>>(new Set());
  // Models selected for the NEXT solve run
  const [selectedModels, setSelectedModels] = useState<Set<SolveModelId>>(
    new Set([SOLVE_MODELS[0].id])
  );
  // Which tab is currently active
  const [activeTab, setActiveTab] = useState<SolveModelId | null>(null);

  const { appendModelStream, commitModelStream, setStage } = useJobCardStore();
  const streamingContent = useJobCardStore((s) => s.streamingContent);
  const apiKey = useSettingsStore((s) => s.apiKey);

  function toggleModel(id: SolveModelId) {
    setSelectedModels((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        if (next.size === 1) return prev;
        next.delete(id);
      } else {
        if (next.size >= 3) { toast.error(t('max_3_models')); return prev; }
        next.add(id);
      }
      return next;
    });
  }

  async function runSolve(models: SolveModelId[]) {
    if (!apiKey) { toast.error(t('api_key_required')); return; }
    if (!card.ocrCorrected) { toast.error(t('correction_required')); return; }

    setSolvingModels(new Set(models));
    // Auto-switch to the first new model
    setActiveTab(models[0]);

    const prompt = buildSolvePrompt(card.ocrCorrected, card.subject, i18nInstance.language);
    let finishedCount = 0;
    const total = models.length;

    await Promise.all(
      models.map((model) =>
        streamCompletion({
          model,
          apiKey,
          messages: [{ role: "user", content: prompt }],
          onChunk: (chunk) => appendModelStream(card.id, model, chunk),
          onDone: async () => {
            await commitModelStream(card.id, model);
            finishedCount++;
            setSolvingModels((prev) => {
              const next = new Set(prev);
              next.delete(model);
              return next;
            });
            if (finishedCount === total) {
              await setStage(card.id, "expert_solved");
              toast.success(t('solve_done'));
            }
          },
          onError: (err) => {
            setSolvingModels((prev) => {
              const next = new Set(prev);
              next.delete(model);
              return next;
            });
            toast.error(`${model} ${t('solve_failed')}: ${err.message}`);
          },
        })
      )
    );
  }

  // All model tabs: those with a saved result or currently streaming
  const tabModels = SOLVE_MODELS.filter(
    (m) =>
      card.solveResults.some((r) => r.model === m.id) ||
      !!streamingContent[`${card.id}::${m.id}`]
  );


  // Resolve active tab — fallback to first available
  const tabModelIds = new Set(tabModels.map((m) => m.id));
  const resolvedTab: SolveModelId | null =
    activeTab && (tabModelIds.has(activeTab) || !!streamingContent[`${card.id}::${activeTab}`])
      ? activeTab
      : tabModels[0]?.id ?? null;

  const activeContent = resolvedTab
    ? card.solveResults.find((r) => r.model === resolvedTab)?.content ||
      streamingContent[`${card.id}::${resolvedTab}`] ||
      ""
    : "";

  const isSolving = solvingModels.size > 0;
  const hasResults = card.solveResults.length > 0;
  const showSelector = card.stage === "user_corrected";

  return (
    <div className="border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">{t('solution')}</span>
          {isSolving && (
            <span className="flex items-center gap-1 text-[10px] text-blue-400">
              <Loader2 size={10} className="animate-spin" />
              {solvingModels.size}{t('solving_prefix')}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {(hasResults || card.stage === "multi_model_audited") && (
            <button
              onClick={onOpenFollowUp}
              className="text-xs bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 px-3 py-1 rounded transition-colors"
            >
              {t('follow_up')} / {t('audit')}
            </button>
          )}
          <button
            onClick={() => setCollapsed((v) => !v)}
            className="text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
          >
            {collapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          {/* ── Initial model selector (before first solve) ── */}
          {showSelector && (
            <div className="flex items-center gap-2 px-4 py-2 border-b border-zinc-200 dark:border-zinc-800">
              <span className="text-xs text-zinc-500 shrink-0">{t('select_model_limit')}</span>
              <div className="flex gap-1.5 overflow-x-auto flex-1 min-w-0">
                {SOLVE_MODELS.map((m) => {
                  const isSelected = selectedModels.has(m.id);
                  return (
                    <button
                      key={m.id}
                      onClick={() => !isSolving && toggleModel(m.id)}
                      disabled={isSolving}
                      className={[
                        "flex items-center gap-1 px-3 py-1 rounded-full text-xs whitespace-nowrap shrink-0 transition-colors",
                        isSelected ? "bg-blue-600 text-white" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700",
                        isSolving ? "opacity-60 cursor-not-allowed" : "",
                      ].join(" ")}
                    >
                      {isSelected ? <Check size={10} /> : null}
                      {m.label}
                    </button>
                  );
                })}
              </div>
              <button
                onClick={() => runSolve(Array.from(selectedModels))}
                disabled={isSolving}
                className="flex items-center gap-1.5 bg-blue-700 hover:bg-blue-600 disabled:bg-zinc-700 text-white text-xs px-3 py-1 rounded transition-colors shrink-0"
              >
                {isSolving && <Loader2 size={12} className="animate-spin" />}
                {isSolving ? t('solving') : t('start_solve')}
              </button>
            </div>
          )}

          {/* ── SOLVING: split grid — all models visible simultaneously ── */}
          {isSolving && tabModels.length > 0 && (
            <div className={[
              "grid divide-x divide-zinc-200 dark:divide-zinc-800",
              tabModels.length >= 3 ? "grid-cols-3" : tabModels.length === 2 ? "grid-cols-2" : "grid-cols-1",
            ].join(" ")}>
              {tabModels.map((m) => {
                const streamKey = `${card.id}::${m.id}`;
                const isStreaming = !!streamingContent[streamKey];
                // Prefer saved result (stream already committed) over live stream
                const savedResult = card.solveResults.find((r) => r.model === m.id)?.content;
                const content = savedResult || streamingContent[streamKey] || "";
                const isDone = !!savedResult;
                return (
                  <div key={m.id} className="flex flex-col min-w-0">
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
                      {isStreaming
                        ? <Loader2 size={10} className="animate-spin text-blue-400 shrink-0" />
                        : <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${isDone ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-600"}`} />}
                      <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300 truncate">{m.label}</span>
                      {isStreaming && <span className="text-[10px] text-blue-400 ml-auto shrink-0">{t('generating')}</span>}
                      {isDone && !isStreaming && <span className="text-[10px] text-emerald-500 ml-auto shrink-0">{t('done')}</span>}
                    </div>
                    <div className="overflow-y-auto p-3 prose prose-sm dark:prose-invert max-w-none" style={{ maxHeight: "18rem" }}>
                      {content
                        ? <MathMarkdown>{content}</MathMarkdown>
                        : <div className="flex items-center gap-2 text-zinc-400 text-sm"><Loader2 size={12} className="animate-spin" />{t('solving')}</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ── DONE: tabs — switch between completed results ── */}
          {!isSolving && tabModels.length > 0 && (
            <>
              <div className="flex items-center border-b border-zinc-200 dark:border-zinc-800 overflow-x-auto">
                {tabModels.map((m) => {
                  const isActive = resolvedTab === m.id;
                  return (
                    <button
                      key={m.id}
                      onClick={() => setActiveTab(m.id)}
                      className={[
                        "flex items-center gap-1.5 px-4 py-2 text-xs whitespace-nowrap shrink-0 border-b-2 transition-colors",
                        isActive
                          ? "border-blue-500 text-zinc-900 dark:text-zinc-100 font-medium"
                          : "border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200",
                      ].join(" ")}
                    >
                      <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      {m.label}
                    </button>
                  );
                })}
              </div>
              <div className="overflow-y-auto p-4 prose prose-sm dark:prose-invert max-w-none" style={{ maxHeight: "22rem" }}>
                {activeContent
                  ? <MathMarkdown>{activeContent}</MathMarkdown>
                  : <p className="text-zinc-400 dark:text-zinc-600 text-sm">{t('no_content')}</p>}
              </div>
            </>
          )}

          {/* ── Empty state ── */}
          {!isSolving && tabModels.length === 0 && (
            <div className="p-4 text-zinc-400 dark:text-zinc-600 text-sm">
              {showSelector ? t('start_solve') : t('no_content')}
            </div>
          )}
        </>
      )}
    </div>
  );
}
