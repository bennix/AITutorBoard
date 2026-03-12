// src/stores/useJobCardStore.ts
import { create } from "zustand";
import { nanoid } from "nanoid";
import type { JobCard, JobCardStage, Subject, SolveResult, SolveModelId, AuditResult, FollowUpMessage } from "@/types/jobcard";
import { SOLVE_MODELS } from "@/types/jobcard";
import {
  dbInsertCard, dbUpdateCard, dbDeleteCard, dbLoadAllCards,
  dbInsertSolveResult, dbInsertAudit, dbInsertFollowUp,
} from "@/storage/jobcard-db";

interface JobCardStore {
  cards: JobCard[];
  activeCardId: string | null;
  /** Keys: cardId (OCR stream) or `${cardId}::${model}` (solve stream) */
  streamingContent: Record<string, string>;

  getActiveCard: () => JobCard | null;

  loadAll: () => Promise<void>;
  createCard: (imagePaths: string[], thumbnails: string[], subject?: Subject) => Promise<JobCard>;
  deleteCard: (cardId: string) => Promise<void>;
  deleteCards: (cardIds: string[]) => Promise<void>;
  addImageToCard: (cardId: string, imagePath: string, thumbnail: string) => Promise<void>;
  removeImageFromCard: (cardId: string, index: number) => Promise<void>;
  setSubject: (cardId: string, subject: Subject) => Promise<void>;
  setStage: (cardId: string, stage: JobCardStage) => Promise<void>;
  setOcrRaw: (cardId: string, text: string) => Promise<void>;
  setOcrCorrected: (cardId: string, text: string) => void;
  commitOcrCorrected: (cardId: string) => Promise<void>;

  // OCR streaming (card-level key = cardId)
  appendStream: (cardId: string, chunk: string) => void;
  commitStream: (cardId: string) => void;

  // Multi-model solve streaming (key = `${cardId}::${model}`)
  appendModelStream: (cardId: string, model: string, chunk: string) => void;
  commitModelStream: (cardId: string, model: SolveModelId) => Promise<void>;

  addSolveResult: (cardId: string, result: Omit<SolveResult, "id" | "cardId">) => Promise<void>;
  addAuditResult: (cardId: string, result: Omit<AuditResult, "id" | "cardId">) => Promise<void>;
  addFollowUpMessage: (cardId: string, msg: Omit<FollowUpMessage, "id" | "cardId">) => Promise<void>;

  setActiveCard: (cardId: string | null) => void;
}

