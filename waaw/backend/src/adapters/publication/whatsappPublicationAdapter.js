const BasePublicationAdapter = require('./basePublicationAdapter');
const axios = require('axios');
const FormData = require('form-data');
const path = require('path');
const mediaAdaptService = require('../../services/mediaAdaptService');

/**
 * Adapter de publication pour WhatsApp Business
 * Documentation: https://developers.facebook.com/docs/whatsapp/cloud-api/guides/send-messages
 * Note: WhatsApp Business utilise l'API Cloud API ou On-Premises API
 */
class WhatsAppPublicationAdapter extends BasePublicationAdapter {
    constructor() {
        super('whatsapp');
        this.apiBaseUrl = 'https://graph.facebook.com/v18.0';
    }
    
    /**
     * Normalise le numéro destinataire pour l'API WhatsApp.
     * L'API attend uniquement des chiffres au format international (ex. 33612345678).
     * On supprime espaces, tirets, points et le préfixe +.
     */
    normalizePhoneNumber(to) {
        if (!to || typeof to !== 'string') return to;
        const digits = to.replace(/\D/g, '');
        return digits || to;
    }
    
    /**
     * WhatsApp permet d'envoyer vidéo + images (en messages séparés)
     * Mais on considère que c'est "combinable" car on peut les envoyer ensemble
     */
    canCombineVideoAndImages() {
        return true; // On les envoie en messages séparés mais c'est géré automatiquement
    }
    
