import { ABG_TEMPLATE_IDS } from "../drills";
import type { CaseDef } from "../schema";
import { STARTER_IMAGE_SEEDS } from "./generated";

export { STARTER_IMAGE_SEEDS };

export const STARTER_CREATED_AT = Date.parse("2026-12-25T00:00:00+08:00");
export const STARTER_CASE_VERSION = 1;
export const STARTER_DRILL_IDS = [...ABG_TEMPLATE_IDS];

export const STARTER_IMAGE_LICENSE = "CC BY 4.0";
export const STARTER_IMAGE_ATTRIBUTION = "MedTok 原创示意图";

export const STARTER_CASES: CaseDef[] = [
  {
    id: "starter-cap-001",
    title: "发热、咳嗽与低氧：社区获得性肺炎",
    specialty: "呼吸内科",
    difficulty: 2,
    tags: ["pneumonia", "infectious-disease", "respiratory", "emergency", "curb-65"],
    estimatedMinutes: 8,
    version: STARTER_CASE_VERSION,
    author: "MedTok 示例内容",
    // reviewedBy / reviewedAt intentionally omitted: no clinical sign-off yet.
    references: [
      "Metlay JP, et al. Diagnosis and Treatment of Adults with Community-acquired Pneumonia. An Official Clinical Practice Guideline of the American Thoracic Society and Infectious Diseases Society of America. Am J Respir Crit Care Med. 2019;200(7):e45–e67.",
      "《中国成人社区获得性肺炎诊断和治疗指南（2016 年版）》",
      "Lim WS, et al. Defining community acquired pneumonia severity on presentation to hospital: an international derivation and validation study. Thorax. 2003;58:377–382.",
      "CURB-65 阈值与住院决策因地区指南而异；本例用于教学讨论，不构成具体诊疗建议。",
    ],
    disclaimer:
      "虚构教学病例，不用于临床决策；具体诊疗请遵循本地指南与上级医师意见。",
    objectives: [
      { id: "imaging", title: "选择正确的初始影像检查" },
      { id: "severity", title: "评估肺炎严重程度与住院指征" },
      { id: "management", title: "制定安全的分层处理方案" },
    ],
    chiefComplaint: "发热、咳嗽伴右侧胸痛和气促 3 天",
    summary:
      "58 岁男性，右肺下叶肺炎伴低氧。练习初始影像、严重程度评估与住院处置。",
    startNodeId: "start",
    maxScore: 15,
    nodes: [
      {
        id: "start",
        type: "info",
        title: "就诊",
        body:
          "**虚构病例** · 58 岁男性，3 天前出现发热、咳嗽、咳黄痰，伴右侧吸气性胸痛和活动后气促。既往高血压，规律服药；无免疫抑制、无近期住院或广谱抗菌药使用。\n\n查体：神志清楚，无发绀；右下肺呼吸音减弱，可闻及湿啰音。",
        data: [
          { label: "体温", value: "38.8 °C" },
          { label: "心率", value: "108 次/分" },
          { label: "血压", value: "96/60 mmHg" },
          { label: "呼吸频率", value: "30 次/分" },
          { label: "SpO₂", value: "90%（未吸氧）" },
          { label: "WBC", value: "15.2 ×10⁹/L" },
          { label: "中性粒细胞", value: "86%" },
          { label: "BUN", value: "19 mg/dL" },
          { label: "肌酐", value: "1.1 mg/dL" },
          { label: "乳酸", value: "1.8 mmol/L" },
        ],
        next: "q_imaging",
      },
      {
        id: "q_imaging",
        type: "decision",
        title: "下一步检查",
        body: "患者新发发热、咳嗽和低氧。下一步最合适的检查是？",
        choices: [
          {
            id: "xray",
            label: "胸部 X 线（正侧位）",
            next: "n_xray",
            score: 5,
            objectiveId: "imaging",
            feedback:
              "正确。疑似社区获得性肺炎时，胸部 X 线是确认肺部浸润、评估范围及并发症（如胸腔积液）的首选初筛检查。",
          },
          {
            id: "us",
            label: "腹部超声",
            next: "n_xray",
            score: -2,
            objectiveId: "imaging",
            feedback:
              "腹部超声不能评估肺部浸润，会延误诊断。随后补做胸片。",
          },
          {
            id: "scope",
            label: "立即支气管镜检查",
            next: "n_xray",
            score: -2,
            objectiveId: "imaging",
            feedback:
              "并非初始检查。无咯血、阻塞性病变或免疫抑制时，支气管镜不是一线检查；先完成胸片。",
          },
          {
            id: "pft",
            label: "肺功能检查",
            next: "n_xray",
            score: -2,
            objectiveId: "imaging",
            feedback:
              "急性呼吸道感染期进行肺功能检查无助于病因判断，且可能加重气促；先做胸片。",
          },
        ],
      },
      {
        id: "n_xray",
        type: "info",
        title: "胸片结果",
        body: "胸部 X 线：右肺下叶实变影，未见明显胸腔积液或气胸。",
        next: "q_severity",
      },
      {
        id: "q_severity",
        type: "decision",
        title: "严重程度与处置",
        body: "胸片确认右肺下叶肺炎。现在最合适的下一步评估是？",
        choices: [
          {
            id: "curb",
            label: "计算 CURB-65 或 PSI，评估住院与重症风险",
            next: "n_severity_done",
            score: 5,
            objectiveId: "severity",
            feedback:
              "正确。CURB-65 2 分（呼吸频率 ≥30 次/分、舒张压 ≤60 mmHg），同时存在低氧，需要评估并安排住院治疗；再结合临床动态评估重症标准。",
          },
          {
            id: "xray_only",
            label: "仅凭胸片决定门诊口服治疗",
            next: "n_severity_done",
            score: -4,
            objectiveId: "severity",
            feedback:
              "胸片不能替代严重程度评估。该患者存在低氧且有两项 CURB-65 指标，不宜简单门诊处理。",
          },
          {
            id: "icu_now",
            label: "立即收入 ICU，无需进一步评估",
            next: "n_severity_done",
            score: -2,
            objectiveId: "severity",
            feedback:
              "患者目前无休克、无需机械通气或持续血管活性药，直接入 ICU 缺乏依据；应先评估并密切监测，出现重症标准时再升级。",
          },
          {
            id: "delay",
            label: "暂不处理，1 周后复查胸片",
            next: "n_severity_done",
            score: -5,
            objectiveId: "severity",
            feedback: "急性低氧性肺炎需要立即处置，延迟会加重风险。",
          },
        ],
      },
      {
        id: "n_severity_done",
        type: "info",
        title: "评估结果",
        body:
          "CURB-65 = 2 分（呼吸频率 ≥30 次/分、舒张压 ≤60 mmHg）；SpO₂ 90%（未吸氧），存在低氧。患者需要住院治疗，并动态评估是否达到重症标准（如需要机械通气，或感染性休克需要血管活性药）。\n\n**教学提示**：CURB-65 的住院阈值因地区指南而异；低氧本身也需要密切监护。",
        next: "q_treatment",
      },
      {
        id: "q_treatment",
        type: "decision",
        title: "初始处理",
        body: "该患者最合适的初始处理是？",
        choices: [
          {
            id: "admit",
            label:
              "住院；氧疗使 SpO₂ 达到本地指南目标（如 92–96%），并按本地指南启动经验性抗菌治疗",
            next: "end",
            score: 5,
            objectiveId: "management",
            feedback:
              "正确。该患者需要住院、氧疗和及时的经验性抗菌治疗；具体药物与剂量需按本地指南、过敏史和当地耐药情况选择。",
          },
          {
            id: "outpatient",
            label: "门诊口服抗菌药，回家观察",
            next: "end",
            score: -4,
            objectiveId: "management",
            feedback:
              "低氧（SpO₂ 90%）且 CURB-65 2 分，门诊处理不安全。",
          },
          {
            id: "no_abx",
            label: "仅对症退热，不使用抗菌药物",
            next: "end",
            score: -5,
            objectiveId: "management",
            feedback:
              "影像学支持社区获得性肺炎，需要按指南进行抗感染评估；仅对症治疗会延误病情。",
          },
          {
            id: "intubate",
            label: "立即气管插管并转入 ICU",
            next: "end",
            score: -2,
            objectiveId: "management",
            feedback:
              "目前无气管插管指征（无需要机械通气、无气道保护丧失）。应住院治疗并密切监测，出现重症标准时再升级。",
          },
        ],
      },
      {
        id: "end",
        type: "ending",
        title: "病例总结",
        body:
          "该虚构患者有发热、咳嗽、右肺下叶实变和低氧，临床符合社区获得性肺炎。关键学习点：\n\n1. 疑似肺炎时，胸部影像用于确认浸润和评估并发症。\n2. 用 CURB-65 / PSI 等工具结合氧合、生命体征和合并症评估严重程度；CURB-65 2 分并存在低氧，需要住院治疗。\n3. 住院后给予氧疗（以本地指南目标为准），按本地指南与耐药情况启动经验性抗菌治疗，并动态评估重症和并发症。\n\n本病例不提供具体药物与剂量；实际诊疗请遵循本地指南和上级医师意见。",
      },
    ],
    source: "starter",
    createdAt: STARTER_CREATED_AT,
  },
];
