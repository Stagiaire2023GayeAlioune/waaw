const BasePublicationAdapter = require('./basePublicationAdapter');
const axios = require('axios');

/**
 * Adapter de publication pour LinkedIn
 * - Publication: POST /v2/ugcPosts (texte, images, vidéo) ou POST rest/posts (documents)
 * - Documents: rest/documents?action=initializeUpload → PUT fichier → POST rest/posts (content.media)
 * - Suppression: DELETE /v2/ugcPosts ou DELETE rest/posts (urn:li:share)
 * - Images/Vidéo: rest/assets?action=registerUpload puis PUT binaire
 */
class LinkedInPublicationAdapter extends BasePublicationAdapter {
    constructor() {
        super('linkedin');
        this.apiBaseUrl = 'https://api.linkedin.com/v2';
        this.restAssetsUrl = 'https://api.linkedin.com/rest';
        this.restBaseUrl = 'https://api.linkedin.com/rest';
        this.analyticsBaseUrl = 'https://api.linkedin.com/rest';
        this.restliVersion = '2.0.0';
        this.linkedinVersion = '202511';
        this.maxTextLength = 3000;
        this.maxImages = 9;
        this.maxVideoSizeBytes = 200 * 1024 * 1024; // 200 MB pour upload single request
        this.maxDocumentSizeBytes = 100 * 1024 * 1024; // 100 MB (Documents API)
        this.allowedDocumentMimeTypes = [
            'application/pdf',
            'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
        ];
    }

    /** LinkedIn n'accepte pas images + vidéo (ni document + médias) dans un même post ; la planification décompose en plusieurs posts. */
    canCombineVideoAndImages() {
        return false;
    }

    /**
     * Construit l'URL directe vers un post LinkedIn (ugcPost ou share).
     * Format officiel : feed/update/urn:li:ugcPost:xxx ou feed/update/urn:li:share:xxx (URN encodé pour URL valide).
     */
    _linkedInPostUrl(urn) {
        const encoded = encodeURIComponent(urn);
        return `https://www.linkedin.com/feed/update/${encoded}`;
    }

    _headers(accessToken) {
        return {
            'Authorization': `Bearer ${accessToken}`,
            'X-Restli-Protocol-Version': this.restliVersion,
            'Content-Type': 'application/json'
        };
    }

    _headersWithVersion(accessToken) {
        return {
            ...this._headers(accessToken),
            'Linkedin-Version': this.linkedinVersion
        };
    }

    _headersAnalytics(accessToken) {
        return this._headersWithVersion(accessToken);
    }

    /**
     * Récupère l'URN de la personne connectée (author pour ugcPosts).
     * Tente /v2/me (id), puis /v2/userinfo (sub) pour compatibilité openid/profile.
     * @param {string} accessToken - Token OAuth
     * @returns {Promise<string>} - urn:li:person:{id}
     */
    async getPersonUrn(accessToken) {
        let id;
        try {
            const meRes = await axios.get(`${this.apiBaseUrl}/me`, {
                headers: this._headers(accessToken),
                timeout: 30000
            });
            id = meRes.data?.id;
        } catch (e) {
            // Avec scopes openid/profile, /v2/me peut être indisponible ; utiliser userinfo
            const userinfoRes = await axios.get(`${this.apiBaseUrl}/userinfo`, {
                headers: this._headers(accessToken),
                timeout: 30000
            });
            id = userinfoRes.data?.sub ?? userinfoRes.data?.id;
        }
        if (!id) {
            throw new Error('Impossible de récupérer l\'identifiant LinkedIn (vérifiez les scopes openid, profile, w_member_social).');
        }
        return `urn:li:person:${id}`;
    }

