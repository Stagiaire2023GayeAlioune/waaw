const BasePublicationAdapter = require('./basePublicationAdapter');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const constraintsService = require('../../services/constraintsService');
const mediaAdaptService = require('../../services/mediaAdaptService');

/**
 * Adapter de publication TikTok (Content Posting API - Direct Post)
 * Documentation: https://developers.tiktok.com/doc/content-posting-api-get-started
 * - Init: POST /v2/post/publish/video/init/ (FILE_UPLOAD)
 * - Upload: PUT sur upload_url avec Content-Range
 * - Status: POST /v2/post/publish/status/fetch/
 */
const TIKTOK_API_BASE = 'https://open.tiktokapis.com/v2';
const CHUNK_SIZE_INIT = 10 * 1024 * 1024; // 10 MB (TikTok: 5–64 Mo par chunk)
const MIN_CHUNK_SIZE = 5 * 1024 * 1024;   // 5 MB — vidéos < 5 Mo : un seul chunk (taille = fichier)
const MAX_CHUNK_SIZE = 64 * 1024 * 1024;   // 64 MB max par chunk (sauf le dernier, jusqu'à 128 MB)
const TIKTOK_VIDEO_MIN_PX = 360;
const TIKTOK_VIDEO_MAX_PX = 4096;

class TikTokPublicationAdapter extends BasePublicationAdapter {
    constructor() {
        super('tiktok');
    }

    canCombineVideoAndImages() {
        return false;
    }

    validateContent(content) {
        const constraints = constraintsService.getNetworkConstraints('tiktok');
        if (!constraints) {
            return { valid: true, errors: [], warnings: [] };
        }
        const errors = [];
        if (content.text && constraints.text?.max && content.text.length > constraints.text.max) {
            errors.push(`Texte trop long (max ${constraints.text.max} caractères pour TikTok).`);
        }
        const videoCount = content.videos?.length ?? 0;
        if (videoCount === 0) {
            errors.push('TikTok nécessite une vidéo (obligatoire).');
        }
        if (videoCount > (constraints.videos?.max ?? 1)) {
            errors.push('TikTok: maximum 1 vidéo par publication.');
        }
        if (content.images?.length > 0) {
            errors.push('TikTok: les images ne sont pas supportées (vidéo uniquement).');
        }
        if (videoCount > 0 && constraints.videos?.maxSize && content.videos?.[0]?.size > constraints.videos.maxSize) {
            errors.push(`Vidéo trop volumineuse (max ${(constraints.videos.maxSize / 1024 / 1024).toFixed(0)} Mo).`);
        }
        return {
            valid: errors.length === 0,
            errors,
            warnings: []
        };
    }

    /**
     * Récupère les options de confidentialité du créateur (obligatoire pour init).
     * Nécessite le scope video.publish (creator_info + publication directe ; produit "API de publication de contenu").
     * Conformité: https://developers.tiktok.com/doc/content-sharing-guidelines
     */
    async getCreatorInfo(accessToken) {
        try {
            const res = await axios.post(
                `${TIKTOK_API_BASE}/post/publish/creator_info/query/`,
                {},
                {
                    headers: {
                        Authorization: `Bearer ${accessToken}`,
                        'Content-Type': 'application/json; charset=UTF-8'
                    }
                }
            );
            const errCode = res.data?.error?.code;
            const errMsg = res.data?.error?.message || '';
            if (errCode && errCode !== 'ok') {
                if (errCode === 'spam_risk_too_many_posts') {
                    throw new Error('TikTok : limite de publications quotidiennes atteinte pour ce compte. Réessayez plus tard.');
                }
                if (errCode === 'spam_risk_user_banned_from_posting') {
                    throw new Error('TikTok : ce compte n\'est pas autorisé à publier pour le moment.');
                }
                if (errCode === 'reached_active_user_cap') {
                    throw new Error('TikTok : quota d\'utilisateurs actifs atteint pour cette application. Réessayez plus tard.');
                }
                if (errCode === 'scope_not_authorized' || (errMsg && String(errMsg).toLowerCase().includes('scope'))) {
                    throw new Error('Options TikTok non disponibles. Reconnectez votre compte TikTok avec l\'autorisation de publication.');
                }
                throw new Error(errMsg || 'Échec récupération infos créateur TikTok');
            }
            return res.data?.data || {};
        } catch (err) {
            const status = err.response?.status;
            const data = err.response?.data;
            const code = data?.error?.code || data?.error?.error_code;
            const apiMsg = data?.error?.message || data?.message || '';
            if (status === 401 || status === 403) {
                console.warn('[TikTok] creator_info/query failed:', status, JSON.stringify(data || err.message));
            }
            const isScopeNotAuthorized = (code === 'scope_not_authorized') || (String(apiMsg).toLowerCase().includes('scope'));
            if (status === 401 || status === 403 || isScopeNotAuthorized) {
                throw new Error('Options TikTok non disponibles. Reconnectez votre compte TikTok avec l\'autorisation de publication.');
            }
            if (err.message && !err.message.startsWith('TikTok :')) {
                throw new Error(err.message || 'Échec récupération infos créateur TikTok');
            }
            throw err;
        }
    }

