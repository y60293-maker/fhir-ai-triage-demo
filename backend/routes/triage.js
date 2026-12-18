import express from 'express';
import multer from 'multer';
import { GoogleGenAI } from '@google/genai';
import axios from 'axios';
const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });
const ai = new GoogleGenAI({});

router.post('/transcribe', upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: '缺少音訊檔案 (audio)' });
    }

    const base64Audio = req.file.buffer.toString('base64');
    const mimeType = req.file.mimetype || 'audio/webm';

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [
        {
          inlineData: {
            mimeType,
            data: base64Audio,
          },
        },
        '請將這段語音逐字轉錄為繁體中文，只輸出轉錄後的純文字內容，不要加任何說明或標點。',
      ],
    });

    return res.status(200).json({
      text: (response.text || '').trim(),
    });
  } catch (err) {
    console.error('Transcribe error:', err);
    return res.status(500).json({
      error: '語音轉文字失敗',
      message: err.message,
    });
  }
});
router.post('/analyze', async (req, res) => {
  try {
    const { patientInfo, patientText } = req.body;

    if (!patientText || !patientText.trim()) {
      return res.status(400).json({ error: '缺少病人自述內容 (patientText)' });
    }

    const prompt = `你是臨床分流與情緒評估助手。請根據病人資料與自述內容進行評估，並嚴格以 JSON 格式回傳，包含以下欄位：
- emotion：字串，核心情緒（例如：焦慮、擔憂、痛苦、平靜、恐慌）
- urgencyScore：1 到 10 的整數，急迫性分數（10 為最危急）
- needsHumanIntervention：布林值（true 或 false），若急迫性高或有危險徵兆（如持續腹瀉合併血便）請設為 true
- symptoms：字串陣列，列出偵測到的生理症狀（例如：["腹痛", "腹瀉5天", "血便"]），若無則為 []
- summary：字串，給醫師的簡短臨床摘要與處置建議

病人資料：${JSON.stringify(patientInfo || {})}
病人自述：${patientText.trim()}`;

    let response;
    const maxRetries = 2;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        response = await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: [prompt],
          config: {
            responseMimeType: 'application/json',
          },
        });
        break;
      } catch (apiErr) {
        const isUnavailable =
          apiErr?.status === 503 ||
          String(apiErr?.message || '').includes('503') ||
          String(apiErr?.message || '').includes('UNAVAILABLE');
        if (!isUnavailable || attempt === maxRetries) {
          throw apiErr;
        }
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
      }
    }

    const rawText = (response?.text || '').trim();
    const cleanedJson = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(cleanedJson || '{}');

const rawScore =
  parsed.urgencyScore ??
  parsed.urgency_score ??
  parsed.urgency ??
  parsed.triageScore ??
  null;

const numericScore =
  typeof rawScore === 'number'
    ? rawScore
    : Number(String(rawScore ?? '').match(/\d+/)?.[0]);

const finalScore =
  Number.isFinite(numericScore) && numericScore >= 1 && numericScore <= 10
    ? numericScore
    : null;

const analysisData = {
  emotion: parsed.emotion || '—',
  urgencyScore: finalScore,
  urgency_score: finalScore,
  urgency: finalScore,
needsHumanIntervention: Boolean(parsed.needsHumanIntervention),
needs_human_intervention: Boolean(parsed.needsHumanIntervention),
  symptoms: Array.isArray(parsed.symptoms) ? parsed.symptoms : [],
  summary: parsed.summary || '—',
};
const fhirBase = process.env.FHIR_BASE_URL || 'https://hapi.fhir.org/baseR4';
let patientId = null;
let fhirId = null;
let fhirSaved = false;

try {
  const pName = patientInfo?.name || '未命名病人';
  const pBirth = patientInfo?.birthDate || '';
  const pNationalId = patientInfo?.nationalId || '';

  const patientPayload = {
    resourceType: 'Patient',
    name: [{ text: pName }],
    ...(pBirth ? { birthDate: pBirth } : {}),
    ...(pNationalId
      ? {
          identifier: [
            {
              system: 'https://www.moi.gov.tw/id',
              value: pNationalId,
            },
          ],
        }
      : {}),
  };

  const pRes = await axios.post(`${fhirBase}/Patient`, patientPayload, {
    headers: { 'Content-Type': 'application/fhir+json' },
    timeout: 10000,
  });
  patientId = pRes.data?.id || null;

  if (patientId) {
    const symptomsStr =
      analysisData.symptoms.length > 0
        ? analysisData.symptoms.join('、')
        : '未偵測';

    const noteText = [
      `[病人姓名] ${pName}`,
      `[出生日期] ${pBirth}`,
      `[核心情緒] ${analysisData.emotion}`,
      `[生理症狀] ${symptomsStr}`,
      `[病人自述] ${patientText.trim()}`,
      `[醫師摘要] ${analysisData.summary}`,
    ].join('\n');

    const obsPayload = {
      resourceType: 'Observation',
      status: 'final',
      code: { text: 'AI Patient Triage' },
      subject: { reference: `Patient/${patientId}` },
      effectiveDateTime: new Date().toISOString(),
      valueString: analysisData.summary,
      note: [{ text: noteText }],
      extension: [
        ...(typeof analysisData.urgencyScore === 'number'
          ? [
              {
                url: 'http://example.org/fhir/StructureDefinition/triage-urgency-score',
                valueInteger: analysisData.urgencyScore,
              },
            ]
          : []),
        {
          url: 'http://example.org/fhir/StructureDefinition/triage-needs-human-intervention',
          valueBoolean: Boolean(analysisData.needsHumanIntervention),
        },
      ],
    };

    const obsRes = await axios.post(`${fhirBase}/Observation`, obsPayload, {
      headers: { 'Content-Type': 'application/fhir+json' },
      timeout: 10000,
    });
    fhirId = obsRes.data?.id || null;
    fhirSaved = Boolean(fhirId);
  }
} catch (fhirErr) {
  console.warn('寫入 HAPI FHIR 失敗（仍回傳分析結果）：', fhirErr.message);
}
return res.status(200).json({
  success: true,
  analysis: analysisData,
  fhirSaved,
  patientId,
  fhirId,
});  } catch (err) {
    console.error('Analyze error:', err);
    return res.status(500).json({ error: '分流分析失敗', message: err.message });
  }
});export default router;