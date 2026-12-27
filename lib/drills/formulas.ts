/**
 * ABG formulas and reference ranges used by the MedDrill generators.
 *
 * The values are standard textbook formulas for teaching. Reference ranges
 * differ between laboratories and clinical settings; the UI always reminds the
 * learner to follow their own institution. These formulas are code-reviewed
 * and covered by unit tests, but ABG content still requires clinical sign-off
 * before it can be presented as reviewed material.
 */
export const ABG_FORMULA_VERSION = 1;

export const ABG_REFERENCE_RANGES = {
  ph: [7.35, 7.45],
  paco2: [35, 45],
  hco3: [22, 26],
  pao2: [80, 100],
  sodium: [135, 145],
  chloride: [96, 106],
  albumin: [3.5, 5.0],
  anionGap: [8, 12],
} as const;

export const ABG_GENERATION_LIMITS = {
  ph: [7.05, 7.55],
  paco2: [15, 70],
  hco3: [5, 40],
  pao2: [40, 500],
  sodium: [130, 150],
  chloride: [85, 125],
  albumin: [2.5, 5.5],
} as const;

/** Henderson–Hasselbalch with the 6.1 / 0.03 constants used in teaching. */
export function phFromHco3Pco2(hco3: number, paco2: number): number {
  return 6.1 + Math.log10(hco3 / (0.03 * paco2));
}

/** Anion gap (without potassium): Na − (Cl + HCO3). */
export function anionGap(na: number, cl: number, hco3: number): number {
  return na - (cl + hco3);
}

/** Albumin-corrected anion gap: AG + 2.5 × (4.0 − albumin g/dL). */
export function correctedAnionGap(ag: number, albumin: number): number {
  return ag + 2.5 * (4.0 - albumin);
}

/** Winter's formula: expected PaCO2 = 1.5 × HCO3 + 8 mmHg. */
export function winterExpectedPco2(hco3: number): number {
  return 1.5 * hco3 + 8;
}

/** Winter's expected range (±2 mmHg). */
export function winterExpectedRange(hco3: number): [number, number] {
  const expected = winterExpectedPco2(hco3);
  return [expected - 2, expected + 2];
}

/** Metabolic alkalosis compensation: expected PaCO2 = 0.7 × (HCO3 − 24) + 40. */
export function metabolicAlkalosisExpectedPco2(hco3: number): number {
  return 0.7 * (hco3 - 24) + 40;
}

export function metabolicAlkalosisExpectedRange(hco3: number): [number, number] {
  const expected = metabolicAlkalosisExpectedPco2(hco3);
  return [expected - 5, expected + 5];
}

/** Delta ratio = (AG − 12) / (24 − HCO3). */
export function deltaRatio(ag: number, hco3: number): number {
  return (ag - 12) / (24 - hco3);
}

/**
 * Expected change in HCO3 for respiratory disorders.
 * `acute` is the change per 10 mmHg change in PaCO2.
 */
export const RESPIRATORY_COMPENSATION = {
  acidosis: { acutePer10: 1, chronicPer10: 3.5 },
  alkalosis: { acutePer10: 2, chronicPer10: 4.5 },
} as const;

export type AbgPrimaryDisorder =
  | "high-ag-metabolic-acidosis"
  | "normal-ag-metabolic-acidosis"
  | "metabolic-acidosis-inappropriate-compensation"
  | "metabolic-alkalosis"
  | "acute-respiratory-acidosis"
  | "chronic-respiratory-acidosis"
  | "acute-respiratory-alkalosis"
  | "chronic-respiratory-alkalosis";

export interface AbgValues {
  ph: number;
  paco2: number;
  hco3: number;
  pao2: number;
  fio2: number;
  na: number;
  cl: number;
  albumin: number;
}

/**
 * True when the pH and the primary direction are consistent. This protects
 * every template from producing a value set that looks like a different
 * disorder (e.g. a "metabolic acidosis" template with alkalemia).
 */
export function isDirectionConsistent(
  disorder: AbgPrimaryDisorder,
  values: AbgValues,
): boolean {
  const { ph, paco2, hco3, na, cl, albumin } = values;
  const ag = anionGap(na, cl, hco3);
  const corrected = correctedAnionGap(ag, albumin);

  switch (disorder) {
    case "high-ag-metabolic-acidosis":
      return (
        ph < 7.35 &&
        hco3 < 22 &&
        ag > 12 &&
        corrected > 12 &&
        paco2 >= winterExpectedRange(hco3)[0] - 0.5 &&
        paco2 <= winterExpectedRange(hco3)[1] + 0.5
      );
    case "normal-ag-metabolic-acidosis":
      return (
        ph < 7.35 &&
        hco3 < 22 &&
        ag >= 6 &&
        ag <= 12 &&
        corrected <= 12 &&
        paco2 >= winterExpectedRange(hco3)[0] - 0.5 &&
        paco2 <= winterExpectedRange(hco3)[1] + 0.5
      );
    case "metabolic-acidosis-inappropriate-compensation": {
      const [low, high] = winterExpectedRange(hco3);
      return (
        ph < 7.35 &&
        hco3 < 22 &&
        (paco2 < low - 2 || paco2 > high + 2)
      );
    }
    case "metabolic-alkalosis": {
      const [low, high] = metabolicAlkalosisExpectedRange(hco3);
      return (
        ph > 7.45 &&
        hco3 > 26 &&
        paco2 >= low - 0.5 &&
        paco2 <= high + 0.5
      );
    }
    case "acute-respiratory-acidosis":
      return (
        ph < 7.35 &&
        paco2 > 45 &&
        hco3 > 22 &&
        hco3 < 32 &&
        Math.abs(hco3 - (24 + ((paco2 - 40) / 10) * 1)) <= 1.5
      );
    case "chronic-respiratory-acidosis":
      return (
        paco2 > 45 &&
        hco3 > 24 &&
        hco3 <= 40 &&
        ph < 7.45 &&
        Math.abs(hco3 - (24 + ((paco2 - 40) / 10) * 3.5)) <= 2
      );
    case "acute-respiratory-alkalosis":
      return (
        ph > 7.45 &&
        ph <= 7.55 &&
        paco2 < 35 &&
        Math.abs(hco3 - (24 - ((40 - paco2) / 10) * 2)) <= 1.5
      );
    case "chronic-respiratory-alkalosis":
      return (
        ph > 7.45 &&
        ph <= 7.55 &&
        paco2 < 35 &&
        Math.abs(hco3 - (24 - ((40 - paco2) / 10) * 4.5)) <= 2
      );
  }
}

/** Display label for each primary disorder (used as the correct option). */
export const PRIMARY_DISORDER_LABEL: Record<AbgPrimaryDisorder, string> = {
  "high-ag-metabolic-acidosis": "高 AG 代谢性酸中毒",
  "normal-ag-metabolic-acidosis": "正常 AG 代谢性酸中毒",
  "metabolic-acidosis-inappropriate-compensation": "代谢性酸中毒",
  "metabolic-alkalosis": "代谢性碱中毒",
  "acute-respiratory-acidosis": "急性呼吸性酸中毒",
  "chronic-respiratory-acidosis": "慢性呼吸性酸中毒",
  "acute-respiratory-alkalosis": "急性呼吸性碱中毒",
  "chronic-respiratory-alkalosis": "慢性呼吸性碱中毒",
};
