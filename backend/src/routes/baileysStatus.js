/**
 * Routes Baileys pour la publication de statuts WhatsApp (stories)
 * Chaque utilisateur connecte son propre numéro - utilisé uniquement pour les statuts.
 * Les messages restent sur whatsapp-web.js (aucune modification).
 */
const express = require('express');
const router = express.Router();
const QRCode = require('qrcode');
const { requireWaawUser } = require('../middleware/waawSession');
const baileysStatusSessionManager = require('../services/baileysStatusSessionManager');
const baileysStatusService = require('../services/baileysStatusService');

/**
 * GET /api/oauth/baileys-status/status-config
 * Indique si l'utilisateur a une session Baileys pour publier des statuts
 */
router.get('/status-config', requireWaawUser, (req, res) => {
    const userId = req.waawUserId;
    if (userId == null) {
        return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
    }
    const configured = baileysStatusService.hasSessionForUser(userId);
    res.json({
        success: true,
        statusConfigured: configured,
        hint: configured ? null : 'Connectez votre numéro pour les statuts (même numéro que WhatsApp Web) dans la section ci-dessous.'
    });
});

/**
 * GET /api/oauth/baileys-status/connect
 * Initialise la session et retourne le QR code ou indique si déjà connecté
 */
router.get('/connect', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.', code: 'WAAW_SESSION_REQUIRED' });
        }

        const forceNew = req.query.forceNew === '1' || req.query.forceNew === 'true';
        if (forceNew) {
            await baileysStatusSessionManager.disconnectUser(userId);
            console.log('[Baileys Status] Session forcée à zéro pour userId:', userId);
        }
        console.log('[Baileys Status] /connect appelé pour userId:', userId, forceNew ? '(forceNew)' : '');
        const state = await baileysStatusSessionManager.getOrCreateClient(userId, { forceNew });

        if (state.status === 'ready') {
            return res.json({
                success: true,
                status: 'ready',
                message: 'Connecté pour les statuts.'
            });
        }

        if (state.status === 'qr' && state.qr) {
            const qrDataUrl = await QRCode.toDataURL(state.qr, { width: 300, margin: 2 });
            return res.json({
                success: true,
                status: 'qr',
                qr: qrDataUrl
            });
        }

        res.json({
            success: true,
            status: state.status || 'connecting',
            message: 'Scannez le QR code avec WhatsApp (même numéro que pour les messages).'
        });
    } catch (err) {
        console.error('[Baileys Status] Erreur connect:', err);
        res.status(500).json({
            success: false,
            error: err.message || 'Erreur lors de l\'initialisation.'
        });
    }
});

/**
 * GET /api/oauth/baileys-status/status
 * Vérifie le statut de la session (pour polling)
 */
router.get('/status', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        }

        const state = baileysStatusSessionManager.clients.get(userId);
        if (!state) {
            const hasSession = baileysStatusSessionManager.hasStoredSession(userId);
            return res.json({
                success: true,
                status: hasSession ? 'connecting' : 'disconnected',
                qr: null
            });
        }

        let qrDataUrl = null;
        if (state.status === 'qr' && state.qr) {
            qrDataUrl = await QRCode.toDataURL(state.qr, { width: 300, margin: 2 });
        }

        res.json({
            success: true,
            status: state.status,
            qr: qrDataUrl
        });
    } catch (err) {
        console.error('[Baileys Status] Erreur status:', err);
        res.status(500).json({
            success: false,
            error: err.message || 'Erreur lors de la vérification.'
        });
    }
});

/**
 * POST /api/oauth/baileys-status/disconnect
 * Déconnecte la session Baileys (statuts uniquement)
 */
router.post('/disconnect', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        }

        await baileysStatusSessionManager.disconnectUser(userId);

        res.json({
            success: true,
            message: 'Déconnecté pour les statuts.'
        });
    } catch (err) {
        console.error('[Baileys Status] Erreur disconnect:', err);
        res.status(500).json({
            success: false,
            error: err.message || 'Erreur lors de la déconnexion.'
        });
    }
});

module.exports = router;
