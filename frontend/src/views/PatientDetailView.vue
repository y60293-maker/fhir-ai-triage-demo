<template>
    <div class="detail-container">
        <div class="top-back-bar">
  <button type="button" class="btn-back" @click="goBackToQueue">
    ← 返回掛號列表
  </button>
</div>

        <!-- 搜尋與同步列 -->
        <section class="card switcher-card">

            <div class="switcher-row">
                <div class="search-box">
                    <label for="patientSearch">搜尋／切換病人（Patient ID / 身分證字號 / 姓名）</label>
                    <div class="search-input-group">
                        <input id="patientSearch" v-model.trim="searchQuery" type="text"
                            placeholder="輸入例如 1152959、A123456789 或姓名..." @keyup.enter="handleSearchOrSwitch" />
                        <button type="button" class="btn-primary" :disabled="loading" @click="handleSearchOrSwitch">
                            搜尋並同步
                        </button>
                    </div>
                </div>

                <div class="quick-actions">
                    <button type="button" class="btn-accent" :disabled="loading || !latestCreatedId"
                        @click="switchToPatient(latestCreatedId)">
                        ⚡ 載入最新病人 ({{ latestCreatedId || '無' }})
                    </button>
                    <button type="button" class="btn-secondary" :disabled="loading" @click="syncCurrentPatient">
                        {{ loading ? '同步中...' : '↻ 同步目前病歷' }}
                    </button>
                </div>
            </div>

            <!-- 最近建立／快取的病人快速標籤 -->
            <div v-if="recentPatients.length > 0" class="recent-chips">
                <span class="chip-title">近期病人：</span>
                <button v-for="item in recentPatients" :key="item.id" type="button" class="patient-chip"
                    :class="{ active: item.id === patientId }" @click="switchToPatient(item.id)">
                    {{ item.name || item.id }} ({{ item.id }})
                </button>
            </div>

            <p v-if="statusNotice" class="status-note">{{ statusNotice }}</p>
        </section>

        <header class="page-header">
            <div>
                <h1>{{ patient?.name || `病人詳細病歷（${patientId}）` }}</h1>
                <p class="subtitle">FHIR Patient ID：{{ patientId }}</p>
            </div>
        </header>

        <p v-if="errorMessage" class="alert alert-error">{{ errorMessage }}</p>
        <!-- 病人基本資料卡 -->
        <section class="card info-card">
            <h2>病人基本資料</h2>
            <div class="info-grid">
                <div>
                    <span class="label">姓名</span>
                    <p class="val">{{ patient?.name || '—' }}</p>
                </div>
                <div>
                    <span class="label">身分證字號</span>
                    <p class="val">{{ maskNationalId(patient?.nationalId) }}</p>
                </div>
                <div>
                    <span class="label">出生年月日</span>
                    <p class="val">{{ patient?.birthDate || '—' }}</p>
                </div>
                <div>
                    <span class="label">FHIR Patient ID</span>
                    <p class="val">{{ patientId }}</p>
                </div>
            </div>
        </section>

        <!-- CDS Hooks 臨床提示卡片 -->
        <!-- 開立檢查單 -->
        <section class="card order-card">
            <h2>開立檢查單</h2>

            <div class="quick-orders">
                <button v-for="preset in quickOrderPresets" :key="preset" type="button" class="chip-btn"
                    @click="orderItem = preset">
                    + {{ preset }}
                </button>
            </div>

            <div class="order-form">
                <input v-model.trim="orderItem" type="text" placeholder="輸入檢查項目（例如：胸部 X 光、CBC 血液常規、心電圖 ECG）"
                    @keyup.enter="createOrder" />
                <input v-model.trim="orderNote" type="text" placeholder="臨床適應症／備註（選填）" @keyup.enter="createOrder" />
                <button type="button" class="btn-primary" :disabled="submittingOrder || !orderItem"
                    @click="createOrder">
                    {{ submittingOrder ? '開立中...' : '送出檢查單' }}
                </button>
            </div>

            <p v-if="orderMessage" class="order-feedback">{{ orderMessage }}</p>

            <div v-if="orders.length > 0" class="order-list">
                <h3>已開立檢查單（{{ orders.length }}）</h3>
                <ul>
                    <li v-for="ord in orders" :key="ord.id" class="order-item">
                        <div>
                            <strong>{{ ord.title }}</strong>
                            <span class="order-status">・{{ ord.status }}</span>
                            <p v-if="ord.note" class="order-note">備註：{{ ord.note }}</p>
                        </div>
                        <span class="order-time">{{ formatTime(ord.authoredOn) }}</span>
                    </li>
                </ul>
            </div>
        </section>
        <section class="card">
            <h2>CDS Hooks 臨床提示卡片</h2>
            <div v-if="cdsCards.length === 0" class="cds-empty">
                <strong>病人 ({{ patientId }}) 尚無 AI 主訴評估紀錄</strong>
                <p>
                    目前在 HAPI FHIR Server 中查無此病人的最新 AI 評估 Observation，可先於病人端送出評估資料，或點上方「載入最新病人」同步。
                </p>
            </div>
            <div v-else class="cds-list">
                <div v-for="(c, i) in cdsCards" :key="i" class="cds-item">
                    <strong>{{ c.summary }}</strong>
                    <p v-if="c.detail">{{ c.detail }}</p>
                </div>
            </div>
        </section>

        <!-- 歷次主訴與 AI 評估紀錄 -->
        <section class="card">
            <h2>歷次主訴與 AI 評估紀錄（{{ observations.length }}）</h2>
            <p v-if="observations.length === 0 && !loading" class="muted">
                尚無此病人的主訴評估紀錄。
            </p>

            <div v-for="obs in observations" :key="obs.id" class="obs-item">
                <div class="obs-head">
                    <span class="obs-time">{{ formatTime(obs.recordedAt) }}</span>
                    <span class="urgency-tag">急迫性分數：{{ obs.urgencyScore ?? '—' }} / 10</span>
                    <span class="emotion-tag">情緒：{{ obs.emotion || '—' }}</span>
                    <span v-if="obs.needsHumanIntervention" class="warn-tag">需人工介入</span>
                </div>

                <div class="obs-body">
                    <p><strong>病人自述：</strong>{{ obs.patientText || '—' }}</p>
                    <p><strong>生理症狀：</strong>{{ obs.symptomsText || '未偵測' }}</p>
                    <p><strong>醫師摘要：</strong>{{ obs.summary || '—' }}</p>
                </div>
            </div>
        </section>
    </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import axios from 'axios';

