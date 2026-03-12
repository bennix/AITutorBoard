// src/services/vision-ocr.ts
import { streamCompletion } from "./zenmux-stream";
import type { Subject } from "@/types/jobcard";

// ── OCR system prompts (per subject) ────────────────────────────────────────

const OCR_BASE = `请严格按照以下格式输出，不要进行任何解题：

**[题目类型]：** (例如：{EXAMPLE_TYPE})

**[原始文本]：** 完整复刻题目文字，保持换行逻辑。
{FORMULA_RULE}

**[图表描述]：** 如果图片中有图表或图形，请在方括号内详尽描述其逻辑关系与标注信息。

**[关键参数]：** 提取题目中的已知量、常量、变量范围等核心数据。

歧义处理：字迹模糊或存在遮挡时，在相应位置标注 [?]，并在末尾给出几种可能的推测建议供用户手动修正。

严禁推导：在这个阶段只负责完美还原题目，不进行任何解题。`;

const OCR_PROMPTS: Record<Subject, string> = {
  math: `你是一个专业的数学题目识别助手。` + OCR_BASE
    .replace("{EXAMPLE_TYPE}", "解析几何、数列、微积分、线性代数等")
    .replace(
      "{FORMULA_RULE}",
      "所有数学公式必须使用标准 LaTeX 格式：行内公式用 $...$，独立公式用 $$...$$。\n" +
      "注意：分数用 \\frac{}{}，根号用 \\sqrt{}，向量用 \\vec{}，极限用 \\lim，积分用 \\int。"
    ),

  physics: `你是一个专业的物理题目识别助手。` + OCR_BASE
    .replace("{EXAMPLE_TYPE}", "力学、电磁感应、光学、热力学、量子物理等")
    .replace(
      "{FORMULA_RULE}",
      "所有物理公式必须使用标准 LaTeX 格式：行内公式用 $...$，独立公式用 $$...$$。\n" +
      "注意：\n" +
      "- 矢量用 \\vec{F}，单位用 \\text{N}、\\text{m/s} 等\n" +
      "- 电路图、受力图、运动轨迹图需详细描述各元件及其连接关系\n" +
      "- 物理量下标用 $F_1$、$v_0$ 等形式\n" +
      "- 如有坐标系，描述坐标轴方向、原点位置及各物体初始位置"
    ),

  chemistry: `你是一个专业的化学题目识别助手。` + OCR_BASE
    .replace("{EXAMPLE_TYPE}", "化学反应方程式、有机化学、电化学、化学平衡、酸碱中和等")
    .replace(
      "{FORMULA_RULE}",
      "化学公式规则：\n" +
      "- 化学式中的下标数字用 LaTeX 下标：$\\text{H}_2\\text{O}$、$\\text{CO}_2$\n" +
      "- 化学方程式使用 $\\rightarrow$ 或 $\\rightleftharpoons$（可逆反应）\n" +
      "- 反应条件（加热、催化剂等）标注在箭头上方：$\\overset{\\Delta}{\\rightarrow}$\n" +
      "- 有机结构简式使用 LaTeX \\text{} 包裹：$\\text{CH}_3\\text{COOH}$\n" +
      "- 离子方程式中的离子符号：$\\text{Na}^+$、$\\text{OH}^-$\n" +
      "- 沉淀符号 ↓、气体符号 ↑ 需保留"
    ),
};

// ── Solve prompts (per subject) ──────────────────────────────────────────────

const SOLVE_PROMPTS: Record<Subject, string> = {
  math: `你是一位严谨的数学老师。请对以下题目给出完整、规范的解题过程：

要求：
1. 每个推导步骤必须详细展开，不能跳步
2. 所有公式使用标准 LaTeX（行内 $...$，独立 $$...$$）
3. 明确写出每步所用的定理/公式名称
4. 最终结果用 \\boxed{} 框出
5. 如有多种解法，给出最优解并简述其他思路

题目：
{PROBLEM}`,

  physics: `你是一位经验丰富的物理老师。请对以下物理题目给出完整的解题过程：

要求：
1. 首先进行**受力分析**或**过程分析**（建立物理模型）
2. 明确列出所用的物理定律（牛顿定律、能量守恒、动量守恒等）
3. 建立方程时写清楚各物理量的含义和单位
4. 所有公式使用标准 LaTeX；矢量用 \\vec{}；单位用 \\text{}
5. 数值计算要保留单位，最终结果注明单位并用 \\boxed{} 框出
6. 如涉及图形（受力图、运动图），用文字描述清楚

题目：
{PROBLEM}`,

  chemistry: `你是一位专业的化学老师。请对以下化学题目给出完整的解题过程：

要求：
1. 首先**判断反应类型**（氧化还原、酸碱中和、沉淀反应等）
2. 书写化学方程式时必须配平，注明反应条件
3. 计算题需列出完整的**守恒分析**（质量守恒、电荷守恒、电子转移守恒）
4. 化学式/方程式使用 LaTeX 格式（见规范）
5. 有机化学题目需说明反应机理和官能团变化
6. 最终答案用 \\boxed{} 框出，数值结果注明单位

题目：
{PROBLEM}`,
};

