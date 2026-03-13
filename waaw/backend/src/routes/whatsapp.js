const express = require('express');
const axios = require('axios');
const router = express.Router();
const oauthManager = require('../services/oauthManager');
const { requireWaawUser } = require('../middleware/waawSession');

const API_BASE = 'https://graph.facebook.com/v18.0';

/**
 * Récupère le WABA ID (WhatsApp Business Account) pour un utilisateur connecté
 */
async function getWabaId(accessToken) {
    const biz = await axios.get(`${API_BASE}/me/businesses`, {
        params: { access_token: accessToken }
    });
    if (!biz.data.data || biz.data.data.length === 0) return null;
    for (const business of biz.data.data) {
        try {
            const waba = await axios.get(`${API_BASE}/${business.id}/owned_whatsapp_business_accounts`, {
                params: { access_token: accessToken }
            });
            if (waba.data.data && waba.data.data.length > 0) {
                return waba.data.data[0].id;
            }
        } catch (e) { /* next */ }
    }
    return null;
}

/**
 * GET /api/whatsapp/business-number
 * Récupère le numéro WhatsApp Business (celui sur lequel les clients doivent vous envoyer des messages)
 */
router.get('/business-number', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const tokenData = await oauthManager.getToken(userId, 'whatsapp');
        if (!tokenData || !tokenData.access_token) {
            return res.status(401).json({
                success: false,
                error: 'WhatsApp non connecté. Connectez votre compte WhatsApp Business.'
            });
        }
        
        const apiBase = 'https://graph.facebook.com/v18.0';
        const accessToken = tokenData.access_token;
        
        // Récupérer le Phone Number ID d'abord
        let phoneNumberId = tokenData.phone_number_id;
        if (!phoneNumberId && tokenData.social_user_id) {
            const parts = tokenData.social_user_id.split('|');
            if (parts.length >= 2) phoneNumberId = parts[1];
        }
        
        // Si toujours pas de Phone Number ID, le récupérer
        if (!phoneNumberId) {
            const biz = await axios.get(`${apiBase}/me/businesses`, {
                params: { access_token: accessToken }
            });
            if (biz.data.data && biz.data.data.length > 0) {
                for (const business of biz.data.data) {
                    try {
                        const waba = await axios.get(`${apiBase}/${business.id}/owned_whatsapp_business_accounts`, {
                            params: { access_token: accessToken }
                        });
                        if (waba.data.data && waba.data.data.length > 0) {
                            const phoneResponse = await axios.get(`${apiBase}/${waba.data.data[0].id}/phone_numbers`, {
                                params: { access_token: accessToken }
                            });
                            if (phoneResponse.data.data && phoneResponse.data.data.length > 0) {
                                phoneNumberId = phoneResponse.data.data[0].id;
                                break;
                            }
                        }
                    } catch (e) { /* next */ }
                }
            }
        }
        
        if (!phoneNumberId) {
            return res.status(404).json({
                success: false,
                error: 'Configuration WhatsApp incomplète. Veuillez reconnecter votre compte WhatsApp Business.'
            });
        }
        
        // Récupérer les détails du numéro (incluant display_phone_number et platform_type pour identifier test vs production)
        const phoneDetails = await axios.get(`${apiBase}/${phoneNumberId}`, {
            params: {
                access_token: accessToken,
                fields: 'display_phone_number,verified_name,code_verification_status,quality_rating,platform_type,is_official_business_account'
            }
        });
        
        const displayNumber = phoneDetails.data.display_phone_number;
        const verifiedName = phoneDetails.data.verified_name;
        const status = phoneDetails.data.code_verification_status;
        const platformType = phoneDetails.data.platform_type; // 'CLOUD_API' ou autre
        const isOfficial = phoneDetails.data.is_official_business_account;
        
        // Déterminer si c'est un compte de test
        // Les comptes de test ont généralement un numéro qui commence par certains préfixes ou sont identifiables
        // On peut aussi vérifier via le WABA (WhatsApp Business Account)
        let isTestAccount = false;
        try {
            const wabaId = await getWabaId(accessToken);
            if (wabaId) {
                const wabaDetails = await axios.get(`${apiBase}/${wabaId}`, {
                    params: {
                        access_token: accessToken,
                        fields: 'account_review_status,message_template_namespace'
                    }
                });
                // Les comptes de test ont souvent un message_template_namespace spécifique ou account_review_status différent
                // Pour l'instant, on se base sur le fait que les comptes de test sont généralement créés automatiquement
                // et ont des limitations (5 numéros vérifiés max)
            }
        } catch (e) {
            // Ignorer si on ne peut pas récupérer les détails WABA
        }
        
        // Indicateur : si le numéro est très court ou a un format suspect, c'est probablement un test
        // Mais le meilleur indicateur est dans Meta Business Suite où il est marqué "Test Account"
        const accountType = isTestAccount ? 'test' : 'production';
        
        return res.json({
            success: true,
            phoneNumber: displayNumber, // Format: +33 6 12 34 56 78
            displayNumber: displayNumber,
            verifiedName: verifiedName,
            status: status,
            phoneNumberId: phoneNumberId,
            platformType: platformType,
            isOfficial: isOfficial,
            accountType: accountType, // 'test' ou 'production'
            message: `Vos clients doivent vous envoyer un message sur ce numéro : ${displayNumber || phoneNumberId}`,
            isTestAccount: isTestAccount || (displayNumber && displayNumber.length < 10) // Heuristique simple
        });
    } catch (error) {
        const msg = error.response?.data?.error?.message || error.message;
        console.error('WhatsApp business number error:', msg);
        return res.status(error.response?.status || 500).json({
            success: false,
            error: msg
        });
    }
});