    /**
     * Enregistre un upload (image ou vidéo) et retourne l'URL d'upload et l'URN de l'asset.
     * @param {string} ownerUrn - urn:li:person:xxx
     * @param {string} recipe - urn:li:digitalmediaRecipe:feedshare-image | feedshare-video
     * @param {string} accessToken
     * @param {Object} opts - { supportedUploadMechanism?, fileSize? } pour vidéo (MULTIPART si > 200 MB)
     */
    async _registerUpload(ownerUrn, recipe, accessToken, opts = {}) {
        const body = {
            registerUploadRequest: {
                owner: ownerUrn,
                recipes: [recipe],
                serviceRelationships: [{ identifier: 'urn:li:userGeneratedContent', relationshipType: 'OWNER' }]
            }
        };
        if (recipe.includes('feedshare-image')) {
            body.registerUploadRequest.supportedUploadMechanism = ['SYNCHRONOUS_UPLOAD'];
        } else if (opts.fileSize && opts.fileSize > this.maxVideoSizeBytes) {
            body.registerUploadRequest.supportedUploadMechanism = ['MULTIPART_UPLOAD'];
            body.registerUploadRequest.fileSize = opts.fileSize;
        }
        // NOTE: passage au endpoint v2/assets pour éviter le scope partnerApiAssets (rest) qui retourne 403
        const res = await axios.post(`${this.apiBaseUrl}/assets?action=registerUpload`, body, {
            headers: this._headers(accessToken),
            timeout: 30000
        });
        const value = res.data?.value;
        if (!value?.asset) throw new Error('LinkedIn registerUpload: réponse invalide (asset manquant).');
        const uploadUrl = value.uploadMechanism?.['com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest']?.uploadUrl;
        if (!uploadUrl) throw new Error('LinkedIn registerUpload: uploadUrl manquant.');
        return { assetUrn: value.asset, uploadUrl };
    }

