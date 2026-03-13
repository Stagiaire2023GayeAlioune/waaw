const BasePublicationAdapter = require('./basePublicationAdapter');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');

/**
 * Adapter de publication pour Telegram
 * Documentation: https://core.telegram.org/bots/api
 * - sendMessage: texte
 * - sendPhoto: images (max 10 MB)
 * - sendVideo: vidéos (max 50 MB)
 * - sendDocument: documents
 * - sendMediaGroup: album (jusqu'à 10 médias)
 */
class TelegramPublicationAdapter extends BasePublicationAdapter {
    constructor() {
        super('telegram');
        this.botToken = process.env.TELEGRAM_BOT_TOKEN;
        this.apiBaseUrl = this.botToken ? `https://api.telegram.org/bot${this.botToken}` : null;
        this.maxTextLength = 4096;
        this.maxCaptionLength = 1024;
        this.maxPhotoSize = 10 * 1024 * 1024;   // 10 MB
        this.maxVideoSize = 50 * 1024 * 1024;   // 50 MB
        this.maxDocumentSize = 50 * 1024 * 1024; // 50 MB
    }

    validateContent(content) {
        const errors = [];
        const warnings = [];
        const text = (content.text || '').trim();
        const images = content.images || [];
        const videos = content.videos || [];

        if (text.length > this.maxTextLength) {
            errors.push(`Le texte ne doit pas dépasser ${this.maxTextLength} caractères (actuel: ${text.length}).`);
        }

        if (images.length > 10) {
            errors.push('Telegram accepte au maximum 10 photos dans un album.');
        }

        if (videos.length > 1 && images.length > 0) {
            warnings.push('Telegram : une seule vidéo ou un album d\'images par message. Vidéo et images seront publiés séparément.');
        }

        return { valid: errors.length === 0, errors, warnings };
    }

    canCombineVideoAndImages() {
        return false;
    }

    async publish(content, options = {}) {
        const channelId = options.channelId || options.channel;
        if (!channelId) {
            throw new Error('Telegram nécessite un canal (channelId). Sélectionnez un canal dans les options de publication.');
        }

        const botToken = process.env.TELEGRAM_BOT_TOKEN;
        if (!botToken) {
            throw new Error('Token bot Telegram manquant (TELEGRAM_BOT_TOKEN). Reconnectez Telegram.');
        }

        const apiUrl = `https://api.telegram.org/bot${botToken}`;
        const text = this.buildTextWithTitle(content.text || '', content.title || '');
        const images = content.images || [];
        const videos = content.videos || [];

        try {
            let postId = null;
            let messageId = null;

            if (images.length > 0 && videos.length === 0) {
                if (images.length === 1) {
                    const res = await this.sendPhoto(apiUrl, channelId, images[0], text);
                    messageId = res.message_id;
                    postId = `${channelId}:${messageId}`;
                } else {
                    const res = await this.sendMediaGroup(apiUrl, channelId, images, text);
                    messageId = res?.[0]?.message_id;
                    postId = `${channelId}:${messageId}`;
                }
            } else if (videos.length > 0 && images.length === 0) {
                const video = videos[0];
                const res = await this.sendVideo(apiUrl, channelId, video, text);
                messageId = res.message_id;
                postId = `${channelId}:${messageId}`;
            } else if (videos.length > 0 && images.length > 0) {
                const video = videos[0];
                const res = await this.sendVideo(apiUrl, channelId, video, text);
                messageId = res.message_id;
                postId = `${channelId}:${messageId}`;
            } else {
                const res = await this.sendMessage(apiUrl, channelId, text || '(message sans texte)');
                messageId = res.message_id;
                postId = `${channelId}:${messageId}`;
            }

            const postUrl = channelId.toString().startsWith('-100')
                ? `https://t.me/c/${channelId.toString().replace('-100', '')}`
                : `https://t.me/${channelId}`;

            return { success: true, postId, url: postUrl };
        } catch (error) {
            const errMsg = error.response?.data?.description || error.message;
            console.error('Telegram publish error:', errMsg);
            if (errMsg.includes('chat not found') || errMsg.includes('CHAT_NOT_FOUND')) {
                throw new Error('Canal introuvable. Le bot doit être admin du canal. Ajoutez-le avec les droits de publication.');
            }
            if (errMsg.includes('not enough rights')) {
                throw new Error('Le bot n\'a pas les droits de publication dans ce canal. Donnez-lui les droits d\'administrateur.');
            }
            throw new Error(`Publication Telegram échouée: ${errMsg}`);
        }
    }