    /**
     * Envoie un message WhatsApp Business
     * @param {Object} content - { text, images, videos, audios, documents, whatsappTemplate, whatsappInteractive, whatsappReaction, whatsappLocation, accessToken }
     * @param {Object} options - { phoneNumberId, to, whatsappTemplate? }
     */
    async publish(content, options = {}) {
        try {
            const { text, title, images = [], videos = [], audios = [], documents = [], accessToken } = content;
            const { phoneNumberId, to, whatsappTemplate } = options;
            
            if (!phoneNumberId) {
                throw new Error('Phone Number ID requis pour WhatsApp Business');
            }
            
            if (!to) {
                throw new Error('Numéro de téléphone destinataire requis');
            }
            
            const normalizedTo = this.normalizePhoneNumber(to);
            console.log(`[WhatsApp] Numéro destinataire original: "${to}" → normalisé: "${normalizedTo}"`);
            if (normalizedTo.length < 10) {
                throw new Error('Numéro destinataire invalide : indiquez l\'indicatif pays + numéro (ex. 33612345678)');
            }
            // Vérifier que le numéro commence par un indicatif pays (au moins 2 chiffres)
            if (normalizedTo.length < 10 || normalizedTo.length > 15) {
                console.warn(`[WhatsApp] ⚠️ Numéro normalisé suspect: "${normalizedTo}" (longueur: ${normalizedTo.length}). Format attendu: indicatif pays (1-3 chiffres) + numéro (7-12 chiffres)`);
            }
            const optionsNormalized = { ...options, to: normalizedTo };
            
            // 1) Message template (livrable immédiatement même hors fenêtre 24h)
            const templateToUse = whatsappTemplate || content.whatsappTemplate;
            if (templateToUse && templateToUse.name) {
                return await this.sendTemplateMessage(accessToken, phoneNumberId, normalizedTo, templateToUse);
            }
            
            // 2) Réaction à un message
            if (content.whatsappReaction && content.whatsappReaction.message_id) {
                return await this.sendReaction(accessToken, phoneNumberId, normalizedTo, content.whatsappReaction);
            }
            
            // 3) Localisation
            if (content.whatsappLocation && content.whatsappLocation.latitude != null) {
                return await this.sendLocation(accessToken, phoneNumberId, normalizedTo, content.whatsappLocation);
            }
            
            // 4) Message interactif (boutons, liste, CTA URL)
            if (content.whatsappInteractive) {
                return await this.sendInteractive(accessToken, phoneNumberId, normalizedTo, content.whatsappInteractive);
            }
            
            // 5) Audio
            if (audios.length > 0) {
                return await this.sendAudioMessage(audios[0], accessToken, phoneNumberId, normalizedTo);
            }
            
            // 6) Document
            if (documents.length > 0) {
                const caption = this.buildTextWithTitle(text, title);
                return await this.sendDocumentMessage(caption, documents[0], accessToken, phoneNumberId, normalizedTo);
            }
            
            // Construire le texte final avec titre si disponible
            const finalText = this.buildTextWithTitle(text, title);
            
            // Si plusieurs vidéos, publier en plusieurs messages
            if (videos.length > 1) {
                console.log(`WhatsApp: Publication de ${videos.length} vidéo(s) en messages séparés (WhatsApp limite à 1 vidéo par message)`);
                return await this.publishMultipleVideos(finalText, videos, images, content, optionsNormalized);
            }
            
            if (videos.length > 0 && images.length > 0) {
                console.log('WhatsApp: Publication avec vidéo + images (vidéo principale)');
                return await this.sendVideoWithImages(finalText, videos[0], images, accessToken, phoneNumberId, normalizedTo);
            } else if (videos.length > 0) {
                return await this.sendVideoMessage(finalText, videos[0], accessToken, phoneNumberId, normalizedTo);
            } else if (images.length > 0) {
                return await this.sendImageMessage(finalText, images[0], accessToken, phoneNumberId, normalizedTo);
            } else {
                return await this.sendTextMessage(finalText, accessToken, phoneNumberId, normalizedTo);
            }
            
        } catch (error) {
            console.error('[WhatsApp] ❌ Erreur publication:', error.response?.data || error.message);
            console.error('[WhatsApp] Détails erreur:', {
                status: error.response?.status,
                code: error.response?.data?.error?.code,
                subcode: error.response?.data?.error?.error_subcode,
                type: error.response?.data?.error?.type,
                message: error.response?.data?.error?.message
            });
            
            // Améliorer les messages d'erreur pour guider l'utilisateur
            let errorMessage = error.response?.data?.error?.message || error.message;
            
            // Erreur spécifique : message accepté mais non livré (hors fenêtre 24h)
            if (error.response?.data?.error?.code === 131047) {
                errorMessage = `Message non livré : Le destinataire ne vous a pas envoyé de message dans les 24 dernières heures. Utilisez un modèle (template) pour envoyer hors fenêtre 24h.`;
            }
            
            // Erreur : numéro non vérifié (compte de test)
            if (error.response?.data?.error?.code === 131026) {
                errorMessage = `Numéro non vérifié : Pour un compte de test, le numéro ${options.to} doit être ajouté à votre liste de numéros vérifiés dans Meta for Developers (max 5 numéros).`;
            }
            
            // Si l'erreur indique que le Phone Number ID n'existe pas
            if (error.response?.data?.error?.code === 100 && 
                error.response?.data?.error?.error_subcode === 33) {
                errorMessage = 'Configuration WhatsApp invalide. Veuillez reconnecter votre compte WhatsApp Business.';
            }
            
            return {
                success: false,
                error: errorMessage
            };
        }
    }
    
