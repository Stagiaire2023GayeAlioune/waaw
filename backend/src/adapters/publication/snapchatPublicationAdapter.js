const BasePublicationAdapter = require('./basePublicationAdapter');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const constraintsService = require('../../services/constraintsService');

/**
 * Adapter de publication Snapchat (Public Profile API – Stories)
 * Documentation: https://developers.snap.com/api/marketing-api/Public-Profile-API/ProfileAssetManagement
 * - Create Media (chiffrement AES-256-CBC), Multipart Upload, Post Story
 * - Stats: https://developers.snap.com/api/marketing-api/Public-Profile-API/Metrics
 */
const CHUNK_SIZE = 32 * 1024 * 1024; // 32 MB
const API_BASE = 'https://businessapi.snapchat.com/v1';

class SnapchatPublicationAdapter extends BasePublicationAdapter {
    constructor() {
        super('snapchat');
    }

    canCombineVideoAndImages() {
        return false;
    }

    validateContent(content) {
        const constraints = constraintsService.getNetworkConstraints('snapchat');
        if (!constraints) {
            return { valid: true, errors: [], warnings: [] };
        }
        const errors = [];
        const warnings = [];
        if (content.text && constraints.text?.max && content.text.length > constraints.text.max) {
            errors.push(`Texte trop long (max ${constraints.text.max} caractères pour Snapchat).`);
        }
        const imageCount = content.images?.length ?? 0;
        const videoCount = content.videos?.length ?? 0;
        if (imageCount > (constraints.images?.max ?? 1)) {
            errors.push(`Snapchat: maximum ${constraints.images?.max ?? 1} image par Story.`);
        }
        if (videoCount > (constraints.videos?.max ?? 1)) {
            errors.push(`Snapchat: maximum ${constraints.videos?.max ?? 1} vidéo par Story.`);
        }
        if (imageCount === 0 && videoCount === 0) {
            errors.push('Snapchat: au moins une image ou une vidéo est requise pour une Story.');
        }
        if (videoCount > 0 && constraints.videos?.maxSize && content.videos?.[0]?.size > constraints.videos.maxSize) {
            errors.push(`Vidéo trop volumineuse (max ${(constraints.videos.maxSize / 1024 / 1024).toFixed(0)} Mo).`);
        }
        return {
            valid: errors.length === 0,
            errors,
            warnings
        };
    }

    /**
     * Chiffre un buffer avec AES-256-CBC (clé 32 octets, IV 16 octets).
     * @returns {{ encrypted: Buffer, key: Buffer, iv: Buffer }}
     */
    encryptMedia(buffer) {
        const key = crypto.randomBytes(32);
        const iv = crypto.randomBytes(16);
        const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
        const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
        return { encrypted, key, iv };
    }

    /**
     * Retourne un message utilisateur pour les erreurs Snapchat connues (ex. 403 allowlist).
     */
    _snapchatApiErrorMessage(err) {
        const status = err.response?.status;
        const grpcMessage = (err.response?.headers && (err.response.headers['grpc-message'] || err.response.headers['Grpc-Message'])) || '';
        const msg = String(err.response?.data || err.message || '');
        const combined = `${grpcMessage} ${msg}`.toLowerCase();
        if (status === 403 && (combined.includes('not allowlisted') || combined.includes('allowlisted') && combined.includes('createmedia'))) {
            return 'Snapchat : votre application n\'est pas encore autorisée (allowlist) à publier des Stories. Demandez l\'accès à l\'API Public Profile (Create Media / Post Story) auprès de Snapchat avec votre Client ID.';
        }
        return null;
    }

