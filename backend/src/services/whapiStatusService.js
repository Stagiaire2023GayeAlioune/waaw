/**
 * Service Whapi.Cloud pour publier des statuts WhatsApp (stories)
 * Mode automatique (Partner API) : crée un canal par utilisateur, QR pour connecter le numéro.
 * Mode manuel : l'utilisateur colle son token depuis panel.whapi.cloud.
 * Documentation: https://whapi.cloud/whatsapp-status-api
 */
const axios = require('axios');
const path = require('path');
const fs = require('fs');
const { query } = require('../config/database');
const { encrypt, decrypt } = require('../utils/encryption');

const WHAPI_BASE = process.env.WHAPI_BASE_URL || 'https://gate.whapi.cloud';
const WHAPI_MANAGER = process.env.WHAPI_MANAGER_URL || 'https://manager.whapi.cloud';
const WHAPI_PARTNER_TOKEN = process.env.WHAPI_PARTNER_TOKEN;
const WHAPI_PROJECT_ID = process.env.WHAPI_PROJECT_ID;

/** Vérifie si le mode automatique (Partner API) est configuré */
function isPartnerModeEnabled() {
    return !!(WHAPI_PARTNER_TOKEN && WHAPI_PROJECT_ID);
}

/**
 * Récupère le token Whapi pour un utilisateur (depuis la base)
 */
async function getTokenForUser(userId) {
    if (!userId) return null;
    const result = await query(
        'SELECT token_encrypted FROM user_whapi_tokens WHERE user_id = @userId',
        { userId }
    );
    if (!result.recordset || result.recordset.length === 0) return null;
    try {
        return decrypt(result.recordset[0].token_encrypted);
    } catch (_) {
        return null;
    }
}

/**
 * Vérifie si l'utilisateur a un token Whapi configuré
 */
async function hasTokenForUser(userId) {
    const token = await getTokenForUser(userId);
    return !!(token && token.trim());
}

/**
 * Alias pour compatibilité avec publicationQueue (hasSessionForUser)
 */
async function hasSessionForUser(userId) {
    return hasTokenForUser(userId);
}

/**
 * Sauvegarde le token Whapi pour un utilisateur
 */
async function saveTokenForUser(userId, token) {
    if (!userId || !token || !token.trim()) {
        return { success: false, error: 'Token requis.' };
    }
    const encrypted = encrypt(token.trim());
    await query(
        `MERGE user_whapi_tokens AS target
         USING (SELECT @userId AS user_id) AS source
         ON target.user_id = source.user_id
         WHEN MATCHED THEN UPDATE SET token_encrypted = @encrypted, updated_at = GETDATE()
         WHEN NOT MATCHED THEN INSERT (user_id, token_encrypted) VALUES (@userId, @encrypted);`,
        { userId, encrypted }
    );
    return { success: true };
}

/**
 * Supprime le token Whapi d'un utilisateur
 */
async function removeTokenForUser(userId) {
    await query('DELETE FROM user_whapi_tokens WHERE user_id = @userId', { userId });
    return { success: true };
}

/**
 * Crée un canal Whapi pour un utilisateur via l'API Partenaire (mode automatique)
 * Retourne { success, token, channelId, error }
 */