    /**
     * Envoie un message template (livrable immédiatement, hors fenêtre 24h)
     * @param {Object} template - { name, language: 'fr'|'en'|..., components: [{ type, parameters: [...] }] ou variables pour BODY }
     */
    async sendTemplateMessage(token, phoneNumberId, to, template) {
        const language = template.language || { code: 'fr' };
        const langObj = typeof language === 'string' ? { code: language } : language;
        const t = {
            name: template.name,
            language: langObj,
            components: template.components || []
        };
        if (template.bodyVariables && template.bodyVariables.length > 0 && t.components.length === 0) {
            t.components.push({
                type: 'body',
                parameters: template.bodyVariables.map(v => ({ type: 'text', text: String(v) }))
            });
        }
        if (template.headerVariables && template.headerVariables.length > 0) {
            const header = t.components.find(c => c.type === 'header') || { type: 'header', parameters: [] };
            header.parameters = template.headerVariables.map(v => ({ type: 'text', text: String(v) }));
            if (!t.components.find(c => c.type === 'header')) t.components.push(header);
        }
        if (template.buttonVariables && template.buttonVariables && template.buttonVariables.length > 0) {
            const btn = t.components.find(c => c.type === 'button');
            if (btn && btn.sub_type === 'url') {
                btn.parameters = [{ type: 'text', text: String(template.buttonVariables[0]) }];
            }
        }
        const response = await axios.post(
            `${this.apiBaseUrl}/${phoneNumberId}/messages`,
            {
                messaging_product: 'whatsapp',
                to: to,
                type: 'template',
                template: t
            },
            {
                headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
                timeout: 30000
            }
        );
        return { success: true, postId: response.data.messages[0].id, url: null };
    }
    
    /**
     * Envoie une réaction (emoji) à un message
     */
    async sendReaction(token, phoneNumberId, to, reaction) {
        const messageId = reaction.message_id;
        const emoji = reaction.emoji || '👍';
        const response = await axios.post(
            `${this.apiBaseUrl}/${phoneNumberId}/messages`,
            {
                messaging_product: 'whatsapp',
                to: to,
                type: 'reaction',
                reaction: { message_id: messageId, emoji }
            },
            {
                headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
                timeout: 10000
            }
        );
        return { success: true, postId: response.data.messages[0].id, url: null };
    }
    
    /**
     * Envoie une localisation
     */
    async sendLocation(token, phoneNumberId, to, location) {
        const payload = {
            messaging_product: 'whatsapp',
            to: to,
            type: 'location',
            location: {
                latitude: location.latitude,
                longitude: location.longitude
            }
        };
        if (location.name) payload.location.name = location.name;
        if (location.address) payload.location.address = location.address;
        const response = await axios.post(
            `${this.apiBaseUrl}/${phoneNumberId}/messages`,
            payload,
            {
                headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
                timeout: 15000
            }
        );
        return { success: true, postId: response.data.messages[0].id, url: null };
    }
    
    /**
     * Envoie un message interactif (boutons, liste, CTA URL)
     * interactive: { type: 'button'|'list'|'cta_url', body, buttons: [{id, title}] | list: {button, sections} | action: {name, url} }
     */
    async sendInteractive(token, phoneNumberId, to, interactive) {
        let content = {
            type: interactive.type,
            body: { text: interactive.body || '' }
        };
        if (interactive.type === 'button' && interactive.buttons && interactive.buttons.length > 0) {
            content.buttons = interactive.buttons.slice(0, 3).map(b => ({ type: 'reply', reply: { id: (b.id || b.title).replace(/\s/g, '_').slice(0, 256), title: (b.title || b.id).slice(0, 20) } }));
        } else if (interactive.type === 'list' && interactive.action) {
            content.action = {
                button: interactive.action.button || 'Voir les options',
                sections: interactive.action.sections || [{ title: 'Section', rows: interactive.buttons || interactive.rows || [] }]
            };
            content.action.sections = content.action.sections.map(sec => ({
                title: (sec.title || 'Option').slice(0, 24),
                rows: (sec.rows || []).slice(0, 10).map(r => ({
                    id: (r.id || r.title).replace(/\s/g, '_').slice(0, 256),
                    title: (r.title || r.id).slice(0, 24),
                    description: (r.description || '').slice(0, 72)
                }))
            }));
        } else if ((interactive.type === 'cta_url' || interactive.type === 'button') && interactive.action && interactive.action.url) {
            content.type = 'cta_url';
            content.action = {
                name: 'cta_url',
                parameters: {
                    display_text: (interactive.action.display_text || 'Ouvrir').slice(0, 20),
                    url: interactive.action.url
                }
            };
        }
        const response = await axios.post(
            `${this.apiBaseUrl}/${phoneNumberId}/messages`,
            {
                messaging_product: 'whatsapp',
                to: to,
                type: 'interactive',
                interactive: content
            },
            {
                headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
                timeout: 20000
            }
        );
        return { success: true, postId: response.data.messages[0].id, url: null };
    }
    
