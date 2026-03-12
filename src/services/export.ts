import { writeFile, remove, mkdir, BaseDirectory } from "@tauri-apps/plugin-fs";
import { save, open } from "@tauri-apps/plugin-dialog";
import { Command } from "@tauri-apps/plugin-shell";
import { appDataDir, join } from "@tauri-apps/api/path";
import type { JobCard, JobCardStage } from "@/types/jobcard";
import { SOLVE_MODELS, SUBJECTS, STAGE_LABELS } from "@/types/jobcard";
import i18n from "@/i18n";

function formatDate(ts: number): string {
  return new Date(ts).toLocaleString("zh-CN");
}

function modelLabel(modelId: string): string {
  // Try translating model name if possible, or use predefined labels
  const label = SOLVE_MODELS.find((m) => m.id === modelId)?.label ?? modelId;
  return label;
}

function subjectLabel(card: JobCard): string {
  const key = SUBJECTS.find((s) => s.id === card.subject)?.label ?? card.subject;
  return i18n.t(key);
}

function stageLabel(stage: string): string {
  const key = STAGE_LABELS[stage as JobCardStage];
  return i18n.t(key);
}

export function buildCardMarkdown(card: JobCard, forPdf = false): string {
  const lines: string[] = [];

  if (!forPdf) {
    lines.push(`# 题目记录 · ${subjectLabel(card)}`);
    lines.push(``);
    lines.push(`| 字段 | 值 |`);
    lines.push(`|------|-----|`);
    lines.push(`| ID | \`${card.id}\` |`);
    lines.push(`| 学科 | ${subjectLabel(card)} |`);
    lines.push(`| 状态 | ${stageLabel(card.stage)} |`);
    lines.push(`| 创建时间 | ${formatDate(card.createdAt)} |`);
    lines.push(`| 更新时间 | ${formatDate(card.updatedAt)} |`);
  } else {
    // A cleaner title for PDF
    lines.push(`# ${subjectLabel(card)}`);
  }
  lines.push(``);
  lines.push(`---`);
  lines.push(``);

  // Images & OCR raw (skip for PDF)
  if (!forPdf) {
    lines.push(`## 📷 原始图片`);
    lines.push(``);
    card.imagePaths.forEach((p, i) => {
      lines.push(`- 图片 ${i + 1}：\`${p}\``);
    });
    lines.push(``);
    lines.push(`---`);
    lines.push(``);

    if (card.ocrRaw) {
      lines.push(`## 📝 OCR 提取内容`);
      lines.push(``);
      lines.push(card.ocrRaw);
      lines.push(``);
      lines.push(`---`);
      lines.push(``);
    }
  }

  // Confirmed problem
  if (card.ocrCorrected) {
    lines.push(`## ✏️ 确认题目`);
    lines.push(``);
    lines.push(card.ocrCorrected);
    lines.push(``);
    lines.push(`---`);
    lines.push(``);
  }

  // Solve results
  if (card.solveResults.length > 0) {
    lines.push(`## 🤖 解题过程`);
    lines.push(``);
    for (const r of card.solveResults) {
      lines.push(`### ${modelLabel(r.model)}`);
      lines.push(``);
      lines.push(r.content);
      lines.push(``);
      lines.push(`---`);
      lines.push(``);
    }
  } else if (card.expertSolution) {
    lines.push(`## 🤖 解题过程`);
    lines.push(``);
    lines.push(card.expertSolution);
    lines.push(``);
    lines.push(`---`);
    lines.push(``);
  }

  // Audit results
  if (card.auditResults.length > 0) {
    lines.push(`## 🔍 审核记录`);
    lines.push(``);
    for (const a of card.auditResults) {
      lines.push(`### ${modelLabel(a.model)} · ${formatDate(a.createdAt)}`);
      lines.push(``);
      lines.push(a.content);
      lines.push(``);
    }
    lines.push(`---`);
    lines.push(``);
  }

  // Follow-up messages
  if (card.followUpMessages.length > 0) {
    lines.push(`## 💬 追问历史`);
    lines.push(``);
    for (const m of card.followUpMessages) {
      const role = m.role === "user" ? "**用户**" : `**AI (${modelLabel(m.model)})**`;
      lines.push(`${role}：`);
      lines.push(``);
      lines.push(m.content);
      lines.push(``);
    }
  }

  return lines.join("\n");
}

