import { useEffect, useState } from "react";
import "./i18n";
import { Toaster } from "sonner";
import "katex/dist/katex.min.css";
import { JobCardViewer } from "./components/JobCardViewer";
import { SettingsPage } from "./pages/SettingsPage";
import { useJobCardStore } from "./stores/useJobCardStore";
import { useSettingsStore } from "./stores/useSettingsStore";
import { saveBlobLocally, generateThumbnailFromBlob } from "./services/image-store";
import { Settings } from "lucide-react";
import { useTranslation } from "react-i18next";

type Tab = "board" | "settings";

export default function App() {
  const [tab, setTab] = useState<Tab>("board");
  const loadAll = useJobCardStore((s) => s.loadAll);
  const createCard = useJobCardStore((s) => s.createCard);
  const theme = useSettingsStore((s) => s.theme);
  const { t } = useTranslation();

  // Apply theme class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
      root.classList.remove("light");
    } else {
      root.classList.remove("dark");
      root.classList.add("light");
    }
  }, [theme]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Global clipboard paste handler
  useEffect(() => {
    async function handlePaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (!blob) continue;
          try {
            const localPath = await saveBlobLocally(blob);
            const thumbnail = await generateThumbnailFromBlob(blob);
            await createCard([localPath], [thumbnail]);
            setTab("board");
          } catch (err) {
            console.error("Paste failed:", err);
          }
          break;
        }
      }
    }
    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, [createCard]);

  return (
    <div className="flex h-screen bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 overflow-hidden">
      {/* Narrow icon rail */}
      <nav className="w-12 flex-shrink-0 flex flex-col items-center py-3 gap-2 bg-zinc-50 dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800">
        <button
          onClick={() => setTab("board")}
          title={t('board')}
          className={[
            "w-8 h-8 rounded-lg flex items-center justify-center transition-colors text-lg",
            tab === "board"
              ? "bg-blue-600 text-white"
              : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-700 dark:hover:text-zinc-200",
          ].join(" ")}
        >
          📋
        </button>
        <button
          onClick={() => setTab("settings")}
          title={t('settings')}
          className={[
            "w-8 h-8 rounded-lg flex items-center justify-center transition-colors",
            tab === "settings"
              ? "bg-blue-600 text-white"
              : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-700 dark:hover:text-zinc-200",
          ].join(" ")}
        >
          <Settings size={16} />
        </button>
      </nav>

      {/* Main content */}
      <div className="flex-1 flex overflow-hidden">
        {tab === "board" ? <JobCardViewer /> : <SettingsPage />}
      </div>

      <Toaster
        position="bottom-right"
        theme={theme}
        toastOptions={{ className: "bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100" }}
      />
    </div>
  );
}
