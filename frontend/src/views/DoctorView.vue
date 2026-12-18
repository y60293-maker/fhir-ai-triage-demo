<template>
    <div class="doctor-container">
        <header class="page-header">
            <div>
                <h1>醫師 EHR 掛號清單與臨床決策支援</h1>
                <p class="subtitle">點擊掛號病人卡片可直接閱覽症狀並進入病人詳細病歷頁</p>
            </div>
            <div class="header-actions">
                <button type="button" class="btn-secondary" :disabled="loadingQueue" @click="loadQueue">
                    {{ loadingQueue ? '重新整理中...' : '↻ 重新整理掛號清單' }}
                </button>
                <router-link to="/" class="nav-link">← 回到病人端頁面</router-link>
            </div>
        </header>

        <!-- 掛號病人區塊 -->
        <section class="card">
            <div class="section-header">
                <h2>掛號病人清單（{{ filteredPatients.length }}）</h2>
                <input v-model.trim="searchKeyword" type="text" class="search-input"
                    placeholder="搜尋姓名、症狀或 Patient ID..." />
            </div>

            <p v-if="queueError" class="alert alert-error">{{ queueError }}</p>
            <p v-else-if="loadingQueue && patientQueue.length === 0" class="muted">
                正在載入掛號病人清單...
            </p>
            <p v-else-if="filteredPatients.length === 0" class="muted">
                目前尚無掛號病人紀錄。
            </p>

            <div v-else class="patient-grid">
                <article v-for="item in filteredPatients" :key="item.patientId" class="patient-card"
                    :class="{ urgent: (item.latestTriage?.urgencyScore ?? 0) >= 8 }"
                    @click="goToPatientDetail(item.patientId)">
                    <div class="card-top">
                        <div>
                            <h3 class="patient-name">{{ item.name || item.patientId }}</h3>
                            <span class="patient-meta">
                                ID: {{ item.patientId }}
<template v-if="item.nationalId"> · {{ maskNationalId(item.nationalId) }}</template>                            </span>
                        </div>
                        <span class="urgency-pill" :class="urgencyClass(item.latestTriage?.urgencyScore)">
                            急迫 {{ item.latestTriage?.urgencyScore ?? '—' }}/10
                        </span>
                    </div>

                    <div class="status-row">
                        <span class="emotion-chip">情緒：{{ item.latestTriage?.emotion || '—' }}</span>
                        <span v-if="item.latestTriage?.needsHumanIntervention" class="intervention-chip">
                            需人工介入
                        </span>
                    </div>

                    <div class="symptom-preview">
                        <span class="mini-label">症狀：</span>
                        <span>{{ shortText(item.latestTriage?.symptomsText, 24) || '未偵測' }}</span>
                    </div>

                    <p class="summary-preview">
                        {{
                            shortText(
                                item.latestTriage?.summary || item.latestTriage?.patientText,
                                42
                            ) || '尚無最新評估摘要'
                        }}
                    </p>

                    <div class="card-footer">
                        <span class="time-text">{{ formatTime(item.latestTriage?.recordedAt) }}</span>
                        <span class="detail-cta">查看詳細 →</span>
                    </div>
                </article>
            </div>
        </section>
    </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import axios from 'axios';

const router = useRouter();
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';

const patientQueue = ref([]);
const loadingQueue = ref(false);
const queueError = ref('');
const searchKeyword = ref('');

const filteredPatients = computed(() => {
    const kw = searchKeyword.value.toLowerCase();
    if (!kw) return patientQueue.value;
    return patientQueue.value.filter((p) => {
        const nameMatch = (p.name || '').toLowerCase().includes(kw);
        const idMatch = (p.patientId || '').toLowerCase().includes(kw);
        const symMatch = (p.latestTriage?.symptomsText || '').toLowerCase().includes(kw);
        const sumMatch = (p.latestTriage?.summary || '').toLowerCase().includes(kw);
        return nameMatch || idMatch || symMatch || sumMatch;
    });
});
function shortText(text, maxLen = 40) {
    const clean = String(text || '').trim();
    if (!clean) return '';
    return clean.length > maxLen ? `${clean.slice(0, maxLen)}…` : clean;
}
function maskNationalId(id) {
  if (!id) return '';
  const str = String(id).trim();
  if (str.length <= 5) return '*'.repeat(str.length);
  return `${str.slice(0, 2)}****${str.slice(-3)}`;
}