const route = useRoute();
const router = useRouter();
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';
const FHIR_BASE_URL = 'https://hapi.fhir.org/baseR4';
const quickOrderPresets = [
    '胸部 X 光 (CXR)',
    '全血球計數 (CBC)',
    '12 導程心電圖 (ECG)',
    '流感／新冠快篩',
];

const orderItem = ref('');
const orderNote = ref('');
const submittingOrder = ref(false);
const orderMessage = ref('');
const orders = ref([]);
const patientId = ref(String(route.params.patientId || 'example'));
const searchQuery = ref('');
const patient = ref(null);
const observations = ref([]);
const cdsCards = ref([]);
const loading = ref(false);
const errorMessage = ref('');
const statusNotice = ref('');
const recentPatients = ref([]);

const latestCreatedId = computed(() => {
    if (recentPatients.value.length === 0) return '';
    return recentPatients.value[0].id;
});
function ordersStorageKey(id) {
    return `triage_orders_${id}`;
}
function goBackToQueue() {
  router.push('/doctor');
}
function maskNationalId(id) {
    if (!id) return '-';
    const str = String(id).trim();
    if (str.length <= 5) return '*'.repeat(str.length);
    return `${str.slice(0, 2)}****${str.slice(-3)}`;
}
function loadLocalOrders(id) {
    try {
        const raw = localStorage.getItem(ordersStorageKey(id));
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
}

function saveLocalOrders(id, list) {
    try {
        localStorage.setItem(ordersStorageKey(id), JSON.stringify(list));
    } catch {
        // 忽略儲存錯誤
    }
} function loadRecentPatientsList() {
    try {
        const raw = localStorage.getItem('triage_recent_patients');
        if (!raw) {
            recentPatients.value = [];
            return;
        }
        const map = JSON.parse(raw);
        const arr = Object.entries(map).map(([id, info]) => ({
            id,
            name: info?.name || '',
            nationalId: info?.nationalId || '',
            birthDate: info?.birthDate || '',
            updatedAt: info?.updatedAt || '',
        }));
        arr.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
        recentPatients.value = arr;
    } catch {
        recentPatients.value = [];
    }
}

function getLocalPatientCache(id) {
    return recentPatients.value.find((p) => p.id === id) || null;
}

function parseNoteField(noteText, label) {
    const regex = new RegExp(`\\[${label}\\]\\s*(.+)`);
    const match = (noteText || '').match(regex);
    return match ? match[1].trim() : '';
}

function formatTime(isoStr) {
    if (!isoStr) return '時間未知';
    const d = new Date(isoStr);
    return Number.isNaN(d.getTime()) ? isoStr : d.toLocaleString('zh-TW', { hour12: false });
}

async function fetchOrders(id) {
    const localList = loadLocalOrders(id);
    orders.value = localList;

    try {
        const res = await axios.get(`${FHIR_BASE_URL}/ServiceRequest`, {
            params: {
                subject: `Patient/${encodeURIComponent(id)}`,
                _sort: '-_lastUpdated',
                _count: 20,
            },
        });
        const fhirOrders = (res.data?.entry || [])
            .map((e) => e.resource)
            .filter((r) => r?.resourceType === 'ServiceRequest')
            .map((sr) => ({
                id: sr.id,
                title: sr.code?.text || '未命名檢查',
                note: sr.note?.[0]?.text || '',
                status: sr.status || 'active',
                authoredOn: sr.authoredOn || sr.meta?.lastUpdated || new Date().toISOString(),
            }));

        const map = new Map();
        for (const o of [...fhirOrders, ...localList]) {
            if (o?.id) map.set(o.id, o);
        }
        orders.value = Array.from(map.values());
    } catch {
        // 若 FHIR 查詢失敗仍保留本機清單
    }
}
async function createOrder() {
    const title = orderItem.value.trim();
    const id = patientId.value;
    if (!title || !id) return;

    submittingOrder.value = true;
    orderMessage.value = '';

    const serviceRequest = {
        resourceType: 'ServiceRequest',
        status: 'active',
        intent: 'order',
        subject: {
            reference: `Patient/${id}`,
        },
        authoredOn: new Date().toISOString(),
        code: {
            text: title,
        },
        ...(orderNote.value
            ? {
                note: [{ text: orderNote.value }],
            }
            : {}),
    };

    try {
        const res = await axios.post(`${FHIR_BASE_URL}/ServiceRequest`, serviceRequest, {
            headers: { 'Content-Type': 'application/fhir+json' },
        });

        const created = {
            id: res.data?.id || `ord-${Date.now()}`,
            title,
            note: orderNote.value,
            status: res.data?.status || 'active',
            authoredOn: res.data?.authoredOn || new Date().toISOString(),
        };

        const nextList = [created, ...orders.value];
        orders.value = nextList;
        saveLocalOrders(id, nextList);

        orderItem.value = '';
        orderNote.value = '';
        orderMessage.value = `已為病人 (${id}) 開立檢查單：${title}`;
    } catch (err) {
        console.error('開立檢查單失敗：', err);
        orderMessage.value = '開立檢查單時發生錯誤，請稍後再試。';
    } finally {
        submittingOrder.value = false;
    }
}
async function switchToPatient(targetId) {
    const cleanId = (targetId || '').trim();
    if (!cleanId) return;
    statusNotice.value = `正在同步病人 ${cleanId} 的病歷資料...`;
    if (String(route.params.patientId) !== cleanId) {
        await router.replace(`/doctor/patient/${encodeURIComponent(cleanId)}`);
    }
    patientId.value = cleanId;
    await syncCurrentPatient();
}

async function handleSearchOrSwitch() {
    const q = searchQuery.value.trim();
    if (!q) {
        await syncCurrentPatient();
        return;
    }

    loading.value = true;
    errorMessage.value = '';
    statusNotice.value = `正在搜尋「${q}」...`;

    try {
        // 1. 先比對本機快取（Patient ID / 身分證 / 姓名）
        const qUpper = q.toUpperCase();
        const localHit = recentPatients.value.find(
            (p) =>
                p.id === q ||
                (p.nationalId || '').toUpperCase() === qUpper ||
                (p.name || '').includes(q)
        );
        if (localHit) {
            await switchToPatient(localHit.id);
            statusNotice.value = `已同步找到病人：${localHit.name || localHit.id}（ID: ${localHit.id}）`;
            return;
        }

        // 2. 嘗試用身分證字號向 HAPI FHIR 查詢 Patient
        if (/^[A-Z][1289]\d{8}$/.test(qUpper)) {
            const idSearch = await axios.get(`${FHIR_BASE_URL}/Patient`, {
                params: {
                    identifier: `http://www.moi.gov.tw/id|${qUpper}`,
                    _count: 1,
                },
            });
            const foundId = idSearch.data?.entry?.[0]?.resource?.id;
            if (foundId) {
                await switchToPatient(foundId);
                statusNotice.value = `已透過身分證字號同步病人 ID：${foundId}`;
                return;
            }
        }

        // 3. 嘗試用姓名向 HAPI FHIR 查詢 Patient
        const nameSearch = await axios.get(`${FHIR_BASE_URL}/Patient`, {
            params: {
                name: q,
                _count: 1,
            },
        });
        const nameFoundId = nameSearch.data?.entry?.[0]?.resource?.id;
        if (nameFoundId) {
            await switchToPatient(nameFoundId);
            statusNotice.value = `已透過姓名「${q}」同步病人 ID：${nameFoundId}`;
            return;
        }

        // 4. 若都不是，直接當作 FHIR Patient ID 載入
        await switchToPatient(q);
        statusNotice.value = `已切換至 Patient ID：${q}`;
    } catch (err) {
        console.error('搜尋病人失敗：', err);
        errorMessage.value = '搜尋病人時發生錯誤，請稍後再試。';
    } finally {
        loading.value = false;
    }
}

async function syncCurrentPatient() {
    loadRecentPatientsList();
    loading.value = true;
    errorMessage.value = '';
    const id = patientId.value;
    const cached = getLocalPatientCache(id);

    patient.value = {
        name: cached?.name || id,
        nationalId: cached?.nationalId || '',
        birthDate: cached?.birthDate || '',
    };

    try {
        // 1. 讀取 FHIR Patient 資源
        try {
            const pRes = await axios.get(`${FHIR_BASE_URL}/Patient/${encodeURIComponent(id)}`);
            const p = pRes.data;
            const officialName =
                p?.name?.[0]?.text ||
                [...(p?.name?.[0]?.family ? [p.name[0].family] : []), ...(p?.name?.[0]?.given || [])].join('');
            const idObj =
                p?.identifier?.find((x) => x.system?.includes('moi.gov.tw/id')) || p?.identifier?.[0];

            patient.value = {
                name: officialName || patient.value.name || id,
                nationalId: idObj?.value || patient.value.nationalId || '',
                birthDate: p?.birthDate || patient.value.birthDate || '',
            };
        } catch {
            // 保留快取或預設值
        }

        // 2. 讀取該病人的 Observation 紀錄
        const obsRes = await axios.get(`${FHIR_BASE_URL}/Observation`, {
            params: {
                subject: `Patient/${id}`,
                _sort: '-date',
                _count: 20,
            },
        });

        const list = (obsRes.data?.entry || [])
            .map((e) => e.resource)
            .filter((r) => r?.resourceType === 'Observation');

        observations.value = list.map((obs) => {
            const noteText = obs.note?.[0]?.text || '';
            const urgencyExt = obs.extension?.find((ext) => ext.url?.includes('triage-urgency-score'));
            const interventionExt = obs.extension?.find((ext) =>
                ext.url?.includes('triage-needs-human-intervention')
            );

            const parsedName = parseNoteField(noteText, '病人姓名');
            const parsedBirth = parseNoteField(noteText, '出生日期');
            if (parsedName && (!patient.value.name || patient.value.name === id)) {
                patient.value.name = parsedName;
            }
            if (parsedBirth && !patient.value.birthDate) {
                patient.value.birthDate = parsedBirth;
            }

            return {
                id: obs.id,
                recordedAt: obs.effectiveDateTime || obs.meta?.lastUpdated || '',
                summary: obs.valueString || parseNoteField(noteText, '醫師摘要'),
                patientText: parseNoteField(noteText, '病人自述'),
                symptomsText: parseNoteField(noteText, '生理症狀'),
                emotion: parseNoteField(noteText, '核心情緒'),
                urgencyScore: urgencyExt?.valueInteger ?? null,
                needsHumanIntervention: Boolean(interventionExt?.valueBoolean),
            };
        });

        // 3. 讀取 CDS Hooks 卡片
        try {
            const cdsRes = await axios.post(`${API_BASE_URL}/cds-services/patient-view`, {
                hookInstance: String(Date.now()),
                hook: 'patient-view',
                context: { patientId: id },
            });
            cdsCards.value = cdsRes.data?.cards || [];
        } catch {
            cdsCards.value = [];
        }

        statusNotice.value = `已同步 ${patient.value.name || id}（ID: ${id}）的資料。`;
    } catch (err) {
        console.error('同步病人詳細資料失敗：', err);
        errorMessage.value = '同步病人病歷時發生錯誤。';
    } finally {
        loading.value = false;
    }
}

watch(
    () => route.params.patientId,
    (newId) => {
        if (newId && String(newId) !== patientId.value) {
            patientId.value = String(newId);
            syncCurrentPatient();
        }
    }
);

onMounted(() => {
    loadRecentPatientsList();
    // 若目前停在 example 且有剛建立的病人，自動提示或一鍵載入
    syncCurrentPatient();
});
</script>

<style scoped>
.detail-container {
    max-width: 920px;
    margin: 24px auto;
    padding: 0 16px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif;
    color: #1f2937;
}

.switcher-card {
    background: #f8fafc;
    border-color: #cbd5e1;
}

.switcher-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    flex-wrap: wrap;
    gap: 14px;
}

