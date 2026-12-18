<template>
    <div class="launch-container">
        <div class="card">
            <h1>SMART on FHIR Launch</h1>
            <p class="subtitle">正在解析 EHR 啟動參數並準備進行 SMART 授權...</p>

            <div class="info-box">
                <p><strong>ISS（FHIR Server）：</strong>{{ iss || '未提供（將使用預設值）' }}</p>
                <p><strong>Launch Token：</strong>{{ launchCode || '未提供' }}</p>
                <p><strong>Client ID：</strong>{{ clientId }}</p>
                <p><strong>Redirect URI：</strong>{{ redirectUri }}</p>
            </div>

            <div class="actions">
                <button class="btn-primary" :disabled="loading" @click="startSmartLaunch">
                    {{ loading ? '導向授權中...' : '啟動 SMART 授權流程' }}
                </button>

                <button class="btn-secondary" @click="simulateDirectLaunch('example')">
                    模擬 EHR Launch（直接帶入病人 example 進醫師端）
                </button>
            </div>

            <p v-if="errorMessage" class="alert alert-error">{{ errorMessage }}</p>
        </div>
    </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import axios from 'axios';

const route = useRoute();
const router = useRouter();

const iss = ref('');
const launchCode = ref('');
const loading = ref(false);
const errorMessage = ref('');

// 依你的 SMART App 註冊資訊設定（可放進前端 .env 的 VITE_SMART_CLIENT_ID）
const clientId = ref(import.meta.env.VITE_SMART_CLIENT_ID || 'health-triage-smart-app');
const redirectUri = ref(`${window.location.origin}/callback`);
const scopes = ref('launch openid fhirUser patient/*.read');

function generateRandomState() {
    return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

async function discoverEndpoints(fhirBaseUrl) {
    // 優先嘗試 SMART Configuration 標準端點
    try {
        const smartCfgRes = await axios.get(`${fhirBaseUrl}/.well-known/smart-configuration`, {
            timeout: 8000,
        });
        if (smartCfgRes.data?.authorization_endpoint && smartCfgRes.data?.token_endpoint) {
            return {
                authorizationEndpoint: smartCfgRes.data.authorization_endpoint,
                tokenEndpoint: smartCfgRes.data.token_endpoint,
            };
        }
    } catch (_) {
        // 若伺服器未提供 .well-known，改查 CapabilityStatement extensions
    }

    const metaRes = await axios.get(`${fhirBaseUrl}/metadata`, {
        params: { _format: 'json' },
        timeout: 8000,
    });

    const restSecurity = metaRes.data?.rest?.[0]?.security;
    const oauthExtension = restSecurity?.extension?.find(
        (ext) => ext.url === 'http://fhir-registry.smarthealthit.org/StructureDefinition/oauth-uris'
    );

    const authorizationEndpoint = oauthExtension?.extension?.find(
        (e) => e.url === 'authorize'
    )?.valueUri;
    const tokenEndpoint = oauthExtension?.extension?.find(
        (e) => e.url === 'token'
    )?.valueUri;

    if (!authorizationEndpoint || !tokenEndpoint) {
        throw new Error('此 FHIR Server 未宣告 SMART OAuth authorize / token 端點');
    }

    return { authorizationEndpoint, tokenEndpoint };
}

async function startSmartLaunch() {
    loading.value = true;
    errorMessage.value = '';

    const targetIss = (iss.value || 'https://hapi.fhir.org/baseR4').replace(/\/+$/, '');

    try {
        const { authorizationEndpoint, tokenEndpoint } = await discoverEndpoints(targetIss);
        const state = generateRandomState();

        // 暫存 launch 階段資訊，供 /callback 換 token 使用
        sessionStorage.setItem(
            'smart_launch_context',
            JSON.stringify({
                iss: targetIss,
                tokenEndpoint,
                state,
                clientId: clientId.value,
                redirectUri: redirectUri.value,
            })
        );

        const authUrl = new URL(authorizationEndpoint);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('client_id', clientId.value);
        authUrl.searchParams.set('redirect_uri', redirectUri.value);
        authUrl.searchParams.set('scope', scopes.value);
        authUrl.searchParams.set('state', state);
        authUrl.searchParams.set('aud', targetIss);
        if (launchCode.value) {
            authUrl.searchParams.set('launch', launchCode.value);
        }

        window.location.href = authUrl.toString();
    } catch (err) {
        console.error('SMART Launch 失敗：', err);
        errorMessage.value =
            err.message || '無法取得 SMART 授權端點。若為公開測試環境，可先點右側「模擬 EHR Launch」。';
        loading.value = false;
    }
}

function simulateDirectLaunch(demoPatientId = 'example') {
    sessionStorage.setItem(
        'smart_session',
        JSON.stringify({
            patientId: demoPatientId,
            iss: iss.value || 'https://hapi.fhir.org/baseR4',
            launchedAt: new Date().toISOString(),
            simulated: true,
        })
    );
    router.push({ path: '/doctor', query: { patientId: demoPatientId } });
}

onMounted(() => {
    iss.value = String(route.query.iss || '');
    launchCode.value = String(route.query.launch || '');

    // 若網址同時帶有 iss 與 launch，可選擇自動啟動（需要時取消下方註解）
    // if (iss.value && launchCode.value) {
    //   startSmartLaunch();
    // }
});
</script>

<style scoped>
.launch-container {
    max-width: 720px;
    margin: 40px auto;
    padding: 0 16px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif;
}

.card {
    background: #fff;
    border: 1px solid #e5e7eb;
    border-radius: 12px;
    padding: 24px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

.subtitle {
    color: #4b5563;
    margin-top: 4px;
}

.info-box {
    background: #f9fafb;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    padding: 14px 16px;
    margin: 18px 0;
    word-break: break-all;
}

.info-box p {
    margin: 6px 0;
}

.actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
}

.btn-primary {
    background: #0f766e;
    color: #fff;
    border: none;
    border-radius: 8px;
    padding: 10px 18px;
    font-size: 1rem;
    font-weight: 600;
    cursor: pointer;
}

.btn-secondary {
    background: #eff6ff;
    color: #1d4ed8;
    border: 1px solid #bfdbfe;
    border-radius: 8px;
    padding: 10px 16px;
    font-size: 0.95rem;
    font-weight: 600;
    cursor: pointer;
}

.alert-error {
    margin-top: 14px;
    padding: 10px 14px;
    border-radius: 8px;
    background: #fef2f2;
    color: #b91c1c;
    border: 1px solid #fecaca;
}
</style>