    /**
     * Envoie un message audio
     */
    async sendAudioMessage(audio, token, phoneNumberId, to) {
        const mediaId = await this.uploadMedia(audio, token, phoneNumberId, 'audio');
        const response = await axios.post(
            `${this.apiBaseUrl}/${phoneNumberId}/messages`,
            {
                messaging_product: 'whatsapp',
                to: to,
                type: 'audio',
                audio: { id: mediaId }
            },
            {
                headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
                timeout: 60000
            }
        );
        return { success: true, postId: response.data.messages[0].id, url: null };
    }
    
    /**
     * Envoie un document avec légende optionnelle
     */
    async sendDocumentMessage(caption, document, token, phoneNumberId, to) {
        const mediaId = await this.uploadMedia(document, token, phoneNumberId, 'document');
        const payload = {
            messaging_product: 'whatsapp',
            to: to,
            type: 'document',
            document: { id: mediaId }
        };
        if (caption) payload.document.caption = caption.slice(0, 1024);
        if (document.filename) payload.document.filename = document.filename;
        const response = await axios.post(
            `${this.apiBaseUrl}/${phoneNumberId}/messages`,
            payload,
            {
                headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
                timeout: 90000
            }
        );
        return { success: true, postId: response.data.messages[0].id, url: null };
    }
    
    /**
     * Envoie un message texte
     */
    async sendTextMessage(text, token, phoneNumberId, to) {
        const payload = {
                messaging_product: 'whatsapp',
                to: to,
                type: 'text',
                text: {
                    body: text || ''
                }
        };
        console.log(`[WhatsApp] Envoi message texte à ${to} via Phone Number ID ${phoneNumberId}`);
        console.log(`[WhatsApp] Payload:`, JSON.stringify({ ...payload, text: { body: (text || '').substring(0, 50) + '...' } }, null, 2));
        
        const response = await axios.post(
            `${this.apiBaseUrl}/${phoneNumberId}/messages`,
            payload,
            {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                timeout: 60000
            }
        );
        
        const messageId = response.data.messages?.[0]?.id;
        console.log(`[WhatsApp] ✅ Message accepté par l'API. Message ID (WAMID): ${messageId}`);
        console.log(`[WhatsApp] ⚠️ IMPORTANT: Si le destinataire ne reçoit pas le message, vérifiez:`);
        console.log(`[WhatsApp]   1. Fenêtre 24h: Le destinataire vous a-t-il envoyé un message dans les 24h ?`);
        console.log(`[WhatsApp]   2. Compte de test: Le numéro ${to} est-il dans votre liste de numéros vérifiés ? (max 5 pour compte de test)`);
        console.log(`[WhatsApp]   3. Format numéro: ${to} (doit être au format international sans +)`);
        console.log(`[WhatsApp]   4. Webhook: Vérifiez les statuts de livraison via webhook (${this.apiBaseUrl}/.../messages/${messageId})`);
        
        return {
            success: true,
            postId: messageId,
            url: null,
            wamid: messageId, // WhatsApp Message ID pour vérification du statut
            warning: 'Message accepté par l\'API. Si non reçu, vérifiez la fenêtre 24h ou utilisez un template.'
        };
    }
    
    /**
     * Envoie un message avec image
     */
    async sendImageMessage(text, image, token, phoneNumberId, to) {
        // Étape 1: Uploader l'image pour obtenir un media ID
        const mediaId = await this.uploadMedia(image, token, phoneNumberId, 'image');
        
        // Étape 2: Envoyer le message avec l'image
        const response = await axios.post(
            `${this.apiBaseUrl}/${phoneNumberId}/messages`,
            {
                messaging_product: 'whatsapp',
                to: to,
                type: 'image',
                image: {
                    id: mediaId,
                    caption: text || ''
                }
            },
            {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            }
        );
        
        return {
            success: true,
            postId: response.data.messages[0].id,
            url: null
        };
    }
    
