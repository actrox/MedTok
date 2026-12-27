import { rngFromString } from "../random";
import type { DrillField, DrillInstance, DrillTemplate } from "../schema";
import {
  ABG_GENERATION_LIMITS,
  ABG_REFERENCE_RANGES,
  correctedAnionGap,
  isDirectionConsistent,
  metabolicAlkalosisExpectedPco2,
  phFromHco3Pco2,
  winterExpectedPco2,
  winterExpectedRange,
  type AbgPrimaryDisorder,
  type AbgValues,
} from "./formulas";

export const ABG_FORMULA_VERSION = 1;

export const ABG_REFERENCES = [
  "Rose BD, Post TW. Clinical Physiology of Acid-Base and Electrolyte Disorders, 5th ed. — 酸碱失衡与代偿公式",
  "《内科学》第 9 版 — 酸碱平衡紊乱（国内常用参考范围）",
  "参考范围因实验室与临床场景而异；正式用于教学前需由临床老师审核。",
];

export const ABG_TEMPLATE_IDS = [
  "abg-high-ag",
  "abg-normal-ag",
  "abg-inappropriate-compensation",
  "abg-met-alkalosis",
  "abg-acute-resp-acidosis",
  "abg-chronic-resp-acidosis",
  "abg-acute-resp-alkalosis",
  "abg-chronic-resp-alkalosis",
] as const;

export type AbgTemplateId = (typeof ABG_TEMPLATE_IDS)[number];

export interface AbgTemplateSpec {
  id: AbgTemplateId;
  title: string;
  level: 1 | 2 | 3;
  tags: string[];
  disorder: AbgPrimaryDisorder;
}

export const ABG_TEMPLATE_SPECS: Record<AbgTemplateId, AbgTemplateSpec> = {
  "abg-high-ag": {
    id: "abg-high-ag",
    title: "高 AG 代谢性酸中毒（代偿适当）",
    level: 2,
    tags: ["abg", "acid-base", "metabolic-acidosis", "high-anion-gap"],
    disorder: "high-ag-metabolic-acidosis",
  },
  "abg-normal-ag": {
    id: "abg-normal-ag",
    title: "正常 AG 代谢性酸中毒（代偿适当）",
    level: 2,
    tags: ["abg", "acid-base", "metabolic-acidosis", "normal-anion-gap"],
    disorder: "normal-ag-metabolic-acidosis",
  },
  "abg-inappropriate-compensation": {
    id: "abg-inappropriate-compensation",
    title: "代谢性酸中毒（代偿不足/过度）",
    level: 3,
    tags: ["abg", "acid-base", "metabolic-acidosis", "compensation"],
    disorder: "metabolic-acidosis-inappropriate-compensation",
  },
  "abg-met-alkalosis": {
    id: "abg-met-alkalosis",
    title: "代谢性碱中毒",
    level: 2,
    tags: ["abg", "acid-base", "metabolic-alkalosis"],
    disorder: "metabolic-alkalosis",
  },
  "abg-acute-resp-acidosis": {
    id: "abg-acute-resp-acidosis",
    title: "急性呼吸性酸中毒",
    level: 2,
    tags: ["abg", "acid-base", "respiratory-acidosis", "acute"],
    disorder: "acute-respiratory-acidosis",
  },
  "abg-chronic-resp-acidosis": {
    id: "abg-chronic-resp-acidosis",
    title: "慢性呼吸性酸中毒",
    level: 3,
    tags: ["abg", "acid-base", "respiratory-acidosis", "chronic"],
    disorder: "chronic-respiratory-acidosis",
  },
  "abg-acute-resp-alkalosis": {
    id: "abg-acute-resp-alkalosis",
    title: "急性呼吸性碱中毒",
    level: 2,
    tags: ["abg", "acid-base", "respiratory-alkalosis", "acute"],
    disorder: "acute-respiratory-alkalosis",
  },
  "abg-chronic-resp-alkalosis": {
    id: "abg-chronic-resp-alkalosis",
    title: "慢性呼吸性碱中毒",
    level: 3,
    tags: ["abg", "acid-base", "respiratory-alkalosis", "chronic"],
    disorder: "chronic-respiratory-alkalosis",
  },
};

