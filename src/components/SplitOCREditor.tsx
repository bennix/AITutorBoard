// src/components/SplitOCREditor.tsx
import { useState } from "react";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Eye, Code, Loader2, ChevronLeft, ChevronRight, Plus, Scissors } from "lucide-react";
import { toast } from "sonner";
import type { JobCard } from "@/types/jobcard";
import { SUBJECTS } from "@/types/jobcard";
import { useJobCardStore } from "@/stores/useJobCardStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { extractOCR } from "@/services/vision-ocr";
import { saveImageLocally, generateThumbnail } from "@/services/image-store";
import { MathMarkdown } from "./MathMarkdown";
import { SplitModal } from "./SplitModal";
import { useTranslation } from "react-i18next";

interface Props {
  card: JobCard;
}

export function SplitOCREditor({ card }: Props) {
  const [previewMode, setPreviewMode] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [imgIndex, setImgIndex] = useState(0);
  const [splitOpen, setSplitOpen] = useState(false);
  const { t, i18n: i18nInstance } = useTranslation();

  const { setOcrRaw, setOcrCorrected, setStage, setSubject, appendStream, commitStream,
          addImageToCard, removeImageFromCard } = useJobCardStore();
  const streamingContent = useJobCardStore((s) => s.streamingContent[card.id] ?? "");
  const apiKey = useSettingsStore((s) => s.apiKey);

  const displayText = card.ocrCorrected || card.ocrRaw || streamingContent;
  const totalImages = card.imagePaths.length;
  const safeIdx = Math.min(imgIndex, totalImages - 1);

  async function handleExtract() {
    if (!apiKey) { toast.error(t('api_key_required')); return; }
    setIsExtracting(true);
    let accumulated = "";
    await extractOCR({
      imagePaths: card.imagePaths,
      apiKey,
      subject: card.subject,
      lang: i18nInstance.language,
      onChunk: (chunk) => {
        accumulated += chunk;
        appendStream(card.id, chunk);
      },
      onDone: async () => {
        await setOcrRaw(card.id, accumulated);
        commitStream(card.id);
        await setStage(card.id, "ocr_extracted");
        setIsExtracting(false);
        toast.success(t('ocr_success') || "题目提取完成");
      },
      onError: (err) => {
        setIsExtracting(false);
        commitStream(card.id);
        toast.error(`${t('ocr_failed') || '提取失败'}: ${err.message}`);
      },
    });
  }

  async function handleAddImage() {
    if (card.imagePaths.length >= 5) { toast.error(t('max_5_images')); return; }
    const result = await open({
      multiple: false,
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }],
    });
    if (!result || typeof result !== "string") return;
    try {
      const localPath = await saveImageLocally(result);
      const thumb = await generateThumbnail(localPath);
      await addImageToCard(card.id, localPath, thumb);
      setImgIndex(card.imagePaths.length); // go to new image
    } catch (err: any) {
      toast.error(`${t('add_failed')}: ${err.message}`);
    }
  }

  async function handleRemoveImage(idx: number, e: React.MouseEvent) {
    e.stopPropagation();
    if (card.imagePaths.length <= 1) { toast.error(t('min_1_image')); return; }
    await removeImageFromCard(card.id, idx);
    setImgIndex(Math.max(0, idx - 1));
  }

  const subjectInfo = SUBJECTS.find((s) => s.id === card.subject);

  return (
    <>
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Zoomable image with pager */}
        <div className="w-1/2 border-r border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-950 overflow-hidden relative flex flex-col">
          {/* Image strip / pager header */}
          {totalImages > 1 && (
            <div className="flex items-center gap-1 px-2 py-1.5 bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 overflow-x-auto">
              {card.imageThumbnails.map((thumb, i) => (
                <div key={i} className="relative flex-shrink-0 group/thumb">
                  <button
                    onClick={() => setImgIndex(i)}
                    className={[
                      "w-10 h-10 rounded overflow-hidden border-2 transition-colors",
                      safeIdx === i
                        ? "border-blue-500"
                        : "border-transparent hover:border-zinc-400 dark:hover:border-zinc-500",
                    ].join(" ")}
                  >
                    <img src={thumb} alt={t('image_index', { index: i + 1 })} className="w-full h-full object-cover" />
                  </button>
                  <button
                    onClick={(e) => handleRemoveImage(i, e)}
                    className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white rounded-full text-[10px] items-center justify-center hidden group-hover/thumb:flex"
                  >
                    ×
                  </button>
                </div>
              ))}
              {card.imagePaths.length < 5 && (
                <button
                  onClick={handleAddImage}
                  className="w-10 h-10 rounded border-2 border-dashed border-zinc-300 dark:border-zinc-600 flex items-center justify-center text-zinc-400 hover:border-blue-400 hover:text-blue-500 transition-colors flex-shrink-0"
                  title={t('add_image')}
                >
                  <Plus size={14} />
                </button>
              )}
            </div>
          )}

          {/* Main image view */}
          <div className="flex-1 relative overflow-hidden">
            <TransformWrapper
              key={safeIdx}
              initialScale={1}
              minScale={0.2}
              maxScale={10}
              wheel={{ step: 0.1 }}
              doubleClick={{ disabled: false }}
            >
              <TransformComponent
                wrapperStyle={{ width: "100%", height: "100%" }}
                contentStyle={{ width: "100%", height: "100%" }}
              >
                <img
                  src={convertFileSrc(card.imagePaths[safeIdx] ?? "")}
                  alt={t('problem_image')}
                  className="max-w-full max-h-full object-contain select-none"
                  draggable={false}
                />
              </TransformComponent>
            </TransformWrapper>

            {/* Prev/Next arrows */}
            {totalImages > 1 && (
              <>
                <button
                  onClick={() => setImgIndex((i) => Math.max(0, i - 1))}
                  disabled={safeIdx === 0}
                  className="absolute left-2 top-1/2 -translate-y-1/2 p-1 rounded-full bg-black/40 text-white disabled:opacity-20 hover:bg-black/60 transition-colors"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  onClick={() => setImgIndex((i) => Math.min(totalImages - 1, i + 1))}
                  disabled={safeIdx === totalImages - 1}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full bg-black/40 text-white disabled:opacity-20 hover:bg-black/60 transition-colors"
                >
                  <ChevronRight size={16} />
                </button>
                <div className="absolute bottom-2 left-1/2 -translate-x-1/2 text-[10px] bg-black/50 text-white px-2 py-0.5 rounded-full">
                  {safeIdx + 1} / {totalImages}
                </div>
              </>
            )}

            {/* Single image: add more button */}
            {totalImages === 1 && card.imagePaths.length < 5 && (
              <button
                onClick={handleAddImage}
                className="absolute top-2 right-2 flex items-center gap-1 px-2 py-1 rounded bg-black/40 hover:bg-black/60 text-white text-[10px] transition-colors"
              >
                <Plus size={10} /> {t('add_image')}
              </button>
            )}

            {/* Subject selector + Extract button overlay */}
            {card.stage === "image_uploaded" && (
              <div className="absolute inset-x-0 bottom-0 flex flex-col items-center pb-6 gap-3 pointer-events-none bg-gradient-to-t from-black/40 to-transparent pt-8">
                <div className="pointer-events-auto flex gap-2">
                  {SUBJECTS.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => setSubject(card.id, s.id)}
                      className={[
                        "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors shadow-lg",
                        card.subject === s.id
                          ? "bg-blue-600 border-blue-500 text-white"
                          : "bg-white/90 dark:bg-zinc-900/90 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-zinc-500",
                      ].join(" ")}
                    >
                      <span>{s.icon}</span>
                      {t(s.label)}
                    </button>
                  ))}
                </div>
                <button
                  onClick={handleExtract}
                  disabled={isExtracting}
                  className="pointer-events-auto flex items-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:bg-zinc-500 text-white px-5 py-2.5 rounded-lg text-sm font-medium shadow-xl transition-colors"
                >
                  {isExtracting && <Loader2 size={16} className="animate-spin" />}
                  {isExtracting ? t('ocr_extracting') : t('ocr_extract_button', { subject: subjectInfo?.label ?? "" })}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: OCR editor / preview */}
        <div className="w-1/2 flex flex-col bg-white dark:bg-zinc-950">
          {/* Toolbar */}
          <div className="flex items-center justify-between px-4 py-2 border-b border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-500 dark:text-zinc-500">
                {card.stage === "image_uploaded" ? t('waiting_ocr') : t('ocr_title')}
              </span>
              {card.stage !== "image_uploaded" && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700">
                  {subjectInfo?.icon} {subjectInfo?.label}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {card.stage !== "image_uploaded" && (
                <button
                  onClick={() => setSplitOpen(true)}
                  className="flex items-center gap-1 text-xs text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
                  title={t('split')}
                >
                  <Scissors size={12} /> {t('split')}
                </button>
              )}
              <button
                onClick={() => setPreviewMode((v) => !v)}
                className="flex items-center gap-1.5 text-xs text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
              >
                {previewMode ? <><Code size={13} /> {t('edit')}</> : <><Eye size={13} /> {t('preview')}</>}
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-auto">
            {previewMode ? (
              <div className="p-4 prose prose-sm dark:prose-invert max-w-none">
                <MathMarkdown>{displayText || `*（${t('no_content')}）*`}</MathMarkdown>
              </div>
            ) : (
              <textarea
                value={displayText}
                onChange={(e) => setOcrCorrected(card.id, e.target.value)}
                placeholder={
                  isExtracting
                    ? t('ocr_placeholder')
                    : t('ocr_manual_placeholder')
                }
                className="w-full h-full resize-none bg-transparent p-4 text-sm text-zinc-700 dark:text-zinc-300 placeholder-zinc-400 dark:placeholder-zinc-600 font-mono outline-none"
                spellCheck={false}
              />
            )}
          </div>

          {/* Confirm button */}
          {(card.stage === "ocr_extracted" || card.stage === "user_corrected") && (
            <div className="px-4 py-3 border-t border-zinc-200 dark:border-zinc-800">
              <button
                onClick={async () => {
                  await setStage(card.id, "user_corrected");
                  toast.success(t('confirmed_toast') || "已确认题目，请点击解题");
                }}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white py-2 rounded-lg text-sm font-medium transition-colors"
              >
                {t('confirm_problem')}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Split modal */}
      <SplitModal
        key={card.id}
        card={card}
        open={splitOpen}
        onClose={() => setSplitOpen(false)}
      />
    </>
  );
}
