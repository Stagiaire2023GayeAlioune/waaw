const BasePublicationAdapter = require('./basePublicationAdapter');
const axios = require('axios');
const fs = require('fs');
const { createDpopProof } = require('../../utils/dpop');

/**
 * Décode le payload du JWT et retourne le claim aud (audience).
 * Pour les tokens OAuth Bluesky, aud peut être un did:web (PDS) — on en déduit l'URL HTTPS.
 */
function getPdsUrlFromToken(accessToken) {
    try {
        const parts = String(accessToken).split('.');
        if (parts.length !== 3) return null;
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
        const aud = payload.aud;
        if (!aud) return null;
        if (typeof aud !== 'string') return null;
        if (aud.startsWith('did:web:')) {
            const host = aud.slice('did:web:'.length).replace(/:/g, '.');
            return `https://${host}`;
        }
        if (aud.startsWith('https://')) return aud;
        return null;
    } catch {
        return null;
    }
}

/**
 * Adapter de publication pour Bluesky (AT Protocol)
 * Les tokens OAuth sont DPoP-bound : chaque requête utilise DPoP + Authorization: DPoP <token>.
 * Le token OAuth doit être utilisé contre le PDS indiqué dans "aud" (pas bsky.social).
 * - Post: com.atproto.repo.createRecord (app.bsky.feed.post)
 * - Images: com.atproto.repo.uploadBlob puis embed app.bsky.embed.images
 * Doc: https://docs.bsky.app/docs/tutorials/creating-a-post
 */
const DEFAULT_PDS = 'https://bsky.social';
const VIDEO_SERVICE_URL = 'https://video.bsky.app';
const VIDEO_SERVICE_AUD = 'did:web:video.bsky.app';
const MAX_TEXT = 300;
const MAX_IMAGES = 4;
const MAX_IMAGE_BYTES = 1_000_000; // 1 MB par image (doc Bluesky)
const MAX_VIDEOS = 1;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB (doc Bluesky)
const VIDEO_JOB_POLL_INTERVAL_MS = 2000;
const VIDEO_JOB_POLL_MAX_WAIT_MS = 5 * 60 * 1000; // 5 min

class BlueskyPublicationAdapter extends BasePublicationAdapter {
    constructor() {
        super('bluesky');
        this.pdsUrl = DEFAULT_PDS;
        this.maxTextLength = MAX_TEXT;
        this.maxImages = MAX_IMAGES;
    }

    canCombineVideoAndImages() {
        return false; // Un seul type de média par post (vidéo OU images), donc posts séparés pour que les images soient aussi publiées
    }

    _dpopHeaders(accessToken, method, url, dpopKeyPair, nonce) {
        const { proof } = createDpopProof(method, url, nonce, dpopKeyPair, accessToken);
        return {
            'Authorization': `DPoP ${accessToken}`,
            'DPoP': proof,
            'Content-Type': 'application/json'
        };
    }

    /**
     * Upload blob via axios. AT Protocol attend un corps binaire brut avec Content-Type: image/* (pas multipart).
     * @param {string} pdsBase - URL de base du PDS (ex. https://entoloma.us-west.host.bsky.network depuis aud du token).
     */
    async _uploadBlobNode(filePathOrBuffer, mimeType, accessToken, dpopKeyPair, pdsBase) {
        const base = (pdsBase || this.pdsUrl).replace(/\/+$/, '');
        const url = `${base}/xrpc/com.atproto.repo.uploadBlob`;
        const getBody = () => {
            if (typeof filePathOrBuffer === 'string') {
                return fs.readFileSync(filePathOrBuffer);
            }
            return Buffer.isBuffer(filePathOrBuffer) ? filePathOrBuffer : Buffer.from(filePathOrBuffer);
        };
        const doRequest = (nonce) => {
            const body = getBody();
            const { proof } = createDpopProof('POST', url, nonce, dpopKeyPair, accessToken);
            const m = String(mimeType || '');
            const contentType = /^image\//.test(m) ? m : /^video\//.test(m) ? m : 'image/jpeg';
            return axios.post(url, body, {
                headers: {
                    'Authorization': `DPoP ${accessToken}`,
                    'DPoP': proof,
                    'Content-Type': contentType,
                    'Content-Length': String(body.length)
                },
                maxBodyLength: Infinity,
                maxContentLength: Infinity,
                validateStatus: (s) => s < 500
            });
        };
        let response = await doRequest(undefined);
        if (response.status === 401 && response.data?.error === 'use_dpop_nonce' && response.headers?.['dpop-nonce']) {
            response = await doRequest(response.headers['dpop-nonce']);
        }
        if (response.status >= 400) {
            const err = response.data?.message || response.data?.error || `Upload blob failed ${response.status}`;
            throw new Error(err);
        }
        return response.data.blob;
    }

