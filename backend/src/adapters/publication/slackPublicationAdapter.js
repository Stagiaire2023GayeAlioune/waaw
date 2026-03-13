const BasePublicationAdapter = require('./basePublicationAdapter');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');

/**
 * Adapter de publication pour Slack
 * Documentation: https://api.slack.com/methods/chat.postMessage
 * Upload de fichiers: files.getUploadURLExternal + POST vers upload_url + files.completeUploadExternal
 * (files.upload est déprécié et renvoie method_deprecated)
 */
class SlackPublicationAdapter extends BasePublicationAdapter {
    constructor() {
        super('slack');
        this.apiBaseUrl = 'https://slack.com/api';
        this.maxTextLength = 40000; // Slack limite officielle
        this.recommendedTextLength = 4000; // Recommandé pour lisibilité
        this.maxFileSize = 5 * 1024 * 1024; // 5 Mo par fichier (limite Slack free)
    }

    validateContent(content) {
        const errors = [];
        const warnings = [];
        const text = (content.text || '').trim();
        const images = content.images || [];
        const videos = content.videos || [];

        if (text.length > this.maxTextLength) {
            errors.push(`Le texte ne doit pas dépasser ${this.maxTextLength} caractères (actuel: ${text.length}).`);
        } else if (text.length > this.recommendedTextLength) {
            warnings.push(`Pour une meilleure lisibilité, gardez le message sous ${this.recommendedTextLength} caractères.`);
        }

        if (images.length > 10) {
            errors.push('Slack accepte au maximum 10 fichiers par message.');
        }

        if (videos.length > 1) {
            errors.push('Un seul fichier vidéo par message.');
        }

        return {
            valid: errors.length === 0,
            errors,
            warnings
        };
    }

    /**
     * Publie un message (et éventuellement des fichiers) sur un canal Slack
     * @param {Object} content - { text, title?, images: [], videos: [], accessToken }
     * @param {Object} options - { channelId: string (requis) }
     */
    async publish(content, options = {}) {
        const channelId = options.channelId || options.channel;
        if (!channelId) {
            throw new Error('Slack nécessite un canal (channelId). Sélectionnez un canal dans les options de publication.');
        }

        const accessToken = content.accessToken;
        if (!accessToken) {
            throw new Error('Token Slack manquant. Reconnectez votre workspace Slack.');
        }

        const text = this.buildTextWithTitle(content.text || '', content.title || '');
        const headers = {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json; charset=utf-8'
        };

        try {
            let postId = null;
            let messageTs = null;

            // 1) Envoyer le message texte (obligatoire pour chat.postMessage)
            const postPayload = {
                channel: channelId,
                text: text || '(message sans texte)'
            };

            const postResponse = await axios.post(
                `${this.apiBaseUrl}/chat.postMessage`,
                postPayload,
                { headers }
            );

            if (!postResponse.data.ok) {
                throw new Error(postResponse.data.error || 'chat.postMessage failed');
            }

            messageTs = postResponse.data.message?.ts || postResponse.data.ts;
            postId = `${channelId}:${messageTs}`;

            // 2) Envoyer les images/fichiers si présents
            const files = [...(content.images || []), ...(content.videos || [])];
            for (const file of files) {
                await this.uploadFileToChannel(accessToken, channelId, file, messageTs);
            }

            // 3) Récupérer le permalink (lien direct vers le message) pour "Ouvrir le post" dans l'historique
            let permalink = postResponse.data.message?.permalink || null;
            if (!permalink && channelId && messageTs) {
                try {
                    const permRes = await axios.get(`${this.apiBaseUrl}/chat.getPermalink`, {
                        params: { channel: channelId, message_ts: messageTs },
                        headers
                    });
                    if (permRes.data?.ok && permRes.data.permalink) {
                        permalink = permRes.data.permalink;
                    }
                } catch (e) {
                    console.warn('Slack getPermalink:', e.response?.data?.error || e.message);
                }
            }

            return {
                success: true,
                postId,
                url: permalink || undefined
            };
        } catch (error) {
            const errMsg = error.response?.data?.error || error.message;
            console.error('Slack publish error:', errMsg);
            if (errMsg === 'not_in_channel') {
                throw new Error('Le bot n\'est pas membre du canal. Invitez-le dans le canal Slack avec /invite @NomDuBot puis réessayez.');
            }
            throw new Error(`Publication Slack échouée: ${errMsg}`);
        }
    }

