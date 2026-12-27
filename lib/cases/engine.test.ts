import { describe, expect, it } from "vitest";
import {
  abandonSession,
  advanceInfo,
  completeSession,
  findNode,
  getNode,
  longestPathSteps,
  objectiveResults,
  pathReview,
  scoreRatio,
  selectChoice,
  startSession,
  suggestedRatingForCase,
  validateCaseGraph,
} from "./engine";
import { STARTER_CASES } from "../starter/content";
import type { CaseDef } from "../schema";

const NOW = new Date("2026-12-25T12:00:00+08:00").getTime();
const starter = STARTER_CASES[0] as CaseDef;

function minimalCase(overrides: Partial<CaseDef> = {}): CaseDef {
  return {
    id: "test-case",
    title: "测试病例",
    specialty: "测试科",
    difficulty: 1,
    tags: ["tag"],
    estimatedMinutes: 2,
    version: 1,
    author: "测试",
    references: [],
    disclaimer: "虚构教学病例。",
    objectives: [{ id: "o1", title: "目标一" }],
    startNodeId: "start",
    nodes: [
      { id: "start", type: "info", title: "起点", body: "病史", next: "q1" },
      {
        id: "q1",
        type: "decision",
        title: "决策",
        body: "下一步？",
        choices: [
          {
            id: "a",
            label: "正确",
            next: "end",
            score: 5,
            objectiveId: "o1",
            feedback: "好",
          },
          { id: "b", label: "错误", next: "end", score: -2, objectiveId: "o1" },
        ],
      },
      { id: "end", type: "ending", title: "结束", body: "总结" },
    ],
    maxScore: 5,
    source: "pack",
    createdAt: 0,
    ...overrides,
  };
}

function fullCorrectPath() {
  let session = startSession(starter, NOW, "case-session-1");
  session = advanceInfo(session, starter, NOW + 1);
  session = selectChoice(session, starter, "xray", NOW + 2).session;
  session = advanceInfo(session, starter, NOW + 3);
  session = selectChoice(session, starter, "curb", NOW + 4).session;
  session = advanceInfo(session, starter, NOW + 5);
  session = selectChoice(session, starter, "admit", NOW + 6).session;
  return session;
}

describe("case graph validation", () => {
  it("accepts the starter case and the minimal case", () => {
    expect(validateCaseGraph(starter)).toEqual([]);
    expect(validateCaseGraph(minimalCase())).toEqual([]);
  });

  it("rejects duplicate ids, missing targets, bad objectives and wrong structure", () => {
    const dup = minimalCase();
    dup.nodes.push({ ...dup.nodes[0], id: "start" });
    expect(validateCaseGraph(dup).join("\n")).toContain("重复");

    const missing = minimalCase();
    missing.nodes[0] = { ...missing.nodes[0], next: "nope" };
    expect(validateCaseGraph(missing).join("\n")).toContain("不存在的节点");

    const badObjective = minimalCase();
    if (badObjective.nodes[1].type === "decision") {
      badObjective.nodes[1].choices![0].objectiveId = "ghost";
    }
    expect(validateCaseGraph(badObjective).join("\n")).toContain("不存在的目标");

    const badInfo = minimalCase();
    badInfo.nodes[0] = { ...badInfo.nodes[0], next: undefined };
    expect(validateCaseGraph(badInfo).join("\n")).toContain("缺少 next");

    const badEnding = minimalCase();
    badEnding.nodes[2] = {
      ...badEnding.nodes[2],
      next: "start",
    };
    expect(validateCaseGraph(badEnding).join("\n")).toContain("不应设置 next");
  });

  it("rejects unreachable nodes, cycles, missing endings and low maxScore", () => {
    const unreachable = minimalCase();
    unreachable.nodes.push({ id: "orphan", type: "ending", body: "孤岛" });
    expect(validateCaseGraph(unreachable).join("\n")).toContain("不可达");

    const cyclic = minimalCase();
    if (cyclic.nodes[1].type === "decision") {
      cyclic.nodes[1].choices![0].next = "start";
    }
    cyclic.nodes = cyclic.nodes.filter((node) => node.id !== "end");
    expect(validateCaseGraph(cyclic).join("\n")).toContain("循环");

    const noEnding = minimalCase();
    if (noEnding.nodes[1].type === "decision") {
      for (const choice of noEnding.nodes[1].choices!) choice.next = "start";
    }
    noEnding.nodes = noEnding.nodes.filter((node) => node.id !== "end");
    noEnding.maxScore = 0;
    expect(validateCaseGraph(noEnding).join("\n")).toMatch(/ending|循环/);

    const lowScore = minimalCase({ maxScore: 4 });
    expect(validateCaseGraph(lowScore).join("\n")).toContain("maxScore");
  });
});

