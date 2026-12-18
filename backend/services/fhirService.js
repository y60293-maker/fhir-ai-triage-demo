import axios from 'axios';

const FHIR_BASE_URL = process.env.FHIR_BASE_URL || 'https://hapi.fhir.org/baseR4';

// 依身分證字號查詢或建立 FHIR Patient 資源
async function findOrCreatePatient(patientInfo) {
    if (!patientInfo?.nationalId) {
        return 'example';
    }

    const identifierSystem = 'http://www.moi.gov.tw/id';
    const identifierValue = String(patientInfo.nationalId).trim().toUpperCase();

    // 1. 先查詢 HAPI FHIR 是否已有相同身分證字號的病人
    const searchRes = await axios.get(`${FHIR_BASE_URL}/Patient`, {
        params: {
            identifier: `${identifierSystem}|${identifierValue}`,
            _count: 1,
        },
        timeout: 15000,
    });

    const existingPatient = searchRes.data?.entry?.[0]?.resource;
    if (existingPatient?.id) {
        return existingPatient.id;
    }

    // 2. 若查無此人，則自動建立一筆 FHIR Patient
    const patientPayload = {
        resourceType: 'Patient',
        identifier: [
            {
                use: 'official',
                system: identifierSystem,
                value: identifierValue,
            },
        ],
        name: [
            {
                use: 'official',
                text: String(patientInfo.name || '').trim(),
            },
        ],
        birthDate: patientInfo.birthDate || undefined,
    };

    const createRes = await axios.post(`${FHIR_BASE_URL}/Patient`, patientPayload, {
        headers: { 'Content-Type': 'application/fhir+json' },
        timeout: 15000,
    });

    return createRes.data.id;
}

export async function saveToFHIR({ patientId, patientInfo, patientText, analysis }) {
    // 若前端有傳 patientInfo（姓名、身分證、生日），自動對應 FHIR Patient ID
    const targetPatientId = patientInfo?.nationalId
        ? await findOrCreatePatient(patientInfo)
        : (patientId && String(patientId).trim()) || 'example';

    const noteText = [
        patientInfo?.name ? `[病人姓名] ${patientInfo.name}` : null,
        patientInfo?.birthDate ? `[出生日期] ${patientInfo.birthDate}` : null,
        `[病人自述] ${patientText}`,
        `[核心情緒] ${analysis.emotion}`,
        `[急迫性分數] ${analysis.urgency_score}/10`,
        `[生理症狀] ${(analysis.symptoms || []).join('、') || '無'}`,
        `[需人工介入] ${analysis.needs_human_intervention ? '是' : '否'}`,
        `[醫師摘要] ${analysis.summary}`,
    ]
        .filter(Boolean)
        .join('\n');

    const observationPayload = {
        resourceType: 'Observation',
        status: 'final',
        category: [
            {
                coding: [
                    {
                        system: 'http://terminology.hl7.org/CodeSystem/observation-category',
                        code: 'survey',
                        display: 'Survey',
                    },
                ],
            },
        ],
        code: {
            text: 'AI Patient Triage & Emotion Assessment',
        },
        subject: {
            reference: `Patient/${targetPatientId}`,
        },
        effectiveDateTime: new Date().toISOString(),
        valueString: analysis.summary,
        note: [{ text: noteText }],
        extension: [
            {
                url: 'http://example.org/fhir/StructureDefinition/triage-urgency-score',
                valueInteger: analysis.urgency_score,
            },
            {
                url: 'http://example.org/fhir/StructureDefinition/triage-needs-human-intervention',
                valueBoolean: Boolean(analysis.needs_human_intervention),
            },
        ],
    };

    const response = await axios.post(
        `${FHIR_BASE_URL}/Observation`,
        observationPayload,
        {
            headers: { 'Content-Type': 'application/fhir+json' },
            timeout: 15000,
        }
    );
    const patientResource = {
        resourceType: 'Patient',
        identifier: [
            {
                system: 'http://www.moi.gov.tw/id',
                value: patientInfo.nationalId,
            },
        ],
        name: [
            {
                text: patientInfo.name,
            },
        ],
        ...(patientInfo.birthDate ? { birthDate: patientInfo.birthDate } : {}),
    };

    const createdPatient = await axios.post(`${FHIR_BASE_URL}/Patient`, patientResource, {
        headers: { 'Content-Type': 'application/fhir+json' },
    });
    const patientId = createdPatient.data.id;

    return {
        patientId: targetPatientId,
        resourceType: response.data.resourceType,
        id: response.data.id,
        fhirUrl: `${FHIR_BASE_URL}/Observation/${response.data.id}`,
    };
}