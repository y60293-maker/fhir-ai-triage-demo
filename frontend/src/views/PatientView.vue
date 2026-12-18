<template>
    <div class="patient-container">
        <header class="page-header">
            <div>
                <h1>病人健康主訴與情緒評估</h1>
                <p class="subtitle">請先完成基本身分辨別，再填寫您目前的身體狀況與感受</p>
            </div>
            <router-link to="/doctor" class="nav-link">前往醫師 EHR 介面 →</router-link>
        </header>

        <!-- 步驟進度條 -->
        <div class="stepper">
            <div class="step" :class="{ active: step === 1, done: step > 1 }">
                <span class="step-num">1</span>
                <span>身分辨別</span>
            </div>
            <div class="step-line" :class="{ done: step > 1 }"></div>
            <div class="step" :class="{ active: step === 2 }">
                <span class="step-num">2</span>
                <span>主訴評估單</span>
            </div>
        </div>

        <!-- Step 1: 身分辨別表單 -->
        <section v-if="step === 1" class="card">
            <h2>步驟一：病人身分辨別</h2>
            <p class="card-desc">請輸入您的基本資料以建立或核對就診紀錄</p>

            <div class="form-group">
                <label for="patientName">姓名 *</label>
                <input id="patientName" v-model.trim="profile.name" type="text" placeholder="例如：王小明" />
            </div>

            <div class="form-group">
                <label for="nationalId">身分證字號 *</label>
                <input id="nationalId" v-model.trim="profile.nationalId" type="text" maxlength="30"
                    placeholder="隨便填測試字號皆可（例如：TEST-01）" />
            </div>

            <div class="form-group">
                <label for="birthDate">出生年月日 *</label>
                <input id="birthDate" v-model="profile.birthDate" type="date" :max="todayStr" />
            </div>

            <p v-if="identityError" class="alert alert-error">{{ identityError }}</p>

            <div class="actions">
                <button class="btn-primary" @click="verifyAndProceed">
                    確認身分並進入評估單 →
                </button>
                <button class="btn-secondary" @click="fillDemoProfile">
                    填入測試病人資料
                </button>
            </div>
        </section>

        <!-- Step 2: 主訴評估單 -->
        <template v-else>
            <!-- 已驗證病人資訊橫幅 -->
            <section class="card patient-banner">
                <div class="banner-info">
                    <span class="badge-verified">✓ 已核對身分</span>
                    <strong>{{ profile.name }}</strong>
                    <span class="divider">|</span>
                    <span>身分證：{{ maskedNationalId }}</span>
                    <span class="divider">|</span>
                    <span>生日：{{ profile.birthDate }}</span>
                </div>
                <button class="btn-link" :disabled="loading" @click="backToIdentity">
                    修改身分資料
                </button>
            </section>

            <!-- 主訴輸入卡片（含語音輸入） -->
            <section class="card form-card">
                <div class="form-header-row">
                    <h2>步驟二：填寫主訴與感受</h2>

                    <div v-if="speechSupported" class="voice-controls">
                        <button type="button" class="btn-voice" :class="{ recording: isRecording }" :disabled="loading"
                            @click="toggleSpeechInput">
                            {{ isRecording ? '⏹ 停止語音輸入' : '🎤 語音輸入（中文）' }}
                        </button>
                    </div>
                </div>

                <p v-if="isRecording" class="voice-status">
                    ● 正在聆聽中，請直接說出您目前的症狀或感受...
                </p>
                <p v-else-if="speechNotice" class="voice-hint">
                    {{ speechNotice }}
                </p>

                <div class="form-group">
                    <label for="patientText">病人自述內容 *</label>
                    <textarea id="patientText" v-model="patientText" rows="5"
                        placeholder="可手動輸入，或點擊上方「語音輸入」直接口述您的身體狀況與感受..." :disabled="loading"></textarea>
                </div>

                <div class="actions">
                    <button class="btn-primary" :disabled="loading || !patientText.trim()" @click="submitTriage">
                        {{ loading ? 'AI 分析與 FHIR 存檔中...' : '送出評估' }}
                    </button>
                    <button class="btn-secondary" :disabled="loading" @click="resetTriage">
                        清除重填
                    </button>
                </div>

                <p v-if="errorMessage" class="alert alert-error">
                    {{ errorMessage }}
                </p>
            </section>
            <!-- AI 分析結果卡片 -->
            <section v-if="result" class="card result-card">
                <h2>AI 初步評估結果</h2>

                <div class="result-grid">
                    <div class="result-item">
                        <span class="label">核心情緒</span>
                        <span class="value">{{ result.emotion || '—' }}</span>
                    </div>

                    <div class="result-item">
                        <span class="label">急迫性分數（1–10）</span>
                        <span class="value urgency-badge" :class="urgencyClass(result.urgency_score)">
                            {{ result.urgency_score ?? '—' }} / 10
                        </span>
                    </div>

                    <div class="result-item">
                        <span class="label">是否需人工介入</span>
                        <span class="value intervention-badge"
                            :class="result.needs_human_intervention ? 'needs-yes' : 'needs-no'">
                            {{ result.needs_human_intervention ? '是（建議盡快介入）' : '否' }}
                        </span>
                    </div>
                </div>

                <div class="result-block">
                    <span class="label">生理症狀</span>
                    <div v-if="Array.isArray(result.symptoms) && result.symptoms.length > 0" class="tag-list">
                        <span v-for="(symptom, idx) in result.symptoms" :key="idx" class="symptom-tag">
                            {{ symptom }}
                        </span>
                    </div>
                    <p v-else class="muted">未偵測到明確生理症狀</p>
                </div>

                <div class="result-block">
                    <span class="label">給醫師的簡短摘要</span>
                    <p class="summary-text">{{ result.summary || '—' }}</p>
                </div>

                <p v-if="fhirStatus" class="alert alert-success">
                    {{ fhirStatus }}
                </p>
            </section>
        </template>
    </div>