.search-box {
    flex: 1;
    min-width: 260px;
}

.search-box label {
    display: block;
    font-size: 0.88rem;
    font-weight: 700;
    margin-bottom: 6px;
    color: #1e293b;
}

.search-input-group {
    display: flex;
    gap: 8px;
}

.search-input-group input {
    flex: 1;
    padding: 9px 12px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    font-size: 0.95rem;
    background: #fff;
}

.quick-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.recent-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 12px;
}

.chip-title {
    font-size: 0.84rem;
    color: #64748b;
    font-weight: 600;
}

.patient-chip {
    background: #fff;
    border: 1px solid #cbd5e1;
    color: #334155;
    border-radius: 999px;
    padding: 4px 12px;
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
}

.patient-chip.active {
    background: #2563eb;
    border-color: #2563eb;
    color: #fff;
}

.status-note {
    margin: 10px 0 0;
    font-size: 0.85rem;
    color: #0f766e;
    font-weight: 600;
}

.page-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 18px;
}

.page-header h1 {
    margin: 0 0 4px;
    font-size: 1.65rem;
}

.subtitle {
    margin: 0;
    color: #6b7280;
    font-size: 0.9rem;
}

.card {
    background: #fff;
    border: 1px solid #e5e7eb;
    border-radius: 12px;
    padding: 20px 24px;
    margin-bottom: 18px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

.card h2 {
    margin: 0 0 14px;
    font-size: 1.15rem;
}

.info-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 14px;
}

