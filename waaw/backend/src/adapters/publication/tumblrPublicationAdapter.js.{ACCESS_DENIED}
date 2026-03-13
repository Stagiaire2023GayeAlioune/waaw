const BasePublicationAdapter = require('./basePublicationAdapter');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');

/**
 * Adapter de publication pour Tumblr
 * Documentation: https://www.tumblr.com/docs/en/api/v2#posting
 * NPF: https://www.tumblr.com/docs/npf
 * - User-Agent requis (doc Tumblr)
 * - Création via endpoint Neue Post Format: POST /v2/blog/{id}/posts
 */
const TUMBLR_USER_AGENT = 'WaaW-Interface/1.0 (https://waaw.cloud)';

class TumblrPublicationAdapter extends BasePublicationAdapter {
    constructor() {
        super('tumblr');
        this.apiBaseUrl = 'https://api.tumblr.com/v2';
        this.maxTextLength = 65536;
    }

    _headers(accessToken) {
        return {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            'User-Agent': TUMBLR_USER_AGENT
        };
    }

    /**
     * Normalise une valeur brute en identifiant blog : toujours xxx.tumblr.com.
     * Gère les URLs type www.tumblr.com/blog/view/waaw-interface-1 renvoyées par l'API Tumblr.
     */
    _blogIdentifier(options = {}) {
        const raw = options.tumblr_blog || options.blog_identifier || null;
        if (!raw || typeof raw !== 'string') return null;
        const cleaned = raw.replace(/^https?:\/\//, '').replace(/\/$/, '').trim();
        if (!cleaned) return null;
        const blogViewMatch = cleaned.match(/^(?:www\.)?tumblr\.com\/blog\/view\/([^/?#]+)/i);
        if (blogViewMatch) return `${blogViewMatch[1]}.tumblr.com`;
        if (cleaned.endsWith('.tumblr.com') && !cleaned.startsWith('www.tumblr.com/')) return cleaned;
        return `${cleaned.replace(/\.tumblr\.com$/i, '')}.tumblr.com`;
    }

    /**
     * Segment pour l'URL d'appel API : nom court (ex: waaw-interface-1).
     */
    _blogPathSegment(blogId) {
        if (!blogId) return '';
        const cleaned = String(blogId).replace(/^https?:\/\//, '').replace(/\/$/, '').trim();
        const blogViewMatch = cleaned.match(/^(?:www\.)?tumblr\.com\/blog\/view\/([^/?#]+)/i);
        if (blogViewMatch) return blogViewMatch[1];
        if (cleaned.endsWith('.tumblr.com')) return cleaned.slice(0, -'.tumblr.com'.length);
        return cleaned;
    }

    canCombineVideoAndImages() {
        return false;
    }

    validateContent(content) {
        const errors = [];
        const text = (content.text || '').trim();
        if (text.length > this.maxTextLength) {
            errors.push(`Le texte ne doit pas dépasser ${this.maxTextLength} caractères.`);
        }
        if (content.images && content.images.length > 1) {
            errors.push(`Tumblr : 1 image par post (fourni: ${content.images.length}).`);
        }
        if (content.videos && content.videos.length > 1) {
            errors.push('Tumblr : 1 vidéo par post.');
        }
        if (content.audios && content.audios.length > 1) {
            errors.push('Tumblr : 1 audio par post.');
        }
        return {
            valid: errors.length === 0,
            errors,
            warnings: []
        };
    }

    /**
     * Publie sur Tumblr (post texte ou photo).
     * @param {Object} content - { text, title?, images?: [], accessToken }
     * @param {Object} options - { tumblr_blog?: string } (ex: 'monblog.tumblr.com')
     */
    async publish(content, options = {}) {
        const accessToken = content.accessToken;
        if (!accessToken) {
            throw new Error('Token Tumblr manquant. Reconnectez votre compte Tumblr.');
        }

        const blogId = this._blogIdentifier(options);
        if (!blogId) {
            throw new Error('Blog Tumblr non spécifié. Indiquez options.tumblr_blog (ex: monblog.tumblr.com).');
        }

        const text = (content.text || '').trim().substring(0, this.maxTextLength);
        const title = (content.title || '').trim().substring(0, 256);
        const hasImages = content.images && content.images.length > 0;
        const hasVideo = content.videos && content.videos.length > 0;
        const hasAudio = content.audios && content.audios.length > 0;

        // Titre + texte regroupés en une seule légende pour chaque média (pas de post "texte seul" en plus)
        const captionForMedia = [title, text].filter(Boolean).join('\n\n').trim() || '';

        try {
            const pathSegment = this._blogPathSegment(blogId);
            const blogEncoded = encodeURIComponent(pathSegment || blogId.replace(/^https?:\/\//, '').replace(/\/$/, ''));
            const url = `${this.apiBaseUrl}/blog/${blogEncoded}/post`;

            let body;
            let useMultipart = false;
            let formData;

            if (hasImages && content.images[0]) {
                const img = content.images[0];
                let imageBuffer = typeof img === 'object' && img.buffer && Buffer.isBuffer(img.buffer) ? img.buffer : null;
                if (!imageBuffer && typeof img === 'object' && img.path) {
                    const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../../uploads');
                    const filePath = path.isAbsolute(img.path) ? img.path : path.join(uploadDir, img.path);
                    if (fs.existsSync(filePath)) {
                        imageBuffer = fs.readFileSync(filePath);
                    }
                }
                const imageUrl = typeof img === 'string' ? img : (img.url || img.file_url);
                if (imageBuffer) {
                    formData = new FormData();
                    formData.append('type', 'photo');
                    if (captionForMedia) formData.append('caption', captionForMedia);
                    const mime = (img.mimetype || img.mime_type || 'image/jpeg').split(';')[0].trim();
                    const ext = mime === 'image/png' ? 'png' : mime === 'image/gif' ? 'gif' : 'jpg';
                    formData.append('data', imageBuffer, { filename: `photo.${ext}`, contentType: mime });
                    useMultipart = true;
                } else if (imageUrl && (imageUrl.startsWith('http://') || imageUrl.startsWith('https://'))) {
                    body = { type: 'photo', caption: text || undefined, source: imageUrl };
                } else {
                    throw new Error('Image requise : fournissez un fichier (buffer/path) ou une URL publique. En relance, republiez depuis la page Publication.');
                }
            } else if (hasVideo && content.videos[0]) {
                const vid = content.videos[0];
                let videoBuffer = typeof vid === 'object' && vid.buffer && Buffer.isBuffer(vid.buffer) ? vid.buffer : null;
                if (!videoBuffer && typeof vid === 'object' && vid.path) {
                    const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../../uploads');
                    const filePath = path.isAbsolute(vid.path) ? vid.path : path.join(uploadDir, vid.path);
                    if (fs.existsSync(filePath)) {
                        videoBuffer = fs.readFileSync(filePath);
                    }
                }
                const videoUrl = typeof vid === 'string' ? vid : (vid.url || vid.file_url);
                if (videoBuffer) {
                    formData = new FormData();
                    formData.append('type', 'video');
                    if (captionForMedia) formData.append('caption', captionForMedia);
                    const mime = (vid.mimetype || vid.mime_type || 'video/mp4').split(';')[0].trim();
                    formData.append('data', videoBuffer, { filename: 'video.mp4', contentType: mime });
                    useMultipart = true;
                } else if (videoUrl && (videoUrl.startsWith('http://') || videoUrl.startsWith('https://'))) {
                    body = { type: 'video', caption: text || undefined, embed: videoUrl };
                } else {
                    throw new Error('Vidéo requise : fournissez un fichier (buffer) ou une URL publique (ex. lien YouTube).');
                }
            } else if (hasAudio && content.audios[0]) {
                const audioUrl = typeof content.audios[0] === 'string' ? content.audios[0] : (content.audios[0].url || content.audios[0].file_url);
                body = { type: 'audio', caption: captionForMedia || undefined, external_url: audioUrl };
            } else {
                body = { type: 'text', title: title || undefined, body: text || ' ' };
            }

            const headers = {
                'Authorization': `Bearer ${accessToken}`,
                'User-Agent': TUMBLR_USER_AGENT
            };
            if (!useMultipart) headers['Content-Type'] = 'application/json';

            const response = useMultipart
                ? await axios.post(url, formData, {
                    headers: { ...headers, ...formData.getHeaders() },
                    timeout: 90000,
                    maxContentLength: Infinity,
                    maxBodyLength: Infinity
                })
                : await axios.post(url, body, { headers, timeout: 60000 });

            const data = response.data;
            const created = data?.response;
            // Utiliser id_string pour éviter la perte de précision des entiers 64 bits en JS (doc Tumblr)
            const idRaw = created?.id ?? created?.id_string;
            const idStr = idRaw != null ? String(idRaw) : null;
            // Toujours construire l'URL canonique (blog.tumblr.com/post/ID) pour "Voir le post" dans l'historique
            // L'API peut renvoyer un post_url type "blog view" qui n'ouvre pas le post directement
            const hostname = (blogId || '').replace(/^https?:\/\//, '').split('/')[0].trim() || `${pathSegment || 'blog'}.tumblr.com`;
            const canonicalPostUrl = idStr && hostname ? `https://${hostname}/post/${idStr}` : null;

            if (!idStr) {
                throw new Error('Réponse Tumblr invalide (id manquant).');
            }
            return {
                success: true,
                postId: idStr,
                url: canonicalPostUrl || undefined
            };
        } catch (error) {
            const d = error.response?.data;
            const status = error.response?.status;
            const code = Array.isArray(d?.errors) && d.errors[0]?.code ? d.errors[0].code : null;
            let msg = d?.meta?.msg
                || (Array.isArray(d?.errors) && d.errors[0]?.detail ? d.errors[0].detail : d?.errors?.[0])
                || (Array.isArray(d?.response?.errors) ? d.response.errors[0] : null)
                || error.message;
            if (status === 403 && code === 8004) {
                msg = 'Limite Tumblr atteinte (doc API : 250 posts/jour, 20 vidéos/jour, 60 min de vidéo/jour). Réessayez plus tard ou demain.';
            }
            console.error('Tumblr publish error:', error.response?.data || error.message);
            throw new Error(`Publication Tumblr échouée: ${msg}`);
        }
    }

    async delete(postId, accessToken, deleteOptions = {}) {
        if (!postId || !accessToken) {
            throw new Error('postId et accessToken requis pour supprimer un post Tumblr.');
        }
        const blogId = deleteOptions.tumblr_blog || this._blogIdentifier(deleteOptions);
        if (!blogId) throw new Error('Blog Tumblr non spécifié pour la suppression (indicateur manquant ou URL du post non enregistrée).');
        try {
            const pathSegment = this._blogPathSegment(blogId);
            const blogEncoded = encodeURIComponent(pathSegment || blogId.replace(/^https?:\/\//, '').replace(/\/$/, ''));
            await axios.delete(
                `${this.apiBaseUrl}/blog/${blogEncoded}/post/${encodeURIComponent(postId)}`,
                { headers: this._headers(accessToken), timeout: 30000 }
            );
            return true;
        } catch (error) {
            if (error.response?.status === 404) return true;
            console.error('Tumblr delete error:', error.response?.data || error.message);
            throw new Error(error.response?.data?.meta?.msg || error.message || 'Suppression Tumblr échouée');
        }
    }

    async getAnalytics(postId, accessToken) {
        if (!postId || !accessToken) {
            throw new Error('postId et accessToken requis pour les statistiques Tumblr.');
        }
        try {
            const blogId = this._blogIdentifier({});
            const blogEncoded = blogId ? encodeURIComponent(blogId.replace(/^https?:\/\//, '').replace(/\/$/, '')) : null;
            if (!blogEncoded) return { likes: 0, comments: 0, views: 0, shares: 0 };
            const response = await axios.get(
                `${this.apiBaseUrl}/blog/${blogEncoded}/posts?id=${encodeURIComponent(postId)}`,
                { headers: this._headers(accessToken), timeout: 30000 }
            );
            const posts = response.data?.response?.posts || [];
            const post = posts[0];
            if (!post) return { likes: 0, comments: 0, views: 0, shares: 0 };
            return {
                likes: post.like_count ?? 0,
                comments: post.note_count ?? 0,
                views: post.views ?? 0,
                shares: post.reblog_count ?? 0
            };
        } catch (error) {
            if (error.response?.status === 404) {
                throw Object.assign(new Error('Post Tumblr introuvable.'), { response: error.response });
            }
            console.error('Tumblr getAnalytics error:', error.response?.data || error.message);
            return { likes: 0, comments: 0, views: 0, shares: 0 };
        }
    }
}

module.exports = TumblrPublicationAdapter;
