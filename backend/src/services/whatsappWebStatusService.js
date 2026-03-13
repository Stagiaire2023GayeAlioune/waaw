/**
 * Service de publication des statuts WhatsApp via whatsapp-web.js 1.34+
 * Même session que les messages (1 seul QR) - utilise le client WhatsApp Web existant.
 * Envoi vers status@broadcast.
 */
const path = require('path');
const fs = require('fs');
const whatsappWebSessionManager = require('./whatsappWebSessionManager');

const STATUS_JID = 'status@broadcast';

let MessageMedia;
try {
    const wwebjs = require('whatsapp-web.js');
    MessageMedia = wwebjs.MessageMedia;
} catch (e) {
    MessageMedia = null;
}

/**
 * Vérifie si l'utilisateur a une session WhatsApp Web (messages + statuts = même session)
 */
function hasSessionForUser(userId) {
    return whatsappWebSessionManager.hasStoredSession(userId) ||
        (whatsappWebSessionManager.clients.get(userId)?.status === 'ready');
}

/**
 * Publie un statut texte sur WhatsApp (via whatsapp-web.js)
 */
async function postTextStatus(userId, caption) {
    const client = whatsappWebSessionManager.getClientIfReady(userId);
    if (!client) {
        return { success: false, error: 'Session WhatsApp Web non connectée. Connectez votre numéro dans l\'onglet Connexions.' };
    }
    try {
        await client.sendMessage(STATUS_JID, caption || ' ');
        return { success: true };
    } catch (err) {
        console.warn('[WhatsApp Web Status] postTextStatus:', err.message);
        return { success: false, error: err.message || 'Erreur publication statut' };
    }
}

/**
 * Publie un statut image, vidéo ou audio sur WhatsApp (via whatsapp-web.js)
 * Supporte path (fichier sur disque) ou buffer (données en mémoire)
 */
async function postMediaStatus(userId, media, caption = '', uploadDir = null) {
    const client = whatsappWebSessionManager.getClientIfReady(userId);
    if (!client) {
        return { success: false, error: 'Session WhatsApp Web non connectée. Connectez votre numéro pour les statuts.' };
    }

    const dir = uploadDir || process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
    let messageMedia = null;

    try {
        if (!MessageMedia) {
            throw new Error('whatsapp-web.js non installé');
        }

        // 1. Depuis buffer (priorité : données déjà en mémoire)
        if (media.buffer && Buffer.isBuffer(media.buffer) && media.buffer.length > 0) {
            const ext = media.path ? path.extname(media.path).toLowerCase() : '';
            const defaultMime = /\.(mp3|ogg|m4a|aac|wav|opus)$/.test(ext) ? 'audio/mpeg' : 'image/jpeg';
            const mimetype = media.mimetype || media.mime_type || defaultMime;
            messageMedia = new MessageMedia(mimetype, media.buffer.toString('base64'), media.filename || null, media.size || media.buffer.length);
        }
        // 2. Depuis path (fichier sur disque)
        else if (media.path) {
            const filePath = path.isAbsolute(media.path) ? media.path : path.join(dir, media.path);
            if (fs.existsSync(filePath)) {
                messageMedia = await MessageMedia.fromFilePath(filePath);
            }
        }
        // 3. file_path (alias utilisé par certains adapters)
        else if (media.file_path) {
            const filePath = path.isAbsolute(media.file_path) ? media.file_path : path.join(dir, media.file_path);
            if (fs.existsSync(filePath)) {
                messageMedia = await MessageMedia.fromFilePath(filePath);
            }
        }

        if (!messageMedia) {
            return { success: false, error: 'Média invalide (path ou buffer requis). Vérifiez que le fichier existe.' };
        }

        const options = caption ? { caption } : {};
        await client.sendMessage(STATUS_JID, messageMedia, options);
        return { success: true };
    } catch (err) {
        console.warn('[WhatsApp Web Status] postMediaStatus:', err.message);
        return { success: false, error: err.message || 'Erreur publication statut média' };
    }
}

/**
 * Publie des statuts à partir du contenu de publication (texte, images, vidéos, audios)
 * Chaque média = 1 statut séparé (comme les stories WhatsApp).
 * Ordre : vidéos, images, audios, puis texte si aucun média.
 * @param {number} userId - waawUserId
 * @param {Object} content - { text, title, images, videos, audios }
 * @param {string} uploadDir - Répertoire des uploads
 * @returns {Promise<{ success: boolean, error?: string, publishedCount?: number }>}
 */
async function publishStatusFromContent(userId, content, uploadDir = null) {
    const { text = '', title = '', images = [], videos = [], audios = [] } = content;
    const finalText = [title, text].filter(Boolean).join('\n\n').trim() || ' ';

    const mediaItems = [...videos, ...images, ...audios];
    let lastError = null;
    let publishedCount = 0;

    for (let i = 0; i < mediaItems.length; i++) {
        const caption = i === 0 ? finalText : ''; // Légende sur le premier média uniquement
        const res = await postMediaStatus(userId, mediaItems[i], caption, uploadDir);
        if (res.success) {
            publishedCount++;
        } else {
            lastError = res.error;
            if (mediaItems.length > 1) {
                console.warn(`[WhatsApp Web Status] Statut ${i + 1}/${mediaItems.length} échoué:`, res.error);
            } else {
                return res;
            }
        }
    }

    if (publishedCount > 0) {
        return { success: true, publishedCount };
    }
    if (mediaItems.length > 0 && lastError) {
        return { success: false, error: lastError };
    }

    return postTextStatus(userId, finalText);
}

module.exports = {
    hasSessionForUser,
    postTextStatus,
    postMediaStatus,
    publishStatusFromContent
};