.label {
    font-size: 0.82rem;
    color: #6b7280;
    font-weight: 600;
}

.val {
    margin: 4px 0 0;
    font-size: 1.02rem;
    font-weight: 700;
}

.cds-empty {
    background: #eff6ff;
    border: 1px solid #bfdbfe;
    border-radius: 8px;
    padding: 12px 14px;
    color: #1e3a8a;
}

.cds-empty p {
    margin: 6px 0 0;
    font-size: 0.9rem;
}

.cds-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.cds-item {
    background: #eff6ff;
    border: 1px solid #bfdbfe;
    border-radius: 8px;
    padding: 12px 14px;
}

.cds-item p {
    margin: 6px 0 0;
    font-size: 0.92rem;
}

.obs-item {
    border: 1px solid #e5e7eb;
    border-radius: 10px;
    padding: 14px 16px;
    margin-bottom: 12px;
    background: #fafafa;
}

.obs-head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 10px;
    font-size: 0.84rem;
}

.obs-time {
    color: #6b7280;
}

.urgency-tag {
    background: #fef3c7;
    color: #92400e;
    padding: 2px 8px;
    border-radius: 999px;
    font-weight: 700;
}

.emotion-tag {
    background: #e0f2fe;
    color: #075985;
    padding: 2px 8px;
    border-radius: 6px;
    font-weight: 600;
}