    async sendMessage(apiUrl, chatId, text) {
        const caption = text.length > this.maxCaptionLength ? text.substring(0, this.maxCaptionLength - 3) + '...' : text;
        const res = await axios.post(`${apiUrl}/sendMessage`, {
            chat_id: chatId,
            text: caption || '(message)',
            parse_mode: 'HTML',
            disable_web_page_preview: false
        });
        return res.data.result;
    }

    async sendPhoto(apiUrl, chatId, file, caption) {
        const cap = (caption || '').substring(0, this.maxCaptionLength);
        const form = new FormData();
        form.append('chat_id', chatId);
        form.append('caption', cap);
        form.append('parse_mode', 'HTML');
        if (file.buffer) {
            form.append('photo', Buffer.isBuffer(file.buffer) ? file.buffer : Buffer.from(file.buffer), {
                filename: file.name || file.fileName || 'photo.jpg'
            });
        } else if (file.path && fs.existsSync(file.path)) {
            form.append('photo', fs.createReadStream(file.path), {
                filename: file.name || 'photo.jpg'
            });
        } else {
            throw new Error('Fichier image invalide');

        }
        const res = await axios.post(`${apiUrl}/sendPhoto`, form, {
            headers: form.getHeaders(),
            maxBodyLength: Infinity
        });
        return res.data.result;
    }

    async sendVideo(apiUrl, chatId, file, caption) {
        const cap = (caption || '').substring(0, this.maxCaptionLength);
        const form = new FormData();
        form.append('chat_id', chatId);
        form.append('caption', cap);
        form.append('parse_mode', 'HTML');
        if (file.buffer) {
            form.append('video', Buffer.isBuffer(file.buffer) ? file.buffer : Buffer.from(file.buffer), {
                filename: file.name || file.fileName || 'video.mp4'
            });
        } else if (file.path && fs.existsSync(file.path)) {
            form.append('video', fs.createReadStream(file.path), {
                filename: file.name || 'video.mp4'
            });
        } else {
            throw new Error('Fichier vidéo invalide');
        }
        const res = await axios.post(`${apiUrl}/sendVideo`, form, {
            headers: form.getHeaders(),
            maxBodyLength: Infinity,
            maxContentLength: Infinity
        });
        return res.data.result;
    }

    async sendMediaGroup(apiUrl, chatId, images, caption) {
        const cap = (caption || '').substring(0, this.maxCaptionLength);
        const form = new FormData();
        form.append('chat_id', chatId);
        form.append('caption', cap);
        form.append('parse_mode', 'HTML');
        const media = [];
        images.forEach((img, i) => {
            const attachName = `photo_${i}`;
            if (img.buffer) {
                form.append(attachName, Buffer.isBuffer(img.buffer) ? img.buffer : Buffer.from(img.buffer), {
                    filename: img.name || `photo_${i}.jpg`
                });
            } else if (img.path && fs.existsSync(img.path)) {
                form.append(attachName, fs.createReadStream(img.path), { filename: img.name || `photo_${i}.jpg` });
            }
            media.push({ type: 'photo', media: `attach://${attachName}` });
        });
        form.append('media', JSON.stringify(media));
        const res = await axios.post(`${apiUrl}/sendMediaGroup`, form, {
            headers: form.getHeaders(),
            maxBodyLength: Infinity
        });
        return res.data.result;
    }

    async delete(postId, accessToken) {
        const [chatId, messageId] = String(postId).split(':');
        if (!chatId || !messageId) return false;
        const token = accessToken || process.env.TELEGRAM_BOT_TOKEN;
        if (!token) return false;
        try {
            await axios.post(`https://api.telegram.org/bot${token}/deleteMessage`, {
                chat_id: chatId,
                message_id: parseInt(messageId, 10)
            });
            return true;
        } catch (e) {
            return false;
        }
    }

    async getAnalytics(postId, accessToken) {
        return { likes: 0, views: 0, comments: 0 };
    }
}

module.exports = TelegramPublicationAdapter;
