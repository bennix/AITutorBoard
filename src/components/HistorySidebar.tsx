// src/components/HistorySidebar.tsx
import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import { Plus, Trash2, Download, CheckSquare, Square, X } from "lucide-react";
import { useJobCardStore } from "@/stores/useJobCardStore";
import { saveImageLocally, generateThumbnail } from "@/services/image-store";
import { exportCardToFile, exportCardsToDirectory, exportCardToPdf } from "@/services/export";
import { STAGE_LABELS, type JobCardStage, type JobCard } from "@/types/jobcard";
import { useTranslation } from "react-i18next";
import { FileDown } from "lucide-react";

const STAGE_COLORS: Record<JobCardStage, string> = {
  image_uploaded: "bg-zinc-400 dark:bg-zinc-500",
  ocr_extracted: "bg-yellow-500",
  user_corrected: "bg-blue-500",
  expert_solved: "bg-emerald-500",
  multi_model_audited: "bg-purple-500",
};

export function HistorySidebar() {
  const { t } = useTranslation();
  const { cards, activeCardId, setActiveCard, createCard, deleteCard, deleteCards } =
    useJobCardStore();

  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  async function handleNewCard() {
    const result = await open({
      multiple: true,
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }],
    });
    if (!result) return;
    const paths = Array.isArray(result) ? result : [result];
    if (paths.length === 0) return;

    // Up to 5 images per card
    const limited = paths.slice(0, 5);
    try {
      const localPaths = await Promise.all(limited.map(saveImageLocally));
      const thumbnails = await Promise.all(localPaths.map(generateThumbnail));
      await createCard(localPaths, thumbnails);
    } catch (err: any) {
      toast.error(`${t('upload_failed') || '上传失败'}: ${err.message}`);
    }
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (selected.size === cards.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(cards.map((c) => c.id)));
    }
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelected(new Set());
  }

  async function handleDeleteSelected() {
    if (selected.size === 0) return;
    const count = selected.size;
    await deleteCards(Array.from(selected));
    exitSelectMode();
    toast.success(`${t('deleted')} ${count}`);
  }

  async function handleDeleteSingle(card: JobCard, e: React.MouseEvent) {
    e.stopPropagation();
    await deleteCard(card.id);
    toast.success(t('deleted'));
  }

  async function handleExportSelected() {
    const toExport = cards.filter((c) => selected.has(c.id));
    if (toExport.length === 0) return;
    try {
      if (toExport.length === 1) {
        await exportCardToFile(toExport[0]);
      } else {
        await exportCardsToDirectory(toExport);
      }
      toast.success(t('export_success') || "导出成功");
    } catch (err: any) {
      toast.error(`${t('export_failed') || '导出失败'}: ${err.message}`);
    }
  }

  async function handleExportSingle(card: JobCard, e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await exportCardToFile(card);
      toast.success(t('export_success') || "导出成功");
    } catch (err: any) {
      toast.error(`${t('export_failed') || '导出失败'}: ${err.message}`);
    }
  }

  async function handleExportPdfSingle(card: JobCard, e: React.MouseEvent) {
    e.stopPropagation();
    const tid = toast.loading(t('exporting_pdf') || "正在导出 PDF...");
    try {
      await exportCardToPdf(card);
      toast.dismiss(tid);
      toast.success(t('export_success') || "导出成功");
    } catch (err: any) {
      toast.dismiss(tid);
      toast.error(`${t('export_failed') || '导出失败'}: ${err.message}`);
    }
  }

  return (
    <aside className="w-60 flex-shrink-0 bg-zinc-50 dark:bg-zinc-950 border-r border-zinc-200 dark:border-zinc-800 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-zinc-200 dark:border-zinc-800">
        <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
          {t('history')}
        </span>
        <div className="flex items-center gap-1">
          {!selectMode ? (
            <>
              <button
                onClick={() => setSelectMode(true)}
                className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-100 transition-colors"
                title={t('multi_select')}
              >
                <CheckSquare size={14} />
              </button>
              <button
                onClick={handleNewCard}
                className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-100 transition-colors"
                title={t('new_card')}
              >
                <Plus size={16} />
              </button>
            </>
          ) : (
            <>
              <button
                onClick={toggleAll}
                className="px-1.5 py-0.5 rounded text-[10px] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 dark:text-zinc-400 transition-colors"
              >
                {selected.size === cards.length ? t('cancel_all') : t('select_all')}
              </button>
              <button
                title={t('export_md')}
              >
                <Download size={14} />
              </button>
              <button
                onClick={handleDeleteSelected}
                disabled={selected.size === 0}
                className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-red-500 disabled:opacity-30 transition-colors"
                title={t('delete')}
              >
                <Trash2 size={14} />
              </button>
              <button
                onClick={exitSelectMode}
                className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 transition-colors"
                title={t('exit_select')}
              >
                <X size={14} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Card list */}
      <div className="flex-1 overflow-y-auto">
        {cards.length === 0 && (
          <div className="p-4 text-center text-xs text-zinc-400 dark:text-zinc-600">
            {t('no_history')}
          </div>
        )}
        {cards.map((card) => {
          const isActive = activeCardId === card.id;
          const isSelected = selected.has(card.id);

          return (
            <div
              key={card.id}
              onClick={() => {
                if (selectMode) toggleSelect(card.id);
                else setActiveCard(card.id);
              }}
              className={[
                "group w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors cursor-pointer",
                isActive && !selectMode
                  ? "bg-zinc-100 dark:bg-zinc-800 border-r-2 border-blue-500"
                  : "hover:bg-zinc-100/60 dark:hover:bg-zinc-900",
                isSelected ? "bg-blue-50 dark:bg-blue-950/30" : "",
              ].join(" ")}
            >
              {/* Checkbox in select mode */}
              {selectMode && (
                <div className="flex-shrink-0 text-zinc-400 dark:text-zinc-500">
                  {isSelected
                    ? <CheckSquare size={14} className="text-blue-500" />
                    : <Square size={14} />}
                </div>
              )}

              {/* Thumbnail */}
              <img
                src={card.imageThumbnails[0] ?? ""}
                alt=""
                className="w-9 h-9 rounded object-cover flex-shrink-0 bg-zinc-200 dark:bg-zinc-800"
              />
              {card.imagePaths.length > 1 && (
                <span className="absolute ml-6 mt-4 text-[9px] bg-blue-600 text-white rounded-full px-1 leading-4">
                  {card.imagePaths.length}
                </span>
              )}

              {/* Info */}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${STAGE_COLORS[card.stage]}`} />
                  <span className="text-[10px] text-zinc-400 dark:text-zinc-500 truncate">
                    {t(STAGE_LABELS[card.stage])}
                  </span>
                </div>
                <span className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-tight">
                  {card.ocrCorrected || card.ocrRaw || t('waiting_ocr_short')}
                </span>
              </div>

              {/* Per-card actions (hover, non-select mode) */}
              {!selectMode && (
                <div className="flex-shrink-0 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={(e) => handleExportSingle(card, e)}
                    className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-400 hover:text-blue-600 transition-colors"
                    title={t('export_md')}
                  >
                    <Download size={12} />
                  </button>
                  <button
                    onClick={(e) => handleExportPdfSingle(card, e)}
                    className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-400 hover:text-purple-600 transition-colors"
                    title={t('export_pdf')}
                  >
                    <FileDown size={12} />
                  </button>
                  <button
                    onClick={(e) => handleDeleteSingle(card, e)}
                    className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-400 hover:text-red-500 transition-colors"
                    title={t('delete')}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer: select mode count */}
      {selectMode && selected.size > 0 && (
        <div className="px-3 py-2 border-t border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
          {t('selected_count', { count: selected.size, total: cards.length })}
        </div>
      )}
    </aside>
  );
}