/**
 * GET /api/whatsapp/message-status/:wamid
 * Vérifie le statut d'un message WhatsApp (sent, delivered, read, failed). Session WAAW requise.
 */
router.get('/message-status/:wamid', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const { wamid } = req.params;
        const tokenData = await oauthManager.getToken(userId, 'whatsapp');
        if (!tokenData || !tokenData.access_token) {
            return res.status(401).json({ success: false, error: 'WhatsApp non connecté' });
        }
        // Note: L'API WhatsApp ne fournit pas directement le statut via un endpoint GET
        // Le statut est reçu via webhook. On peut suggérer de vérifier les webhooks.
        return res.json({
            success: true,
            message: 'Le statut des messages WhatsApp est reçu via webhook. Vérifiez les logs du webhook ou configurez-le pour recevoir les statuts en temps réel.',
            wamid: wamid,
            webhookUrl: `${req.protocol}://${req.get('host')}/api/whatsapp/webhook`
        });
    } catch (error) {
        return res.status(500).json({ success: false, error: error.message });
    }
});

/**
 * GET /api/whatsapp/templates
 * Liste les modèles de message WhatsApp (approuvés) pour l'utilisateur connecté.
 * Permet d'envoyer des messages immédiatement même hors fenêtre 24h.
 */
router.get('/templates', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const tokenData = await oauthManager.getToken(userId, 'whatsapp');
        if (!tokenData || !tokenData.access_token) {
            return res.status(401).json({
                success: false,
                error: 'WhatsApp non connecté. Connectez votre compte WhatsApp Business.'
            });
        }
        const wabaId = await getWabaId(tokenData.access_token);
        if (!wabaId) {
            return res.status(404).json({
                success: false,
                error: 'Aucun compte WhatsApp Business trouvé pour cet utilisateur.'
            });
        }
        const response = await axios.get(`${API_BASE}/${wabaId}/message_templates`, {
            params: {
                access_token: tokenData.access_token
            }
        });
        const templates = (response.data.data || []).map(t => ({
            name: t.name,
            language: t.language,
            status: t.status,
            category: t.category,
            components: t.components
        }));
        return res.json({ success: true, templates });
    } catch (error) {
        const msg = error.response?.data?.error?.message || error.message;
        console.error('WhatsApp templates error:', msg);
        return res.status(error.response?.status || 500).json({
            success: false,
            error: msg
        });
    }
});

/**
 * GET /api/whatsapp/webhook
 * Vérification de l’URL de webhook par Meta (paramètres hub.mode, hub.verify_token, hub.challenge).
 */
router.get('/webhook', (req, res) => {
    const mode = req.query['hub.mode'] || req.query.hub_mode;
    const token = req.query['hub.verify_token'] || req.query.hub_verify_token;
    const challenge = req.query['hub.challenge'] ?? req.query.hub_challenge;
    const verifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || 'whatsapp_verify_me';

    console.log('[WhatsApp Webhook] GET verification:', { mode, hasToken: !!token, hasChallenge: !!challenge });

    if (mode === 'subscribe' && token === verifyToken && challenge !== undefined && challenge !== null) {
        const challengeStr = String(challenge);
        console.log('[WhatsApp Webhook] Verified successfully, returning challenge');
        res.set('Content-Type', 'text/plain');
        return res.status(200).send(challengeStr);
    }
    console.warn('[WhatsApp Webhook] Verification failed:', { mode, tokenMatch: token === verifyToken });
    return res.status(403).send('Forbidden');
});

/**
 * POST /api/whatsapp/webhook
 * Réception des messages entrants et des statuts (livré, lu, etc.).
 * Optionnel : vérification de la signature X-Hub-Signature-256.
 */
router.post('/webhook', express.json(), (req, res) => {
    res.status(200).send('OK');
    const body = req.body;
    if (body.object !== 'whatsapp_business_account') return;
    const entries = body.entry || [];
    for (const entry of entries) {
        const changes = entry.changes || [];
        for (const change of changes) {
            if (change.field !== 'messages') continue;
            const value = change.value || {};
            const messages = value.messages || [];
            const statuses = value.statuses || [];
            for (const msg of messages) {
                console.log('[WhatsApp Incoming]', msg.type, msg.from, msg.id, msg.timestamp);
                // Ici : persister en base, notifier l’app, répondre par bot, etc.
            }
            for (const status of statuses) {
                const statusType = status.status; // sent, delivered, read, failed
                const wamid = status.id;
                const recipient = status.recipient_id;
                const error = status.errors?.[0];
                
                console.log(`[WhatsApp Status] WAMID: ${wamid}, Status: ${statusType}, Recipient: ${recipient}`);
                
                if (statusType === 'failed') {
                    console.error(`[WhatsApp Status] ❌ ÉCHEC livraison pour ${recipient}:`, error?.message || 'Erreur inconnue');
                    console.error(`[WhatsApp Status] Code erreur: ${error?.code}, Type: ${error?.type}`);
                } else if (statusType === 'delivered') {
                    console.log(`[WhatsApp Status] ✅ Message livré à ${recipient}`);
                } else if (statusType === 'read') {
                    console.log(`[WhatsApp Status] ✅✅ Message lu par ${recipient}`);
                }
                
                // TODO: Mettre à jour publication_networks dans la base de données avec le statut
                // Exemple: UPDATE publication_networks SET status = 'delivered' WHERE social_post_id = wamid
            }
        }
    }
});

module.exports = router;
