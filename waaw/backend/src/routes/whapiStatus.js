/**
 * Routes Whapi.Cloud pour publier des statuts WhatsApp (stories)
 * Chaque utilisateur configure son propre token (panel.whapi.cloud) - récupération automatique par utilisateur.
 */
const express = require('express');
const router = express.Router();
const { requireWaawUser } = require('../middleware/waawSession');
const whapiStatusService = require('../services/whapiStatusService');

/**
 * GET /api/oauth/whapi-status/status-config
 * Indique si l'utilisateur a un token Whapi configuré et si le mode partenaire (QR auto) est actif
 */
router.get('/status-config', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        }
        const configured = await whapiStatusService.hasTokenForUser(userId);
        const partnerMode = whapiStatusService.isPartnerModeEnabled();
        res.json({
            success: true,
            statusConfigured: configured,
            partnerMode,
            hint: configured ? null : (partnerMode ? 'Scannez le QR pour connecter votre numéro.' : 'Collez votre token Whapi.Cloud (panel.whapi.cloud) et associez votre numéro WhatsApp pour publier des statuts.')
        });
    } catch (err) {
        console.error('[Whapi Status] status-config:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * POST /api/oauth/whapi-status/connect
 * Mode partenaire : crée ou récupère le canal, retourne le QR à scanner.
 * Retourne { success, qr, status } ou { success: false, error }.
 */
router.post('/connect', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        }
        const result = await whapiStatusService.getOrCreateChannelAndQR(userId);
        if (!result.success) {
            return res.status(400).json(result);
        }
        res.json({
            success: true,
            qr: result.qr || null,
            status: result.status || 'qr',
            error: result.error || null
        });
    } catch (err) {
        console.error('[Whapi Status] connect:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/oauth/whapi-status/connect-status
 * Vérifie si le canal est connecté (utilisateur a scanné le QR). Pour le polling frontend.
 */
router.get('/connect-status', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        }
        const token = await whapiStatusService.getTokenForUser(userId);
        if (!token) {
            return res.json({ success: false, status: 'disconnected' });
        }
        const health = await whapiStatusService.checkChannelHealth(token);
        const status = health.connected ? 'ready' : 'waiting';
        res.json({
            success: true,
            status,
            connected: health.connected
        });
    } catch (err) {
        console.error('[Whapi Status] connect-status:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * POST /api/oauth/whapi-status/save-token
 * Corps : { token: string }
 */
router.post('/save-token', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        }
        const { token } = req.body || {};
        if (!token || !String(token).trim()) {
            return res.status(400).json({ success: false, error: 'Token Whapi.Cloud requis.' });
        }
        const result = await whapiStatusService.saveTokenForUser(userId, String(token).trim());
        if (!result.success) {
            return res.status(400).json(result);
        }
        res.json({ success: true, message: 'Token Whapi.Cloud enregistré.' });
    } catch (err) {
        console.error('[Whapi Status] save-token:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * POST /api/oauth/whapi-status/disconnect
 * Supprime le token Whapi de l'utilisateur
 */
router.post('/disconnect', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        }
        await whapiStatusService.removeTokenForUser(userId);
        res.json({ success: true, message: 'Token Whapi.Cloud supprimé.' });
    } catch (err) {
        console.error('[Whapi Status] disconnect:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
