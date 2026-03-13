/**
 * Webhook TikTok (URL de rappel)
 * Documentation: https://developers.tiktok.com/doc/webhooks-overview
 * - GET : vérification CRC par TikTok (crc_token) → répondre JSON { response_token: HMAC-SHA256(crc_token, client_secret) }
 * - POST : réception des événements (JSON). Répondre 200 immédiatement.
 */
const crypto = require('crypto');
const express = require('express');
const router = express.Router();

router.get('/', (req, res) => {
    if (process.env.NODE_ENV !== 'production') {
        console.log('[TikTok Webhook] GET CRC — query:', JSON.stringify(req.query));
    }
    const crcToken = req.query.crc_token || req.query.challenge || req.query.c;
    const clientSecret = process.env.TIKTOK_CLIENT_SECRET || '';
    if (crcToken && clientSecret) {
        const responseToken = crypto
            .createHmac('sha256', clientSecret)
            .update(crcToken)
            .digest('base64');
        return res.status(200).json({ response_token: responseToken });
    }
    if (crcToken) {
        return res.status(200).type('text/plain').send(crcToken);
    }
    return res.status(200).json({ ok: true, message: 'TikTok webhook URL is active' });
});

router.post('/', express.json(), (req, res) => {
    res.status(200).json({ ok: true });
    const body = req.body || {};
    if (process.env.NODE_ENV !== 'production') {
        console.log('[TikTok Webhook] Event:', JSON.stringify(body).slice(0, 500));
    }
    // Optionnel : vérifier TikTok-Signature (t=timestamp,s=signature) avec client_secret
    // et traiter les événements (ex. statut de publication vidéo)
});

module.exports = router;
