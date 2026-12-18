import { Router } from 'express';
import axios from 'axios';

const router = Router();
const FHIR_BASE_URL = process.env.FHIR_BASE_URL || 'https://hapi.fhir.org/baseR4';

function parseNoteField(noteText, label) {
    const regex = new RegExp(`\\[${label}\\]\\s*(.+)`);
    const match = (noteText || '').match(regex);
    return match ? match[1].trim() : '';
}

router.get('/', async (req, res) => {
    try {
        const obsRes = await axios.get(`${FHIR_BASE_URL}/Observation`, {
            params: {
                _sort: '-date',
                _count: 30,
            },
            timeout: 15000,
        });

        const entries = obsRes.data?.entry || [];
        const triageObs = entries
            .map((e) => e.resource)
            .filter((r) => r?.resourceType === 'Observation' && r?.code?.text?.includes('AI Patient Triage'));

        const patientMap = new Map();

        for (const obs of triageObs) {
            const ref = obs.subject?.reference || '';
            const patientId = ref.startsWith('Patient/') ? ref.replace('Patient/', '') : ref;
            if (!patientId) continue;

            const noteText = obs.note?.[0]?.text || '';
            const urgencyExt = obs.extension?.find((ext) => ext.url?.includes('triage-urgency-score'));
            const interventionExt = obs.extension?.find((ext) => ext.url?.includes('triage-needs-human-intervention'));

            const latestTriage = {
                observationId: obs.id,
                recordedAt: obs.effectiveDateTime || obs.meta?.lastUpdated || '',
                summary: obs.valueString || parseNoteField(noteText, '醫師摘要'),
                emotion: parseNoteField(noteText, '核心情緒') || '未標註',
                symptomsText: parseNoteField(noteText, '生理症狀') || '未偵測',
                patientText: parseNoteField(noteText, '病人自述') || '',
                urgencyScore: urgencyExt?.valueInteger ?? null,
                needsHumanIntervention: Boolean(interventionExt?.valueBoolean),
                parsedName: parseNoteField(noteText, '病人姓名'),
                parsedBirthDate: parseNoteField(noteText, '出生日期'),
            };

            if (!patientMap.has(patientId)) {
                patientMap.set(patientId, {
                    patientId,
                    name: latestTriage.parsedName || `病人 (${patientId})`,
                    birthDate: latestTriage.parsedBirthDate || '',
                    nationalId: '',
                    latestTriage,
                    triageCount: 1,
                });
            } else {
                patientMap.get(patientId).triageCount += 1;
            }
        }

        // 補齊 FHIR Patient 資源的姓名、身分證與生日
        const list = await Promise.all(
            Array.from(patientMap.values()).map(async (item) => {
                try {
                    const pRes = await axios.get(`${FHIR_BASE_URL}/Patient/${item.patientId}`, {
                        timeout: 8000,
                    });
                    const p = pRes.data;
                    const officialName =
                        p?.name?.[0]?.text ||
                        [...(p?.name?.[0]?.family ? [p.name[0].family] : []), ...(p?.name?.[0]?.given || [])].join('');
                    const idObj = p?.identifier?.find((id) => id.system?.includes('moi.gov.tw/id')) || p?.identifier?.[0];

                    return {
                        ...item,
                        name: officialName || item.name,
                        birthDate: p?.birthDate || item.birthDate,
                        nationalId: idObj?.value || '',
                    };
                } catch {
                    return item;
                }
            })
        );

        // 依急迫性分數由高到低排序，同分則依時間排序
        list.sort((a, b) => {
            const scoreA = a.latestTriage?.urgencyScore ?? -1;
            const scoreB = b.latestTriage?.urgencyScore ?? -1;
            if (scoreB !== scoreA) return scoreB - scoreA;
            return new Date(b.latestTriage?.recordedAt || 0) - new Date(a.latestTriage?.recordedAt || 0);
        });

        return res.status(200).json({ patients: list });
    } catch (err) {
        console.error('Fetch registered patients error:', err);
        return res.status(500).json({
            error: '讀取掛號病人清單失敗',
            message: err.message,
        });
    }
});

export default router;