    /**
     * Publie une vidéo sur TikTok (Direct Post).
     * @param {Object} content - { text, title, videos: [], accessToken }
     * @param {Object} options - { privacy_level?: string }
     */
    async publish(content, options = {}) {
        const { videos = [], accessToken } = content;
        if (!videos?.length) {
            throw new Error('TikTok nécessite une vidéo.');
        }
        if (!accessToken) {
            throw new Error('Token d\'accès TikTok manquant.');
        }

        const video = videos[0];
        // Source de vérité : fichier sur disque si path existe, pour éviter buffer/path incohérent (ex. relance).
        const resolvedPath = video.path && (path.isAbsolute(video.path) ? video.path : path.join(process.env.UPLOAD_DIR || 'uploads', video.path));
        let buffer = null;
        if (resolvedPath && fs.existsSync(resolvedPath)) {
            buffer = fs.readFileSync(resolvedPath);
        }
        if (!buffer && video.buffer && Buffer.isBuffer(video.buffer)) {
            buffer = video.buffer;
        }
        if (!buffer || !Buffer.isBuffer(buffer)) {
            throw new Error('TikTok: fichier vidéo introuvable (path ou buffer requis).');
        }

        if (resolvedPath && fs.existsSync(resolvedPath)) {
            const dimensions = await mediaAdaptService.getVideoDimensions(resolvedPath);
            if (dimensions) {
                const { width, height } = dimensions;
                if (width < TIKTOK_VIDEO_MIN_PX || height < TIKTOK_VIDEO_MIN_PX) {
                    throw new Error(
                        `TikTok : dimensions vidéo trop petites (${width}×${height} px). ` +
                        `La largeur et la hauteur doivent être d’au moins ${TIKTOK_VIDEO_MIN_PX} px.`
                    );
                }
                if (width > TIKTOK_VIDEO_MAX_PX || height > TIKTOK_VIDEO_MAX_PX) {
                    throw new Error(
                        `TikTok : dimensions vidéo trop grandes (${width}×${height} px). ` +
                        `La largeur et la hauteur ne doivent pas dépasser ${TIKTOK_VIDEO_MAX_PX} px.`
                    );
                }
            }
        }

        const videoSize = buffer.length;
        if (videoSize <= 0) {
            throw new Error('TikTok: la taille de la vidéo est invalide (0 octet). Vérifiez le fichier ou réessayez.');
        }
        // TikTok: total_chunk_count = floor(video_size / chunk_size). Chaque chunk 5–64 MB sauf le dernier (jusqu'à 128 MB).
        // Vidéos < 5 Mo : un seul chunk, chunk_size = video_size. Pour 1 chunk, chunk_size DOIT égaler video_size.
        let chunkSizeBytes;
        let totalChunkCount;
        if (videoSize < MIN_CHUNK_SIZE) {
            totalChunkCount = 1;
            chunkSizeBytes = videoSize;
        } else {
            chunkSizeBytes = Math.min(MAX_CHUNK_SIZE, Math.max(MIN_CHUNK_SIZE, CHUNK_SIZE_INIT));
            totalChunkCount = Math.max(1, Math.floor(videoSize / chunkSizeBytes));
            if (totalChunkCount === 1) {
                chunkSizeBytes = videoSize;
            }
        }
        const videoSizeInt = Math.floor(Number(videoSize));
        const chunkSizeInt = Math.floor(Number(chunkSizeBytes));
        const totalChunkCountInt = Math.max(1, Math.floor(Number(totalChunkCount)));
        console.log('[TikTok] Init source_info — video_size:', videoSizeInt, 'chunk_size:', chunkSizeInt, 'total_chunk_count:', totalChunkCountInt, '(buffer.length:', buffer.length, ')');

        const creatorInfo = await this.getCreatorInfo(accessToken);
        if (creatorInfo.disable_post === true || creatorInfo.posting_disabled === true) {
            throw new Error('TikTok : ce compte ne peut pas publier pour le moment. Réessayez plus tard.');
        }
        const privacyOptions = creatorInfo.privacy_level_options || ['PUBLIC_TO_EVERYONE', 'SELF_ONLY'];
        const tiktokOpts = options.tiktok || options;
        const requestedPrivacy = tiktokOpts.privacy_level || options.privacy_level;
        const defaultPrivacy = process.env.TIKTOK_PRIVACY_DEFAULT || 'SELF_ONLY';
        const privacyLevel = requestedPrivacy && privacyOptions.includes(requestedPrivacy)
            ? requestedPrivacy
            : (privacyOptions.includes(defaultPrivacy) ? defaultPrivacy : (privacyOptions[0] || 'SELF_ONLY'));

        console.log('[TikTok] Init — privacy_level envoyé:', privacyLevel, '(demandé:', requestedPrivacy || 'non fourni', ')');

        const videoDurationSec = tiktokOpts.video_duration_sec ?? options.video_duration_sec;
        const maxDuration = creatorInfo.max_video_post_duration_sec;
        if (maxDuration != null && videoDurationSec != null && videoDurationSec > maxDuration) {
            throw new Error(`TikTok : la vidéo dépasse la durée autorisée (max ${maxDuration} s pour ce compte).`);
        }

        const commentDisabled = creatorInfo.comment_disabled === true;
        const duetDisabledByCreator = creatorInfo.duet_disabled === true;
        const stitchDisabledByCreator = creatorInfo.stitch_disabled === true;
        // Duo et stitch : l'interface affiche les cases actives ; à l'envoi, on respecte creator_info si désactivé côté TikTok
        const disableComment = commentDisabled || !(tiktokOpts.allow_comments ?? options.allow_comments);
        const disableDuet = duetDisabledByCreator || !(tiktokOpts.allow_duet ?? options.allow_duet);
        const disableStitch = stitchDisabledByCreator || !(tiktokOpts.allow_stitch ?? options.allow_stitch);

        const title = this.buildTextWithTitle(content.text || '', content.title || '').trim().slice(0, 2200) || ' ';

        const doInit = (privacy) => axios.post(
            `${TIKTOK_API_BASE}/post/publish/video/init/`,
            {
                post_info: {
                    title,
                    privacy_level: privacy,
                    disable_duet: disableDuet,
                    disable_comment: disableComment,
                    disable_stitch: disableStitch,
                    video_cover_timestamp_ms: 1000,
                    brand_content_toggle: !!(tiktokOpts.brand_content_toggle ?? tiktokOpts.branded_content),
                    brand_organic_toggle: !!(tiktokOpts.brand_organic_toggle ?? tiktokOpts.your_brand)
                },
                source_info: {
                    source: 'FILE_UPLOAD',
                    video_size: videoSizeInt,
                    chunk_size: chunkSizeInt,
                    total_chunk_count: totalChunkCountInt
                }
            },
            {
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json; charset=UTF-8'
                }
            }
        );

