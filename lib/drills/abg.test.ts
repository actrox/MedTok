import { describe, expect, it } from "vitest";
import {
  ABG_TEMPLATE_IDS,
  ABG_TEMPLATE_SPECS,
  createAbgInstance,
  generateAbg,
  type AbgTemplateId,
} from "./abg";
import {
  anionGap,
  correctedAnionGap,
  deltaRatio,
  isDirectionConsistent,
  metabolicAlkalosisExpectedRange,
  phFromHco3Pco2,
  winterExpectedRange,
} from "./formulas";
import { DRILL_TEMPLATE_BY_ID, DRILL_TEMPLATES } from "./index";

const SEEDS = Array.from({ length: 80 }, (_, index) => `seed-${index}`);

function checkRanges(
  values: ReturnType<typeof generateAbg>["values"],
): void {
  expect(values.ph).toBeGreaterThanOrEqual(7.05);
  expect(values.ph).toBeLessThanOrEqual(7.55);
  expect(values.paco2).toBeGreaterThanOrEqual(15);
  expect(values.paco2).toBeLessThanOrEqual(70);
  expect(values.hco3).toBeGreaterThanOrEqual(5);
  expect(values.hco3).toBeLessThanOrEqual(40);
  expect(values.pao2).toBeGreaterThanOrEqual(40);
  expect(values.pao2).toBeLessThanOrEqual(500);
  expect(values.na).toBeGreaterThanOrEqual(130);
  expect(values.na).toBeLessThanOrEqual(150);
  expect(values.cl).toBeGreaterThanOrEqual(85);
  expect(values.cl).toBeLessThanOrEqual(125);
  expect(values.albumin).toBeGreaterThanOrEqual(2.5);
  expect(values.albumin).toBeLessThanOrEqual(5.5);
}

describe("ABG formula helpers", () => {
  it("matches textbook values", () => {
    expect(phFromHco3Pco2(24, 40)).toBeCloseTo(7.401, 3);
    expect(anionGap(140, 100, 12)).toBe(28);
    expect(anionGap(140, 104, 24)).toBe(12);
    expect(correctedAnionGap(20, 3.0)).toBeCloseTo(22.5, 5);
    expect(metabolicAlkalosisExpectedRange(32)[0]).toBeCloseTo(40.6, 5);
    expect(metabolicAlkalosisExpectedRange(32)[1]).toBeCloseTo(50.6, 5);
    expect(winterExpectedRange(12)[0]).toBeCloseTo(24, 5);
    expect(winterExpectedRange(12)[1]).toBeCloseTo(28, 5);
    expect(deltaRatio(28, 12)).toBeCloseTo(16 / 12, 5);
  });
});

describe.each(ABG_TEMPLATE_IDS)("ABG template %s", (templateId: AbgTemplateId) => {
  const spec = ABG_TEMPLATE_SPECS[templateId];

  it("generates valid, reproducible, unambiguous questions", () => {
    const pHValues = new Set<number>();
    const answerIndices = new Set<number>();
    const optionOrders = new Set<string>();

    for (const seed of SEEDS) {
      const generated = generateAbg(templateId, seed);
      checkRanges(generated.values);

      expect(generated.values.ph).toBeCloseTo(
        Math.round(
          phFromHco3Pco2(generated.values.hco3, generated.values.paco2) * 100,
        ) / 100,
        5,
      );
      expect(generated.options).toHaveLength(4);
      expect(new Set(generated.options).size).toBe(4);
      expect(generated.answerIndex).toBeGreaterThanOrEqual(0);
      expect(generated.answerIndex).toBeLessThanOrEqual(3);
      expect(generated.options[generated.answerIndex]).toBeTruthy();
      expect(generated.explanation).toContain(
        generated.options[generated.answerIndex],
      );
      expect(generated.question.length).toBeGreaterThan(3);
      expect(generated.explanation.length).toBeGreaterThan(40);
      expect(isDirectionConsistent(spec.disorder, generated.values)).toBe(true);

      pHValues.add(generated.values.ph);
      answerIndices.add(generated.answerIndex);
      optionOrders.add(generated.options.join("|"));

      const again = generateAbg(templateId, seed);
      expect(again).toEqual(generated);
    }

    expect(pHValues.size).toBeGreaterThan(1);
    expect(optionOrders.size).toBeGreaterThan(2);
    expect(answerIndices.size).toBeGreaterThanOrEqual(2);
  });

  it("builds a complete DrillInstance from the registry template", () => {
    const template = DRILL_TEMPLATE_BY_ID.get(templateId);
    expect(template).toBeDefined();
    if (!template) return;
    const instance = createAbgInstance({ template, seed: "instance-seed" });
    expect(instance.templateId).toBe(templateId);
    expect(instance.seed).toBe("instance-seed");
    expect(instance.fields).toHaveLength(8);
    expect(instance.fields[0]?.label).toBe("pH");
    expect(instance.options).toHaveLength(4);
    expect(instance.references.length).toBeGreaterThan(0);
    expect(instance.generatorVersion).toBe(template.generatorVersion);
  });
});