    /**
     * Upload un fichier vers un canal Slack (nouveau flux: getUploadURLExternal + completeUploadExternal)
     * files.upload est déprécié et renvoie method_deprecated.
     */
    async uploadFileToChannel(accessToken, channelId, file, threadTs = null) {
        const filename = file.name || file.fileName || 'file';
        let fileBuffer;
        if (file.buffer) {
            fileBuffer = Buffer.isBuffer(file.buffer) ? file.buffer : Buffer.from(file.buffer);
        } else if (file.path && fs.existsSync(file.path)) {
            fileBuffer = fs.readFileSync(file.path);
        } else {
            throw new Error('Fichier invalide (path ou buffer requis)');
        }
        const length = fileBuffer.length;

        // 1) Obtenir l’URL d’upload (files.getUploadURLExternal)
        const getUrlForm = new FormData();
        getUrlForm.append('filename', filename);
        getUrlForm.append('length', String(length));

        const getUrlResponse = await axios.post(
            `${this.apiBaseUrl}/files.getUploadURLExternal`,
            getUrlForm,
            {
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    ...getUrlForm.getHeaders()
                },
                maxContentLength: Infinity,
                maxBodyLength: Infinity
            }
        );

        if (!getUrlResponse.data.ok) {
            const err = getUrlResponse.data.error || 'files.getUploadURLExternal failed';
            if (err === 'not_in_channel') {
                throw new Error('Le bot n\'est pas membre du canal. Invitez-le dans le canal Slack avec /invite @NomDuBot puis réessayez.');
            }
            throw new Error(err);
        }

        const { upload_url: uploadUrl, file_id: fileId } = getUrlResponse.data;
        if (!uploadUrl || !fileId) {
            throw new Error('Réponse getUploadURLExternal invalide (upload_url ou file_id manquant)');
        }

        // 2) Envoyer le fichier en binaire vers l’URL
        const uploadResponse = await axios.post(uploadUrl, fileBuffer, {
            headers: { 'Content-Type': 'application/octet-stream' },
            maxContentLength: Infinity,
            maxBodyLength: Infinity,
            validateStatus: (status) => status >= 200 && status < 300
        });

        if (uploadResponse.status !== 200) {
            throw new Error(`Upload fichier vers Slack échoué (HTTP ${uploadResponse.status})`);
        }

        // 3) Finaliser et partager dans le canal (files.completeUploadExternal)
        const completeForm = new FormData();
        completeForm.append('files', JSON.stringify([{ id: fileId, title: filename }]));
        completeForm.append('channel_id', channelId);
        if (threadTs) {
            completeForm.append('thread_ts', threadTs);
        }

        const completeResponse = await axios.post(
            `${this.apiBaseUrl}/files.completeUploadExternal`,
            completeForm,
            {
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    ...completeForm.getHeaders()
                },
                maxContentLength: Infinity,
                maxBodyLength: Infinity
            }
        );

        if (!completeResponse.data.ok) {
            const err = completeResponse.data.error || 'files.completeUploadExternal failed';
            if (err === 'not_in_channel') {
                throw new Error('Le bot n\'est pas membre du canal. Invitez-le dans le canal Slack avec /invite @NomDuBot puis réessayez.');
            }
            throw new Error(err);
        }
        return completeResponse.data;
    }

    async delete(postId, accessToken) {
        if (!postId || !accessToken) {
            throw new Error('postId et accessToken requis pour supprimer un message Slack.');
        }

        const [channel, ts] = postId.includes(':') ? postId.split(':') : [null, postId];
        if (!channel || !ts) {
            throw new Error('postId Slack doit être au format channelId:ts');
        }

        try {
            const response = await axios.post(
                `${this.apiBaseUrl}/chat.delete`,
                { channel, ts },
                {
                    headers: {
                        'Authorization': `Bearer ${accessToken}`,
                        'Content-Type': 'application/json'
                    }
                }
            );

            if (!response.data.ok) {
                throw new Error(response.data.error || 'chat.delete failed');
            }
            return true;
        } catch (error) {
            const errMsg = error.response?.data?.error || error.message;
            console.error('Slack delete error:', errMsg);
            throw new Error(`Suppression Slack échouée: ${errMsg}`);
        }
    }

    async getAnalytics(postId, accessToken) {
        // Slack n'expose pas d'analytics simples via l'API pour un message
        return {
            likes: 0,
            views: 0,
            comments: 0,
            shares: 0
        };
    }
}

module.exports = SlackPublicationAdapter;