async function createChannelForUser(userId) {
    if (!isPartnerModeEnabled()) {
        return { success: false, error: 'Mode partenaire non configuré (WHAPI_PARTNER_TOKEN, WHAPI_PROJECT_ID).' };
    }
    try {
        const res = await axios.put(
            `${WHAPI_MANAGER}/channels`,
            {
                name: `WaaW-Status-${userId}`,
                projectId: WHAPI_PROJECT_ID
            },
            {
                headers: {
                    'Authorization': `Bearer ${WHAPI_PARTNER_TOKEN}`,
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                timeout: 30000
            }
        );
        const token = res.data?.token;
        const channelId = res.data?.id;
        if (!token) {
            return { success: false, error: 'Réponse Whapi invalide (token manquant).' };
        }
        await saveTokenForUser(userId, token);
        return { success: true, token, channelId };
    } catch (err) {
        const msg = err.response?.data?.message || err.response?.data?.error || err.message;
        const status = err.response?.status;
        if (status === 401) return { success: false, error: 'Token partenaire Whapi invalide.' };
        if (status === 429) return { success: false, error: 'Limite Whapi atteinte (max 20 canaux/30 min). Réessayez plus tard.' };
        return { success: false, error: msg || 'Erreur création canal Whapi.' };
    }
}

/**
 * Récupère l'URL ou base64 du QR pour connecter un numéro au canal (Bearer = token canal)
 */
async function getQRForToken(token) {
    if (!token) return { success: false, error: 'Token requis.' };
    try {
        const res = await axios.get(`${WHAPI_BASE}/users/login`, {
            headers: { 'Authorization': `Bearer ${token}` },
            params: { wakeup: true },
            timeout: 15000,
            responseType: 'json'
        });
        const base64 = res.data?.base64;
        const status = res.data?.status;
        if (base64) {
            return { success: true, qr: `data:image/png;base64,${base64}`, status: status || 'qr' };
        }
        if (status === 'OK' || status === 'active') {
            return { success: true, qr: null, status: 'ready' };
        }
        return { success: false, error: 'QR non disponible.', status };
    } catch (err) {
        const status = err.response?.status;
        const data = err.response?.data;
        if (status === 409) return { success: true, qr: null, status: 'ready' };
        const msg = data?.message || data?.error || err.message;
        return { success: false, error: msg || 'Erreur récupération QR Whapi.' };
    }
}

/**
 * Vérifie si le canal est connecté (utilisateur a scanné le QR)
 */
async function checkChannelHealth(token) {
    if (!token) return { connected: false };
    try {
        const res = await axios.get(`${WHAPI_BASE}/health`, {
            headers: { 'Authorization': `Bearer ${token}` },
            params: { wakeup: false },
            timeout: 10000
        });
        const user = res.data?.user || res.data?.account;
        return { connected: !!(user && (user.id || user.wa_id)), data: res.data };
    } catch (_) {
        return { connected: false };
    }
}

/**
 * Obtient ou crée un canal pour l'utilisateur, puis retourne le QR si nécessaire
 */
async function getOrCreateChannelAndQR(userId) {
    let token = await getTokenForUser(userId);
    if (!token && isPartnerModeEnabled()) {
        const created = await createChannelForUser(userId);
        if (!created.success) return created;
        token = created.token;
        const health = await checkChannelHealth(token);
        if (health.connected) {
            return { success: true, status: 'ready', token };
        }
    }
    if (!token) {
        return { success: false, error: 'Aucun token. Configurez WHAPI_PARTNER_TOKEN ou collez un token manuellement.' };
    }
    const health = await checkChannelHealth(token);
    if (health.connected) {
        return { success: true, status: 'ready', token };
    }
    const qrRes = await getQRForToken(token);
    if (qrRes.success && qrRes.status === 'ready') {
        return { success: true, status: 'ready', token };
    }
    return {
        success: true,
        status: qrRes.status || 'qr',
        qr: qrRes.qr,
        token,
        error: qrRes.error
    };
}

/**
 * Publie un statut texte sur WhatsApp (via Whapi.Cloud)
 */
async function postTextStatus(userId, caption, options = {}) {
    const token = await getTokenForUser(userId);
    if (!token) {
        return { success: false, error: 'Configurez votre token Whapi.Cloud dans Connexions > WhatsApp > Statuts.' };
    }
    try {
        const res = await axios.post(
            `${WHAPI_BASE}/messages/story/text`,
            {
                caption: caption || ' ',
                background_color: options.backgroundColor || '#FF000000',
                caption_color: options.captionColor || '#FFFFFFFF',
                font_type: options.fontType || 'SYSTEM'
            },
            {
                headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
                timeout: 30000
            }
        );
        return { success: true, data: res.data };
    } catch (err) {
        const msg = err.response?.data?.message || err.response?.data?.error || err.message;
        const status = err.response?.status;
        if (status === 401) return { success: false, error: 'Token Whapi.Cloud invalide ou expiré. Reconfigurez dans Connexions.' };
        if (status === 402) return { success: false, error: 'Limite Whapi.Cloud atteinte. Passez au plan Premium.' };
        return { success: false, error: msg || 'Erreur Whapi.Cloud' };
    }
}

/**
 * Publie un statut image ou vidéo sur WhatsApp (via Whapi.Cloud)
 */
async function postMediaStatus(userId, media, caption = '', uploadDir = null) {
    const token = await getTokenForUser(userId);
    if (!token) {
        return { success: false, error: 'Configurez votre token Whapi.Cloud dans Connexions > WhatsApp > Statuts.' };
    }
    const dir = uploadDir || process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
    let mediaValue = null;
    let mimeType = media.mimetype || media.mime_type || 'image/jpeg';

    if (media.url && typeof media.url === 'string' && media.url.startsWith('http')) {
        mediaValue = media.url;
    } else if (media.path) {
        const filePath = path.isAbsolute(media.path) ? media.path : path.join(dir, media.path);
        if (fs.existsSync(filePath)) {
            const buf = fs.readFileSync(filePath);
            const b64 = buf.toString('base64');
            const ext = path.extname(filePath).toLowerCase();
            const mime = ext === '.png' ? 'image/png' : ext === '.mp4' || ext === '.mov' ? 'video/mp4' : 'image/jpeg';
            mimeType = media.mimetype || mime;
            mediaValue = `data:${mimeType};base64,${b64}`;
        }
    } else if (media.buffer && Buffer.isBuffer(media.buffer)) {
        const b64 = media.buffer.toString('base64');
        mediaValue = `data:${mimeType};base64,${b64}`;
    }

    if (!mediaValue) return { success: false, error: 'Média invalide (path, buffer ou url requis)' };

    try {
        const res = await axios.post(
            `${WHAPI_BASE}/messages/story/media`,
            { media: mediaValue, mime_type: mimeType, caption: caption || undefined },
            { headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }, timeout: 60000 }
        );
        return { success: true, data: res.data };
    } catch (err) {
        const msg = err.response?.data?.message || err.response?.data?.error || err.message;
        const status = err.response?.status;
        if (status === 401) return { success: false, error: 'Token Whapi.Cloud invalide ou expiré.' };
        if (status === 402) return { success: false, error: 'Limite Whapi.Cloud atteinte.' };
        if (status === 413) return { success: false, error: 'Fichier trop volumineux.' };
        return { success: false, error: msg || 'Erreur Whapi.Cloud' };
    }
}

/**
 * Publie un statut à partir du contenu (texte, image, vidéo)
 */
async function publishStatusFromContent(userId, content, uploadDir = null) {
    const { text = '', title = '', images = [], videos = [] } = content;
    const finalText = [title, text].filter(Boolean).join('\n\n').trim() || ' ';

    if (videos.length > 0) return postMediaStatus(userId, videos[0], finalText, uploadDir);
    if (images.length > 0) return postMediaStatus(userId, images[0], finalText, uploadDir);
    return postTextStatus(userId, finalText);
}

module.exports = {
    hasTokenForUser,
    hasSessionForUser,
    saveTokenForUser,
    removeTokenForUser,
    getTokenForUser,
    postTextStatus,
    postMediaStatus,
    publishStatusFromContent,
    isPartnerModeEnabled,
    createChannelForUser,
    getQRForToken,
    checkChannelHealth,
    getOrCreateChannelAndQR
};
