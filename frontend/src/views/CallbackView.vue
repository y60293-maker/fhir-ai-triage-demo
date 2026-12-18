<template>
  <div class="callback-container">
    <div class="card">
      <h2>SMART on FHIR 授權回呼處理</h2>
      <p v-if="processing">正在向後端交換 Access Token 與病人上下文...</p>
      <p v-if="errorMessage" class="alert alert-error">{{ errorMessage }}</p>
      <router-link v-if="errorMessage" to="/launch" class="back-link">← 返回 Launch 頁面</router-link>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import axios from 'axios';

const route = useRoute();
const router = useRouter();

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';
const processing = ref(true);
const errorMessage = ref('');

onMounted(async () => {
  const code = String(route.query.code || '');
  const state = String(route.query.state || '');
  const oauthError = String(route.query.error || '');

  if (oauthError) {
    processing.value = false;
    errorMessage.value = `授權失敗：${oauthError}（${route.query.error_description || ''}）`;
    return;
  }

  const rawCtx = sessionStorage.getItem('smart_launch_context');
  if (!rawCtx) {
    processing.value = false;
    errorMessage.value = '找不到 Launch 階段暫存資訊，請重新從 /launch 啟動。';
    return;
  }

  const launchCtx = JSON.parse(rawCtx);
  if (state && launchCtx.state && state !== launchCtx.state) {
    processing.value = false;
    errorMessage.value = 'State 驗證失敗，可能發生跨站請求偽造。';
    return;
  }

  if (!code) {
    processing.value = false;
    errorMessage.value = '網址中缺少授權碼（code）。';
    return;
  }

  try {
    const tokenRes = await axios.post(`${API_BASE_URL}/api/smart/token`, {
      code,
      tokenEndpoint: launchCtx.tokenEndpoint,
      clientId: launchCtx.clientId,
      redirectUri: launchCtx.redirectUri,
      iss: launchCtx.iss,
    });

    const tokenData = tokenRes.data || {};
    const launchedPatientId = tokenData.patient || 'example';

    sessionStorage.setItem(
      'smart_session',
      JSON.stringify({
        accessToken: tokenData.access_token,
        patientId: launchedPatientId,
        iss: launchCtx.iss,
        tokenType: tokenData.token_type,
        scope: tokenData.scope,
      })
    );

    router.replace({
      path: '/doctor',
      query: { patientId: launchedPatientId },
    });
  } catch (err) {
    console.error('換取 SMART Token 失敗：', err);
    processing.value = false;
    errorMessage.value =
      err.response?.data?.message ||
      err.response?.data?.error ||
      '後端交換 Token 失敗，請檢查後端 /api/smart/token 實作。';
  }
});
</script>

<style scoped>
.callback-container {
  max-width: 600px;
  margin: 60px auto;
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

.alert-error {
  padding: 10px 14px;
  border-radius: 8px;
  background: #fef2f2;
  color: #b91c1c;
  border: 1px solid #fecaca;
}

.back-link {
  display: inline-block;
  margin-top: 12px;
  color: #2563eb;
  text-decoration: none;
  font-weight: 600;
}
</style>