        const isPrivateOnly = (code) => code === 'unaudited_client_can_only_post_to_private_accounts';
        const build403Message = (errBody, usedSELF_ONLY) => {
            const code = errBody.code || '';
            const msg = errBody.message || '';
            if (isPrivateOnly(code)) {
                const credentialHint = 'IMPORTANT : Production et Bac à sable ont des clés différentes. Si votre app est en Production (En direct), copiez TIKTOK_CLIENT_KEY et TIKTOK_CLIENT_SECRET depuis l\'onglet Production (pas Bac à sable) dans TikTok for Developers > Détails de l\'application > Informations d\'identification. Puis redémarrez le backend et reconnectez votre compte TikTok.';
                return usedSELF_ONLY
                    ? `TikTok renvoie "app non audité" alors que votre app est en Production. ${credentialHint} Sinon, vérifiez que votre compte TikTok est en mode « Compte privé » (Paramètres > Confidentialité > Compte privé).`
                    : `TikTok : les applications non auditées ne peuvent publier qu'en mode privé. ${credentialHint}`;
            }
            return `TikTok a refusé l'init (403). ${msg || code || 'Forbidden'} Consultez https://developers.tiktok.com/doc/content-sharing-guidelines/ et vérifiez l\'état de votre app (audit, bac à sable).`;
        };