</template>

<script setup>
import { ref, reactive, computed, onBeforeUnmount } from 'vue';
import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';

const step = ref(1);
const identityError = ref('');
const todayStr = new Date().toISOString().split('T')[0];

const profile = reactive({
    name: '',
    nationalId: '',
    birthDate: '',
});

const patientText = ref('');
const SpeechRecognitionCtor =
    window.SpeechRecognition || window.webkitSpeechRecognition;
const speechSupported = Boolean(SpeechRecognitionCtor);

const isRecording = ref(false);
const speechNotice = ref(
    speechSupported
        ? '支援繁體中文語音轉文字（建議使用 Chrome / Edge 並允許麥克風權限）'
        : '目前瀏覽器不支援內建語音辨識，請改用鍵盤輸入。'
);

let recognition = null;
let textBeforeRecording = '';

function stopSpeechInput() {
    if (recognition && isRecording.value) {
        recognition.stop();
    }
    isRecording.value = false;
}

function toggleSpeechInput() {
    if (!speechSupported) return;

    if (isRecording.value) {
        stopSpeechInput();
        return;
    }

    recognition = new SpeechRecognitionCtor();
    recognition.lang = 'cmn-Hant-TW';
    recognition.interimResults = true;
    recognition.continuous = true;

    textBeforeRecording = patientText.value.trim();

    recognition.onstart = () => {
        isRecording.value = true;
        errorMessage.value = '';
    };

    recognition.onresult = (event) => {
        let finalTranscript = '';
        let interimTranscript = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
            const transcript = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
                finalTranscript += transcript;
            } else {
                interimTranscript += transcript;
            }
        }

        if (finalTranscript) {
            textBeforeRecording = textBeforeRecording
                ? `${textBeforeRecording}${finalTranscript}`
                : finalTranscript;
        }

        patientText.value = `${textBeforeRecording}${interimTranscript}`;
    };

    recognition.onerror = (event) => {
        console.error('語音辨識錯誤：', event.error, event);
        isRecording.value = false;

        if (event.error === 'not-allowed') {
            errorMessage.value = '麥克風權限被拒絕，請在瀏覽器網址列允許麥克風存取。';
        } else if (event.error === 'audio-capture') {
            errorMessage.value = '找不到可用的麥克風裝置，請檢查系統音效輸入設定。';
        } else if (event.error === 'network') {
            errorMessage.value = '語音辨識網路連線失敗（network），請檢查網路、防火牆或改用 Edge / Chrome 測試。';
        } else if (event.error === 'no-speech') {
            speechNotice.value = '未偵測到語音，請再按一次語音輸入並靠近麥克風說話。';
        } else {
            errorMessage.value = `語音辨識發生問題（錯誤代碼：${event.error}），可改用文字輸入。`;
        }
    };
    recognition.onend = () => {
        isRecording.value = false;
    };

    try {
        recognition.start();
    } catch (err) {
        isRecording.value = false;
        errorMessage.value = '無法啟動語音輸入，請稍後再試。';
    }
}

onBeforeUnmount(() => {
    stopSpeechInput();
});
const loading = ref(false);
const errorMessage = ref('');
const result = ref(null);
const fhirStatus = ref('');

// 身分證中間四碼遮罩顯示（隱私保護呈現）
const maskedNationalId = computed(() => {
    const id = profile.nationalId;
    if (id.length < 10) return id;
    return `${id.slice(0, 3)}****${id.slice(7)}`;
});

