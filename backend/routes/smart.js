import { Router } from 'express';
import axios from 'axios';

const router = Router();

router.post('/token', async (req, res) => {
  try {
    const { code, tokenEndpoint, clientId, redirectUri } = req.body;

    if (!code || !tokenEndpoint || !clientId || !redirectUri) {
      return res.status(400).json({
        error: '缺少換取 Token 所需參數（code、tokenEndpoint、clientId、redirectUri）',
      });
    }

    const formData = new URLSearchParams();
    formData.append('grant_type', 'authorization_code');
    formData.append('code', code);
    formData.append('redirect_uri', redirectUri);
    formData.append('client_id', clientId);

    // 若你的 SMART App 有設定 Client Secret，可在 .env 加 SMART_CLIENT_SECRET
    if (process.env.SMART_CLIENT_SECRET) {
      formData.append('client_secret', process.env.SMART_CLIENT_SECRET);
    }

    const tokenResponse = await axios.post(tokenEndpoint, formData.toString(), {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      timeout: 15000,
    });

    return res.status(200).json(tokenResponse.data);
  } catch (err) {
    console.error('SMART token exchange error:', err.response?.data || err.message);
    return res.status(500).json({
      error: '交換 SMART Token 失敗',
      message: err.response?.data?.error_description || err.message,
    });
  }
});

export default router;