.warn-tag {
    background: #fee2e2;
    color: #991b1b;
    padding: 2px 8px;
    border-radius: 6px;
    font-weight: 700;
}

.obs-body p {
    margin: 6px 0;
    font-size: 0.94rem;
    line-height: 1.55;
}

.btn-primary {
    background: #2563eb;
    color: #fff;
    border: none;
    border-radius: 8px;
    padding: 9px 16px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
}

.btn-accent {
    background: #0f766e;
    color: #fff;
    border: none;
    border-radius: 8px;
    padding: 9px 14px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
}

.btn-secondary {
    background: #f3f4f6;
    color: #374151;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    padding: 9px 14px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
}

.alert-error {
    padding: 10px 14px;
    border-radius: 8px;
    background: #fef2f2;
    color: #b91c1c;
    border: 1px solid #fecaca;
}

.muted {
    color: #6b7280;
}

.order-card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 14px;
    padding: 20px 24px;
    box-shadow: 0 4px 14px rgba(15, 23, 42, 0.05);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif;
}

.order-card h2 {
    margin: 0 0 14px;
    font-size: 1.2rem;
    font-weight: 700;
    color: #0f172a;
    display: flex;
    align-items: center;
    gap: 8px;
}

.order-card h2::before {
    content: "";
    width: 4px;
    height: 18px;
    border-radius: 999px;
    background: #2563eb;
    display: inline-block;
}