    /**
     * Obtient un token de service pour le service vidéo Bluesky (video.bsky.app).
     * Nécessaire pour que la vidéo soit prétraitée et stockée correctement (évite "Vidéo non trouvée").
     */
    async _getVideoServiceToken(pdsBase, accessToken, dpopKeyPair) {
        const base = (pdsBase || this.pdsUrl).replace(/\/+$/, '');
        const exp = Math.floor(Date.now() / 1000) + 30 * 60;
        const lxm = 'app.bsky.video.uploadVideo';
        const url = `${base}/xrpc/com.atproto.server.getServiceAuth?aud=${encodeURIComponent(VIDEO_SERVICE_AUD)}&exp=${exp}&lxm=${encodeURIComponent(lxm)}`;
        const doReq = (nonce) => {
            const headers = this._dpopHeaders(accessToken, 'GET', url, dpopKeyPair, nonce);
            delete headers['Content-Type'];
            return axios.get(url, { headers, validateStatus: (s) => s < 500 });
        };
        let res = await doReq(undefined);
        if (res.status === 401 && res.data?.error === 'use_dpop_nonce' && res.headers?.['dpop-nonce']) {
            res = await doReq(res.headers['dpop-nonce']);
        }
        if (res.status >= 400) throw new Error(res.data?.message || res.data?.error || 'getServiceAuth failed');
        const token = res.data?.token;
        if (!token) throw new Error('Token service vidéo absent dans la réponse.');
        return token;
    }

    /**
     * Envoie la vidéo au service video.bsky.app et retourne le jobId.
     */
    async _uploadVideoToService(videoBody, mimeType, serviceToken, did, fileName) {
        const url = `${VIDEO_SERVICE_URL}/xrpc/app.bsky.video.uploadVideo?did=${encodeURIComponent(did)}&name=${encodeURIComponent(fileName || 'video.mp4')}`;
        const contentType = /^video\//.test(String(mimeType || '')) ? mimeType : 'video/mp4';
        const res = await axios.post(url, videoBody, {
            headers: {
                'Authorization': `Bearer ${serviceToken}`,
                'Content-Type': contentType,
                'Content-Length': String(videoBody.length)
            },
            maxBodyLength: Infinity,
            maxContentLength: Infinity,
            validateStatus: (s) => s < 500
        });
        if (res.status >= 400) throw new Error(res.data?.message || res.data?.error || `uploadVideo failed ${res.status}`);
        const jobId = res.data?.job_id ?? res.data?.jobId;
        if (!jobId) throw new Error('Réponse upload vidéo sans job_id.');
        return jobId;
    }

    /**
     * Attend que le job vidéo soit terminé et retourne le blob à utiliser dans l'embed.
     */
    async _waitForVideoBlob(jobId, serviceToken) {
        const url = `${VIDEO_SERVICE_URL}/xrpc/app.bsky.video.getJobStatus?job_id=${encodeURIComponent(jobId)}`;
        const start = Date.now();
        while (Date.now() - start < VIDEO_JOB_POLL_MAX_WAIT_MS) {
            const res = await axios.get(url, {
                headers: { 'Authorization': `Bearer ${serviceToken}` },
                validateStatus: (s) => s < 500
            });
            if (res.status >= 400) throw new Error(res.data?.message || res.data?.error || 'getJobStatus failed');
            const state = (res.data?.state ?? res.data?.status ?? '').toLowerCase();
            const blob = res.data?.blob;
            if (state.includes('fail')) {
                throw new Error(res.data?.message || res.data?.error || 'Traitement vidéo échoué.');
            }
            if (blob) return blob;
            await new Promise(r => setTimeout(r, VIDEO_JOB_POLL_INTERVAL_MS));
        }
        throw new Error('Délai dépassé en attendant le traitement de la vidéo.');
    }

