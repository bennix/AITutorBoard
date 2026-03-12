// src/components/FollowUpPanel.tsx
import { useState, useRef, useEffect } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X, Send, Loader2, ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";
import type { JobCard, SolveModelId } from "@/types/jobcard";
import { SOLVE_MODELS } from "@/types/jobcard";
import { useJobCardStore } from "@/stores/useJobCardStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { streamCompletion } from "@/services/zenmux-stream";
import { buildAuditPrompt } from "@/services/vision-ocr";
import { MathMarkdown } from "./MathMarkdown";
import { useTranslation } from "react-i18next";

const getQuickReplies = (t: any) => [
  {
    icon: "💡",
    label: t('quick_solve_elegant'),
    prompt: t('quick_solve_elegant_prompt'),
    colorClass: "bg-blue-100 text-blue-700 hover:bg-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:hover:bg-blue-900/50"
  },
  {
    icon: "⚠️",
    label: t('quick_traps'),
    prompt: t('quick_traps_prompt'),
    colorClass: "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
  },
  {
    icon: "🧠",
    label: t('quick_patterns'),
    prompt: t('quick_patterns_prompt'),
    colorClass: "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
  },
  {
    icon: "⚡",
    label: t('quick_faster'),
    prompt: t('quick_faster_prompt'),
    colorClass: "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
  },
  {
    icon: "📝",
    label: t('quick_test_me'),
    prompt: t('quick_test_me_prompt'),
    colorClass: "bg-orange-100 text-orange-700 hover:bg-orange-200 dark:bg-orange-900/30 dark:text-orange-300 dark:hover:bg-orange-900/50"
  }
];

interface Props {
  card: JobCard;
  open: boolean;
  onClose: () => void;
}

function buildSolveContext(card: JobCard): string {
  if (card.solveResults.length > 0) {
    return card.solveResults
      .map((r) => {
        const label = SOLVE_MODELS.find((m) => m.id === r.model)?.label ?? r.model;
        return `### ${label}\n\n${r.content}`;
      })
      .join("\n\n---\n\n");
  }
  return card.expertSolution;
}