        let initRes;
        try {
            initRes = await doInit(privacyLevel);
        } catch (initErr) {
            const status = initErr.response?.status;
            const errBody = initErr.response?.data?.error || {};
            const code = errBody.code || '';
            const msg = errBody.message || '';
            if (msg && String(msg).toLowerCase().includes('chunk')) {
                console.log('[TikTok] Init erreur (chunk/taille) — status:', status, 'code:', code, 'message:', msg, 'full data:', JSON.stringify(initErr.response?.data));
            }
            if (status === 403) {
                console.log('[TikTok] Init 403 — code:', code, 'message:', msg || '');
                const ck = process.env.TIKTOK_CLIENT_KEY || process.env.TIKTOK_CLIENT_ID || '';
                if (isPrivateOnly(code) && ck && (String(ck).toLowerCase().startsWith('sb') || String(ck).length < 20)) {
                    console.warn('[TikTok] Votre TIKTOK_CLIENT_KEY ressemble à une clé Sandbox. Production et Bac à sable ont des clés différentes. Copiez les identifiants depuis l\'onglet Production dans TikTok for Developers.');
                }
            }

            if (status === 403 && privacyLevel !== 'SELF_ONLY' && privacyOptions.includes('SELF_ONLY')) {
                try {
                    initRes = await doInit('SELF_ONLY');
                    if (initRes?.data?.data?.publish_id) {
                        console.log('[TikTok] 403 (app non audité) → publication en mode privé (SELF_ONLY) réussie.');
                    }
                } catch (retryErr) {
                    const retryBody = retryErr.response?.data?.error || {};
                    throw new Error(build403Message(retryBody, true));
                }
            } else if (status === 403) {
                throw new Error(build403Message(errBody, privacyLevel === 'SELF_ONLY'));
            } else {
                const msg = errBody.message || initErr.message;
                throw new Error(msg || `TikTok init échec (${status || 'erreur'})`);
            }
        }

        const err = initRes.data?.error;
        if (err && err.code !== 'ok') {
            const msg = err.message || err.code || 'Échec init publication TikTok';
            if (String(msg).toLowerCase().includes('chunk')) {
                console.error('[TikTok] Init refusé (chunk/taille) — envoyé: video_size=', videoSizeInt, 'chunk_size=', chunkSizeInt, 'total_chunk_count=', totalChunkCountInt, 'buffer.length=', buffer.length);
            }
            throw new Error(msg);
        }

        const publishId = initRes.data?.data?.publish_id;
        const uploadUrl = initRes.data?.data?.upload_url;
        if (!publishId || !uploadUrl) {
            throw new Error('Réponse TikTok init invalide (publish_id ou upload_url manquant).');
        }

