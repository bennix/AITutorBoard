// src/components/SplitModal.tsx
import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X, Scissors, GitMerge } from "lucide-react";
import { toast } from "sonner";
import type { JobCard } from "@/types/jobcard";
import { useJobCardStore } from "@/stores/useJobCardStore";
import { useTranslation } from "react-i18next";

interface Props {
  card: JobCard;
  open: boolean;
  onClose: () => void;
}

export function SplitModal({ card, open, onClose }: Props) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<"split" | "merge">("split");
  const [splitText, setSplitText] = useState(card.ocrCorrected || card.ocrRaw);
  const [mergeSelected, setMergeSelected] = useState<Set<string>>(new Set());

  const { cards, createCard, setOcrRaw, setStage } = useJobCardStore();

  // Reset split text when card changes
  const currentText = card.ocrCorrected || card.ocrRaw;

  async function handleSplit() {
    const segments = splitText.split(/\n---\n/).map((s) => s.trim()).filter(Boolean);
    if (segments.length < 2) {
      toast.error(t('split_error'));
      return;
    }
    for (const seg of segments) {
      const newCard = await createCard(card.imagePaths, card.imageThumbnails, card.subject);
      await setOcrRaw(newCard.id, seg);
      await setStage(newCard.id, "ocr_extracted");
    }
    toast.success(t('split_success', { count: segments.length }));
    onClose();
  }

  async function handleMerge() {
    const toMerge = cards.filter((c) => mergeSelected.has(c.id) && c.id !== card.id);
    if (toMerge.length === 0) { toast.error(t('merge_error')); return; }
    const allTexts = [card.ocrCorrected || card.ocrRaw, ...toMerge.map((c) => c.ocrCorrected || c.ocrRaw)];
    const combined = allTexts.filter(Boolean).join("\n\n---\n\n");
    const allPaths = [...card.imagePaths];
    const allThumbs = [...card.imageThumbnails];
    for (const c of toMerge) {
      for (let i = 0; i < c.imagePaths.length && allPaths.length < 5; i++) {
        allPaths.push(c.imagePaths[i]);
        allThumbs.push(c.imageThumbnails[i]);
      }
    }
    const newCard = await createCard(allPaths, allThumbs, card.subject);
    await setOcrRaw(newCard.id, combined);
    await setStage(newCard.id, "ocr_extracted");
    toast.success(t('merge_success'));
    onClose();
  }

  const otherCards = cards.filter((c) => c.id !== card.id);

  return (
    <Dialog.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/50 z-40" />
        <Dialog.Content className="fixed inset-y-10 left-1/2 -translate-x-1/2 w-[640px] max-w-[95vw] z-50 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-2xl flex flex-col shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800">
            <span className="font-semibold text-sm text-zinc-800 dark:text-zinc-200">{t('split_merge_title')}</span>
            <Dialog.Close className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200">
              <X size={18} />
            </Dialog.Close>
          </div>

          {/* Tabs */}
          <div className="flex gap-0 px-5 pt-3">
            {[
              { id: "split", label: t('split'), icon: <Scissors size={13} /> },
              { id: "merge", label: t('merge'), icon: <GitMerge size={13} /> },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id as "split" | "merge")}
                className={[
                  "flex items-center gap-1.5 px-4 py-1.5 text-xs rounded-t border-b-2 transition-colors",
                  tab === t.id
                    ? "border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30"
                    : "border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200",
                ].join(" ")}
              >
                {t.icon} {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-auto px-5 py-4">
            {tab === "split" ? (
              <div className="space-y-3">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('split_hint')}
                </p>
                <textarea
                  value={splitText}
                  onChange={(e) => setSplitText(e.target.value)}
                  rows={14}
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-sm rounded-lg px-3 py-2.5 resize-none outline-none focus:border-blue-500 transition-colors font-mono placeholder-zinc-400 dark:placeholder-zinc-600"
                  placeholder={currentText || `${t('ocr_title')}…`}
                />
                <div className="flex justify-end gap-2">
                  <button onClick={onClose} className="px-4 py-2 text-sm text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors">
                    {t('cancel')}
                  </button>
                  <button
                    onClick={handleSplit}
                    className="px-4 py-2 text-sm bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors"
                  >
                    {t('confirm_split')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('merge_hint')}
                </p>
                {otherCards.length === 0 ? (
                  <p className="text-sm text-zinc-400 dark:text-zinc-600 text-center py-8">{t('no_cards_to_merge')}</p>
                ) : (
                  <div className="space-y-1.5 max-h-72 overflow-y-auto">
                    {otherCards.map((c) => (
                      <label key={c.id} className="flex items-center gap-3 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-blue-400 cursor-pointer transition-colors">
                        <input
                          type="checkbox"
                          checked={mergeSelected.has(c.id)}
                          onChange={() => {
                            setMergeSelected((prev) => {
                              const next = new Set(prev);
                              if (next.has(c.id)) next.delete(c.id);
                              else next.add(c.id);
                              return next;
                            });
                          }}
                          className="accent-blue-500"
                        />
                        <img src={c.imageThumbnails[0]} alt="" className="w-8 h-8 rounded object-cover bg-zinc-200 dark:bg-zinc-700" />
                        <span className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2 flex-1">
                          {c.ocrCorrected || c.ocrRaw || t('waiting_ocr_short')}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <button onClick={onClose} className="px-4 py-2 text-sm text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors">
                    {t('cancel')}
                  </button>
                  <button
                    onClick={handleMerge}
                    disabled={mergeSelected.size === 0}
                    className="px-4 py-2 text-sm bg-blue-600 hover:bg-blue-500 disabled:bg-zinc-300 dark:disabled:bg-zinc-700 text-white rounded-lg transition-colors"
                  >
                    {t('confirm_merge')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
