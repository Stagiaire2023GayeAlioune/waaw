/**
 * Adapter de publication pour WhatsApp Web (whatsapp-web.js)
 * Envoi de messages via scan QR - alternative à WhatsApp Business API
 * Documentation: https://wwebjs.dev/
 */
const BasePublicationAdapter = require('./basePublicationAdapter');
const path = require('path');
const fs = require('fs');
const whatsappWebSessionManager = require('../../services/whatsappWebSessionManager');
const mediaAdaptService = require('../../services/mediaAdaptService');

let MessageMedia;
try {
    MessageMedia = require('whatsapp-web.js').MessageMedia;
} catch (e) {
    MessageMedia = null;
}

class WhatsAppWebPublicationAdapter extends BasePublicationAdapter {
    constructor() {
        super('whatsapp_web');
    }

    normalizePhoneNumber(to) {
        if (!to || typeof to !== 'string') return to;
        const digits = to.replace(/\D/g, '');
        return digits || to;
    }

    canCombineVideoAndImages() {
        return true;
    }

    /**
     * Convertit l'audio en OGG/Opus pour messages vocaux WhatsApp (format requis pour lecture inline).
     * Utilise mediaAdaptService.convertAudioToOggOpus (même logique que le reste du projet).
     */
    async convertAudioToOggOpus(media) {
        const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../../uploads');
        let inputPath = null;
        if (media.path) {
            inputPath = path.isAbsolute(media.path) ? media.path : path.join(uploadDir, media.path);
        }
        if (!inputPath || !fs.existsSync(inputPath)) {
            if (media.buffer && Buffer.isBuffer(media.buffer)) {
                const ext = (media.mimetype || '').includes('ogg') ? '.ogg' : '.mp3';
                inputPath = path.join(uploadDir, `wa_audio_input_${Date.now()}${ext}`);
                fs.writeFileSync(inputPath, media.buffer);
            } else return null;
        }
        const ext = path.extname(inputPath) || '.mp3';
        const outPath = path.join(uploadDir, `wa_voice_${Date.now()}.ogg`);
        if (await mediaAdaptService.convertAudioToOggOpus(inputPath, outPath)) {
            return outPath;
        }
        return ext.toLowerCase() === '.ogg' ? inputPath : null;
    }

    /**
     * Délai entre chaque envoi (ms) pour éviter le rate limiting WhatsApp
     */
    static get SEND_DELAY_MS() {
        return 1800;
    }

    /**
     * Envoie le contenu à un seul destinataire (chatId)
     */
    async _sendToClient(client, chatId, content, options = {}) {
        const { text, title, images = [], videos = [], audios = [], documents = [] } = content;
        const finalText = this.buildTextWithTitle(text || '', title || '');

        if (audios.length > 0) {
            const oggPath = await this.convertAudioToOggOpus(audios[0]);
            const media = oggPath
                ? await this.loadMedia({ ...audios[0], path: oggPath, mimetype: 'audio/ogg' }, 'audio', true)
                : await this.loadMedia(audios[0], 'audio', true);
            delete media.filename;
            await client.sendMessage(chatId, media, { sendAudioAsVoice: true });
            return;
        }

        if (documents.length > 0) {
            const media = await this.loadMedia(documents[0], 'document');
            await client.sendMessage(chatId, media, { caption: finalText || '' });
            return;
        }

        if (videos.length > 0) {
            const media = await this.loadMedia(videos[0], 'video');
            await client.sendMessage(chatId, media, { caption: finalText || '' });
            if (images.length > 0) {
                for (const img of images) {
                    const imgMedia = await this.loadMedia(img, 'image');
                    await client.sendMessage(chatId, imgMedia);
                }
            }
            return;
        }

        if (images.length > 0) {
            const imgMedia = await this.loadMedia(images[0], 'image');
            await client.sendMessage(chatId, imgMedia, { caption: finalText || '' });
            for (let i = 1; i < images.length; i++) {
                const m = await this.loadMedia(images[i], 'image');
                await client.sendMessage(chatId, m);
            }
            return;
        }

        await client.sendMessage(chatId, finalText || ' ');
    }

