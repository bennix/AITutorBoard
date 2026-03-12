// src/components/JobCardViewer.tsx
import { useState } from "react";
import { useJobCardStore } from "@/stores/useJobCardStore";
import { HistorySidebar } from "./HistorySidebar";
import { StageProgressBar } from "./StageProgressBar";
import { SplitOCREditor } from "./SplitOCREditor";
import { SolutionPanel } from "./SolutionPanel";
import { FollowUpPanel } from "./FollowUpPanel";
import { useTranslation } from "react-i18next";

export function JobCardViewer() {
  const { t } = useTranslation();
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const activeCard = useJobCardStore((s) => s.getActiveCard());

  return (
    <div className="flex h-screen bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 overflow-hidden">
      <HistorySidebar />

      <div className="flex-1 flex flex-col overflow-hidden">
        {activeCard ? (
          <>
            <StageProgressBar current={activeCard.stage} />
            <div className="flex-1 flex flex-col overflow-hidden min-h-0">
              {/* OCR editor — takes all remaining space, scrolls internally */}
              <div className="flex-1 flex flex-col overflow-hidden min-h-0">
                <SplitOCREditor card={activeCard} />
              </div>
              {/* Solution panel — pinned at bottom, never causes outer scroll */}
              {activeCard.stage !== "image_uploaded" &&
                activeCard.stage !== "ocr_extracted" && (
                <div className="shrink-0">
                  <SolutionPanel
                    card={activeCard}
                    onOpenFollowUp={() => setFollowUpOpen(true)}
                  />
                </div>
              )}
            </div>
            <FollowUpPanel
              card={activeCard}
              open={followUpOpen}
              onClose={() => setFollowUpOpen(false)}
            />
          </>
        ) : (
          <EmptyState t={t} />
        )}
      </div>
    </div>
  );
}

function EmptyState({ t }: { t: any }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-4 text-zinc-400 dark:text-zinc-600">
      <svg width="64" height="64" viewBox="0 0 64 64" fill="none" className="opacity-30">
        <rect x="8" y="8" width="48" height="48" rx="8" stroke="currentColor" strokeWidth="2" />
        <path d="M24 32h16M32 24v16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <p className="text-sm">{t('no_card_selected')}</p>
    </div>
  );
}