/* 快捷檢查項目按鈕 */
.quick-orders {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 14px;
}

.chip-btn {
    background: #f1f5f9;
    color: #1e293b;
    border: 1px solid #cbd5e1;
    border-radius: 999px;
    padding: 6px 13px;
    font-size: 0.875rem;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.18s ease;
}

.chip-btn:hover {
    background: #eff6ff;
    border-color: #3b82f6;
    color: #1d4ed8;
    transform: translateY(-1px);
}

/* 表單列 */
.order-form {
    display: grid;
    grid-template-columns: 1.3fr 1.2fr auto;
    gap: 10px;
    align-items: center;
}

.order-form input {
    width: 100%;
    box-sizing: border-box;
    padding: 10px 12px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    font-size: 0.92rem;
    color: #0f172a;
    background: #f8fafc;
    transition: border-color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
}

.order-form input:focus {
    outline: none;
    background: #ffffff;
    border-color: #2563eb;
    box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.14);
}

.btn-primary {
    padding: 10px 18px;
    border: none;
    border-radius: 8px;
    background: linear-gradient(135deg, #2563eb, #1d4ed8);
    color: #ffffff;
    font-size: 0.92rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    box-shadow: 0 2px 8px rgba(37, 99, 235, 0.25);
    transition: transform 0.15s ease, opacity 0.18s ease, box-shadow 0.18s ease;
}

.btn-primary:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: 0 4px 12px rgba(37, 99, 235, 0.32);
}

.btn-primary:disabled {
    opacity: 0.5;
    cursor: not-allowed;
    box-shadow: none;
}

/* 操作提示訊息 */
.order-feedback {
    margin: 12px 0 0;
    padding: 9px 12px;
    border-radius: 8px;
    background: #ecfdf5;
    border: 1px solid #a7f3d0;
    color: #065f46;
    font-size: 0.88rem;
    font-weight: 500;
}

/* 已開立檢查單清單 */
.order-list {
    margin-top: 20px;
    padding-top: 16px;
    border-top: 1px solid #e2e8f0;
}

.order-list h3 {
    margin: 0 0 12px;
    font-size: 1rem;
    font-weight: 600;
    color: #334155;
}

.order-list ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.order-item {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 10px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-left: 4px solid #2563eb;
}

.order-item strong {
    color: #0f172a;
    font-size: 0.95rem;
}

.order-status {
    display: inline-block;
    margin-left: 6px;
    padding: 2px 8px;
    border-radius: 999px;
    background: #dbeafe;
    color: #1d4ed8;
    font-size: 0.76rem;
    font-weight: 600;
}

.order-note {
    margin: 5px 0 0;
    font-size: 0.85rem;
    color: #475569;
}

.order-time {
    font-size: 0.82rem;
    color: #64748b;
    white-space: nowrap;
}

/* 窄螢幕自動折行 */
@media (max-width: 720px) {
    .order-form {
        grid-template-columns: 1fr;
    }

    .btn-primary {
        width: 100%;
    }

    .order-item {
        flex-direction: column;
    }
}
.top-back-bar {
  display: flex;
  justify-content: flex-start;
  margin-bottom: 12px;
}

.btn-back {
  padding: 6px 14px;
  border-radius: 80px;
  border: 1px solid #cbd5e1;
  background: #ceb741ad;
  color: #104821;
  font-size: 15px;
  cursor: pointer;
}

.btn-back:hover {
  background: #81daae;
}
</style>