    /**
     * Publie un contenu via WhatsApp Web (client whatsapp-web.js)
     * @param {Object} content - { text, title, images, videos, audios, documents }
     * @param {Object} options - { to: string|string[], userId }
     */
    async publish(content, options = {}) {
        try {
            const userId = options.userId;
            const toRaw = options.to;

            if (!userId) {
                throw new Error('userId requis pour WhatsApp Web');
            }
            if (!toRaw) {
                throw new Error('Numéro de téléphone destinataire requis');
            }

            const toList = Array.isArray(toRaw) ? toRaw : [toRaw];
            const normalizedList = toList
                .map(t => this.normalizePhoneNumber(typeof t === 'string' ? t : String(t || '')))
                .filter(n => n && n.length >= 10);

            if (normalizedList.length === 0) {
                throw new Error('Au moins un numéro destinataire valide requis (indicatif pays + numéro, ex. 33612345678)');
            }

            const client = whatsappWebSessionManager.getClientIfReady(userId);
            if (!client) {
                throw new Error('WhatsApp Web non connecté. Scannez le QR code dans l\'onglet Connexions.');
            }

            const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
            const sent = [];
            const failed = [];

            for (let i = 0; i < normalizedList.length; i++) {
                const num = normalizedList[i];
                const chatId = `${num}@c.us`;
                try {
                    await this._sendToClient(client, chatId, content);
                    sent.push(num);
                } catch (err) {
                    console.warn(`[WhatsApp Web] Échec envoi vers ${num}:`, err.message);
                    failed.push({ number: num, error: err.message });
                }
                if (i < normalizedList.length - 1) {
                    await delay(WhatsAppWebPublicationAdapter.SEND_DELAY_MS);
                }
            }

            if (failed.length === normalizedList.length) {
                const msg = failed.map(f => `${f.number}: ${f.error}`).join('; ');
                return {
                    success: false,
                    error: `Échec pour tous les destinataires. ${msg}`
                };
            }

            if (failed.length > 0) {
                const msg = failed.map(f => `${f.number}: ${f.error}`).join('; ');
                return {
                    success: true,
                    postId: `wa_${Date.now()}`,
                    url: null,
                    sentCount: sent.length,
                    failedCount: failed.length,
                    failedNumbers: failed.map(f => f.number),
                    warning: `Envoi partiel : ${sent.length} réussi(s), ${failed.length} échec(s). ${msg}`
                };
            }

            return {
                success: true,
                postId: `wa_${Date.now()}`,
                url: null,
                sentCount: sent.length
            };
        } catch (error) {
            console.error('[WhatsApp Web] Erreur publication:', error);
            return {
                success: false,
                error: error.message || 'Erreur lors de l\'envoi WhatsApp Web'
            };
        }
    }

    getMediaFilename(media, type) {
        const name = media.originalname || media.name || media.file_name || media.filename;
        if (name && typeof name === 'string' && name.trim()) return name.trim();
        if (media.path) {
            const base = path.basename(media.path);
            if (base && base !== 'undefined') return base;
        }
        const extByType = { image: 'jpg', video: 'mp4', audio: 'ogg', document: 'pdf' };
        return `fichier.${extByType[type] || 'bin'}`;
    }

    async loadMedia(media, type, asVoice = false) {
        if (!MessageMedia) {
            throw new Error('whatsapp-web.js non installé');
        }
        const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../../uploads');
        const filename = asVoice ? null : this.getMediaFilename(media, type);
        const audioMime = (media.mimetype || media.mime_type || '').toLowerCase();
        const mimeForAudio = audioMime.includes('ogg') || audioMime.includes('opus') ? 'audio/ogg' : 'audio/mpeg';
        let filePath = null;
        if (media.path) {
            filePath = path.isAbsolute(media.path) ? media.path : path.join(uploadDir, media.path);
        }
        if (filePath && fs.existsSync(filePath)) {
            const msgMedia = MessageMedia.fromFilePath(filePath);
            if (asVoice) {
                delete msgMedia.filename;
                if (path.extname(filePath).toLowerCase() === '.ogg') msgMedia.mimetype = 'audio/ogg';
            } else if (!msgMedia.filename || msgMedia.filename === 'undefined') {
                msgMedia.filename = filename;
            }
            return msgMedia;
        }
        if (media.buffer && Buffer.isBuffer(media.buffer)) {
            let mimetype = type === 'audio' ? mimeForAudio : (type === 'image' ? 'image/jpeg' : type === 'video' ? 'video/mp4' : 'application/octet-stream');
            if (type === 'audio' && asVoice && (mimetype.includes('ogg') || mimetype.includes('opus'))) {
                mimetype = 'audio/ogg';
            }
            const filesize = media.size || media.buffer.length;
            return new MessageMedia(mimetype, media.buffer.toString('base64'), filename, filesize);
        }
        throw new Error('Média invalide (path ou buffer requis)');
    }

    async delete() {
        return false;
    }

    async getAnalytics() {
        return { likes: 0, comments: 0, views: 0, shares: 0 };
    }

    validateContent(content) {
        const errors = [];
        if (content.text && content.text.length > 4096) {
            errors.push('Texte trop long (max 4096 caractères)');
        }
        return { valid: errors.length === 0, errors, warnings: [] };
    }
}

module.exports = WhatsAppWebPublicationAdapter;
