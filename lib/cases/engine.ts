import type {
  CaseChoice,
  CaseDef,
  CaseNode,
  CaseObjective,
  CaseSession,
  RatingValue,
} from "../schema";
import { newId } from "../ids";

/* ------------------------------------------------------------------ */
/* Lookup + graph validation                                           */
/* ------------------------------------------------------------------ */

export function findNode(
  caseDef: Pick<CaseDef, "nodes">,
  nodeId: string,
): CaseNode | undefined {
  return caseDef.nodes.find((node) => node.id === nodeId);
}

export function getNode(caseDef: CaseDef, nodeId: string): CaseNode {
  const node = findNode(caseDef, nodeId);
  if (!node) throw new Error(`病例节点不存在：${nodeId}`);
  return node;
}

export function startNode(caseDef: CaseDef): CaseNode {
  return getNode(caseDef, caseDef.startNodeId);
}

export function isEndingNode(node: CaseNode): boolean {
  return node.type === "ending";
}

function outgoing(node: CaseNode): string[] {
  if (node.type === "info") return node.next ? [node.next] : [];
  if (node.type === "decision") return (node.choices ?? []).map((c) => c.next);
  return [];
}

/**
 * Validate a case graph before import / use. Returns all errors found, with
 * enough detail to point an author at the offending field or node.
 */
export function validateCaseGraph(caseDef: CaseDef): string[] {
  const errors: string[] = [];
  const nodes = caseDef.nodes;
  if (nodes.length === 0) return ["病例没有任何节点。"];

  const nodeById = new Map<string, CaseNode>();
  for (const node of nodes) {
    if (nodeById.has(node.id)) errors.push(`节点 id 重复：${node.id}`);
    else nodeById.set(node.id, node);
  }
  if (!nodeById.has(caseDef.startNodeId)) {
    errors.push(`startNodeId 指向不存在的节点：${caseDef.startNodeId}`);
    return errors;
  }

  const objectiveIds = new Set(caseDef.objectives.map((objective) => objective.id));
  if (objectiveIds.size !== caseDef.objectives.length) {
    errors.push("objectives 中存在重复 id。");
  }

  for (const node of nodeById.values()) {
    if (node.type === "decision") {
      if (!node.choices || node.choices.length === 0) {
        errors.push(`决策节点 ${node.id} 缺少选项。`);
      }
      if (node.next) {
        errors.push(`决策节点 ${node.id} 不应设置 next，请使用 choices[].next。`);
      }
      const choiceIds = new Set<string>();
      for (const choice of node.choices ?? []) {
        if (choiceIds.has(choice.id)) {
          errors.push(`节点 ${node.id} 的选项 id 重复：${choice.id}`);
        }
        choiceIds.add(choice.id);
        if (!nodeById.has(choice.next)) {
          errors.push(`节点 ${node.id} 的选项 ${choice.id} 指向不存在的节点：${choice.next}`);
        }
        if (choice.objectiveId && !objectiveIds.has(choice.objectiveId)) {
          errors.push(
            `节点 ${node.id} 的选项 ${choice.id} 指向不存在的目标：${choice.objectiveId}`,
          );
        }
      }
    } else if (node.type === "info") {
      if (!node.next) {
        errors.push(`信息节点 ${node.id} 缺少 next。`);
      } else if (!nodeById.has(node.next)) {
        errors.push(`信息节点 ${node.id} 的 next 指向不存在的节点：${node.next}`);
      }
      if (node.choices && node.choices.length > 0) {
        errors.push(`信息节点 ${node.id} 不应包含 choices。`);
      }
    } else if (node.type === "ending") {
      if (node.next) errors.push(`结束节点 ${node.id} 不应设置 next。`);
      if (node.choices && node.choices.length > 0) {
        errors.push(`结束节点 ${node.id} 不应包含 choices。`);
      }
    }
  }

  // Reachability + cycle detection (DAG required: no loops at all).
  const state = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  let hasCycle = false;
  const visit = (nodeId: string) => {
    const node = nodeById.get(nodeId);
    if (!node) return;
    const currentState = state.get(nodeId) ?? 0;
    if (currentState === 1) {
      hasCycle = true;
      const start = stack.indexOf(nodeId);
      const cycle = [...stack.slice(start >= 0 ? start : 0), nodeId];
      errors.push(`病例存在循环路径：${cycle.join(" → ")}`);
      return;
    }
    if (currentState === 2) return;
    state.set(nodeId, 1);
    stack.push(nodeId);
    for (const next of outgoing(node)) {
      if (nodeById.has(next)) visit(next);
    }
    stack.pop();
    state.set(nodeId, 2);
  };
  visit(caseDef.startNodeId);

  const unreachable = nodes.filter((node) => (state.get(node.id) ?? 0) === 0);
  for (const node of unreachable) {
    errors.push(`节点 ${node.id} 从起点不可达。`);
  }

  if (hasCycle) return errors;

  const reachableEndings = nodes.filter(
    (node) =>
      node.type === "ending" && (state.get(node.id) ?? 0) === 2,
  );
  if (reachableEndings.length === 0) {
    errors.push("病例至少需要一个从起点可达的 ending 节点。");
  }

  const best = maxAchievableScore(caseDef, nodeById);
  if (!Number.isFinite(best)) {
    errors.push("无法计算病例的最高分（存在不可达或缺少 next 的节点）。");
  } else if (caseDef.maxScore + 1e-9 < best) {
    errors.push(
      `maxScore（${caseDef.maxScore}）小于路径上可达到的最高分（${best}）。`,
    );
  }

  return errors;
}

