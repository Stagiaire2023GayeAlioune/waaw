/**
 * Routes WhatsApp Web (connexion QR, statut, déconnexion)
 * Alternative à WhatsApp Business (Facebook) - utilise whatsapp-web.js
 */
const express = require('express');
const router = express.Router();
const QRCode = require('qrcode');
const { requireWaawUser } = require('../middleware/waawSession');
const whatsappWebSessionManager = require('../services/whatsappWebSessionManager');
const oauthManager = require('../services/oauthManager');
const { query } = require('../config/database');
const { encrypt } = require('../utils/encryption');

/**
 * GET /api/oauth/whatsapp-web/restore
 * Restaure la session en arrière-plan (appelé au chargement de la page si WhatsApp Web connecté).
 * Permet de réinitialiser le client après redémarrage du backend sans demander le QR.
 */
router.get('/restore', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        }
        const state = whatsappWebSessionManager.clients.get(userId);
        if (state && state.status === 'ready') {
            return res.json({ success: true, status: 'ready', message: 'Session déjà active.' });
        }
        if (!whatsappWebSessionManager.hasStoredSession(userId)) {
            return res.json({ success: true, status: 'no_session', message: 'Aucune session à restaurer.' });
        }
        whatsappWebSessionManager.getOrCreateClient(userId).then(() => {
            console.log(`[WhatsApp Web] Session restaurée pour utilisateur ${userId}`);
        }).catch((err) => {
            console.warn(`[WhatsApp Web] Restauration session ${userId}:`, err.message);
        });
        res.json({ success: true, status: 'restoring', message: 'Restauration de la session en cours...' });
    } catch (err) {
        console.error('[WhatsApp Web] Erreur restore:', err);
        res.status(500).json({ success: false, error: err.message || 'Erreur lors de la restauration.' });
    }
});

/**
 * GET /api/oauth/whatsapp-web/connect
 * Initialise la session et retourne le QR code (base64 data URL) ou indique si déjà connecté
 */
router.get('/connect', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        }

        const state = await whatsappWebSessionManager.getOrCreateClient(userId);

        if (state.status === 'ready') {
            return res.json({
                success: true,
                status: 'ready',
                message: 'WhatsApp Web déjà connecté.'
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
            status: state.status,
            message: 'En attente du scan du QR code...'
        });
    } catch (err) {
        console.error('[WhatsApp Web] Erreur connect:', err);
        res.status(500).json({
            success: false,
            error: err.message || 'Erreur lors de l\'initialisation WhatsApp Web.'
        });
    }
});

/**
 * POST /api/oauth/whatsapp-web/connect-with-phone
 * Lie WhatsApp via code (sans QR) - pour mobile ou quand le scan est impossible
 * Body: { phoneNumber: "33612345678" } (format international sans +)
 */
router.post('/connect-with-phone', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        }
        const phoneNumber = req.body?.phoneNumber || req.body?.phone;
        if (!phoneNumber || typeof phoneNumber !== 'string') {
            return res.status(400).json({ success: false, error: 'Numéro de téléphone requis (format international, ex: 33612345678).' });
        }
        const cleanPhone = String(phoneNumber).replace(/\D/g, '');
        if (cleanPhone.length < 10 || cleanPhone.length > 15) {
            return res.status(400).json({ success: false, error: 'Numéro invalide (10 à 15 chiffres).' });
        }

        const state = await whatsappWebSessionManager.getOrCreateClient(userId, {
            pairingMode: 'phone',
            phoneNumber: cleanPhone
        });

        if (state.status === 'ready') {
            return res.json({ success: true, status: 'ready', message: 'WhatsApp Web déjà connecté.' });
        }
        if (state.status === 'pairing' && state.pairingCode) {
            return res.json({
                success: true,
                status: 'pairing',
                pairingCode: state.pairingCode,
                message: 'Entrez ce code dans WhatsApp : Paramètres > Appareils connectés > Connecter un appareil > Lier avec un numéro.'
            });
        }

        res.json({
            success: true,
            status: state.status || 'initializing',
            pairingCode: state.pairingCode || null,
            message: 'Génération du code de liaison...'
        });
    } catch (err) {
        console.error('[WhatsApp Web] Erreur connect-with-phone:', err);
        res.status(500).json({
            success: false,
            error: err.message || 'Erreur lors de la liaison par numéro.'
        });
    }
});