        // TikTok: envoi séquentiel par chunks (doc « Travailler par blocs »). Un seul PUT si totalChunkCount === 1.
        const mimeType = video.mimetype || 'video/mp4';
        if (totalChunkCount === 1) {
            await axios.put(uploadUrl, buffer, {
                headers: {
                    'Content-Type': mimeType,
                    'Content-Range': `bytes 0-${videoSize - 1}/${videoSize}`,
                    'Content-Length': String(videoSize)
                },
                maxBodyLength: Infinity,
                maxContentLength: Infinity,
                timeout: 300000
            });
        } else {
            for (let i = 0; i < totalChunkCount; i++) {
                const firstByte = i * chunkSizeBytes;
                // Dernier chunk : jusqu'à la fin du fichier (doc TikTok : final chunk can be > chunk_size, up to 128 MB)
                const lastByte = (i === totalChunkCount - 1) ? (videoSize - 1) : (firstByte + chunkSizeBytes - 1);
                const chunkBuffer = buffer.subarray(firstByte, lastByte + 1);
                const chunkLength = chunkBuffer.length;
                const res = await axios.put(uploadUrl, chunkBuffer, {
                    headers: {
                        'Content-Type': mimeType,
                        'Content-Range': `bytes ${firstByte}-${lastByte}/${videoSize}`,
                        'Content-Length': String(chunkLength)
                    },
                    maxBodyLength: Infinity,
                    maxContentLength: Infinity,
                    timeout: 300000,
                    validateStatus: (status) => status === 206 || status === 201
                });
                if (res.status === 201) {
                    break;
                }
            }
        }

        return {
            success: true,
            postId: publishId,
            url: 'https://www.tiktok.com/'
        };
    }

    async delete(postId, accessToken) {
        return false;
    }

    /**
     * Récupère le statut de la publication. TikTok ne renvoie pas views/likes via status;
     * on retourne un objet minimal pour la page Statistiques.
     */
    async getAnalytics(postId, accessToken) {
        try {
            const res = await axios.post(
                `${TIKTOK_API_BASE}/post/publish/status/fetch/`,
                { publish_id: postId },
                {
                    headers: {
                        Authorization: `Bearer ${accessToken}`,
                        'Content-Type': 'application/json; charset=UTF-8'
                    }
                }
            );
            const data = res.data?.data;
            const err = res.data?.error;
            if (err && err.code !== 'ok') {
                if (err.code === 'invalid_publish_id') {
                    return { views: 0, likes: 0, comments: 0, shares: 0, error: 'Publication introuvable.' };
                }
                return { views: 0, likes: 0, comments: 0, shares: 0, error: err.message || err.code };
            }
            const status = data?.status || '';
            if (status === 'FAILED') {
                const failReason = data?.fail_reason || 'Publication échouée.';
                const friendlyMessage = failReason === 'picture_size_check_failed'
                    ? 'TikTok a refusé la vidéo : dimensions non conformes. La largeur et la hauteur doivent être entre 360 px et 4096 px (voir contraintes TikTok).'
                    : failReason;
                return { views: 0, likes: 0, comments: 0, shares: 0, error: friendlyMessage };
            }
            return {
                views: 0,
                likes: 0,
                comments: 0,
                shares: 0,
                status,
                post_id: data?.publicaly_available_post_id?.[0]
            };
        } catch (e) {
            return {
                views: 0,
                likes: 0,
                comments: 0,
                shares: 0,
                error: e.response?.data?.error?.message || e.message
            };
        }
    }

    async exists(postId, accessToken) {
        try {
            const res = await axios.post(
                `${TIKTOK_API_BASE}/post/publish/status/fetch/`,
                { publish_id: postId },
                {
                    headers: {
                        Authorization: `Bearer ${accessToken}`,
                        'Content-Type': 'application/json; charset=UTF-8'
                    }
                }
            );
            const status = res.data?.data?.status;
            return status !== 'FAILED' && status !== undefined;
        } catch {
            return false;
        }
    }
}

module.exports = TikTokPublicationAdapter;