export const ABG_QUESTION = "最可能的原发酸碱失衡是？";
export const ABG_COMPENSATION_QUESTION = "该患者的呼吸代偿情况最符合？";
export const ABG_PROMPT = "请结合下面的动脉血气与生化结果进行判读。";

export class DrillGenerationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DrillGenerationError";
  }
}

function randInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function randFloat(
  rng: () => number,
  min: number,
  max: number,
  digits = 1,
): number {
  const value = min + rng() * (max - min);
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function fmt(value: number, digits = 1): string {
  return value.toFixed(digits);
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function withAnswer(
  options: string[],
  correct: string,
  rng: () => number,
): { options: string[]; answerIndex: number } {
  const unique = Array.from(new Set(options));
  if (!unique.includes(correct)) throw new Error("正确选项不在候选中");
  if (unique.length !== 4) throw new Error(`选项数量必须为 4，实际 ${unique.length}`);
  const shuffled = shuffle(unique, rng);
  return { options: shuffled, answerIndex: shuffled.indexOf(correct) };
}

interface GeneratedCore {
  values: AbgValues;
  question: string;
  candidates: string[];
  correct: string;
  explanation: string;
}

function fieldsFor(values: AbgValues): DrillField[] {
  return [
    { label: "pH", value: fmt(values.ph, 2) },
    { label: "PaCO₂", value: `${fmt(values.paco2, 0)} mmHg` },
    { label: "HCO₃⁻", value: `${fmt(values.hco3, 1)} mmol/L` },
    { label: "PaO₂", value: `${fmt(values.pao2, 0)} mmHg` },
    { label: "FiO₂", value: fmt(values.fio2, 2) },
    { label: "Na⁺", value: `${fmt(values.na, 0)} mmol/L` },
    { label: "Cl⁻", value: `${fmt(values.cl, 0)} mmol/L` },
    { label: "白蛋白", value: `${fmt(values.albumin, 1)} g/dL` },
  ];
}

/**
 * Build the values for one template. Retries deterministic candidates derived
 * from the seed until every range/consistency guard passes; invalid questions
 * are never shown.
 */
export function generateAbg(templateId: AbgTemplateId, seed: string): {
  templateId: AbgTemplateId;
  values: AbgValues;
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
} {
  const spec = ABG_TEMPLATE_SPECS[templateId];
  if (!spec) throw new DrillGenerationError(`未知判读模板：${templateId}`);

  for (let attempt = 0; attempt < 24; attempt += 1) {
    const rng = rngFromString(`${templateId}:${seed}:${attempt}`);
    const core = buildCandidate(templateId, rng);
    if (!core) continue;
    const values = core.values;
    const ph = round(phFromHco3Pco2(values.hco3, values.paco2), 2);
    values.ph = ph;
    if (!withinLimits(values)) continue;
    if (!isDirectionConsistent(spec.disorder, values)) continue;
    if (ph < ABG_GENERATION_LIMITS.ph[0] || ph > ABG_GENERATION_LIMITS.ph[1]) {
      continue;
    }
    const answered = withAnswer(core.candidates, core.correct, rng);
    return {
      templateId,
      values,
      question: core.question,
      options: answered.options,
      answerIndex: answered.answerIndex,
      explanation: core.explanation
        .replaceAll("{ph}", fmt(values.ph, 2))
        .replaceAll("{paco2}", fmt(values.paco2, 0))
        .replaceAll("{hco3}", fmt(values.hco3, 1))
        .replaceAll("{na}", fmt(values.na, 0))
        .replaceAll("{cl}", fmt(values.cl, 0))
        .replaceAll("{alb}", fmt(values.albumin, 1)),
    };
  }
  throw new DrillGenerationError(
    `无法为模板 ${templateId} 生成满足全部约束的题目，请更换 seed。`,
  );
}

function withinLimits(values: AbgValues): boolean {
  const checks: [number, readonly [number, number]][] = [
    [values.ph, ABG_GENERATION_LIMITS.ph],
    [values.paco2, ABG_GENERATION_LIMITS.paco2],
    [values.hco3, ABG_GENERATION_LIMITS.hco3],
    [values.pao2, ABG_GENERATION_LIMITS.pao2],
    [values.na, ABG_GENERATION_LIMITS.sodium],
    [values.cl, ABG_GENERATION_LIMITS.chloride],
    [values.albumin, ABG_GENERATION_LIMITS.albumin],
  ];
  return checks.every(([value, [min, max]]) => value >= min && value <= max);
}

function phText(ph: number): string {
  if (ph < ABG_REFERENCE_RANGES.ph[0]) return "为酸血症";
  if (ph > ABG_REFERENCE_RANGES.ph[1]) return "为碱血症";
  return "在参考范围内（接近正常）";
}

function buildCandidate(
  id: AbgTemplateId,
  rng: () => number,
): GeneratedCore | null {
  switch (id) {
    case "abg-high-ag": {
      const hco3 = randInt(rng, 8, 16);
      const paco2 = Math.round(winterExpectedPco2(hco3) + randInt(rng, -1, 1));
      const na = randInt(rng, 136, 142);
      const agTarget = Math.max(
        18,
        Math.min(32, Math.round(12 + (24 - hco3) * (1 + rng() * 0.4))),
      );
      const cl = na - hco3 - agTarget;
      const albumin = randFloat(rng, 4.0, 4.4);
      const values: AbgValues = {
        ph: 0,
        paco2,
        hco3,
        pao2: randInt(rng, 80, 100),
        fio2: 0.21,
        na,
        cl,
        albumin,
      };
      const ag = na - (cl + hco3);
      const corrected = correctedAnionGap(ag, albumin);
      const [low, high] = winterExpectedRange(hco3);
      const expected = winterExpectedPco2(hco3);
      return {
        values,
        question: ABG_QUESTION,
        correct: "高 AG 代谢性酸中毒",
        candidates: [
          "高 AG 代谢性酸中毒",
          "正常 AG 代谢性酸中毒",
          "代谢性碱中毒",
          "急性呼吸性酸中毒",
        ],
        explanation: [
          `**第 1 步 · pH**：pH {ph}，${phText(round(phFromHco3Pco2(hco3, paco2), 2))}。`,
          `**第 2 步 · 原发失衡**：HCO₃⁻ {hco3} mmol/L 降低，PaCO₂ {paco2} mmHg 降低；原发为代谢性酸中毒。`,
          `**第 3 步 · 阴离子间隙**：AG = Na⁺ − (Cl⁻ + HCO₃⁻) = {na} − ({cl} + {hco3}) = ${fmt(ag, 1)} mmol/L（参考约 8–12）；白蛋白校正 AG = ${fmt(ag, 1)} + 2.5 × (4.0 − {alb}) = ${fmt(corrected, 1)} mmol/L，仍升高。`,
          `**第 4 步 · 呼吸代偿**：Winter 公式预计 PaCO₂ = 1.5 × {hco3} + 8 = ${fmt(expected, 1)} mmHg（±2，即 ${fmt(low, 1)}–${fmt(high, 1)}）；实测 {paco2} mmHg，在代偿范围内。`,
          "**结论**：高 AG 代谢性酸中毒，呼吸代偿适当。",
        ].join("\n\n"),
      };
    }

    case "abg-normal-ag": {
      const hco3 = randInt(rng, 14, 16);
      const paco2 = Math.round(winterExpectedPco2(hco3) + randInt(rng, -1, 1));
      const na = randInt(rng, 137, 142);
      const agTarget = randInt(rng, 8, 10);
      const cl = na - hco3 - agTarget;
      const albumin = randFloat(rng, 4.0, 4.5);
      const values: AbgValues = {
        ph: 0,
        paco2,
        hco3,
        pao2: randInt(rng, 80, 100),
        fio2: 0.21,
        na,
        cl,
        albumin,
      };
      const ag = na - (cl + hco3);
      const corrected = correctedAnionGap(ag, albumin);
      const [low, high] = winterExpectedRange(hco3);
      const expected = winterExpectedPco2(hco3);
      return {
        values,
        question: ABG_QUESTION,
        correct: "正常 AG 代谢性酸中毒",
        candidates: [
          "正常 AG 代谢性酸中毒",
          "高 AG 代谢性酸中毒",
          "慢性呼吸性酸中毒",
          "代谢性碱中毒",
        ],
        explanation: [
          `**第 1 步 · pH**：pH {ph}，${phText(round(phFromHco3Pco2(hco3, paco2), 2))}。`,
          `**第 2 步 · 原发失衡**：HCO₃⁻ {hco3} mmol/L 降低，PaCO₂ {paco2} mmHg 降低；原发为代谢性酸中毒。`,
          `**第 3 步 · 阴离子间隙**：AG = Na⁺ − (Cl⁻ + HCO₃⁻) = {na} − ({cl} + {hco3}) = ${fmt(ag, 1)} mmol/L（参考约 8–12）；白蛋白校正 AG = ${fmt(corrected, 1)} mmol/L，仍不高。`,
          `**第 4 步 · 呼吸代偿**：Winter 公式预计 PaCO₂ = 1.5 × {hco3} + 8 = ${fmt(expected, 1)} mmHg（±2，即 ${fmt(low, 1)}–${fmt(high, 1)}）；实测 {paco2} mmHg，在代偿范围内。`,
          "**结论**：正常 AG 代谢性酸中毒，呼吸代偿适当（高氯性代谢性酸中毒）。",
        ].join("\n\n"),
      };
    }

    case "abg-inappropriate-compensation": {
      const hco3 = randInt(rng, 10, 11);
      const mode = rng() < 0.5 ? "under" : "over";
      const expected = winterExpectedPco2(hco3);
      const paco2 =
        mode === "under" ? Math.round(expected + 6) : Math.round(expected - 4);
      const na = randInt(rng, 137, 142);
      const agTarget = randInt(rng, 22, 28);
      const cl = na - hco3 - agTarget;
      const albumin = randFloat(rng, 4.0, 4.4);
      const values: AbgValues = {
        ph: 0,
        paco2,
        hco3,
        pao2: randInt(rng, 80, 100),
        fio2: 0.21,
        na,
        cl,
        albumin,
      };
      const [low, high] = winterExpectedRange(hco3);
      const ag = na - (cl + hco3);
      const correct =
        mode === "under"
          ? "代谢性酸中毒，呼吸代偿不足"
          : "代谢性酸中毒，呼吸代偿过度";
      const other =
        mode === "under"
          ? "代谢性酸中毒，呼吸代偿过度"
          : "代谢性酸中毒，呼吸代偿不足";
      const observed =
        paco2 < low
          ? "低于代偿范围下限"
          : paco2 > high
            ? "高于代偿范围上限"
            : "在代偿范围内";
      return {
        values,
        question: ABG_COMPENSATION_QUESTION,
        correct,
        candidates: [
          correct,
          "代谢性酸中毒，代偿适当",
          other,
          "呼吸性酸中毒",
        ],
        explanation: [
          `**第 1 步 · pH**：pH {ph}，${phText(round(phFromHco3Pco2(hco3, paco2), 2))}。`,
          `**第 2 步 · 原发失衡**：HCO₃⁻ {hco3} mmol/L 降低，原发为代谢性酸中毒；AG = {na} − ({cl} + {hco3}) = ${fmt(ag, 1)} mmol/L，为高 AG。`,
          `**第 3 步 · 预期代偿**：Winter 公式预计 PaCO₂ = 1.5 × {hco3} + 8 = ${fmt(expected, 1)} mmHg，代偿范围 ±2 为 ${fmt(low, 1)}–${fmt(high, 1)} mmHg。`,
          `**第 4 步 · 判断代偿**：实测 PaCO₂ {paco2} mmHg，${observed}，因此呼吸代偿${mode === "under" ? "不足" : "过度"}。`,
          `**结论**：${correct}。`,
        ].join("\n\n"),
      };
    }

    case "abg-met-alkalosis": {
      const hco3 = randInt(rng, 30, 38);
      const expected = metabolicAlkalosisExpectedPco2(hco3);
      const paco2 = Math.round(expected + randInt(rng, -3, 1));
      const na = randInt(rng, 138, 142);
      const agTarget = randInt(rng, 10, 13);
      const cl = na - hco3 - agTarget;
      const albumin = randFloat(rng, 4.0, 4.4);
      const values: AbgValues = {
        ph: 0,
        paco2,
        hco3,
        pao2: randInt(rng, 85, 100),
        fio2: 0.21,
        na,
        cl,
        albumin,
      };
      const [low, high] = [
        expected - 5,
        expected + 5,
      ] as const;
      return {
        values,
        question: ABG_QUESTION,
        correct: "代谢性碱中毒",
        candidates: [
          "代谢性碱中毒",
          "高 AG 代谢性酸中毒",
          "急性呼吸性酸中毒",
          "慢性呼吸性碱中毒",
        ],
        explanation: [
          `**第 1 步 · pH**：pH {ph}，${phText(round(phFromHco3Pco2(hco3, paco2), 2))}。`,
          `**第 2 步 · 原发失衡**：HCO₃⁻ {hco3} mmol/L 升高，PaCO₂ {paco2} mmHg 升高；原发为代谢性碱中毒。`,
          `**第 3 步 · 呼吸代偿**：代谢性碱中毒的预计 PaCO₂ = 0.7 × (HCO₃⁻ − 24) + 40 = ${fmt(expected, 1)} mmHg（±5，即 ${fmt(low, 1)}–${fmt(high, 1)}）；实测 {paco2} mmHg，符合代偿性低通气。`,
          "**结论**：代谢性碱中毒，呼吸代偿在预期范围内。",
        ].join("\n\n"),
      };
    }

    case "abg-acute-resp-acidosis":
    case "abg-chronic-resp-acidosis": {
      const chronic = id === "abg-chronic-resp-acidosis";
      const paco2 = randInt(rng, 50, 70);
      const acuteHco3 = 24 + ((paco2 - 40) / 10) * 1;
      const chronicHco3 = 24 + ((paco2 - 40) / 10) * 3.5;
      const hco3 = round(chronic ? chronicHco3 : acuteHco3, 1);
      const na = randInt(rng, 137, 142);
      const agTarget = randInt(rng, 8, 12);
      const cl = Math.round(na - hco3 - agTarget);
      const albumin = randFloat(rng, 4.0, 4.4);
      const values: AbgValues = {
        ph: 0,
        paco2,
        hco3,
        pao2: randInt(rng, 65, 85),
        fio2: 0.21,
        na,
        cl,
        albumin,
      };
      const correct = chronic ? "慢性呼吸性酸中毒" : "急性呼吸性酸中毒";
      return {
        values,
        question: ABG_QUESTION,
        correct,
        candidates: [
          correct,
          chronic ? "急性呼吸性酸中毒" : "慢性呼吸性酸中毒",
          "急性呼吸性碱中毒",
          "代谢性酸中毒",
        ],
        explanation: [
          `**第 1 步 · pH**：pH {ph}，${phText(round(phFromHco3Pco2(hco3, paco2), 2))}。`,
          `**第 2 步 · 原发失衡**：PaCO₂ {paco2} mmHg 升高，原发为呼吸性酸中毒。`,
          `**第 3 步 · 代偿判断**：若为急性，HCO₃⁻ 预计 = 24 + (PaCO₂ − 40)/10 × 1 = ${fmt(acuteHco3, 1)} mmol/L；若为慢性，预计 = 24 + (PaCO₂ − 40)/10 × 3.5 = ${fmt(chronicHco3, 1)} mmol/L。实测 HCO₃⁻ {hco3} mmol/L，符合${chronic ? "慢性" : "急性"}呼吸性酸中毒的肾脏代偿。`,
          `**结论**：${correct}${chronic ? "；慢性期 pH 可接近正常，判读需结合 PaCO₂ 与 HCO₃⁻ 的变化幅度。" : "。"}`,
        ].join("\n\n"),
      };
    }

    case "abg-acute-resp-alkalosis":
    case "abg-chronic-resp-alkalosis": {
      const chronic = id === "abg-chronic-resp-alkalosis";
      const paco2 = chronic ? randInt(rng, 24, 26) : randInt(rng, 26, 30);
      const acuteHco3 = 24 - ((40 - paco2) / 10) * 2;
      const chronicHco3 = 24 - ((40 - paco2) / 10) * 4.5;
      const hco3 = round(chronic ? chronicHco3 : acuteHco3, 1);
      const na = randInt(rng, 137, 142);
      const agTarget = randInt(rng, 8, 12);
      const cl = Math.round(na - hco3 - agTarget);
      const albumin = randFloat(rng, 4.0, 4.4);
      const values: AbgValues = {
        ph: 0,
        paco2,
        hco3,
        pao2: randInt(rng, 95, 110),
        fio2: 0.21,
        na,
        cl,
        albumin,
      };
      const correct = chronic ? "慢性呼吸性碱中毒" : "急性呼吸性碱中毒";
      return {
        values,
        question: ABG_QUESTION,
        correct,
        candidates: [
          correct,
          chronic ? "急性呼吸性碱中毒" : "慢性呼吸性碱中毒",
          "呼吸性酸中毒",
          "代谢性碱中毒",
        ],
        explanation: [
          `**第 1 步 · pH**：pH {ph}，${phText(round(phFromHco3Pco2(hco3, paco2), 2))}。`,
          `**第 2 步 · 原发失衡**：PaCO₂ {paco2} mmHg 降低，原发为呼吸性碱中毒。`,
          `**第 3 步 · 代偿判断**：若为急性，HCO₃⁻ 预计 = 24 − (40 − PaCO₂)/10 × 2 = ${fmt(acuteHco3, 1)} mmol/L；若为慢性，预计 = 24 − (40 − PaCO₂)/10 × 4.5 = ${fmt(chronicHco3, 1)} mmol/L。实测 HCO₃⁻ {hco3} mmol/L，符合${chronic ? "慢性" : "急性"}呼吸性碱中毒的肾脏代偿。`,
          `**结论**：${correct}。`,
        ].join("\n\n"),
      };
    }
  }
}

export interface GenerateAbgInstanceOptions {
  template: Pick<
    DrillTemplate,
    "id" | "generatorVersion" | "references" | "version"
  >;
  seed: string;
  /** Optional explicit template id override (must match template.id). */
  templateId?: AbgTemplateId;
}

/** Generate a complete, reproducible practice question for a template. */
export function createAbgInstance({
  template,
  seed,
  templateId = template.id as AbgTemplateId,
}: GenerateAbgInstanceOptions): DrillInstance {
  const generated = generateAbg(templateId, seed);
  return {
    id: `${template.id}:${seed}`,
    templateId: template.id,
    generatorVersion: template.generatorVersion,
    seed,
    prompt: ABG_PROMPT,
    fields: fieldsFor(generated.values),
    question: generated.question,
    options: generated.options,
    answerIndex: generated.answerIndex,
    explanation: generated.explanation,
    references: template.references.length > 0 ? template.references : ABG_REFERENCES,
  };
}

export { ABG_REFERENCE_RANGES };