/**
 * GET /api/oauth/whatsapp-web/restore
 * Restaure la session en arrière-plan si elle existe sur disque (après redémarrage backend).
 * À appeler quand l'utilisateur a WhatsApp Web connecté et revient sur l'app.
 */
router.get('/restore', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        }
        const hasSession = whatsappWebSessionManager.hasStoredSession(userId);
        if (!hasSession) {
            return res.json({ success: true, status: 'disconnected', restored: false });
        }
        const state = whatsappWebSessionManager.clients.get(userId);
        if (state && state.status === 'ready') {
            return res.json({ success: true, status: 'ready', restored: true });
        }
        if (state && (state.status === 'qr' || state.status === 'initializing')) {
            return res.json({ success: true, status: state.status, restored: false });
        }
        whatsappWebSessionManager.getOrCreateClient(userId).then(() => {
            console.log(`[WhatsApp Web] Restauration session utilisateur ${userId} en arrière-plan`);
        }).catch((err) => {
            console.warn('[WhatsApp Web] Erreur restauration session:', err.message);
        });
        res.json({ success: true, status: 'initializing', restored: false });
    } catch (err) {
        console.error('[WhatsApp Web] Erreur restore:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/oauth/whatsapp-web/status
 * Vérifie le statut de la session (pour polling côté frontend)
 */
router.get('/status', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        }

        const state = whatsappWebSessionManager.clients.get(userId);
        if (!state) {
            const hasSession = whatsappWebSessionManager.hasStoredSession(userId);
            return res.json({
                success: true,
                status: hasSession ? 'initializing' : 'disconnected',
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
            qr: qrDataUrl,
            pairingCode: state.pairingCode || null
        });
    } catch (err) {
        console.error('[WhatsApp Web] Erreur status:', err);
        res.status(500).json({
            success: false,
            error: err.message || 'Erreur lors de la vérification du statut.'
        });
    }
});

/**
 * POST /api/oauth/whatsapp-web/confirm
 * Appelé après scan réussi - enregistre la connexion en base (user_social_connections)
 */
router.post('/confirm', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        }

        const client = whatsappWebSessionManager.getClientIfReady(userId);
        if (!client) {
            return res.status(400).json({
                success: false,
                error: 'WhatsApp Web n\'est pas encore connecté. Scannez le QR code.'
            });
        }

        const clientInfo = client.info || {};
        const phoneNumber = clientInfo.wid?.user || clientInfo.me?.user || clientInfo.phone || '';

        // Utiliser le réseau whatsapp existant avec login_provider='web' (pas de réseau séparé whatsapp_web)
        const networkResult = await query(
            'SELECT id FROM social_networks WHERE name = @networkName',
            { networkName: 'whatsapp' }
        );
        if (networkResult.recordset.length === 0) {
            return res.status(500).json({
                success: false,
                error: 'Réseau WhatsApp non configuré.'
            });
        }
        const networkId = networkResult.recordset[0].id;

        const placeholderToken = encrypt('whatsapp_web_session');
        const existing = await query(
            `SELECT id FROM user_social_connections 
             WHERE user_id = @userId AND social_network_id = @networkId`,
            { userId, networkId }
        );

        if (existing.recordset.length > 0) {
            await query(
                `UPDATE user_social_connections 
                 SET access_token_encrypted = @token, social_user_id = @socialUserId, 
                     login_provider = N'whatsapp_web', is_active = 1, 
                     token_expires_at = NULL, refresh_token_encrypted = NULL,
                     updated_at = GETDATE()
                 WHERE user_id = @userId AND social_network_id = @networkId`,
                { userId, networkId, token: placeholderToken, socialUserId: phoneNumber }
            );
        } else {
            await query(
                `INSERT INTO user_social_connections 
                 (user_id, social_network_id, access_token_encrypted, social_user_id, login_provider, is_active, connected_at, created_at, updated_at)
                 VALUES (@userId, @networkId, @token, @socialUserId, N'whatsapp_web', 1, GETDATE(), GETDATE(), GETDATE())`,
                { userId, networkId, token: placeholderToken, socialUserId: phoneNumber }
            );
        }

        res.json({
            success: true,
            message: 'WhatsApp Web connecté avec succès.',
            phoneNumber
        });
    } catch (err) {
        console.error('[WhatsApp Web] Erreur confirm:', err);
        res.status(500).json({
            success: false,
            error: err.message || 'Erreur lors de l\'enregistrement de la connexion.'
        });
    }
});