/** Export a single card: prompt user to pick .md file path, then write. */
export async function exportCardToFile(card: JobCard): Promise<void> {
  const filePath = await save({
    filters: [{ name: "Markdown", extensions: ["md"] }],
    defaultPath: `题目_${card.id.slice(0, 8)}.md`,
  });
  if (!filePath) return;
  const content = buildCardMarkdown(card);
  const encoder = new TextEncoder();
  await writeFile(filePath, encoder.encode(content));
}

/** Export multiple cards: prompt user to pick directory, then write one .md per card. */
export async function exportCardsToDirectory(cards: JobCard[]): Promise<void> {
  const dir = await open({ directory: true, multiple: false });
  if (!dir || typeof dir !== "string") return;
  await Promise.all(
    cards.map(async (card) => {
      const subjectLbl = subjectLabel(card);
      const date = new Date(card.createdAt).toISOString().slice(0, 10);
      const fileName = `${subjectLbl}_${date}_${card.id.slice(0, 8)}.md`;
      const filePath = `${dir}/${fileName}`;
      const content = buildCardMarkdown(card);
      const encoder = new TextEncoder();
      await writeFile(filePath, encoder.encode(content));
    })
  );
}

/** Export card to PDF using pandoc + xelatex */
export async function exportCardToPdf(card: JobCard): Promise<void> {
  const filePath = await save({
    filters: [{ name: "PDF", extensions: ["pdf"] }],
    defaultPath: `题目_${card.id.slice(0, 8)}.pdf`,
  });
  if (!filePath) return;

  const appDir = await appDataDir();
  const tempDir = await join(appDir, "temp_export");
  await mkdir(tempDir, { recursive: true });
  
  const mdPath = await join(tempDir, `export_${card.id}.md`);
  const texPath = await join(tempDir, `export_${card.id}.tex`);
  
  // Build specialized Markdown for TeX: convert $...$ to LaTeX blocks if needed
  // Pandoc handles $...$ fine with --mathjax or native latex walker
  let content = buildCardMarkdown(card, true);
  
  // Insert \newpage before sections as requested: "题目内容 单独一页"
  content = content.replace("## ✏️ 确认题目", "\\newpage\n## ✏️ 确认题目");
  content = content.replace("## 🤖 解题过程", "\\newpage\n## 🤖 解题过程");
  
  const encoder = new TextEncoder();
  await writeFile(mdPath, encoder.encode(content));

  // Use pandoc to convert MD to PDF via xelatex
  // We use a standalone header file or arguments for xeCJK
  const args = [
    mdPath,
    "-o", filePath,
    "--pdf-engine=xelatex",
    "-f", "markdown-yaml_metadata_block",
    "-V", "geometry:margin=2cm",
    "-V", "CJKmainfont=PingFang SC",
    "-V", "header-includes=\\usepackage{xeCJK}\\xeCJKsetup{CJKmath=true,CheckSingle=true}\\usepackage{amsmath}\\usepackage{amssymb}\\usepackage{unicode-math}\\usepackage{fvextra}\\fvset{breaklines=true}\\usepackage{sectsty}\\allsectionsfont{\\raggedright}\\usepackage{ragged2e}\\RaggedRight\\setCJKmainfont{PingFang SC}[AutoFakeBold,AutoFakeSlant]\\usepackage{parskip}\\usepackage{enumitem}\\setlist{leftmargin=*}",
    "--standalone"
  ];

  try {
    const cmd = Command.create("pandoc", args);
    const output = await cmd.execute();
    if (output.code !== 0) {
      throw new Error(`Pandoc failed: ${output.stderr}`);
    }
  } catch (err) {
    // Try fallback to 'pandoc-env' if absolute path or default 'pandoc' fails in some setups
    console.error("PDF export failed:", err);
    throw err;
  } finally {
    // Cleanup
    try {
      await remove(mdPath);
    } catch {}
  }
}
