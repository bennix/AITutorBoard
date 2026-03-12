// src/stores/useSettingsStore.ts
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SolveModelId } from "@/types/jobcard";

export type Theme = "dark" | "light";

interface SettingsStore {
  apiKey: string;
  defaultSolveModel: SolveModelId;
  theme: Theme;
  language: string;
  setApiKey: (key: string) => void;
  setDefaultSolveModel: (model: SolveModelId) => void;
  setTheme: (theme: Theme) => void;
  setLanguage: (lang: string) => void;
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      apiKey: "",
      defaultSolveModel: "google/gemini-3.1-pro-preview",
      theme: "dark",
      language: "zh-CN",
      setApiKey: (apiKey) => set({ apiKey }),
      setDefaultSolveModel: (defaultSolveModel) => set({ defaultSolveModel }),
      setTheme: (theme) => set({ theme }),
      setLanguage: (language) => set({ language }),
    }),
    { name: "jobcard-settings" }
  )
);
