import { GoogleGenAI, Type } from '@google/genai';

const ai = new GoogleGenAI({});

const triageResponseSchema = {
    type: Type.OBJECT,
    properties: {
        emotion: {
            type: Type.STRING,
            description: '核心情緒（字串）',
        },
        urgency_score: {
            type: Type.INTEGER,
            description: '急迫性分數（1-10，數字）',
        },
        symptoms: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '生理症狀（字串陣列）',
        },
        needs_human_intervention: {
            type: Type.BOOLEAN,
            description: '是否需人工介入（布林值）',
        },
        summary: {
            type: Type.STRING,
            description: '給醫師的簡短摘要（字串）',
        },
    },
    required: [
        'emotion',
        'urgency_score',
        'symptoms',
        'needs_human_intervention',
        'summary',
    ],
};

export async function analyzePatientFeedback(patientText) {
    const prompt = `你是一位專業的醫療個案管理師。
請分析以下病人的主訴內容，並回傳嚴格的 JSON 格式。

需分析欄位：
1. "emotion": 核心情緒（字串）。
2. "urgency_score": 急迫性分數（1-10，數字）。
3. "symptoms": 生理症狀（字串陣列）。
4. "needs_human_intervention": 是否需人工介入（布林值）。
5. "summary": 給醫師的簡短摘要（字串）。

病人自述： "${patientText}"`;

    const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: prompt,
        config: {
            responseMimeType: 'application/json',
            responseSchema: triageResponseSchema,
            temperature: 0.2,
        },
    });

    return JSON.parse(response.text);
}