function goToPatientDetail(targetId) {
    const id = (targetId || '').trim();
    if (!id) return;
    router.push(`/doctor/patient/${encodeURIComponent(id)}`);
}

function urgencyClass(score) {
    if (typeof score !== 'number') return '';
    if (score >= 8) return 'u-high';
    if (score >= 5) return 'u-mid';
    return 'u-low';
}

function formatTime(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('zh-TW', { hour12: false });
}

function readLocalRecentPatients() {
    try {
        const raw = localStorage.getItem('triage_recent_patients');
        if (!raw) return [];
        const map = JSON.parse(raw);
        return Object.entries(map).map(([id, info]) => ({
            patientId: id,
            name: info?.name || `病人 (${id})`,
            nationalId: info?.nationalId || '',
            birthDate: info?.birthDate || '',
            latestTriage: {
                recordedAt: info?.updatedAt || '',
                symptomsText: info?.symptomsText || '點擊查看詳細評估',
                emotion: info?.emotion || '—',
                summary: info?.summary || '',
                urgencyScore: info?.urgencyScore ?? null,
                needsHumanIntervention: Boolean(info?.needsHumanIntervention),
            },
        }));
    } catch {
        return [];
    }
}

function parseFhirNote(noteText, label) {
    const regex = new RegExp(`\\[${label}\\]\\s*(.+)`);
    const match = (noteText || '').match(regex);
    return match ? match[1].trim() : '';
}

async function enrichPatientsFromFhir(list) {
    const targets = list.filter(
        (p) =>
            p.patientId &&
            (p.latestTriage?.urgencyScore === null ||
                p.latestTriage?.urgencyScore === undefined ||
                !p.latestTriage?.summary)
    );

    await Promise.all(
        targets.map(async (item) => {
            try {
                const res = await axios.get('https://hapi.fhir.org/baseR4/Observation', {
                    params: {
                        subject: `Patient/${encodeURIComponent(item.patientId)}`,
                        _sort: '-date',
                        _count: 1,
                    },
                });
                const obs = res.data?.entry?.[0]?.resource;
                if (!obs || obs.resourceType !== 'Observation') return;

                const noteText = obs.note?.[0]?.text || '';
                const urgencyExt = obs.extension?.find((ext) =>
                    ext.url?.includes('triage-urgency-score')
                );
                const interventionExt = obs.extension?.find((ext) =>
                    ext.url?.includes('triage-needs-human-intervention')
                );

                item.latestTriage = {
                    ...item.latestTriage,
                    recordedAt:
                        obs.effectiveDateTime || obs.meta?.lastUpdated || item.latestTriage?.recordedAt || '',
                    urgencyScore: urgencyExt?.valueInteger ?? item.latestTriage?.urgencyScore ?? null,
                    emotion: parseFhirNote(noteText, '核心情緒') || item.latestTriage?.emotion || '—',
                    symptomsText:
                        parseFhirNote(noteText, '生理症狀') || item.latestTriage?.symptomsText || '未偵測',
                    summary:
                        obs.valueString ||
                        parseFhirNote(noteText, '醫師摘要') ||
                        parseFhirNote(noteText, '病人自述') ||
                        item.latestTriage?.summary ||
                        '',
                    needsHumanIntervention: Boolean(
                        interventionExt?.valueBoolean ?? item.latestTriage?.needsHumanIntervention
                    ),
                };
            } catch {
                // 單筆查詢失敗不影響其他卡片
            }
        })
    );
}

