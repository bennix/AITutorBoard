// src/pages/SettingsPage.tsx
import { Sun, Moon, Globe } from "lucide-react";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { SOLVE_MODELS } from "@/types/jobcard";
import { useTranslation } from "react-i18next";
import { useEffect } from "react";

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { apiKey, setApiKey, defaultSolveModel, setDefaultSolveModel, theme, setTheme, language, setLanguage } =
    useSettingsStore();

  const languages = [
    { code: "zh-CN", label: "简体中文" },
    { code: "zh-TW", label: "繁體中文" },
    { code: "en", label: "English" },
    { code: "fr", label: "Français" },
    { code: "ja", label: "日本語" },
    { code: "ko", label: "한국어" },
    { code: "de", label: "Deutsch" },
    { code: "sv", label: "Svenska" },
    { code: "th", label: "ไทย" },
    { code: "ar", label: "العربية" },
  ];

  useEffect(() => {
    i18n.changeLanguage(language);
  }, [language, i18n]);

  return (
    <div className="flex-1 overflow-y-auto p-8 max-w-2xl mx-auto w-full">
      <h1 className="text-xl font-semibold text-zinc-800 dark:text-zinc-100 mb-8">{t('settings')}</h1>

      <section className="space-y-6">
        {/* Theme toggle */}
        <div className="space-y-2">
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            {t('theme')}
          </label>
          <div className="flex gap-2">
            <button
              onClick={() => setTheme("light")}
              className={[
                "flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm transition-colors",
                theme === "light"
                  ? "border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                  : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400 dark:hover:border-zinc-600",
              ].join(" ")}
            >
              <Sun size={15} /> {t('light')}
            </button>
            <button
              onClick={() => setTheme("dark")}
              className={[
                "flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm transition-colors",
                theme === "dark"
                  ? "border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                  : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400 dark:hover:border-zinc-600",
              ].join(" ")}
            >
              <Moon size={15} /> {t('dark')}
            </button>
          </div>
        </div>

        {/* Language selector */}
        <div className="space-y-2">
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            {t('language')}
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {languages.map((lang) => (
              <button
                key={lang.code}
                onClick={() => setLanguage(lang.code)}
                className={[
                  "flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-xs transition-colors",
                  language === lang.code
                    ? "border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                    : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400 dark:hover:border-zinc-600",
                ].join(" ")}
              >
                {lang.label}
              </button>
            ))}
          </div>
        </div>

        {/* API Key */}
        <div className="space-y-2">
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            ZenMux API Key
          </label>
          <p className="text-xs text-zinc-500">
            {t('api_key_hint')}
          </p>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="sk-..."
            className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 text-sm rounded-lg px-3 py-2.5 outline-none focus:border-blue-500 transition-colors placeholder-zinc-400 dark:placeholder-zinc-600 font-mono"
          />
          {apiKey && <p className="text-xs text-emerald-600 dark:text-emerald-500">{t('api_key_configured')}</p>}
        </div>

        {/* Default solve model */}
        <div className="space-y-2">
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            {t('default_model')}
          </label>
          <p className="text-xs text-zinc-500">{t('default_model_hint')}</p>
          <div className="grid grid-cols-1 gap-2">
            {SOLVE_MODELS.map((m) => (
              <button
                key={m.id}
                onClick={() => setDefaultSolveModel(m.id)}
                className={[
                  "flex items-center gap-3 px-4 py-3 rounded-lg border text-left transition-colors",
                  defaultSolveModel === m.id
                    ? "border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-zinc-800 dark:text-zinc-100"
                    : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 hover:border-zinc-400 dark:hover:border-zinc-600",
                ].join(" ")}
              >
                <div className={["w-2 h-2 rounded-full flex-shrink-0", defaultSolveModel === m.id ? "bg-blue-500" : "bg-zinc-300 dark:bg-zinc-700"].join(" ")} />
                <div>
                  <div className="text-sm font-medium">{m.label}</div>
                  <div className="text-xs text-zinc-400 dark:text-zinc-500">{m.id}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Model strategy guide */}
        <div className="space-y-2">
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">{t('model_strategy')}</label>
          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 p-4 space-y-3 text-xs text-zinc-500 dark:text-zinc-400">
            <div className="flex gap-2">
              <span className="text-yellow-600 dark:text-yellow-400 font-medium w-24 flex-shrink-0">{t('solve_step')}</span>
              <span>{t('solve_strategy_math')}</span>
            </div>
            <div className="flex gap-2">
              <span className="text-blue-600 dark:text-blue-400 font-medium w-24 flex-shrink-0">{t('audit_step')}</span>
              <span>{t('solve_strategy_audit')}</span>
            </div>
            <div className="flex gap-2">
              <span className="text-purple-600 dark:text-purple-400 font-medium w-24 flex-shrink-0">{t('math_verify')}</span>
              <span>{t('solve_strategy_verify')}</span>
            </div>
          </div>
        </div>

        {/* About */}
        <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800">
          <p className="text-xs text-zinc-400 dark:text-zinc-600">
            {t('about_text')}
          </p>
        </div>
      </section>
    </div>
  );
}