    async publish(content, options = {}) {
        const { text, images = [], videos = [], accessToken } = content;
        const did = options.did || content.did;
        if (!did) throw new Error('Bluesky: did (repo) manquant. Reconnectez votre compte Bluesky.');
        const dpopKeyPair = options.dpop_key_pair;
        if (!dpopKeyPair) throw new Error('Bluesky: clé DPoP manquante. Reconnectez votre compte Bluesky (connexion OAuth).');

        const pdsBase = getPdsUrlFromToken(accessToken) || this.pdsUrl;
        if (!pdsBase) throw new Error('Bluesky: impossible de déterminer le PDS depuis le token. Reconnectez votre compte Bluesky.');

        const finalText = this.buildTextWithTitle(text || '', content.title || '');
        if (finalText.length > MAX_TEXT) {
            throw new Error(`Bluesky: le texte ne doit pas dépasser ${MAX_TEXT} caractères.`);
        }

        const record = {
            $type: 'app.bsky.feed.post',
            text: finalText,
            createdAt: new Date().toISOString()
        };

        // Un seul type de média par post : vidéo (prioritaire) ou images. On utilise video.bsky.app pour éviter "Vidéo non trouvée".
        if (videos.length > 0) {
            if (videos.length > MAX_VIDEOS) throw new Error(`Bluesky: maximum ${MAX_VIDEOS} vidéo par post.`);
            const vid = videos[0];
            const pathOrBuffer = typeof vid === 'string' ? vid : (vid.path || vid.buffer);
            const mime = vid.mimetype || vid.mimeType || 'video/mp4';
            const videoBody = typeof pathOrBuffer === 'string' ? fs.readFileSync(pathOrBuffer) : (Buffer.isBuffer(pathOrBuffer) ? pathOrBuffer : Buffer.from(pathOrBuffer));
            if (videoBody.length > MAX_VIDEO_BYTES) {
                throw new Error(`Bluesky: la vidéo dépasse ${MAX_VIDEO_BYTES / (1024 * 1024)} Mo.`);
            }
            let blob;
            try {
                const fileName = (vid.originalname || vid.name || 'video.mp4').replace(/[^a-zA-Z0-9._-]/g, '_');
                const serviceToken = await this._getVideoServiceToken(pdsBase, accessToken, dpopKeyPair);
                const jobId = await this._uploadVideoToService(videoBody, mime, serviceToken, did, fileName);
                blob = await this._waitForVideoBlob(jobId, serviceToken);
            } catch (videoServiceErr) {
                // Repli : upload direct sur le PDS (la vidéo peut mettre du temps à apparaître ou afficher "non trouvée" sur certains clients)
                console.warn('[bluesky] Service vidéo indisponible, repli uploadBlob PDS:', videoServiceErr?.message || videoServiceErr);
                blob = await this._uploadBlobNode(pathOrBuffer, mime, accessToken, dpopKeyPair, pdsBase);
            }
            record.embed = {
                $type: 'app.bsky.embed.video',
                video: blob,
                aspectRatio: { width: 16, height: 9 }
            };
        } else if (images.length > 0) {
            if (images.length > MAX_IMAGES) throw new Error(`Bluesky: maximum ${MAX_IMAGES} images par post.`);
            const embedImages = [];
            for (let i = 0; i < images.length; i++) {
                const img = images[i];
                const pathOrBuffer = typeof img === 'string' ? img : (img.path || img.buffer);
                const mime = img.mimetype || img.mimeType || 'image/jpeg';
                const blob = await this._uploadBlobNode(pathOrBuffer, mime, accessToken, dpopKeyPair, pdsBase);
                if (blob.size > MAX_IMAGE_BYTES) {
                    throw new Error(`Bluesky: image ${i + 1} dépasse 1 Mo.`);
                }
                embedImages.push({
                    alt: String((img.alt || img.caption || '')).slice(0, 1000),
                    image: blob,
                    aspectRatio: { width: 1000, height: 1000 }
                });
            }
            record.embed = {
                $type: 'app.bsky.embed.images',
                images: embedImages
            };
        }

        const createUrl = `${pdsBase.replace(/\/+$/, '')}/xrpc/com.atproto.repo.createRecord`;
        const body = {
                    repo: did,
                    collection: 'app.bsky.feed.post',
                    record
        };
        const doCreate = (nonce) => axios.post(createUrl, body, {
            headers: this._dpopHeaders(accessToken, 'POST', createUrl, dpopKeyPair, nonce),
            validateStatus: (s) => s < 500
        });
        let response = await doCreate(undefined);
        if (response.status === 401 && response.data?.error === 'use_dpop_nonce' && response.headers?.['dpop-nonce']) {
            response = await doCreate(response.headers['dpop-nonce']);
        }
        if (response.status >= 400) {
            const err = response.data?.message || response.data?.error || `createRecord failed ${response.status}`;
            throw new Error(err);
        }
        const uri = response.data.uri;
        const rkey = uri ? uri.split('/').pop() : response.data.uri;
        const postUrl = `https://bsky.app/profile/${options.handle || did}/post/${rkey}`;
        return {
            success: true,
            postId: uri || rkey,
            url: postUrl
        };
    }