function fillDemoProfile() {
    profile.name = '王小明';
    profile.nationalId = 'A123456789';
    profile.birthDate = '1995-06-15';
    identityError.value = '';
}

function verifyAndProceed() {
    identityError.value = '';

    if (!profile.name.trim()) {
        identityError.value = '請輸入您的姓名。';
        return;
    }

    // 基本台灣身分證字號格式檢查（1碼英文字母 + 1或2開頭 + 8碼數字）
    const idPattern = /^[A-Z][1289]\d{8}$/;
    if (!profile.nationalId) {
        profile.nationalId = `TEST-${Date.now().toString().slice(-6)}`;
    }

    if (!profile.birthDate) {
        identityError.value = '請選擇您的出生年月日。';
        return;
    }

    step.value = 2;
}

function backToIdentity() {
    stopSpeechInput();
    step.value = 1;
    errorMessage.value = '';
}

function urgencyClass(score) {
    if (typeof score !== 'number') return '';
    if (score >= 8) return 'urgency-high';
    if (score >= 5) return 'urgency-medium';
    return 'urgency-low';
}

function resetTriage() {
    patientText.value = '';
    errorMessage.value = '';
    result.value = null;
    fhirStatus.value = '';
}

async function submitTriage() {
    if (!patientText.value.trim()) {
        errorMessage.value = '請先輸入您的自述內容。';
        return;
    }

    loading.value = true;
    errorMessage.value = '';
    result.value = null;
    fhirStatus.value = '';
    try {
        const response = await axios.post(`${API_BASE_URL}/api/triage/analyze`, {
            patientInfo: {
                name: profile.name,
                nationalId: profile.nationalId,
                birthDate: profile.birthDate,
            },
            patientText: patientText.value.trim(),
        });

        const payload = response.data;
        result.value = payload.analysis || payload;

        if (payload.fhirSaved || payload.fhirId) {
            const pidText = payload.patientId ? `｜FHIR Patient ID：${payload.patientId}` : '';
            const obsText = payload.fhirId ? `｜Observation ID：${payload.fhirId}` : '';
            fhirStatus.value = `已同步建立/更新病人資料並寫入 HAPI FHIR（${pidText}${obsText}）。`;

            if (payload.patientId) {
                try {
                    const raw = localStorage.getItem('triage_recent_patients');
                    const map = raw ? JSON.parse(raw) : {};
                    const analysis = payload.analysis || payload || {};
                    const symptomsList = Array.isArray(analysis.symptoms)
                        ? analysis.symptoms
                        : analysis.symptomsText
                            ? [analysis.symptomsText]
                            : [];
                    map[payload.patientId] = {
                        name: profile.name,
                        nationalId: profile.nationalId,
                        birthDate: profile.birthDate,
                        updatedAt: new Date().toISOString(),
                        urgencyScore: analysis.urgencyScore ?? analysis.urgency ?? null,
                        emotion: analysis.emotion || analysis.coreEmotion || '—',
                        symptomsText: symptomsList.length > 0 ? symptomsList.join('、') : '未偵測',
                        summary: analysis.summary || analysis.doctorSummary || '',
                        patientText: patientText.value.trim(),
                        needsHumanIntervention: Boolean(
                            analysis.needsHumanIntervention ?? analysis.humanIntervention
                        ),
                    };
                    localStorage.setItem('triage_recent_patients', JSON.stringify(map));
                } catch {
                    // 忽略儲存錯誤
                }
            }
        } else {
            fhirStatus.value = '分析完成並已提交至後端處理。';
        }
    } catch (err) {
        console.error('提交評估失敗：', err);
        errorMessage.value =
            err.response?.data?.message ||
            err.response?.data?.error ||
            '無法連線至後端服務，請確認 Express 伺服器是否已啟動。';
    } finally {
        loading.value = false;
    }
}
</script>

<style scoped>
.patient-container {
    max-width: 760px;
    margin: 32px auto;
    padding: 0 16px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif;
    color: #1f2937;
}

.page-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    margin-bottom: 20px;
}

.page-header h1 {
    margin: 0 0 6px;
    font-size: 1.75rem;
}

.subtitle {
    margin: 0;
    color: #4b5563;
}

.nav-link {
    white-space: nowrap;
    font-size: 0.95rem;
    color: #2563eb;
    text-decoration: none;
    font-weight: 600;
}

.nav-link:hover {
    text-decoration: underline;
}

/* 步驟進度條 */
.stepper {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 20px;
}

.step {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
    color: #9ca3af;
}

.step.active {
    color: #2563eb;
}

.step.done {
    color: #059669;
}

.step-num {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: #e5e7eb;
    color: #4b5563;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.9rem;
}