async function loadQueue() {
    loadingQueue.value = true;
    queueError.value = '';

    const localList = readLocalRecentPatients();
    let apiList = [];

    try {
        const res = await axios.get(`${API_BASE_URL}/api/patients`);
        apiList = res.data?.patients || [];
    } catch (err) {
        console.warn('讀取 /api/patients 失敗，改以本機快取顯示：', err);
        if (localList.length === 0) {
            queueError.value = '無法載入掛號病人清單，請確認後端伺服器是否已啟動。';
        }
    } finally {
        loadingQueue.value = false;
        const mergedMap = new Map();
  for (const item of [...localList, ...apiList]) {
    if (!item?.patientId) continue;
    const prev = mergedMap.get(item.patientId);
    if (!prev) {
      mergedMap.set(item.patientId, item);
    } else {
      mergedMap.set(item.patientId, {
        ...prev,
        ...item,
        name: item.name || prev.name,
        nationalId: item.nationalId || prev.nationalId,
        latestTriage: {
          ...prev.latestTriage,
          ...item.latestTriage,
        },
      });
    }
  }
        const mergedList = Array.from(mergedMap.values());
patientQueue.value = mergedList;
await enrichPatientsFromFhir(patientQueue.value);
patientQueue.value = [...patientQueue.value];

    }

    // 合併後端清單與本機最新病人，避免剛建立的病人漏掉
    for (const item of [...localList, ...apiList]) {
        if (!item?.patientId) continue;
        const prev = mergedMap.get(item.patientId);
        if (!prev) {
            mergedMap.set(item.patientId, item);
        } else {
            mergedMap.set(item.patientId, {
                ...prev,
                ...item,
                name: item.name || prev.name,
                nationalId: item.nationalId || prev.nationalId,
                latestTriage: {
                    ...prev.latestTriage,
                    ...item.latestTriage,
                },
            });
        }
    }

    patientQueue.value = Array.from(mergedMap.values());
}

onMounted(() => {
    loadQueue();
});
</script>

<style scoped>
.doctor-container {
    max-width: 1040px;
    margin: 28px auto;
    padding: 0 16px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif;
    color: #1f2937;
}

.page-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 20px;
}

.page-header h1 {
    margin: 0 0 6px;
    font-size: 1.65rem;
}

.subtitle {
    margin: 0;
    color: #4b5563;
}

.header-actions {
    display: flex;
    align-items: center;
    gap: 12px;
}

.nav-link {
    color: #2563eb;
    text-decoration: none;
    font-weight: 600;
}

.card {
    background: #fff;
    border: 1px solid #e5e7eb;
    border-radius: 12px;
    padding: 20px 24px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

.section-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 16px;
}

.section-header h2 {
    margin: 0;
    font-size: 1.2rem;
}

.search-input {
    min-width: 240px;
    padding: 8px 12px;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    font-size: 0.92rem;
}

.patient-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
    gap: 16px;
}

.patient-card {
    border: 1px solid #e5e7eb;
    border-radius: 10px;
    padding: 16px;
    background: #fafafa;
    cursor: pointer;
    transition: transform 0.12s ease, box-shadow 0.12s ease, border-color 0.12s ease;
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.patient-card:hover {
    transform: translateY(-2px);
    border-color: #2563eb;
    background: #ffffff;
    box-shadow: 0 6px 16px rgba(37, 99, 235, 0.08);
}

.patient-card.urgent {
    border-left: 4px solid #dc2626;
}

.card-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
}

.patient-name {
    margin: 0;
    font-size: 1.08rem;
}

.patient-meta {
    font-size: 0.8rem;
    color: #6b7280;
}

.urgency-pill {
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 0.8rem;
    font-weight: 700;
    white-space: nowrap;
}

.u-high {
    background: #fee2e2;
    color: #991b1b;
}

.u-mid {
    background: #fef3c7;
    color: #92400e;
}

.u-low {
    background: #dcfce7;
    color: #166534;
}

.status-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    font-size: 0.78rem;
}

.emotion-chip,
.intervention-chip {
    padding: 2px 8px;
    border-radius: 6px;
    font-weight: 600;
}

.emotion-chip {
    background: #eff6ff;
    color: #1d4ed8;
}

.intervention-chip {
    background: #fef2f2;
    color: #b91c1c;
}

.symptom-preview {
    font-size: 0.88rem;
    line-height: 1.4;
}

.mini-label {
    font-weight: 700;
    color: #374151;
}

.summary-preview {
    margin: 0;
    font-size: 0.86rem;
    color: #4b5563;
    line-height: 1.5;
}

.card-footer {
    margin-top: auto;
    padding-top: 8px;
    border-top: 1px dashed #e5e7eb;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 0.8rem;
}

.time-text {
    color: #9ca3af;
}

.detail-cta {
    color: #2563eb;
    font-weight: 700;
}

.btn-secondary {
    background: #f3f4f6;
    color: #374151;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    padding: 8px 14px;
    font-weight: 600;
    cursor: pointer;
}

.alert {
    margin-top: 12px;
    padding: 10px 14px;
    border-radius: 8px;
}

.alert-error {
    background: #fef2f2;
    color: #b91c1c;
    border: 1px solid #fecaca;
}

.muted {
    color: #6b7280;
}
</style>