    /**
     * Envoie un message avec vidéo
     */
    async sendVideoMessage(text, video, token, phoneNumberId, to) {
        // Étape 1: Uploader la vidéo pour obtenir un media ID
        const mediaId = await this.uploadMedia(video, token, phoneNumberId, 'video');
        
        // Étape 2: Envoyer le message avec la vidéo
        const response = await axios.post(
            `${this.apiBaseUrl}/${phoneNumberId}/messages`,
            {
                messaging_product: 'whatsapp',
                to: to,
                type: 'video',
                video: {
                    id: mediaId,
                    caption: text || ''
                }
            },
            {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                timeout: 300000 // 5 minutes pour envoyer un message avec vidéo
            }
        );
        
        return {
            success: true,
            postId: response.data.messages[0].id,
            url: null
        };
    }
    
    /**
     * Retourne un type MIME accepté par l'API WhatsApp (évite application/octet-stream qui est rejeté).
     */
    getWhatsAppMimeType(media, type) {
        const raw = (media.mimetype || media.mime_type || '').split(';')[0].trim().toLowerCase();
        const allowedImage = ['image/jpeg', 'image/png', 'image/webp'];
        const allowedVideo = ['video/mp4', 'video/3gpp'];
        const allowedAudio = ['audio/aac', 'audio/mp4', 'audio/mpeg', 'audio/amr', 'audio/ogg', 'audio/opus'];
        if (raw && (allowedImage.includes(raw) || allowedVideo.includes(raw) || allowedAudio.includes(raw))) return raw;
        if (raw && raw.startsWith('image/')) return 'image/jpeg';
        if (raw && raw.startsWith('video/')) return 'video/mp4';
        if (raw && raw.startsWith('audio/')) return 'audio/ogg';
        const filename = media.name || media.originalname || media.path || '';
        const ext = path.extname(filename).toLowerCase();
        const byExt = {
            '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/jpeg',
            '.mp4': 'video/mp4', '.3gp': 'video/3gpp', '.webm': 'video/mp4',
            '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.amr': 'audio/amr',
            '.pdf': 'application/pdf'
        };
        if (byExt[ext]) return byExt[ext];
        const byType = { image: 'image/jpeg', video: 'video/mp4', audio: 'audio/ogg', document: 'application/pdf' };
        return byType[type] || 'application/octet-stream';
    }