    /**
     * Upload d'une image (PUT avec Authorization Bearer).
     */
    async _uploadImageToUrl(uploadUrl, buffer, accessToken) {
        const contentType = 'application/octet-stream';
        await axios.put(uploadUrl, buffer, {
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Content-Type': contentType
            },
            maxBodyLength: Infinity,
            maxContentLength: Infinity,
            timeout: 60000,
            validateStatus: (s) => s === 200 || s === 201
        });
    }

    /**
     * Upload d'une vidéo (PUT SANS Authorization, selon la doc LinkedIn).
     */
    async _uploadVideoToUrl(uploadUrl, buffer) {
        await axios.put(uploadUrl, buffer, {
            headers: { 'Content-Type': 'application/octet-stream' },
            maxBodyLength: Infinity,
            maxContentLength: Infinity,
            timeout: 300000,
            validateStatus: (s) => s === 200 || s === 201
        });
    }

    /**
     * Récupère le buffer d'un média (image ou vidéo) depuis content.images/videos.
     */
    _getMediaBuffer(item) {
        if (item?.buffer && Buffer.isBuffer(item.buffer)) return item.buffer;
        if (item?.buffer && typeof item.buffer === 'object' && item.buffer.data) return Buffer.from(item.buffer.data);
        return null;
    }

    /**
     * Récupère le buffer d'un document (content.documents).
     */
    _getDocumentBuffer(item) {
        return this._getMediaBuffer(item);
    }

    /**
     * Initialise l'upload d'un document (API Documents LinkedIn).
     * @param {string} ownerUrn - urn:li:person:xxx
     * @param {string} accessToken
     * @returns {Promise<{ documentUrn: string, uploadUrl: string }>}
     */
    async _initializeDocumentUpload(ownerUrn, accessToken) {
        const res = await axios.post(
            `${this.restBaseUrl}/documents?action=initializeUpload`,
            { initializeUploadRequest: { owner: ownerUrn } },
            { headers: this._headersWithVersion(accessToken), timeout: 15000 }
        );
        const value = res.data?.value;
        if (!value?.document || !value?.uploadUrl) {
            throw new Error('LinkedIn initializeDocumentUpload: document ou uploadUrl manquant.');
        }
        return { documentUrn: value.document, uploadUrl: value.uploadUrl };
    }

    /**
     * Upload un document vers l'URL signée (PUT avec Bearer).
     */
    async _uploadDocumentToUrl(uploadUrl, buffer, accessToken) {
        await axios.put(uploadUrl, buffer, {
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Content-Type': 'application/octet-stream'
            },
            maxBodyLength: Infinity,
            maxContentLength: Infinity,
            timeout: 120000,
            validateStatus: (s) => s === 200 || s === 201
        });
    }

    /**
     * Publie un contenu sur LinkedIn (texte, images et/ou vidéo).
     * @param {Object} content - { text, title, images: [], videos: [], accessToken }
     * @param {Object} options - { userId }
     * @returns {Promise<Object>} - { success, postId, url?, error? }
     */
    async publish(content, options = {}) {
        const accessToken = content.accessToken;
        if (!accessToken) {
            return { success: false, error: 'Token d\'accès LinkedIn manquant.' };
        }

        const text = (content.text || content.text_content || '').trim();
        const title = (content.title || '').trim();
        const finalText = this.buildTextWithTitle(text, title).trim().slice(0, this.maxTextLength);
        if (!finalText) {
            return { success: false, error: 'Le contenu texte est requis pour publier sur LinkedIn.' };
        }

        const images = content.images || [];
        const videos = content.videos || [];
        const documents = content.documents || [];

        try {
            const author = await this.getPersonUrn(accessToken);

            // Publication avec document (PDF, DOC, DOCX, PPT, PPTX) — API REST posts
            if (documents.length > 0) {
                const doc = documents[0];
                const buffer = this._getDocumentBuffer(doc);
                if (!buffer) {
                    return { success: false, error: 'Document : fichier binaire manquant (buffer requis).' };
                }
                if (buffer.length > this.maxDocumentSizeBytes) {
                    return { success: false, error: `Document trop volumineux (max ${this.maxDocumentSizeBytes / 1024 / 1024} Mo).` };
                }
                const mime = (doc.mimeType || doc.type || '').toLowerCase();
                if (mime && this.allowedDocumentMimeTypes.indexOf(mime) === -1) {
                    const allowed = 'PDF, DOC, DOCX, PPT, PPTX';
                    return { success: false, error: `Type de document non supporté par LinkedIn. Autorisés : ${allowed}.` };
                }
                const title = (doc.name || doc.originalname || doc.fileName || 'document.pdf').replace(/[^\w\s.-]/gi, '').slice(0, 200) || 'document.pdf';
                const { documentUrn, uploadUrl } = await this._initializeDocumentUpload(author, accessToken);
                await this._uploadDocumentToUrl(uploadUrl, buffer, accessToken);
                const postBody = {
                    author,
                    commentary: finalText,
                    visibility: 'PUBLIC',
                    distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
                    content: { media: { title, id: documentUrn } },
                    lifecycleState: 'PUBLISHED',
                    isReshareDisabledByAuthor: false
                };
                const docResponse = await axios.post(`${this.restBaseUrl}/posts`, postBody, {
                    headers: this._headersWithVersion(accessToken),
                    timeout: 30000,
                    validateStatus: (s) => s === 201
                });
                const postId = docResponse.headers['x-restli-id'] || docResponse.data?.id;
                if (!postId) {
                    return { success: false, error: 'LinkedIn n\'a pas retourné d\'identifiant de publication (document).' };
                }
                const shareUrn = postId.startsWith('urn:') ? postId : `urn:li:share:${postId}`;
                return {
                    success: true,
                    postId: shareUrn,
                    url: this._linkedInPostUrl(shareUrn)
                };
            }

            let shareMediaCategory = 'NONE';
            let media = [];

            if (videos.length > 0) {
                const video = videos[0];
                const buffer = this._getMediaBuffer(video);
                if (!buffer) return { success: false, error: 'Vidéo : fichier binaire manquant (buffer requis).' };
                const fileSize = buffer.length;
                const { assetUrn, uploadUrl } = await this._registerUpload(
                    author,
                    'urn:li:digitalmediaRecipe:feedshare-video',
                    accessToken,
                    fileSize > this.maxVideoSizeBytes ? { fileSize } : {}
                );
                await this._uploadVideoToUrl(uploadUrl, buffer);
                // LinkedIn doit traiter la vidéo avant que le post soit visible : attendre 15 s (doc : 10–20 s).
                await new Promise((r) => setTimeout(r, 15000));
                shareMediaCategory = 'VIDEO';
                media = [{ media: assetUrn, status: 'READY', title: { attributes: [], text: (title || text || '').slice(0, 400) } }];
            } else if (images.length > 0) {
                const assetUrns = [];
                for (let i = 0; i < Math.min(images.length, this.maxImages); i++) {
                    const img = images[i];
                    const buffer = this._getMediaBuffer(img);
                    if (!buffer) {
                        console.warn(`LinkedIn: image ${i + 1} sans buffer, ignorée.`);
                        continue;
                    }
                    const { assetUrn, uploadUrl } = await this._registerUpload(
                        author,
                        'urn:li:digitalmediaRecipe:feedshare-image',
                        accessToken
                    );
                    await this._uploadImageToUrl(uploadUrl, buffer, accessToken);
                    assetUrns.push(assetUrn);
                }
                if (assetUrns.length === 0) return { success: false, error: 'Aucune image valide (buffer manquant).' };
                shareMediaCategory = 'IMAGE';
                media = assetUrns.map(urn => ({ media: urn, status: 'READY' }));
            }

            const body = {
                author,
                lifecycleState: 'PUBLISHED',
                specificContent: {
                    'com.linkedin.ugc.ShareContent': {
                        shareCommentary: { attributes: [], text: finalText },
                        shareMediaCategory,
                        media
                    }
                },
                visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' }
            };

            const response = await axios.post(`${this.apiBaseUrl}/ugcPosts`, body, {
                headers: this._headers(accessToken),
                timeout: 20000,
                validateStatus: (status) => status === 201
            });

            const postId = response.headers['x-restli-id'];
            if (!postId) {
                return { success: false, error: 'LinkedIn n\'a pas retourné d\'identifiant de publication.' };
            }
            const ugcPostUrn = postId.startsWith('urn:') ? postId : `urn:li:ugcPost:${postId}`;
            return {
                success: true,
                postId: ugcPostUrn,
                url: this._linkedInPostUrl(ugcPostUrn)
            };
        } catch (error) {
            const status = error.response?.status;
            const data = error.response?.data;
            let message = error.message;
            if (data?.message) message = data.message;
            if (status === 403) {
                const linkedInMsg = data?.message || data?.error_description || data?.error;
                const reqUrl = error.config?.url || error.config?.baseURL || '?';
                console.error('[LinkedIn 403] URL:', reqUrl, '| Réponse:', JSON.stringify(data));
                message = linkedInMsg
                    ? `Permissions LinkedIn insuffisantes: ${linkedInMsg} Vérifiez le produit "Partager sur LinkedIn" et le scope w_member_social, puis reconnectez le compte.`
                    : 'Permissions LinkedIn insuffisantes. Vérifiez que le scope w_member_social est autorisé.';
            }
            if (status === 429) message = 'Limite de publications LinkedIn atteinte. Réessayez plus tard.';
            if (status === 422) message = data?.message || 'Contenu invalide (ex. doublon récent). Modifiez le texte ou attendez quelques minutes.';
            if (status === 413) message = 'Fichier trop volumineux pour LinkedIn.';
            return { success: false, error: message };
        }
    }

    /**
     * Supprime une publication LinkedIn.
     * @param {string} postId - URN du post (urn:li:ugcPost:xxx ou urn:li:share:xxx) ou id seul
     * @param {string} accessToken - Token OAuth
     * @returns {Promise<boolean>}
     */
    async delete(postId, accessToken) {
        if (!postId || !accessToken) return false;
        const urn = postId.startsWith('urn:') ? postId : `urn:li:ugcPost:${postId}`;
        const encodedUrn = encodeURIComponent(urn).replace(/!/g, '%21');
        try {
            // Posts documents (REST) → urn:li:share:xxx
            if (urn.startsWith('urn:li:share:')) {
                await axios.delete(`${this.restBaseUrl}/posts/${encodedUrn}`, {
                    headers: this._headersWithVersion(accessToken),
                    timeout: 15000,
                    validateStatus: (s) => s === 204 || s === 200
                });
                return true;
            }
            await axios.delete(`${this.apiBaseUrl}/ugcPosts/${encodedUrn}`, {
                headers: this._headers(accessToken),
                timeout: 15000,
                validateStatus: (s) => s === 204 || s === 200
            });
            return true;
        } catch (error) {
            if (error.response?.status === 404) return true;
            console.error('LinkedIn delete error:', error.response?.data || error.message);
            return false;
        }
    }

    /**
     * Construit le paramètre entity pour memberCreatorPostAnalytics.
     * @param {string} urn - urn:li:ugcPost:xxx ou urn:li:share:xxx
     * @returns {string} - (ugc:encodedUrn) ou (share:encodedUrn)
     */
    _entityParamForAnalytics(urn) {
        const encoded = encodeURIComponent(urn).replace(/!/g, '%21');
        if (urn.startsWith('urn:li:share:')) {
            return `(share:${encoded})`;
        }
        return `(ugc:${encoded})`;
    }

    /**
     * Récupère les métriques d'une publication via l'API Member Post Statistics
     * (memberCreatorPostAnalytics). Nécessite le scope r_member_postAnalytics et le produit
     * « API de gestion de communauté » ou équivalent accordant cette permission.
     * @param {string} postId - URN du post (urn:li:ugcPost:xxx ou urn:li:share:xxx)
     * @param {string} accessToken - Token OAuth
     * @returns {Promise<Object>} - { likes, views, comments, shares }
     */
    async getAnalytics(postId, accessToken) {
        const urn = postId.startsWith('urn:') ? postId : `urn:li:ugcPost:${postId}`;
        const entityParam = this._entityParamForAnalytics(urn);
        const metrics = [
            { queryType: 'IMPRESSION', key: 'views' },
            { queryType: 'REACTION', key: 'likes' },
            { queryType: 'COMMENT', key: 'comments' },
            { queryType: 'RESHARE', key: 'shares' }
        ];
        const result = { likes: 0, views: 0, comments: 0, shares: 0 };
        const headers = this._headersAnalytics(accessToken);

        for (const { queryType, key } of metrics) {
            try {
                const url = `${this.analyticsBaseUrl}/memberCreatorPostAnalytics?q=entity&entity=${encodeURIComponent(entityParam)}&queryType=${queryType}&aggregation=TOTAL`;
                const res = await axios.get(url, { headers, timeout: 10000 });
                const elements = res.data?.elements;
                if (Array.isArray(elements) && elements.length > 0 && elements[0].count != null) {
                    result[key] = parseInt(elements[0].count, 10) || 0;
                }
            } catch (err) {
                if (err.response?.status === 403) {
                    return { likes: 0, views: 0, comments: 0, shares: 0, _warning: 'Statistiques LinkedIn : ajoutez le scope r_member_postAnalytics et le produit associé dans votre app.' };
                }
                if (err.response?.status === 404) {
                    throw new Error('Publication introuvable ou supprimée');
                }
                // Pour les autres erreurs (ex. métrique non disponible), on laisse 0
            }
        }
        return result;
    }

    /**
     * Vérifie si une publication existe encore.
     */
    async exists(postId, accessToken) {
        try {
            await this.getAnalytics(postId, accessToken);
            return true;
        } catch (e) {
            return false;
        }
    }

    /**
     * Valide le contenu selon les contraintes LinkedIn (constraintsService).
     */
    validateContent(content) {
        const errors = [];
        const warnings = [];
        const text = (content.text || content.text_content || '').trim();
        const title = (content.title || '').trim();
        const finalLength = this.buildTextWithTitle(text, title).length;
        const images = content.images || [];
        const videos = content.videos || [];
        const documents = content.documents || [];

        if (finalLength > this.maxTextLength) {
            errors.push(`Le texte dépasse ${this.maxTextLength} caractères (${finalLength}).`);
        }
        // Pas d'erreur pour images+vidéo ni document+médias : la planification décompose en plusieurs posts automatiquement.
        const maxDocuments = 10;
        if (documents.length > maxDocuments) {
            errors.push(`LinkedIn : maximum ${maxDocuments} documents par publication (1 post par document).`);
        }
        if (images.length > this.maxImages) {
            errors.push(`Trop d'images (${images.length}). Maximum : ${this.maxImages}.`);
        }
        if (videos.length > 1) {
            errors.push('LinkedIn ne permet qu\'une seule vidéo par publication.');
        }
        return {
            valid: errors.length === 0,
            errors,
            warnings
        };
    }
}

module.exports = LinkedInPublicationAdapter;