function maxAchievableScore(
  caseDef: CaseDef,
  nodeById?: Map<string, CaseNode>,
): number {
  const nodes = nodeById ?? new Map(caseDef.nodes.map((n) => [n.id, n]));
  const memo = new Map<string, number>();
  const visiting = new Set<string>();
  const from = (id: string): number => {
    if (memo.has(id)) return memo.get(id) as number;
    if (visiting.has(id)) return Number.NEGATIVE_INFINITY;
    const node = nodes.get(id);
    if (!node) return Number.NEGATIVE_INFINITY;
    if (node.type === "ending") {
      memo.set(id, 0);
      return 0;
    }
    visiting.add(id);
    let best = Number.NEGATIVE_INFINITY;
    if (node.type === "info") {
      if (node.next) best = from(node.next);
    } else if (node.type === "decision") {
      for (const choice of node.choices ?? []) {
        const tail = from(choice.next);
        if (Number.isFinite(tail)) {
          best = Math.max(best, (choice.score ?? 0) + tail);
        }
      }
    }
    visiting.delete(id);
    memo.set(id, best);
    return best;
  };
  return from(caseDef.startNodeId);
}

/** Longest number of nodes visited on any path (used for progress). */
export function longestPathSteps(caseDef: CaseDef): number {
  const nodes = new Map(caseDef.nodes.map((node) => [node.id, node]));
  const memo = new Map<string, number>();
  const visiting = new Set<string>();
  const from = (id: string): number => {
    if (memo.has(id)) return memo.get(id) as number;
    if (visiting.has(id)) return 1;
    const node = nodes.get(id);
    if (!node) return 0;
    if (node.type === "ending") return 1;
    visiting.add(id);
    let best = 1;
    for (const next of outgoing(node)) {
      best = Math.max(best, 1 + from(next));
    }
    visiting.delete(id);
    memo.set(id, best);
    return best;
  };
  return Math.max(1, from(caseDef.startNodeId));
}

/* ------------------------------------------------------------------ */
/* Session lifecycle                                                   */
/* ------------------------------------------------------------------ */

export function startSession(
  caseDef: CaseDef,
  now: number = Date.now(),
  sessionId: string = newId("case-session"),
): CaseSession {
  return {
    id: sessionId,
    caseId: caseDef.id,
    caseVersion: caseDef.version,
    startedAt: now,
    updatedAt: now,
    status: "in_progress",
    currentNodeId: caseDef.startNodeId,
    path: [{ nodeId: caseDef.startNodeId }],
    score: 0,
    maxScore: caseDef.maxScore,
    objectiveScores: Object.fromEntries(
      caseDef.objectives.map((objective) => [objective.id, 0]),
    ),
  };
}

/** Move from the current `info` node to its `next`. */
export function advanceInfo(
  session: CaseSession,
  caseDef: CaseDef,
  now: number = Date.now(),
): CaseSession {
  const node = getNode(caseDef, session.currentNodeId);
  if (node.type !== "info") {
    throw new Error("只有信息节点可以使用“继续”推进。");
  }
  if (!node.next) throw new Error(`信息节点 ${node.id} 缺少 next。`);
  const nextNode = getNode(caseDef, node.next);
  return {
    ...session,
    currentNodeId: nextNode.id,
    path: [...session.path, { nodeId: nextNode.id }],
    updatedAt: now,
  };
}

export interface ChoiceOutcome {
  session: CaseSession;
  choice: CaseChoice;
  nextNode: CaseNode;
  gained: number;
}

/**
 * Select an option at a decision node. The session advances to the target node
 * immediately (so a refresh preserves the decision); the player shows the
 * choice feedback before displaying the target node.
 */