describe("case sessions", () => {
  it("starts a session at the start node with objective scores at zero", () => {
    const session = startSession(starter, NOW, "s1");
    expect(session.id).toBe("s1");
    expect(session.caseId).toBe(starter.id);
    expect(session.caseVersion).toBe(starter.version);
    expect(session.status).toBe("in_progress");
    expect(session.currentNodeId).toBe(starter.startNodeId);
    expect(session.path).toEqual([{ nodeId: starter.startNodeId }]);
    expect(session.score).toBe(0);
    expect(session.maxScore).toBe(starter.maxScore);
    expect(session.objectiveScores).toEqual({
      imaging: 0,
      severity: 0,
      management: 0,
    });
  });

  it("walks the correct path to a full score", () => {
    const session = fullCorrectPath();
    expect(session.currentNodeId).toBe("end");
    expect(session.score).toBe(15);
    expect(session.objectiveScores).toEqual({
      imaging: 5,
      severity: 5,
      management: 5,
    });
    expect(session.path).toHaveLength(7);
    expect(session.path[1]).toEqual({
      nodeId: "q_imaging",
      choiceId: "xray",
    });
    expect(session.path[2]).toEqual({ nodeId: "n_xray" });

    const done = completeSession(session, starter, NOW + 10);
    expect(done.status).toBe("completed");
    expect(done.completedAt).toBe(NOW + 10);
    expect(scoreRatio(done)).toBe(1);
    expect(suggestedRatingForCase(done.score, done.maxScore)).toBe(3);

    const results = objectiveResults(starter, done);
    expect(results.every((result) => result.achieved)).toBe(true);
    const review = pathReview(starter, done);
    expect(review.some((step) => step.choiceLabel?.includes("胸部 X 线"))).toBe(
      true,
    );
    expect(review[review.length - 1].nodeType).toBe("ending");
  });

  it("penalizes wrong choices and keeps objective attribution", () => {
    let session = startSession(starter, NOW, "s2");
    session = advanceInfo(session, starter, NOW + 1);
    const outcome = selectChoice(session, starter, "us", NOW + 2);
    expect(outcome.gained).toBe(-2);
    expect(outcome.choice.feedback).toContain("腹部超声");
    expect(outcome.session.score).toBe(-2);
    expect(outcome.session.objectiveScores.imaging).toBe(-2);
    expect(scoreRatio(outcome.session)).toBe(0);
    expect(suggestedRatingForCase(outcome.session.score, outcome.session.maxScore)).toBe(1);

    const results = objectiveResults(starter, outcome.session);
    expect(results.find((result) => result.id === "imaging")?.achieved).toBe(
      false,
    );
  });

  it("cancels/abandons without changing completed semantics", () => {
    const session = startSession(starter, NOW, "s3");
    const abandoned = abandonSession(session, NOW + 1);
    expect(abandoned.status).toBe("abandoned");
    expect(abandoned.completedAt).toBeUndefined();
  });

  it("rejects actions at invalid node types", () => {
    const start = startSession(starter, NOW, "s4");
    expect(() => selectChoice(start, starter, "xray", NOW)).toThrow();
    expect(() => completeSession(start, starter, NOW)).toThrow();

    const afterInfo = advanceInfo(start, starter, NOW + 1);
    expect(() => advanceInfo(afterInfo, starter, NOW + 2)).toThrow();
    expect(() => selectChoice(afterInfo, starter, "nope", NOW + 2)).toThrow();
  });

  it("reports node lookup and progress helpers", () => {
    expect(findNode(starter, "start")).toBeDefined();
    expect(findNode(starter, "missing")).toBeUndefined();
    expect(getNode(starter, "start").id).toBe("start");
    expect(() => getNode(starter, "missing")).toThrow();
    expect(longestPathSteps(starter)).toBe(7);
  });
});

describe("case rating suggestions", () => {
  it("maps scores to Again/Hard/Good", () => {
    expect(suggestedRatingForCase(0, 15)).toBe(1);
    expect(suggestedRatingForCase(7.5, 15)).toBe(2);
    expect(suggestedRatingForCase(12, 15)).toBe(3);
    expect(suggestedRatingForCase(15, 15)).toBe(3);
    expect(suggestedRatingForCase(5, 0)).toBe(1);
  });
});