export function FollowUpPanel({ card, open, onClose }: Props) {
  const { t, i18n: i18nInstance } = useTranslation();
  const QUICK_REPLIES = getQuickReplies(t);
  const [input, setInput] = useState("");
  const [chatModel, setChatModel] = useState<SolveModelId>(SOLVE_MODELS[1].id);
  const [selectedAuditModels, setSelectedAuditModels] = useState<Set<SolveModelId>>(
    new Set([SOLVE_MODELS[1].id])
  );
  const [isChatStreaming, setIsChatStreaming] = useState(false);
  const [chatStream, setChatStream] = useState("");
  const [auditStreams, setAuditStreams] = useState<Record<string, string>>({});
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditExpanded, setAuditExpanded] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { addFollowUpMessage, addAuditResult, setStage } = useJobCardStore();
  const apiKey = useSettingsStore((s) => s.apiKey);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [card.followUpMessages, chatStream]);

  function toggleAuditModel(id: SolveModelId) {
    setSelectedAuditModels((prev) => {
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

  async function handleAudit() {
    if (!apiKey) { toast.error(t('api_key_required') || "请先配置 API Key"); return; }
    const solveContext = buildSolveContext(card);
    if (!solveContext) { toast.error(t('solve_required') || "请先完成解题"); return; }

    const models = Array.from(selectedAuditModels);
    setIsAuditing(true);
    // Initialize all streams to empty string (shows "等待中…" → content streams in)
    setAuditStreams(Object.fromEntries(models.map((m) => [m, ""])));

    const prompt = buildAuditPrompt(card.ocrCorrected, solveContext, card.subject, i18nInstance.language);
    let finishedCount = 0;
    const total = models.length;

    await Promise.all(
      models.map((model) => {
        let accumulated = "";
        return streamCompletion({
          model,
          apiKey,
          messages: [{ role: "user", content: prompt }],
          onChunk: (chunk) => {
            accumulated += chunk;
            setAuditStreams((prev) => ({ ...prev, [model]: (prev[model] ?? "") + chunk }));
          },
          onDone: async () => {
            await addAuditResult(card.id, { model, content: accumulated, createdAt: Date.now() });
            // Remove from streams (result now in card.auditResults)
            setAuditStreams((prev) => {
              const next = { ...prev };
              delete next[model];
              return next;
            });
            finishedCount++;
            if (finishedCount === total) {
              setIsAuditing(false);
              await setStage(card.id, "multi_model_audited");
              toast.success(t('audit_done'));
            }
          },
          onError: (err) => {
            setAuditStreams((prev) => {
              const next = { ...prev };
              delete next[model];
              return next;
            });
            finishedCount++;
            if (finishedCount === total) setIsAuditing(false);
            toast.error(`${model} ${t('audit_failed')}: ${err.message}`);
          },
        });
      })
    );
  }

  async function handleSend(overrideInput?: string) {
    const userMsg = (typeof overrideInput === "string" ? overrideInput : input).trim();
    if (!userMsg || isChatStreaming) return;
    if (!apiKey) { toast.error(t('api_key_required')); return; }

    if (typeof overrideInput !== "string") {
      setInput("");
    }
    
    await addFollowUpMessage(card.id, {
      role: "user", content: userMsg, model: chatModel, createdAt: Date.now(),
    });

    setIsChatStreaming(true);
    setChatStream("");

    const history = card.followUpMessages.map((m) => ({ role: m.role, content: m.content }));
    const systemMsg = {
      role: "system",
      content: `${t('solve_context_prefix')}\n\n${t('problem')}：${card.ocrCorrected}\n\n${t('solution')}：${buildSolveContext(card)}\n\nPlease respond in ${i18nInstance.language} language.`,
    };

    let accumulated = "";
    await streamCompletion({
      model: chatModel,
      apiKey,
      messages: [systemMsg, ...history, { role: "user", content: userMsg }],
      onChunk: (chunk) => {
        accumulated += chunk;
        setChatStream((b) => b + chunk);
      },
      onDone: async () => {
        setChatStream("");
        await addFollowUpMessage(card.id, {
          role: "assistant", content: accumulated, model: chatModel, createdAt: Date.now(),
        });
        setIsChatStreaming(false);
      },
      onError: (err) => {
        setIsChatStreaming(false);
        toast.error(`${t('request_failed')}: ${err.message}`);
      },
    });
  }

  // Audit display: models currently streaming OR with saved results
  const auditStreamKeys = Object.keys(auditStreams);
  const savedAuditModels = [...new Set(card.auditResults.map((r) => r.model))];
  const auditDisplayModels = SOLVE_MODELS.filter(
    (m) => auditStreamKeys.includes(m.id) || savedAuditModels.includes(m.id)
  );
  const hasAuditContent = auditDisplayModels.length > 0;
  const auditColCount = auditDisplayModels.length >= 3 ? 3 : auditDisplayModels.length === 2 ? 2 : 1;
  const auditGridClass = auditColCount === 3 ? "grid-cols-3" : auditColCount === 2 ? "grid-cols-2" : "grid-cols-1";

  return (
    <Dialog.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 z-40" />
        <Dialog.Content className="fixed bottom-0 left-0 right-0 z-50 bg-white dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-700 rounded-t-2xl flex flex-col max-h-[82vh] shadow-2xl">

          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
            <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">{t('follow_up')} / {t('audit')}</span>
            <Dialog.Close className="text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-200">
              <X size={18} />
            </Dialog.Close>
          </div>

          {/* ── Audit section ── */}
          <div className="shrink-0 border-b border-zinc-200 dark:border-zinc-800">
            {/* Audit model selector + trigger */}
            <div className="flex items-center gap-2 px-4 py-2">
              <span className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0">{t('audit')}：</span>
              {/* Scrollable model pills — separate from fixed action buttons */}
              <div className="flex gap-1.5 overflow-x-auto flex-1 min-w-0">
                {SOLVE_MODELS.map((m) => {
                  const isSelected = selectedAuditModels.has(m.id);
                  const isStreamingThis = m.id in auditStreams;
                  return (
                    <button
                      key={m.id}
                      onClick={() => !isAuditing && toggleAuditModel(m.id)}
                      disabled={isAuditing}
                      className={[
                        "flex items-center gap-1 px-3 py-1 rounded-full text-xs whitespace-nowrap shrink-0 transition-colors",
                        isSelected
                          ? "bg-purple-700 text-white"
                          : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700",
                        isAuditing ? "opacity-60 cursor-not-allowed" : "",
                      ].join(" ")}
                    >
                      {isStreamingThis && <Loader2 size={10} className="animate-spin" />}
                      {m.label}
                    </button>
                  );
                })}
              </div>
              {/* Fixed action buttons — always visible */}
              <button
                onClick={handleAudit}
                disabled={isAuditing}
                className="flex items-center gap-1 px-3 py-1 rounded-full text-xs bg-purple-800 hover:bg-purple-700 disabled:opacity-50 text-white whitespace-nowrap shrink-0 transition-colors"
              >
                {isAuditing && <Loader2 size={10} className="animate-spin" />}
                {isAuditing ? `...` : t('audit')}
              </button>
              {hasAuditContent && (
                <button
                  onClick={() => setAuditExpanded((v) => !v)}
                  className="p-1 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 shrink-0"
                >
                  {auditExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
              )}
            </div>

            {/* Parallel audit results grid */}
            {auditExpanded && hasAuditContent && (
              <div className={`grid ${auditGridClass} divide-x divide-zinc-200 dark:divide-zinc-800 border-t border-zinc-200 dark:border-zinc-800`}>
                {auditDisplayModels.map((m) => {
                  const isStreamingThis = m.id in auditStreams;
                  const streamText = auditStreams[m.id];
                  // Most recent saved result for this model
                  const savedResults = card.auditResults.filter((r) => r.model === m.id);
                  const latestSaved = savedResults[savedResults.length - 1]?.content;
                  const content = isStreamingThis ? streamText : latestSaved;

                  return (
                    <div key={m.id} className="flex flex-col">
                      {/* Model header */}
                      <div className="flex items-center gap-2 px-3 py-1.5 bg-zinc-50 dark:bg-zinc-900/70 sticky top-0">
                        {isStreamingThis ? (
                          <Loader2 size={10} className="animate-spin text-purple-400 shrink-0" />
                        ) : (
                          <div className="w-1.5 h-1.5 rounded-full bg-purple-500 shrink-0" />
                        )}
                        <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300 truncate">
                          {m.label}
                        </span>
                        {isStreamingThis && (
                          <span className="text-[10px] text-purple-400 ml-auto shrink-0">{t('auditing')}</span>
                        )}
                        {savedResults.length > 1 && (
                          <span className="text-[10px] text-zinc-400 ml-auto">×{savedResults.length}</span>
                        )}
                      </div>

                      {/* Live stream → final Markdown */}
                      <div
                        className="overflow-y-auto p-3 prose prose-sm dark:prose-invert max-w-none"
                        style={{ maxHeight: "11rem" }}
                      >
                        {content ? (
                          <MathMarkdown>{content}</MathMarkdown>
                        ) : (
                          <p className="text-zinc-400 dark:text-zinc-600 text-sm">{t('waiting')}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── Follow-up chat ── */}
          <div className="overflow-y-auto p-4 space-y-3" style={{ minHeight: "2.25rem", maxHeight: "14rem" }}>
            {card.followUpMessages.length === 0 && !chatStream && (
              <p className="text-xs text-zinc-400 dark:text-zinc-600 text-center py-4">
                {t('input_placeholder')}
              </p>
            )}
            {card.followUpMessages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={[
                    "max-w-[85%] rounded-xl px-3 py-2 text-sm",
                    msg.role === "user"
                      ? "bg-blue-700 text-white rounded-br-none"
                      : "bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 rounded-bl-none",
                  ].join(" ")}
                >
                  {msg.role === "assistant" ? (
                    <MathMarkdown className="prose prose-sm dark:prose-invert max-w-none">
                      {msg.content}
                    </MathMarkdown>
                  ) : (
                    msg.content
                  )}
                  <div className="mt-1 text-[10px] opacity-50">
                    {SOLVE_MODELS.find((sm) => sm.id === msg.model)?.label ?? msg.model.split("/")[1]}
                  </div>
                </div>
              </div>
            ))}

            {/* Live chat stream */}
            {chatStream && (
              <div className="flex justify-start">
                <div className="max-w-[85%] bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 rounded-xl rounded-bl-none px-3 py-2">
                  <MathMarkdown className="prose prose-sm dark:prose-invert max-w-none">
                    {chatStream}
                  </MathMarkdown>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* ── Chat input ── */}
          <div className="shrink-0 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
            {/* Quick Replies */}
            <div className="flex gap-2 overflow-x-auto px-4 pt-3 pb-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
              {QUICK_REPLIES.map((qr, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSend(qr.prompt)}
                  disabled={isChatStreaming}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs whitespace-nowrap transition-colors shrink-0 disabled:opacity-50 ${qr.colorClass}`}
                >
                  <span>{qr.icon}</span>
                  <span className="font-medium">{qr.label}</span>
                </button>
              ))}
            </div>

            {/* Chat model selector */}
            <div className="flex items-center gap-2 px-4 py-2 border-b border-zinc-200 dark:border-zinc-700 mt-1">
              <span className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0">{t('follow_up')}：</span>
              <div className="flex gap-1.5 overflow-x-auto flex-1 min-w-0">
                {SOLVE_MODELS.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setChatModel(m.id)}
                    className={[
                      "px-3 py-1 rounded-full text-xs whitespace-nowrap shrink-0 transition-colors",
                      chatModel === m.id
                        ? "bg-blue-600 text-white"
                        : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700",
                    ].join(" ")}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-end gap-2 px-4 py-3">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={t('input_placeholder')}
                rows={2}
                className="flex-1 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 text-sm rounded-lg px-3 py-2 resize-none outline-none placeholder-zinc-400 dark:placeholder-zinc-600"
              />
              <button
                onClick={() => handleSend()}
                disabled={isChatStreaming || !input.trim()}
                className="p-2 bg-blue-600 hover:bg-blue-500 disabled:bg-zinc-700 text-white rounded-lg transition-colors"
              >
                {isChatStreaming ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              </button>
            </div>
          </div>

        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