    /**
     * Crée un objet media côté Snapchat et récupère add_path / finalize_path.
     */
    async createMediaContainer(profileId, type, name, keyB64, ivB64, accessToken) {
        const url = `${API_BASE}/public_profiles/${profileId}/media`;
        let res;
        try {
            res = await axios.post(url, {
                type: type === 'video' ? 'VIDEO' : 'IMAGE',
                name: name || 'story-media',
                key: keyB64,
                iv: ivB64
            }, {
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                }
            });
        } catch (err) {
            const friendly = this._snapchatApiErrorMessage(err);
            if (friendly) throw new Error(friendly);
            throw err;
        }
        if (res.data.request_status !== 'SUCCESS') {
            throw new Error(res.data.display_message || res.data.debug_message || 'Échec création media Snapchat');
        }
        const addPath = res.data.add_path;
        const finalizePath = res.data.finalize_path || addPath;
        const mediaId = res.data.media_id;
        const baseUrl = 'https://businessapi.snapchat.com';
        return {
            mediaId,
            addUrl: addPath.startsWith('http') ? addPath : `${baseUrl}${addPath.startsWith('/') ? '' : '/'}${addPath}`,
            finalizeUrl: finalizePath.startsWith('http') ? finalizePath : `${baseUrl}${finalizePath.startsWith('/') ? '' : '/'}${finalizePath}`
        };
    }

    /**
     * Upload multipart (chunks de 32 Mo max).
     */
    async multipartUpload(addUrl, finalizeUrl, encryptedBuffer, accessToken) {
        const parts = [];
        for (let offset = 0; offset < encryptedBuffer.length; offset += CHUNK_SIZE) {
            parts.push(encryptedBuffer.subarray(offset, Math.min(offset + CHUNK_SIZE, encryptedBuffer.length)));
        }
        for (let i = 0; i < parts.length; i++) {
            const form = new FormData();
            form.append('action', 'ADD');
            form.append('file', parts[i], { filename: `part-${i + 1}` });
            form.append('part_number', String(i + 1));
            await axios.post(addUrl, form, {
                headers: {
                    ...form.getHeaders(),
                    Authorization: `Bearer ${accessToken}`
                },
                maxBodyLength: Infinity,
                maxContentLength: Infinity
            });
        }
        const formFinal = new FormData();
        formFinal.append('action', 'FINALIZE');
        await axios.post(finalizeUrl, formFinal, {
            headers: {
                ...formFinal.getHeaders(),
                Authorization: `Bearer ${accessToken}`
            }
        });
    }

    /**
     * Publie une Story (1 image ou 1 vidéo). Retourne postId au format "profileId:storyId".
     */
    async publish(content, options = {}) {
        const { images = [], videos = [], accessToken } = content;
        const profileId = options.profileId || options.snapchat?.profileId;
        if (!profileId) {
            throw new Error('Snapchat: profileId (Public Profile ID) requis. Indiquez-le dans les options de publication ou reconnectez le compte.');
        }
        if (!accessToken) {
            throw new Error('Token d\'accès Snapchat manquant.');
        }

        const hasVideo = videos.length > 0;
        const hasImage = images.length > 0;
        if (!hasVideo && !hasImage) {
            throw new Error('Snapchat: au moins une image ou une vidéo est requise pour une Story.');
        }

        const media = hasVideo ? videos[0] : images[0];
        let buffer = media.buffer;
        if (!buffer && media.path) {
            const p = path.isAbsolute(media.path) ? media.path : path.join(process.env.UPLOAD_DIR || 'uploads', media.path);
            buffer = fs.readFileSync(p);
        }
        if (!buffer || !Buffer.isBuffer(buffer)) {
            throw new Error('Snapchat: fichier média introuvable.');
        }

        const type = hasVideo ? 'video' : 'image';
        const ext = path.extname(media.originalname || media.name || 'file') || (hasVideo ? '.mp4' : '.jpg');
        const name = `story-${Date.now()}${ext}`;

        const { encrypted, key, iv } = this.encryptMedia(buffer);
        const keyB64 = key.toString('base64');
        const ivB64 = iv.toString('base64');

        const { mediaId, addUrl, finalizeUrl } = await this.createMediaContainer(
            profileId, type, name, keyB64, ivB64, accessToken
        );

        await this.multipartUpload(addUrl, finalizeUrl, encrypted, accessToken);

        const storyUrl = `${API_BASE}/public_profiles/${profileId}/stories`;
        await axios.post(storyUrl, { media_id: mediaId }, {
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json'
            }
        });

        const storiesRes = await axios.get(`${API_BASE}/public_profiles/${profileId}/stories`, {
            params: { limit: 1 },
            headers: { Authorization: `Bearer ${accessToken}` }
        });
        let storyId = null;
        if (storiesRes.data.request_status === 'SUCCESS' && storiesRes.data.stories?.length > 0) {
            const first = storiesRes.data.stories[0];
            if (first.sub_request_status === 'SUCCESS' && first.story?.id) {
                storyId = first.story.id;
            }
        }
        if (!storyId) {
            storyId = `media-${mediaId}`;
        }

        const compositePostId = `${profileId}:${storyId}`;
        return {
            success: true,
            postId: compositePostId,
            url: `https://www.snapchat.com/`
        };
    }

    async delete(postId, accessToken) {
        return false;
    }

    /**
     * Récupère les stats d'une Story. postId au format "profileId:storyId".
     */
    async getAnalytics(postId, accessToken) {
        const parts = String(postId).split(':');
        const profileId = parts[0];
        const storyId = parts[1] || parts[0];
        if (!profileId || !storyId) {
            return { views: 0, reach: 0, error: 'ID de publication Snapchat invalide.' };
        }
        try {
            const url = `${API_BASE}/public_profiles/${profileId}/stories/${storyId}/stats`;
            const res = await axios.get(url, {
                params: { fields: 'STORY_VIEWS,STORY_UNIQUES,VIEWS,VIEWERS' },
                headers: { Authorization: `Bearer ${accessToken}` }
            });
            if (res.data.request_status !== 'SUCCESS' || !res.data.assets?.length) {
                return { views: 0, reach: 0 };
            }
            const asset = res.data.assets[0];
            if (asset.sub_request_status !== 'SUCCESS' || !asset.timeseries?.length) {
                return { views: 0, reach: 0 };
            }
            let views = 0;
            let reach = 0;
            for (const ts of asset.timeseries) {
                for (const f of ts.fields || []) {
                    const field = f.field || {};
                    const fieldName = (field.field_name || field.fieldName || '').toUpperCase();
                    const statList = f.stats || [];
                    const val = statList[0]?.value;
                    if (val === undefined) continue;
                    const n = parseInt(String(val), 10) || 0;
                    if (fieldName === 'STORY_VIEWS' || fieldName === 'VIEWS') views += n;
                    if (fieldName === 'STORY_UNIQUES' || fieldName === 'VIEWERS') reach += n;
                }
            }
            return { views, reach, likes: undefined, comments: undefined, shares: undefined };
        } catch (err) {
            if (err.response?.status === 404) {
                return { views: 0, reach: 0, error: 'Story introuvable ou expirée.' };
            }
            return { views: 0, reach: 0, error: err.response?.data?.display_message || err.message };
        }
    }

    async exists(postId, accessToken) {
        try {
            await this.getAnalytics(postId, accessToken);
            return true;
        } catch {
            return false;
        }
    }
}

module.exports = SnapchatPublicationAdapter;