export const useJobCardStore = create<JobCardStore>((set, get) => {
  let ocrDebounce: ReturnType<typeof setTimeout> | null = null;

  return {
    cards: [],
    activeCardId: null,
    streamingContent: {},

    getActiveCard: () => {
      const { cards, activeCardId } = get();
      return cards.find((c) => c.id === activeCardId) ?? null;
    },

    loadAll: async () => {
      const cards = await dbLoadAllCards();
      set({ cards });
    },

    createCard: async (imagePaths, thumbnails, subject = "math") => {
      const now = Date.now();
      const card: JobCard = {
        id: nanoid(),
        stage: "image_uploaded",
        subject,
        imagePaths,
        imageThumbnails: thumbnails,
        ocrRaw: "",
        ocrCorrected: "",
        expertSolution: "",
        solveResults: [],
        auditResults: [],
        followUpMessages: [],
        createdAt: now,
        updatedAt: now,
      };
      await dbInsertCard(card);
      set((s) => ({ cards: [card, ...s.cards], activeCardId: card.id }));
      return card;
    },

    deleteCard: async (cardId) => {
      await dbDeleteCard(cardId);
      set((s) => {
        const cards = s.cards.filter((c) => c.id !== cardId);
        const activeCardId = s.activeCardId === cardId
          ? (cards[0]?.id ?? null)
          : s.activeCardId;
        return { cards, activeCardId };
      });
    },

    deleteCards: async (cardIds) => {
      const set_ = cardIds.map((id) => dbDeleteCard(id));
      await Promise.all(set_);
      set((s) => {
        const ids = new Set(cardIds);
        const cards = s.cards.filter((c) => !ids.has(c.id));
        const activeCardId = ids.has(s.activeCardId ?? "")
          ? (cards[0]?.id ?? null)
          : s.activeCardId;
        return { cards, activeCardId };
      });
    },

    addImageToCard: async (cardId, imagePath, thumbnail) => {
      const card = get().cards.find((c) => c.id === cardId);
      if (!card || card.imagePaths.length >= 5) return;
      const imagePaths = [...card.imagePaths, imagePath];
      const imageThumbnails = [...card.imageThumbnails, thumbnail];
      await dbUpdateCard(cardId, { imagePaths, imageThumbnails });
      set((s) => ({
        cards: s.cards.map((c) =>
          c.id === cardId ? { ...c, imagePaths, imageThumbnails, updatedAt: Date.now() } : c
        ),
      }));
    },

    removeImageFromCard: async (cardId, index) => {
      const card = get().cards.find((c) => c.id === cardId);
      if (!card || card.imagePaths.length <= 1) return;
      const imagePaths = card.imagePaths.filter((_, i) => i !== index);
      const imageThumbnails = card.imageThumbnails.filter((_, i) => i !== index);
      await dbUpdateCard(cardId, { imagePaths, imageThumbnails });
      set((s) => ({
        cards: s.cards.map((c) =>
          c.id === cardId ? { ...c, imagePaths, imageThumbnails, updatedAt: Date.now() } : c
        ),
      }));
    },

    setSubject: async (cardId, subject) => {
      await dbUpdateCard(cardId, { subject });
      set((s) => ({
        cards: s.cards.map((c) =>
          c.id === cardId ? { ...c, subject, updatedAt: Date.now() } : c
        ),
      }));
    },

    setStage: async (cardId, stage) => {
      await dbUpdateCard(cardId, { stage });
      set((s) => ({
        cards: s.cards.map((c) =>
          c.id === cardId ? { ...c, stage, updatedAt: Date.now() } : c
        ),
      }));
    },

    setOcrRaw: async (cardId, text) => {
      await dbUpdateCard(cardId, { ocrRaw: text, ocrCorrected: text });
      set((s) => ({
        cards: s.cards.map((c) =>
          c.id === cardId
            ? { ...c, ocrRaw: text, ocrCorrected: text, updatedAt: Date.now() }
            : c
        ),
      }));
    },

    setOcrCorrected: (cardId, text) => {
      set((s) => ({
        cards: s.cards.map((c) =>
          c.id === cardId ? { ...c, ocrCorrected: text, updatedAt: Date.now() } : c
        ),
      }));
      if (ocrDebounce) clearTimeout(ocrDebounce);
      ocrDebounce = setTimeout(() => {
        get().commitOcrCorrected(cardId);
      }, 300);
    },

    commitOcrCorrected: async (cardId) => {
      const card = get().cards.find((c) => c.id === cardId);
      if (card) await dbUpdateCard(cardId, { ocrCorrected: card.ocrCorrected });
    },

    appendStream: (cardId, chunk) => {
      set((s) => ({
        streamingContent: {
          ...s.streamingContent,
          [cardId]: (s.streamingContent[cardId] ?? "") + chunk,
        },
      }));
    },

    commitStream: (cardId) => {
      set((s) => ({
        streamingContent: Object.fromEntries(
          Object.entries(s.streamingContent).filter(([k]) => k !== cardId)
        ),
      }));
    },

    appendModelStream: (cardId, model, chunk) => {
      const key = `${cardId}::${model}`;
      set((s) => ({
        streamingContent: {
          ...s.streamingContent,
          [key]: (s.streamingContent[key] ?? "") + chunk,
        },
      }));
    },

    commitModelStream: async (cardId, model) => {
      const key = `${cardId}::${model}`;
      const content = get().streamingContent[key] ?? "";
      await get().addSolveResult(cardId, { model, content, createdAt: Date.now() });
      const card = get().cards.find((c) => c.id === cardId);
      if (card) {
        const expertSolution = card.solveResults
          .map((r) => {
            const label = SOLVE_MODELS.find((m) => m.id === r.model)?.label ?? r.model;
            return `### ${label}\n\n${r.content}`;
          })
          .join("\n\n---\n\n");
        await dbUpdateCard(cardId, { expertSolution });
        set((s) => ({
          cards: s.cards.map((c) =>
            c.id === cardId ? { ...c, expertSolution, updatedAt: Date.now() } : c
          ),
        }));
      }
      set((s) => ({
        streamingContent: Object.fromEntries(
          Object.entries(s.streamingContent).filter(([k]) => k !== key)
        ),
      }));
    },

    addSolveResult: async (cardId, partial) => {
      const result: SolveResult = { id: nanoid(), cardId, ...partial } as SolveResult;
      await dbInsertSolveResult(result);
      set((s) => ({
        cards: s.cards.map((c) =>
          c.id === cardId ? { ...c, solveResults: [...c.solveResults, result] } : c
        ),
      }));
    },

    addAuditResult: async (cardId, partial) => {
      const result: AuditResult = { id: nanoid(), cardId, ...partial };
      await dbInsertAudit(result);
      set((s) => ({
        cards: s.cards.map((c) =>
          c.id === cardId ? { ...c, auditResults: [...c.auditResults, result] } : c
        ),
      }));
    },

    addFollowUpMessage: async (cardId, partial) => {
      const msg: FollowUpMessage = { id: nanoid(), cardId, ...partial };
      await dbInsertFollowUp(msg);
      set((s) => ({
        cards: s.cards.map((c) =>
          c.id === cardId ? { ...c, followUpMessages: [...c.followUpMessages, msg] } : c
        ),
      }));
    },

    setActiveCard: (cardId) => set({ activeCardId: cardId }),
  };
});