    /**
     * Upload un média (image ou vidéo) sur WhatsApp.
     * En cas d'échec (taille, format), ré-adapte et retente une fois.
     */
    async uploadMedia(media, token, phoneNumberId, type, retried = false) {
        const fs = require('fs');
        let mediaToUpload = media;
        const formData = new FormData();
        const ext = type === 'image' ? 'jpg' : type === 'video' ? 'mp4' : type === 'audio' ? 'ogg' : 'pdf';
        const defaultFilename = mediaToUpload.name || mediaToUpload.originalname || `${type}.${ext}`;
        const contentType = this.getWhatsAppMimeType(mediaToUpload, type);
        const fileOptions = { filename: defaultFilename, contentType };
        if (mediaToUpload.buffer) {
            formData.append('file', mediaToUpload.buffer, fileOptions);
        } else if (mediaToUpload.path) {
            formData.append('file', fs.createReadStream(mediaToUpload.path), fileOptions);
        } else if (mediaToUpload.url && !String(mediaToUpload.url).includes('trycloudflare')) {
            const mediaResponse = await axios.get(mediaToUpload.url, { responseType: 'stream' });
            const urlContentType = (mediaResponse.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
            const finalContentType = urlContentType && urlContentType !== 'application/octet-stream'
                ? urlContentType
                : this.getWhatsAppMimeType({ ...mediaToUpload, mime_type: urlContentType }, type);
            formData.append('file', mediaResponse.data, { filename: defaultFilename, contentType: finalContentType });
        } else {
            throw new Error('Format de média non supporté (buffer ou path requis ; URL Cloudflare non utilisée).');
        }
        formData.append('type', type);
        formData.append('messaging_product', 'whatsapp');
        try {
        const response = await axios.post(
            `${this.apiBaseUrl}/${phoneNumberId}/media`,
            formData,
            {
                headers: {
                    ...formData.getHeaders(),
                    'Authorization': `Bearer ${token}`
                    },
                    timeout: 300000,
                    maxContentLength: Infinity,
                    maxBodyLength: Infinity
                }
            );
            return response.data.id;
        } catch (err) {
            const status = err.response?.status;
            const msg = String(err.response?.data?.error?.message || err.message || '').toLowerCase();
            const isSizeOrFormatError = status === 413 || status === 400 || msg.includes('size') || msg.includes('too large') || msg.includes('invalid') || msg.includes('format') || msg.includes('file');
            if (isSizeOrFormatError && !retried && mediaAdaptService.adaptSingleMediaForWhatsAppRetry) {
                const adapted = await mediaAdaptService.adaptSingleMediaForWhatsAppRetry(media, type);
                if (adapted) {
                    console.log(`[WhatsApp] Ré-adaptation du ${type} après échec upload, retry...`);
                    return this.uploadMedia(adapted, token, phoneNumberId, type, true);
                }
            }
            throw err;
        }
    }
    
    /**
     * Envoie un message avec vidéo et images
     * WhatsApp permet d'envoyer plusieurs médias via des messages interactifs
     */
    async sendVideoWithImages(text, video, images, token, phoneNumberId, to) {
        // Pour WhatsApp, on envoie d'abord la vidéo principale
        // Puis on envoie les images séparément (WhatsApp ne permet pas vraiment vidéo+images dans un seul message)
        // On envoie donc la vidéo avec le texte, puis les images avec le titre et le texte
        
        // Étape 1: Envoyer la vidéo principale avec le texte (qui contient déjà le titre)
        const videoResult = await this.sendVideoMessage(text, video, token, phoneNumberId, to);
        
        // Étape 2: Envoyer les images en messages séparés avec le titre et le texte
        // Ajouter un préfixe indiquant que ce sont des images supplémentaires
        const imagesPrefix = images.length > 1 
            ? `📸 ${images.length} images supplémentaires\n\n` 
            : '📸 Image supplémentaire\n\n';
        const imagesText = imagesPrefix + text; // Le texte contient déjà le titre
        
        // Envoyer toutes les images dans un seul message (WhatsApp permet plusieurs images)
        try {
            // Si plusieurs images, on envoie la première avec le texte, puis les autres sans texte
            if (images.length > 0) {
                await this.sendImageMessage(imagesText, images[0], token, phoneNumberId, to);
                // Envoyer les autres images sans texte pour éviter la répétition
                for (let i = 1; i < images.length; i++) {
                    try {
                        await this.sendImageMessage('', images[i], token, phoneNumberId, to);
                    } catch (error) {
                        console.warn(`WhatsApp: Échec d'envoi d'une image additionnelle:`, error.message);
                    }
                }
            }
        } catch (error) {
            console.warn(`WhatsApp: Échec d'envoi des images:`, error.message);
        }
        
        return videoResult; // Retourner le résultat de la vidéo principale
    }
    
    /**
     * Publie plusieurs vidéos en messages séparés pour WhatsApp
     */
    async publishMultipleVideos(text, videos, images, content, options) {
        const { phoneNumberId, to } = options;
        const results = {
            success: true,
            posts: [],
            message: `Publication en ${videos.length} message(s) vidéo + ${images.length > 0 ? '1 message images' : '0 message images'}`
        };
        
        // Publier chaque vidéo dans un message séparé
        for (let i = 0; i < videos.length; i++) {
            const video = videos[i];
            try {
                // Ajouter un préfixe pour les vidéos suivantes
                let videoText = text;
                if (videos.length > 1 && i > 0) {
                    const videoPrefix = `🎥 Vidéo ${i + 1}/${videos.length}\n\n`;
                    videoText = videoPrefix + text;
                }
                
                const videoResult = await this.sendVideoMessage(videoText, video, content.accessToken, phoneNumberId, to);
                results.posts.push({
                    type: 'video',
                    index: i + 1,
                    total: videos.length,
                    ...videoResult
                });
                console.log(`WhatsApp: Vidéo ${i + 1}/${videos.length} publiée (ID: ${videoResult.postId})`);
            } catch (error) {
                console.error(`WhatsApp: Erreur publication vidéo ${i + 1}:`, error.message);
                results.posts.push({
                    type: 'video',
                    index: i + 1,
                    total: videos.length,
                    success: false,
                    error: error.message
                });
            }
        }
        
        // Si on a des images, les publier dans un message séparé
        if (images && images.length > 0) {
            try {
                const imagesPrefix = images.length > 1 
                    ? `📸 ${images.length} images supplémentaires\n\n` 
                    : '📸 Image supplémentaire\n\n';
                const imagesText = imagesPrefix + text;
                // WhatsApp limite à 1 image par message, donc envoyer la première avec texte
                const imagesResult = await this.sendImageMessage(imagesText, images[0], content.accessToken, phoneNumberId, to);
                results.posts.push({
                    type: 'images',
                    ...imagesResult
                });
                // Envoyer les autres images sans texte
                for (let i = 1; i < images.length; i++) {
                    try {
                        await this.sendImageMessage('', images[i], content.accessToken, phoneNumberId, to);
                    } catch (error) {
                        console.warn(`WhatsApp: Échec d'envoi d'une image additionnelle:`, error.message);
                    }
                }
                console.log(`WhatsApp: ${images.length} image(s) publiée(s)`);
            } catch (error) {
                console.error(`WhatsApp: Erreur publication images:`, error.message);
                results.posts.push({
                    type: 'images',
                    success: false,
                    error: error.message
                });
            }
        }
        
        const hasSuccess = results.posts.some(p => p.success);
        if (!hasSuccess) {
            results.success = false;
            results.error = 'Aucun message n\'a pu être publié';
        }
        
        return results;
    }
    
    /**
     * Suppression non disponible pour WhatsApp Business
     */
    async delete(postId, accessToken) {
        // WhatsApp Business ne permet pas la suppression de messages via l'API
        return false;
    }
    
    /**
     * Récupère les métriques WhatsApp (statistiques de message)
     */
    async getAnalytics(postId, accessToken) {
        try {
            // WhatsApp Business API ne fournit pas directement les métriques par message
            // Il faut utiliser l'API Analytics pour obtenir des statistiques globales
            // Pour l'instant, retourner des valeurs par défaut
            return {
                likes: 0,
                comments: 0,
                views: 0,
                shares: 0,
                delivered: true // WhatsApp indique si le message a été livré
            };
        } catch (error) {
            console.error('WhatsApp analytics error:', error.response?.data || error.message);
            return {
                likes: 0,
                comments: 0,
                views: 0,
                shares: 0
            };
        }
    }
    
    /**
     * Valide le contenu selon les contraintes WhatsApp
     */
    validateContent(content) {
        const errors = [];
        const warnings = [];
        
        // Texte : max 4096 caractères
        if (content.text && content.text.length > 4096) {
            errors.push(`Le texte est trop long (${content.text.length} caractères). Maximum : 4096 caractères`);
        }
        
        // Images : max 1
        if (content.images && content.images.length > 1) {
            errors.push(`Trop d'images (${content.images.length}). Maximum : 1 image`);
        }
        
        // Vidéos : max 1
        if (content.videos && content.videos.length > 1) {
            errors.push(`Trop de vidéos (${content.videos.length}). Maximum : 1 vidéo`);
        }
        
        return {
            valid: errors.length === 0,
            errors: errors,
            warnings: warnings
        };
    }
}

module.exports = WhatsAppPublicationAdapter;