// ── Audit prompts (per subject) ──────────────────────────────────────────────

const AUDIT_PROMPTS: Record<Subject, string> = {
  math: `你是一位数学审题专家。请从以下角度对解题过程进行严格审核：

1. **逻辑完整性**：每步推导是否有依据，是否存在跳步或循环论证
2. **计算准确性**：逐一验证关键计算步骤
3. **条件使用**：题目给出的条件是否被充分利用，是否引入了题目未给的假设
4. **特殊情况**：是否遗漏了边界条件或特殊情况的讨论
5. **答案格式**：结果是否完整，是否需要讨论多个解

**题目：**
{PROBLEM}

**待审核解题过程：**
{SOLUTION}`,

  physics: `你是一位物理审题专家。请从以下角度对解题过程进行严格审核：

1. **物理模型**：建模是否合理，是否遗漏了关键受力或过程
2. **定律适用性**：所引用的物理定律是否满足其适用条件（如惯性参考系、理想气体等）
3. **单位一致性**：各物理量的单位是否统一，计算是否存在单位错误
4. **符号与方向**：矢量方向是否正确，正负号是否一致
5. **数量级合理性**：最终结果的数量级是否符合物理实际

**题目：**
{PROBLEM}

**待审核解题过程：**
{SOLUTION}`,

  chemistry: `你是一位化学审题专家。请从以下角度对解题过程进行严格审核：

1. **方程式配平**：检查所有化学方程式的原子守恒和电荷守恒
2. **反应条件**：反应条件（温度、催化剂、压强等）是否正确标注
3. **化学计量比**：摩尔比计算是否正确，是否选取了正确的限量试剂
4. **离子方程式**：强酸强碱、可溶性盐是否正确拆开，难溶物/气体/弱电解质是否保持分子式
5. **有机官能团**：结构变化是否合理，命名是否正确

**题目：**
{PROBLEM}

**待审核解题过程：**
{SOLUTION}`,
};

// ── Public API ───────────────────────────────────────────────────────────────

export async function extractOCR(params: {
  imagePaths: string[];
  apiKey: string;
  subject: Subject;
  onChunk: (chunk: string) => void;
  onDone: () => void;
  onError?: (err: Error) => void;
  lang?: string;
}): Promise<void> {
  const { imagePaths, apiKey, subject, onChunk, onDone, onError, lang = "zh-CN" } = params;

  const { readFile } = await import("@tauri-apps/plugin-fs");

  const imageBlocks = await Promise.all(
    imagePaths.map(async (imagePath) => {
      const bytes = await readFile(imagePath);
      const base64 = btoa(
        Array.from(new Uint8Array(bytes))
          .map((b) => String.fromCharCode(b))
          .join("")
      );
      const ext = imagePath.split(".").pop()?.toLowerCase();
      const mimeType = ext === "png" ? "image/png" : "image/jpeg";
      return {
        type: "image_url",
        image_url: { url: `data:${mimeType};base64,${base64}` },
      };
    })
  );

  await streamCompletion({
    model: "openai/gpt-4.1",
    apiKey,
    onChunk,
    onDone,
    onError,
    messages: [
      { role: "system", content: `${OCR_PROMPTS[subject]}\n\nPlease respond in ${lang} language.` },
      {
        role: "user",
        content: imageBlocks,
      },
    ],
  });
}

export function buildSolvePrompt(ocrCorrected: string, subject: Subject, lang: string = "zh-CN"): string {
  return `${SOLVE_PROMPTS[subject].replace("{PROBLEM}", ocrCorrected)}\n\nPlease respond in ${lang} language.`;
}

export function buildAuditPrompt(
  ocrCorrected: string,
  expertSolution: string,
  subject: Subject,
  lang: string = "zh-CN"
): string {
  return `${AUDIT_PROMPTS[subject]
    .replace("{PROBLEM}", ocrCorrected)
    .replace("{SOLUTION}", expertSolution)}\n\nPlease respond in ${lang} language.`;
}
