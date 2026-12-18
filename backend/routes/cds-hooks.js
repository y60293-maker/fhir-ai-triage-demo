import { Router } from 'express';
import axios from 'axios';

const router = Router();
const FHIR_BASE_URL = process.env.FHIR_BASE_URL || 'https://hapi.fhir.org/baseR4';

// 1. CDS Hooks Discovery 端點（標準規範要求）
router.get('/cds-services', (req, res) => {
  res.json({
    services: [
      {
        hook: 'patient-view',
        id: 'patient-triage-summary',
        title: '病人主訴與 AI 情緒急迫性提示',
        description: '讀取病人於 HAPI FHIR 中的 AI 評估 Observation，產生臨床提示卡片',
        prefetch: {
          patient: 'Patient/{{context.patientId}}',
        },
      },
    ],
  });
});

// 2. 醫師開啟病歷時觸發的 CDS Hook 端點
// 配合前端預設呼叫的 /cds-services/patient-view
router.post('/cds-services/patient-view', async (req, res) => {
  try {
    const patientId =
      req.body?.context?.patientId ||
      req.body?.prefetch?.patient?.id ||
      'example';

    // 向 HAPI FHIR 查詢該病人的最新 Observation（依建立/生效時間倒序取最新幾筆）
    const fhirResponse = await axios.get(`${FHIR_BASE_URL}/Observation`, {
      params: {
        subject: `Patient/${patientId}`,
        _sort: '-date',
        _count: 5,
      },
      timeout: 15000,
    });

    const entries = Array.isArray(fhirResponse.data?.entry)
      ? fhirResponse.data.entry
      : [];

    // 篩選出本系統寫入的 AI Triage Observation（比對 code.text 或 note 關鍵字）
    const triageObservations = entries
      .map((e) => e.resource)
      .filter(
        (obs) =>
          obs?.resourceType === 'Observation' &&
          (obs?.code?.text === 'AI Patient Triage & Emotion Assessment' ||
            obs?.note?.[0]?.text?.includes('[核心情緒]'))
      );

    if (triageObservations.length === 0) {
      return res.status(200).json({
        cards: [
          {
            uuid: `no-data-${Date.now()}`,
            indicator: 'info',
            summary: `病人 (${patientId}) 尚無 AI 主訴評估紀錄`,
            detail:
              '目前在 HAPI FHIR Server 中查無此病人的最新 AI 評估 Observation，可先於病人端送出評估資料。',
            source: {
              label: 'HAPI FHIR + CDS Hooks',
            },
          },
        ],
      });
    }

    const latest = triageObservations[0];
    const noteText = latest?.note?.[0]?.text || '';
    const summaryText = latest?.valueString || '無摘要';

    // 從 extension 取出急迫性分數與是否需人工介入
    const urgencyExt = latest?.extension?.find(
      (ext) =>
        ext.url ===
        'http://example.org/fhir/StructureDefinition/triage-urgency-score'
    );
    const interventionExt = latest?.extension?.find(
      (ext) =>
        ext.url ===
        'http://example.org/fhir/StructureDefinition/triage-needs-human-intervention'
    );

    const urgencyScore = urgencyExt?.valueInteger ?? null;
    const needsIntervention = Boolean(interventionExt?.valueBoolean);

    // 依急迫性分數決定 CDS Card 的 indicator（critical / warning / info）
    let indicator = 'info';
    if (typeof urgencyScore === 'number') {
      if (urgencyScore >= 8 || needsIntervention) {
        indicator = 'critical';
      } else if (urgencyScore >= 5) {
        indicator = 'warning';
      }
    }

    const cards = [
      {
        uuid: `triage-${latest.id || Date.now()}`,
        indicator,
        summary: `急迫性：${urgencyScore ?? '—'}/10｜需人工介入：${
          needsIntervention ? '是' : '否'
        }｜${summaryText}`,
        detail: noteText || `醫師摘要：${summaryText}`,
        source: {
          label: 'Gemini Triage + HAPI FHIR',
        },
        suggestions: needsIntervention
          ? [
              { label: '優先關懷病人情緒與目前生理症狀' },
              { label: '安排進一步臨床檢查或個案管理師介入' },
            ]
          : [{ label: '例行門診追蹤並確認病人主訴變化' }],
      },
    ];

    return res.status(200).json({ cards });
  } catch (err) {
    console.error('CDS Hooks patient-view error:', err);
    return res.status(500).json({
      error: '讀取 FHIR 或產生 CDS Cards 失敗',
      message: err.message,
    });
  }
});

export default router;