describe("template-specific rules", () => {
  it("keeps high-AG and normal-AG templates in their own buckets", () => {
    for (const seed of SEEDS) {
      const high = generateAbg("abg-high-ag", seed).values;
      const ag = anionGap(high.na, high.cl, high.hco3);
      expect(ag).toBeGreaterThan(12);
      expect(correctedAnionGap(ag, high.albumin)).toBeGreaterThan(12);
      const highRange = winterExpectedRange(high.hco3);
      expect(high.paco2).toBeGreaterThanOrEqual(highRange[0] - 0.5);
      expect(high.paco2).toBeLessThanOrEqual(highRange[1] + 0.5);

      const normal = generateAbg("abg-normal-ag", seed).values;
      const normalAg = anionGap(normal.na, normal.cl, normal.hco3);
      expect(normalAg).toBeGreaterThanOrEqual(6);
      expect(normalAg).toBeLessThanOrEqual(12);
      expect(correctedAnionGap(normalAg, normal.albumin)).toBeLessThanOrEqual(12);
    }
  });

  it("makes inappropriate compensation fall outside Winter's range", () => {
    for (const seed of SEEDS) {
      const values = generateAbg("abg-inappropriate-compensation", seed).values;
      const [low, high] = winterExpectedRange(values.hco3);
      expect(values.paco2 < low - 2 || values.paco2 > high + 2).toBe(true);
      expect(values.ph).toBeLessThan(7.35);
    }
  });

  it("keeps alkalosis and acidosis pH directions consistent", () => {
    for (const seed of SEEDS) {
      expect(generateAbg("abg-met-alkalosis", seed).values.ph).toBeGreaterThan(7.45);
      expect(generateAbg("abg-acute-resp-alkalosis", seed).values.ph).toBeGreaterThan(7.45);
      expect(generateAbg("abg-chronic-resp-alkalosis", seed).values.ph).toBeGreaterThan(7.45);
      expect(generateAbg("abg-acute-resp-acidosis", seed).values.ph).toBeLessThan(7.35);
      expect(generateAbg("abg-high-ag", seed).values.ph).toBeLessThan(7.35);
      expect(generateAbg("abg-normal-ag", seed).values.ph).toBeLessThan(7.35);
    }
  });

  it("distinguishes acute and chronic respiratory compensation", () => {
    for (const seed of SEEDS) {
      const acute = generateAbg("abg-acute-resp-acidosis", seed).values;
      const chronic = generateAbg("abg-chronic-resp-acidosis", seed).values;
      expect(chronic.hco3).toBeGreaterThan(acute.hco3);

      const acuteAlk = generateAbg("abg-acute-resp-alkalosis", seed).values;
      const chronicAlk = generateAbg("abg-chronic-resp-alkalosis", seed).values;
      expect(chronicAlk.hco3).toBeLessThan(acuteAlk.hco3);
    }
  });
});

describe("registry hygiene", () => {
  it("registers every template exactly once", () => {
    expect(DRILL_TEMPLATES).toHaveLength(ABG_TEMPLATE_IDS.length);
    expect(new Set(DRILL_TEMPLATES.map((template) => template.id)).size).toBe(
      DRILL_TEMPLATES.length,
    );
    expect(DRILL_TEMPLATES.every((template) => template.references.length > 0)).toBe(
      true,
    );
  });
});