export function selectChoice(
  session: CaseSession,
  caseDef: CaseDef,
  choiceId: string,
  now: number = Date.now(),
): ChoiceOutcome {
  const node = getNode(caseDef, session.currentNodeId);
  if (node.type !== "decision") {
    throw new Error("只有决策节点可以选择选项。");
  }
  const choice = (node.choices ?? []).find((item) => item.id === choiceId);
  if (!choice) throw new Error(`选项中不存在：${choiceId}`);
  const nextNode = getNode(caseDef, choice.next);
  const gained = choice.score ?? 0;

  const path = session.path.slice();
  const last = path[path.length - 1];
  if (last && last.nodeId === node.id) {
    path[path.length - 1] = { nodeId: node.id, choiceId: choice.id };
  } else {
    path.push({ nodeId: node.id, choiceId: choice.id });
  }
  path.push({ nodeId: nextNode.id });

  const objectiveScores = { ...session.objectiveScores };
  if (choice.objectiveId) {
    objectiveScores[choice.objectiveId] =
      (objectiveScores[choice.objectiveId] ?? 0) + gained;
  }

  return {
    session: {
      ...session,
      currentNodeId: nextNode.id,
      path,
      score: session.score + gained,
      objectiveScores,
      updatedAt: now,
    },
    choice,
    nextNode,
    gained,
  };
}

/** Mark a session complete (only allowed at an ending node). */
export function completeSession(
  session: CaseSession,
  caseDef: CaseDef,
  now: number = Date.now(),
): CaseSession {
  const node = getNode(caseDef, session.currentNodeId);
  if (node.type !== "ending") {
    throw new Error("病例还没有到达结束节点。");
  }
  return {
    ...session,
    status: "completed",
    completedAt: now,
    updatedAt: now,
  };
}

export function abandonSession(
  session: CaseSession,
  now: number = Date.now(),
): CaseSession {
  return {
    ...session,
    status: "abandoned",
    updatedAt: now,
  };
}

/* ------------------------------------------------------------------ */
/* Presentation helpers                                                */
/* ------------------------------------------------------------------ */

export function scoreRatio(session: Pick<CaseSession, "score" | "maxScore">): number {
  if (session.maxScore <= 0) return 0;
  return Math.max(0, Math.min(1, session.score / session.maxScore));
}

/** Suggested FSRS self-rating: high score → Good, medium → Hard, low → Again. */
export function suggestedRatingForCase(score: number, maxScore: number): RatingValue {
  const ratio = maxScore > 0 ? score / maxScore : 0;
  if (ratio >= 0.8) return 3;
  if (ratio >= 0.5) return 2;
  return 1;
}

export interface ObjectiveResult extends CaseObjective {
  earned: number;
  achieved: boolean;
}

export function objectiveResults(
  caseDef: CaseDef,
  session: CaseSession,
): ObjectiveResult[] {
  return caseDef.objectives.map((objective) => {
    const earned = session.objectiveScores[objective.id] ?? 0;
    return { ...objective, earned, achieved: earned > 0 };
  });
}

export interface CasePathStep {
  nodeId: string;
  nodeType: CaseNode["type"];
  title: string;
  choiceId?: string;
  choiceLabel?: string;
  feedback?: string;
  score?: number;
}

export function pathReview(caseDef: CaseDef, session: CaseSession): CasePathStep[] {
  const steps: CasePathStep[] = [];
  const seenEnding = new Set<string>();
  for (const entry of session.path) {
    const node = findNode(caseDef, entry.nodeId);
    if (!node) continue;
    const step: CasePathStep = {
      nodeId: node.id,
      nodeType: node.type,
      title: node.title || fallbackNodeTitle(node),
    };
    if (entry.choiceId) {
      const choice = (node.choices ?? []).find((item) => item.id === entry.choiceId);
      if (choice) {
        step.choiceId = choice.id;
        step.choiceLabel = choice.label;
        step.feedback = choice.feedback;
        step.score = choice.score ?? 0;
      }
    }
    steps.push(step);
    if (node.type === "ending" && !seenEnding.has(node.id)) seenEnding.add(node.id);
  }
  return steps;
}

function fallbackNodeTitle(node: CaseNode): string {
  if (node.type === "ending") return "病例总结";
  if (node.type === "decision") return "决策";
  return "信息";
}

/** Decision options for the current node, or [] for non-decision nodes. */
export function choicesFor(
  caseDef: CaseDef,
  session: CaseSession,
): CaseChoice[] {
  const node = findNode(caseDef, session.currentNodeId);
  if (!node || node.type !== "decision") return [];
  return node.choices ?? [];
}

/** Human-readable node kind for progress chips. */
export function nodeKindLabel(node: CaseNode): string {
  if (node.type === "decision") return "决策";
  if (node.type === "ending") return "总结";
  return "信息";
}
