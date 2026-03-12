import { STAGE_ORDER, STAGE_LABELS, type JobCardStage } from "@/types/jobcard";
import { useTranslation } from "react-i18next";

interface Props {
  current: JobCardStage;
}

export function StageProgressBar({ current }: Props) {
  const { t } = useTranslation();
  const currentIdx = STAGE_ORDER.indexOf(current);

  return (
    <div className="flex items-center gap-1 px-4 py-2 bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
      {STAGE_ORDER.map((stage, idx) => {
        const done = idx < currentIdx;
        const active = idx === currentIdx;
        return (
          <div key={stage} className="flex items-center gap-1">
            <div className="flex flex-col items-center gap-0.5">
              <div
                className={[
                  "w-2.5 h-2.5 rounded-full transition-all",
                  done ? "bg-emerald-500" : "",
                  active ? "bg-blue-400 animate-pulse ring-2 ring-blue-400/30" : "",
                  !done && !active ? "bg-zinc-300 dark:bg-zinc-700" : "",
                ].join(" ")}
              />
              <span
                className={[
                  "text-[10px] whitespace-nowrap",
                  done ? "text-emerald-500 dark:text-emerald-400" : "",
                  active ? "text-blue-500 dark:text-blue-300" : "",
                  !done && !active ? "text-zinc-400 dark:text-zinc-600" : "",
                ].join(" ")}
              >
                {t(STAGE_LABELS[stage])}
              </span>
            </div>
            {idx < STAGE_ORDER.length - 1 && (
              <div
                className={[
                  "h-px w-8 mb-3 transition-colors",
                  done ? "bg-emerald-500 dark:bg-emerald-600" : "bg-zinc-200 dark:bg-zinc-700",
                ].join(" ")}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