/**
 * GET /api/oauth/whatsapp-web/contacts
 * Récupère la liste des contacts du WhatsApp connecté (pour envoi groupé)
 */
router.get('/contacts', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        }

        const client = whatsappWebSessionManager.getClientIfReady(userId);
        if (!client) {
            return res.status(400).json({
                success: false,
                error: 'WhatsApp Web non connecté. Scannez le QR code dans l\'onglet Connexions.'
            });
        }

        const contacts = await client.getContacts();
        const getId = (c) => (c.id && typeof c.id === 'object' && c.id._serialized) ? c.id._serialized : (typeof c.id === 'string' ? c.id : '');
        const getNumber = (c) => {
            const id = c.id;
            if (id && typeof id === 'object' && id.user) return String(id.user).replace(/\D/g, '');
            if (id && typeof id === 'object' && id._serialized) return String(id._serialized).replace('@c.us', '').replace(/\D/g, '');
            if (typeof id === 'string') return id.replace('@c.us', '').replace(/\D/g, '');
            if (c.number) return String(c.number).replace(/\D/g, '');
            return '';
        };
        const isValidPhoneNumber = (num) => {
            if (!num || num.length < 10 || num.length > 13) return false;
            if (num.startsWith('0')) return false;
            return /^\d+$/.test(num);
        };
        const list = contacts
            .filter(c => {
                const sid = getId(c);
                return sid && sid.endsWith('@c.us') && !sid.endsWith('@g.us') && !sid.endsWith('@broadcast') && !c.isBlocked;
            })
            .map(c => ({
                id: getId(c),
                number: getNumber(c),
                name: c.name || c.pushname || '',
                pushname: c.pushname || '',
                isWAContact: c.isWAContact !== false
            }))
            .filter(c => c.number && isValidPhoneNumber(c.number))
            .filter((c, i, arr) => arr.findIndex(x => x.number === c.number) === i)
            .sort((a, b) => {
                const aHasName = ((a.name || a.pushname || '').trim().length > 0);
                const bHasName = ((b.name || b.pushname || '').trim().length > 0);
                if (aHasName !== bHasName) return aHasName ? -1 : 1;
                return (a.name || a.pushname || '').localeCompare(b.name || b.pushname || '');
            });

        res.json({
            success: true,
            data: list,
            total: list.length
        });
    } catch (err) {
        console.error('[WhatsApp Web] Erreur contacts:', err);
        res.status(500).json({
            success: false,
            error: err.message || 'Erreur lors de la récupération des contacts.'
        });
    }
});

/**
 * POST /api/oauth/whatsapp-web/disconnect
 * Déconnecte WhatsApp Web (session + connexion whatsapp avec login_provider=web)
 */
router.post('/disconnect', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        }

        await whatsappWebSessionManager.disconnectUser(userId);
        await oauthManager.disconnect(userId, 'whatsapp');

        res.json({
            success: true,
            message: 'WhatsApp déconnecté.'
        });
    } catch (err) {
        console.error('[WhatsApp Web] Erreur disconnect:', err);
        res.status(500).json({
            success: false,
            error: err.message || 'Erreur lors de la déconnexion.'
        });
    }
});

module.exports = router;
