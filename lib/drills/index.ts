import type { DrillInstance, DrillTemplate } from "../schema";
import {
  ABG_REFERENCES,
  ABG_TEMPLATE_IDS,
  ABG_TEMPLATE_SPECS,
  createAbgInstance,
  DrillGenerationError,
  type AbgTemplateId,
} from "./abg";

export {
  ABG_REFERENCES,
  ABG_TEMPLATE_IDS,
  DrillGenerationError,
  type AbgTemplateId,
} from "./abg";

/** Code-defined drill templates. The DB table records enable / review state. */
export const DRILL_TEMPLATES: DrillTemplate[] = ABG_TEMPLATE_IDS.map((id) => {
  const spec = ABG_TEMPLATE_SPECS[id];
  return {
    id,
    title: spec.title,
    category: "abg",
    generatorId: `${id}.v1`,
    generatorVersion: 1,
    level: spec.level,
    tags: [...spec.tags],
    references: [...ABG_REFERENCES],
    version: 1,
    enabled: true,
  };
});

export const DRILL_TEMPLATE_BY_ID = new Map(
  DRILL_TEMPLATES.map((template) => [template.id, template]),
);

export function isAbgTemplateId(value: string): value is AbgTemplateId {
  return (ABG_TEMPLATE_IDS as readonly string[]).includes(value);
}

/**
 * Generate a reproducible instance for any registered template. Only ABG is
 * available in v1; the dispatcher keeps the door open for future categories.
 */
export function generateDrill(template: DrillTemplate, seed: string): DrillInstance {
  if (template.category === "abg" && isAbgTemplateId(template.id)) {
    return createAbgInstance({ template, seed });
  }
  throw new DrillGenerationError(`暂不支持该判读模板：${template.id}`);
}

/** Merge code-defined template metadata with persisted rows. */
export interface DrillTemplateSyncResult {
  added: number;
  updated: number;
  unchanged: number;
}

/**
 * Templates are defined in code; the DB row only carries user-controlled
 * `enabled` / review fields. Metadata is refreshed without erasing those.
 */
export function mergeDrillTemplates(previous: DrillTemplate[]): {
  rows: DrillTemplate[];
  result: DrillTemplateSyncResult;
} {
  const existing = new Map(previous.map((row) => [row.id, row]));
  const rows: DrillTemplate[] = [];
  const result: DrillTemplateSyncResult = { added: 0, updated: 0, unchanged: 0 };
  for (const template of DRILL_TEMPLATES) {
    const current = existing.get(template.id);
    if (!current) {
      rows.push({ ...template });
      result.added += 1;
      continue;
    }
    const next: DrillTemplate = {
      ...current,
      title: template.title,
      category: template.category,
      generatorId: template.generatorId,
      generatorVersion: template.generatorVersion,
      level: template.level,
      tags: [...template.tags],
      references: [...template.references],
      version: template.version,
      // Preserve current.enabled, current.reviewedBy, current.reviewedAt.
    };
    if (JSON.stringify(next) !== JSON.stringify(current)) {
      rows.push(next);
      result.updated += 1;
    } else {
      result.unchanged += 1;
    }
  }
  return { rows, result };
}
