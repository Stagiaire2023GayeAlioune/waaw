/**
 * Service Baileys pour publier des statuts WhatsApp (stories)
 * Chaque utilisateur publie sur son propre numéro (session par userId)
 * Utilisé en complément de whatsapp-web.js qui ne supporte pas les statuts.
 */
const path = require('path');
const fs = require('fs');
const baileysStatusSessionManager = require('./baileysStatusSessionManager');

const STATUS_JID = 'status@broadcast';

function isConfigured() {
    return true; // Baileys est toujours "configuré" - la connexion se fait par utilisateur
}

/**
 * Vérifie si l'utilisateur a une session Baileys pour les statuts
 */
function hasSessionForUser(userId) {
    return baileysStatusSessionManager.hasStoredSession(userId) ||
        (baileysStatusSessionManager.clients.get(userId)?.status === 'ready');
}

/**
 * Publie un statut texte sur WhatsApp (via Baileys)
 * @param {number} userId - waawUserId
 * @param {string} caption - Texte du statut
 * @param {Object} options - { backgroundColor, fontType }
 * @returns {Promise<{ success: boolean, error?: string }>}
 */
async function postTextStatus(userId, caption, options = {}) {
    const sock = baileysStatusSessionManager.getSockIfReady(userId);
    if (!sock) {
        return { success: false, error: 'Session Baileys non connectée. Connectez votre numéro pour les statuts dans l\'onglet Connexions.' };
    }
    try {
        await sock.sendMessage(STATUS_JID, { text: caption || ' ' }, {
            backgroundColor: options.backgroundColor || '#FF000000',
            font: options.fontType === 'SYSTEM_TEXT' ? 1 : (options.fontType === 'FB_SCRIPT' ? 2 : 0),
            statusJidList: [], // Vide = visible par tous les contacts (selon certaines versions)
            broadcast: true
        });
        return { success: true };
    } catch (err) {
        console.warn('[Baileys Status] postTextStatus:', err.message);
        return { success: false, error: err.message || 'Erreur publication statut' };
    }
}

/**
 * Publie un statut image ou vidéo sur WhatsApp (via Baileys)
 * @param {number} userId - waawUserId
 * @param {Object} media - { path, buffer, mimetype }
 * @param {string} caption - Légende optionnelle
 * @param {string} uploadDir - Répertoire des uploads
 * @returns {Promise<{ success: boolean, error?: string }>}
 */
async function postMediaStatus(userId, media, caption = '', uploadDir = null) {
    const sock = baileysStatusSessionManager.getSockIfReady(userId);
    if (!sock) {
        return { success: false, error: 'Session Baileys non connectée. Connectez votre numéro pour les statuts.' };
    }

    const dir = uploadDir || process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
    let mediaInput = null;
    const mimeType = media.mimetype || media.mime_type || 'image/jpeg';
    const isVideo = (mimeType || '').toLowerCase().startsWith('video/');

    if (media.buffer && Buffer.isBuffer(media.buffer) && media.buffer.length > 0) {
        mediaInput = media.buffer;
    } else if (media.path) {
        const filePath = path.isAbsolute(media.path) ? media.path : path.join(dir, media.path);
        if (fs.existsSync(filePath)) {
            try {
                mediaInput = fs.readFileSync(filePath);
            } catch (e) {
                return { success: false, error: 'Impossible de lire le fichier média: ' + (e.message || '') };
            }
        }
    }

    if (!mediaInput) {
        return { success: false, error: 'Média invalide (path ou buffer requis)' };
    }

    try {
        const content = isVideo
            ? { video: mediaInput, caption: caption || undefined }
            : { image: mediaInput, caption: caption || undefined };
        await sock.sendMessage(STATUS_JID, content, {
            statusJidList: [],
            broadcast: true
        });
        return { success: true };
    } catch (err) {
        console.warn('[Baileys Status] postMediaStatus:', err.message);
        return { success: false, error: err.message || 'Erreur publication statut média' };
    }
}

/**
 * Publie un statut à partir du contenu de publication (texte, image, vidéo)
 * @param {number} userId - waawUserId
 * @param {Object} content - { text, title, images, videos }
 * @param {string} uploadDir - Répertoire des uploads
 * @returns {Promise<{ success: boolean, error?: string }>}
 */
async function publishStatusFromContent(userId, content, uploadDir = null) {
    const { text = '', title = '', images = [], videos = [] } = content;
    const finalText = [title, text].filter(Boolean).join('\n\n').trim() || ' ';

    if (videos.length > 0) {
        return postMediaStatus(userId, videos[0], finalText, uploadDir);
    }
    if (images.length > 0) {
        return postMediaStatus(userId, images[0], finalText, uploadDir);
    }
    return postTextStatus(userId, finalText);
}

module.exports = {
    isConfigured,
    hasSessionForUser,
    postTextStatus,
    postMediaStatus,
    publishStatusFromContent
};