    async delete(postId, accessToken, options = {}) {
        let repo, rkey;
        if (postId.startsWith('at://')) {
            const parts = postId.replace('at://', '').split('/');
            repo = parts[0];
            rkey = parts[parts.length - 1];
        } else {
            throw new Error('Bluesky: postId doit être l\'URI at:// (ex: at://did:plc:xxx/app.bsky.feed.post/yyy).');
        }
        const pdsBase = getPdsUrlFromToken(accessToken) || this.pdsUrl;
        const base = (pdsBase || this.pdsUrl).replace(/\/+$/, '');
        const url = `${base}/xrpc/com.atproto.repo.deleteRecord`;
        const dpopKeyPair = options.dpop_key_pair;
        if (!dpopKeyPair) {
            const headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${accessToken}` };
            await axios.post(url, { repo, collection: 'app.bsky.feed.post', rkey }, { headers });
            return true;
        }
        const body = { repo, collection: 'app.bsky.feed.post', rkey };
        const doDelete = (nonce) => axios.post(url, body, {
            headers: this._dpopHeaders(accessToken, 'POST', url, dpopKeyPair, nonce),
            validateStatus: (s) => s < 500
        });
        let response = await doDelete(undefined);
        if (response.status === 401 && response.data?.error === 'use_dpop_nonce' && response.headers?.['dpop-nonce']) {
            response = await doDelete(response.headers['dpop-nonce']);
        }
        if (response.status >= 400) {
            const err = response.data?.message || response.data?.error || `deleteRecord failed ${response.status}`;
            throw new Error(err);
        }
        return true;
    }

    /**
     * Récupère les métriques d'engagement d'un post Bluesky (likes, réponses, reposts).
     * Utilise l'API publique Bluesky (public.api.bsky.app) qui ne nécessite pas d'auth pour les posts publics.
     * @param {string} postId - URI du post (at://did:plc:xxx/app.bsky.feed.post/rkey)
     * @returns {Promise<{ likes: number, comments: number, views: number, shares: number }>}
     */
    async getAnalytics(postId, accessToken) {
        const uri = postId.startsWith('at://') ? postId : `at://${postId}`;
        const base = 'https://public.api.bsky.app';
        const encodedUri = encodeURIComponent(uri);

        let likes = 0;
        let comments = 0;
        let shares = 0;

        try {
            // Vérifier d'abord si le post existe (getPostThread) pour que exists() et la sync suppressions fonctionnent
            const threadUrl = `${base}/xrpc/app.bsky.feed.getPostThread?uri=${encodedUri}&depth=1`;
            const threadRes = await axios.get(threadUrl, { timeout: 10000, validateStatus: (s) => s < 500 });
            if (threadRes.status === 404) {
                const err = new Error('Bluesky: post not found');
                err.response = { status: 404 };
                throw err;
            }
            const thread = threadRes.data?.thread;
            const isNotFound = !thread || (thread.$type && String(thread.$type).toLowerCase().includes('notfound'));
            if (threadRes.status === 200 && isNotFound) {
                const err = new Error('Bluesky: post not found or deleted');
                err.response = { status: 404 };
                throw err;
            }

            // Likes : pagination sur app.bsky.feed.getLikes
            let cursor;
            const maxLikesPages = 50;
            let likesPages = 0;
            do {
                const likesUrl = cursor
                    ? `${base}/xrpc/app.bsky.feed.getLikes?uri=${encodedUri}&cursor=${encodeURIComponent(cursor)}`
                    : `${base}/xrpc/app.bsky.feed.getLikes?uri=${encodedUri}`;
                const likesRes = await axios.get(likesUrl, { timeout: 10000, validateStatus: (s) => s < 500 });
                if (likesRes.status !== 200 || !likesRes.data?.likes) break;
                likes += likesRes.data.likes.length;
                cursor = likesRes.data.cursor || null;
                likesPages++;
            } while (cursor && likesPages < maxLikesPages);

            // Réponses (commentaires) : on a déjà thread depuis la vérification ci-dessus
            if (thread && thread.replies) {
                const countReplies = (node) => {
                    if (!node) return 0;
                    const r = node.replies || [];
                    return r.length + r.reduce((sum, child) => sum + countReplies(child), 0);
                };
                comments = countReplies(thread);
            }

            // Reposts (partages) : pagination sur app.bsky.feed.getRepostedBy
            let repostCursor;
            const maxRepostPages = 50;
            let repostPages = 0;
            do {
                const repostUrl = repostCursor
                    ? `${base}/xrpc/app.bsky.feed.getRepostedBy?uri=${encodedUri}&cursor=${encodeURIComponent(repostCursor)}`
                    : `${base}/xrpc/app.bsky.feed.getRepostedBy?uri=${encodedUri}`;
                const repostRes = await axios.get(repostUrl, { timeout: 10000, validateStatus: (s) => s < 500 });
                if (repostRes.status !== 200 || !repostRes.data?.repostedBy) break;
                shares += repostRes.data.repostedBy.length;
                repostCursor = repostRes.data.cursor || null;
                repostPages++;
            } while (repostCursor && repostPages < maxRepostPages);

            return { likes, comments, views: 0, shares };
        } catch (err) {
            if (err.response?.status === 404 || (err.message && /not found|deleted/.test(err.message))) {
                throw err;
            }
            console.error('[Bluesky getAnalytics]', err.message || err);
            return { likes: 0, views: 0, comments: 0, shares: 0 };
        }
    }

    validateContent(content) {
        const errors = [];
        const warnings = [];
        const text = this.buildTextWithTitle(content.text || '', content.title || '');
        if (text.length > MAX_TEXT) errors.push(`Texte: max ${MAX_TEXT} caractères (actuel: ${text.length}).`);
        const images = content.images || [];
        if (images.length > MAX_IMAGES) errors.push(`Images: max ${MAX_IMAGES} (actuel: ${images.length}).`);
        const videos = content.videos || [];
        if (videos.length > MAX_VIDEOS) errors.push(`Vidéo: max ${MAX_VIDEOS} par post (actuel: ${videos.length}).`);
        if (videos.length > 0 && images.length > 0) warnings.push('Bluesky: un seul type de média par post (vidéo ou images). La vidéo sera publiée.');
        return { valid: errors.length === 0, errors, warnings };
    }
}

module.exports = BlueskyPublicationAdapter;