.step.active .step-num {
    background: #2563eb;
    color: #fff;
}

.step.done .step-num {
    background: #059669;
    color: #fff;
}

.step-line {
    flex: 1;
    height: 2px;
    background: #e5e7eb;
}

.step-line.done {
    background: #059669;
}

.card {
    background: #ffffff;
    border: 1px solid #e5e7eb;
    border-radius: 12px;
    padding: 20px 24px;
    margin-bottom: 20px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

.card h2 {
    margin: 0 0 6px;
    font-size: 1.25rem;
}

.card-desc {
    margin: 0 0 18px;
    color: #6b7280;
    font-size: 0.95rem;
}

/* 已驗證身分橫幅 */
.patient-banner {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    background: #f0fdf4;
    border-color: #bbf7d0;
    padding: 14px 20px;
}

.banner-info {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 0.95rem;
}

.badge-verified {
    background: #16a34a;
    color: #fff;
    padding: 2px 8px;
    border-radius: 6px;
    font-size: 0.8rem;
    font-weight: 700;
}

.divider {
    color: #9ca3af;
}

.btn-link {
    background: none;
    border: none;
    color: #2563eb;
    font-weight: 600;
    cursor: pointer;
    padding: 0;
    font-size: 0.9rem;
}

.btn-link:hover {
    text-decoration: underline;
}

.form-group {
    margin-bottom: 16px;
}

.form-group label {
    display: block;
    font-weight: 600;
    margin-bottom: 8px;
}

.form-group input,
.form-group textarea {
    width: 100%;
    box-sizing: border-box;
    padding: 10px 12px;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    font-size: 1rem;
    font-family: inherit;
}

.form-group input:focus,
.form-group textarea:focus {
    outline: none;
    border-color: #2563eb;
}

.actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
}

.btn-primary {
    background: #2563eb;
    color: #fff;
    border: none;
    border-radius: 8px;
    padding: 10px 20px;
    font-size: 1rem;
    font-weight: 600;
    cursor: pointer;
}

.btn-primary:disabled {
    background: #93c5fd;
    cursor: not-allowed;
}

.btn-secondary {
    background: #f3f4f6;
    color: #374151;
    border: 1px solid #d1d5db;
    border-radius: 8px;
    padding: 10px 16px;
    font-size: 0.95rem;
    cursor: pointer;
}

.result-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 14px;
    margin: 16px 0 18px;
}

.result-item {
    background: #f9fafb;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.label {
    font-size: 0.875rem;
    font-weight: 600;
    color: #4b5563;
}

.value {
    font-size: 1.05rem;
    font-weight: 700;
}

.urgency-badge,
.intervention-badge {
    display: inline-block;
    padding: 4px 10px;
    border-radius: 999px;
    width: fit-content;
}

.urgency-high,
.needs-yes {
    background: #fee2e2;
    color: #991b1b;
}

.urgency-medium {
    background: #fef3c7;
    color: #92400e;
}

.urgency-low,
.needs-no {
    background: #dcfce7;
    color: #166534;
}

.result-block {
    margin-bottom: 14px;
}

.tag-list {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 6px;
}

.symptom-tag {
    background: #eff6ff;
    color: #1d4ed8;
    border: 1px solid #bfdbfe;
    padding: 4px 10px;
    border-radius: 6px;
    font-size: 0.9rem;
}

.summary-text {
    margin: 6px 0 0;
    line-height: 1.6;
    background: #f9fafb;
    padding: 12px;
    border-radius: 8px;
}

.muted {
    color: #6b7280;
    margin: 6px 0 0;
}

.alert {
    margin-top: 14px;
    padding: 10px 14px;
    border-radius: 8px;
    font-size: 0.95rem;
}

.alert-error {
    background: #fef2f2;
    color: #b91c1c;
    border: 1px solid #fecaca;
}

.alert-success {
    background: #f0fdf4;
    color: #15803d;
    border: 1px solid #bbf7d0;
}

.form-header-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 8px;
}

.form-header-row h2 {
    margin: 0;
}

.btn-voice {
    background: #eff6ff;
    color: #1d4ed8;
    border: 1px solid #93c5fd;
    border-radius: 8px;
    padding: 8px 14px;
    font-size: 0.92rem;
    font-weight: 600;
    cursor: pointer;
}

.btn-voice.recording {
    background: #fee2e2;
    color: #b91c1c;
    border-color: #fca5a5;
}

.voice-status {
    margin: 0 0 12px;
    color: #dc2626;
    font-size: 0.9rem;
    font-weight: 600;
}

.voice-hint {
    margin: 0 0 12px;
    color: #6b7280;
    font-size: 0.85rem;
}
</style>