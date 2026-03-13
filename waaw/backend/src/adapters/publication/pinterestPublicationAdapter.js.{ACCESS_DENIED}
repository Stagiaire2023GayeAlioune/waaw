const BasePublicationAdapter = require('./basePublicationAdapter');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const FormData = require('form-data');
const { execFile } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);
const { getFfmpegPath } = require('../../utils/ffmpegPath');
const { getBackendUrl } = require('../../config/urls');

/**
 * Adapter de publication pour Pinterest
 * API v5: https://developers.pinterest.com/docs/api/v5/
 * - Pin image: POST /pins (board_id, title, description, media_source image_url / image_base64)
 * - Pin vidéo: POST /media { media_type: "video" } → upload S3 → GET /media/:id → POST /pins (media_source video_id + cover_image_url)
 */
class PinterestPublicationAdapter extends BasePublicationAdapter {
    constructor() {
        super('pinterest');
        const useSandbox = process.env.PINTEREST_USE_SANDBOX === 'true' || process.env.PINTEREST_USE_SANDBOX === '1';
        this.apiBaseUrl = process.env.PINTEREST_API_BASE_URL || (useSandbox ? 'https://api-sandbox.pinterest.com/v5' : 'https://api.pinterest.com/v5');
        this.maxTitleLength = 100;
        this.maxDescriptionLength = 500;
        this.uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../../uploads');
    }

    validateContent(content) {
        const errors = [];
        const warnings = [];
        const text = (content.text || '').trim();
        const title = (content.title || '').trim();
        const images = content.images || [];
        const videos = content.videos || [];

        const hasImage = images.length >= 1;
        const hasVideo = videos.length >= 1;
        if (!hasImage && !hasVideo) {
            errors.push('Pinterest nécessite au moins une image ou une vidéo par pin.');
        }
        if (images.length > 1) {
            errors.push('Pinterest accepte une seule image par pin.');
        }
        if (videos.length > 1) {
            errors.push('Pinterest accepte une seule vidéo par pin.');
        }
        if (hasVideo && !hasImage) {
            warnings.push('La miniature du pin vidéo sera générée automatiquement à partir de la vidéo (ffmpeg requis sur le serveur).');
        }
        if (title.length > this.maxTitleLength) {
            errors.push(`Le titre ne doit pas dépasser ${this.maxTitleLength} caractères.`);
        }
        if (text.length > this.maxDescriptionLength) {
            errors.push(`La description ne doit pas dépasser ${this.maxDescriptionLength} caractères.`);
        }

        return {
            valid: errors.length === 0,
            errors,
            warnings
        };
    }

    canCombineVideoAndImages() {
        return true; // Un pin peut être vidéo + 1 image (couverture)
    }

    /**
     * Retourne le chemin absolu du fichier image s'il existe (essaie plusieurs résolutions).
     * @returns {string|null} - Chemin absolu ou null si introuvable
     */
    resolveImageFilePath(image) {
        if (!image || (!image.path && !image.buffer)) return null;
        if (image.buffer && Buffer.isBuffer(image.buffer)) return null; // pas de fichier disque
        const uploadDirResolved = path.resolve(path.normalize(this.uploadDir));
        const candidates = [];
        if (image.path) {
            if (path.isAbsolute(image.path)) {
                candidates.push(image.path);
            } else {
                candidates.push(path.join(uploadDirResolved, image.path));
                candidates.push(path.join(uploadDirResolved, path.normalize(image.path)));
                candidates.push(path.join(process.cwd(), this.uploadDir, image.path));
            }
        }
        for (const p of candidates) {
            if (p && fs.existsSync(p)) return p;
        }
        return null;
    }

    /**
     * Construit l'URL publique de l'image pour la couverture d'un pin vidéo (Pinterest exige une URL).
     * Utilise image.url si valide, sinon l'URL temporaire du backend (/api/media/temp/:hash).
     * @throws {Error} si aucune URL ne peut être construite
     */
    getCoverImageUrl(image) {
        const urlOk = image && image.url && typeof image.url === 'string' && (image.url.startsWith('http://') || image.url.startsWith('https://')) && !image.url.includes('trycloudflare');
        if (urlOk) return image.url;

        const filePath = this.resolveImageFilePath(image);
        if (!filePath) {
            throw new Error('Pour un pin vidéo, l\'image de couverture doit avoir une URL accessible (ou un fichier présent dans uploads).');
        }
        const uploadDirResolved = path.resolve(path.normalize(this.uploadDir));
        const relativePath = path.relative(uploadDirResolved, path.resolve(filePath)).replace(/\\/g, '/');
        const secret = process.env.MEDIA_HASH_SECRET || 'default-secret';
        const fileHash = crypto.createHash('md5').update(relativePath + secret).digest('hex');
        const baseUrl = getBackendUrl().replace(/\/$/, '');
        if (!baseUrl) {
            throw new Error('Pour un pin vidéo avec fichier local, API_URL ou BACKEND_URL doit être défini pour exposer l\'image de couverture.');
        }
        return `${baseUrl}/api/media/temp/${fileHash}`;
    }

    /**
     * Construit media_source pour l'API Pinterest (image_url ou image_base64)
     */
    async getMediaSource(image) {
        const contentType = image.mimetype || image.file?.type || 'image/jpeg';
        const urlOk = image.url && !String(image.url).includes('trycloudflare');

        if (image.buffer && Buffer.isBuffer(image.buffer)) {
            return {
                source_type: 'image_base64',
                content_type: contentType,
                data: image.buffer.toString('base64')
            };
        }
        if (image.path) {
            const filePath = path.isAbsolute(image.path) ? image.path : path.join(this.uploadDir, image.path);
            if (fs.existsSync(filePath)) {
                const buffer = fs.readFileSync(filePath);
                return {
                    source_type: 'image_base64',
                    content_type: contentType,
                    data: buffer.toString('base64')
                };
            }
        }
        if (urlOk) {
            return {
                source_type: 'image_url',
                content_type: contentType,
                url: image.url
            };
        }
        throw new Error('Image invalide pour Pinterest (buffer ou path requis ; URL Cloudflare non utilisée).');
    }

    /**
     * Étape 1 : Enregistrer l’intention d’upload vidéo (POST /media)
     */
    async registerVideoMedia(accessToken) {
        const response = await axios.post(
            `${this.apiBaseUrl}/media`,
            { media_type: 'video' },
            {
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                },
                timeout: 30000
            }
        );
        const data = response.data;
        if (!data.media_id || !data.upload_url) {
            throw new Error('Réponse Pinterest register media invalide (media_id ou upload_url manquant).');
        }
        return {
            media_id: data.media_id,
            upload_url: data.upload_url,
            upload_parameters: data.upload_parameters || {}
        };
    }

    /**
     * Étape 2 : Envoyer le fichier vidéo vers l’URL S3 Pinterest (multipart/form-data)
     */
    async uploadVideoToS3(uploadUrl, uploadParameters, videoPathOrBuffer) {
        const form = new FormData();
        for (const [key, value] of Object.entries(uploadParameters)) {
            form.append(key, value);
        }
        const isBuffer = Buffer.isBuffer(videoPathOrBuffer);
        const mime = 'video/mp4';
        if (isBuffer) {
            form.append('file', videoPathOrBuffer, { filename: 'video.mp4', contentType: mime });
        } else {
            const filePath = path.isAbsolute(videoPathOrBuffer) ? videoPathOrBuffer : path.join(this.uploadDir, videoPathOrBuffer);
            if (!fs.existsSync(filePath)) {
                throw new Error(`Fichier vidéo introuvable: ${filePath}`);
            }
            form.append('file', fs.createReadStream(filePath), { filename: path.basename(filePath), contentType: mime });
        }

        const response = await axios.post(uploadUrl, form, {
            headers: form.getHeaders(),
            maxContentLength: Infinity,
            maxBodyLength: Infinity,
            timeout: 600000, // 10 min pour grosses vidéos
            validateStatus: (status) => status === 204 || status === 200
        });
        if (response.status !== 204 && response.status !== 200) {
            throw new Error(`Upload vidéo Pinterest échoué (HTTP ${response.status}).`);
        }
    }

    /**
     * Vérifie si ffmpeg est disponible (pour générer la couverture vidéo).
     * @returns {Promise<boolean>}
     */
    async isFfmpegAvailable() {
        try {
            await execFileAsync(getFfmpegPath(), ['-version'], { timeout: 5000 });
            return true;
        } catch (e) {
            return false;
        }
    }

    /**
     * Extrait une image de couverture depuis la vidéo (frame à 0,5 s) pour pin vidéo sans image fournie.
     * Nécessite ffmpeg. Retourne le chemin absolu du fichier JPG créé dans uploadDir.
     * @param {string|Buffer} videoPathOrBuffer - Chemin du fichier vidéo ou buffer
     * @returns {Promise<string>} - Chemin absolu de l'image générée
     */
    async extractFrameFromVideo(videoPathOrBuffer) {
        const uploadDirResolved = path.resolve(path.normalize(this.uploadDir));
        if (!fs.existsSync(uploadDirResolved)) {
            fs.mkdirSync(uploadDirResolved, { recursive: true });
        }
        let videoPath = null;
        let tempVideoPath = null;
        if (Buffer.isBuffer(videoPathOrBuffer)) {
            tempVideoPath = path.join(uploadDirResolved, `pinterest_video_${Date.now()}_${Math.random().toString(36).slice(2)}.mp4`);
            fs.writeFileSync(tempVideoPath, videoPathOrBuffer);
            videoPath = tempVideoPath;
        } else {
            videoPath = path.isAbsolute(videoPathOrBuffer) ? videoPathOrBuffer : path.join(uploadDirResolved, videoPathOrBuffer);
            if (!fs.existsSync(videoPath)) {
                throw new Error(`Fichier vidéo introuvable: ${videoPath}`);
            }
        }
        const framePath = path.join(uploadDirResolved, `pinterest_cover_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`);
        try {
            await execFileAsync(getFfmpegPath(), [
                '-y', '-i', videoPath,
                '-ss', '0.5',
                '-vframes', '1',
                '-q:v', '2',
                framePath
            ], { timeout: 30000 });
        } finally {
            if (tempVideoPath && fs.existsSync(tempVideoPath)) {
                try { fs.unlinkSync(tempVideoPath); } catch (e) { /* ignore */ }
            }
        }
        if (!fs.existsSync(framePath)) {
            throw new Error('Impossible de générer la miniature à partir de la vidéo (vérifiez que ffmpeg est installé).');
        }
        return framePath;
    }

    /**
     * Étape 3 : Attendre que le média soit prêt (GET /media/:id)
     */
    async waitForMediaReady(mediaId, accessToken, maxWaitMs = 300000) {
        const start = Date.now();
        const pollInterval = 3000;
        while (Date.now() - start < maxWaitMs) {
            const response = await axios.get(`${this.apiBaseUrl}/media/${mediaId}`, {
                headers: { 'Authorization': `Bearer ${accessToken}` },
                timeout: 15000
            });
            const status = (response.data?.status || '').toLowerCase();
            if (status === 'succeeded' || status === 'complete') {
                return true;
            }
            if (status === 'failed') {
                throw new Error('Le traitement de la vidéo par Pinterest a échoué.');
            }
            await new Promise((r) => setTimeout(r, pollInterval));
        }
        throw new Error('Délai dépassé en attendant le traitement de la vidéo par Pinterest.');
    }

    /**
     * Publie un pin (image ou vidéo) sur un board
     * @param {Object} content - { text, title?, images, videos?, accessToken }
     * @param {Object} options - { boardId: string (requis) }
     */
    async publish(content, options = {}) {
        const boardId = options.boardId || options.board_id;
        if (!boardId) {
            throw new Error('Pinterest nécessite un board (boardId). Sélectionnez un board dans les options de publication.');
        }

        const accessToken = content.accessToken;
        if (!accessToken) {
            throw new Error('Token Pinterest manquant. Reconnectez votre compte Pinterest.');
        }

        const images = content.images || [];
        const videos = content.videos || [];
        const title = (content.title || content.text || 'Sans titre').trim().substring(0, this.maxTitleLength);
        const description = (content.text || '').trim().substring(0, this.maxDescriptionLength);

        try {
            // Pin vidéo : 1 vidéo + couverture (image fournie ou générée depuis la vidéo)
            if (videos.length > 0) {
                const video = videos[0];
                const videoPathOrBuffer = video.buffer || video.path;
                if (!videoPathOrBuffer) {
                    throw new Error('Fichier vidéo manquant (buffer ou path).');
                }
                let coverImageUrl;
                let tempFramePath = null;
                const hasFfmpeg = await this.isFfmpegAvailable();
                if (images.length > 0) {
                    try {
                        coverImageUrl = this.getCoverImageUrl(images[0]);
                    } catch (e) {
                        if (!hasFfmpeg) {
                            throw new Error(
                                'Image de couverture introuvable. Ajoutez une image valide ou installez ffmpeg pour générer la miniature depuis la vidéo (https://ffmpeg.org).'
                            );
                        }
                        tempFramePath = await this.extractFrameFromVideo(videoPathOrBuffer);
                        coverImageUrl = this.getCoverImageUrl({ path: tempFramePath });
                    }
                } else {
                    if (!hasFfmpeg) {
                        throw new Error(
                            'Pour publier une vidéo sans image sur Pinterest, ajoutez une image de couverture, ou installez ffmpeg sur le serveur (https://ffmpeg.org).'
                        );
                    }
                    tempFramePath = await this.extractFrameFromVideo(videoPathOrBuffer);
                    coverImageUrl = this.getCoverImageUrl({ path: tempFramePath });
                }

                const { media_id, upload_url, upload_parameters } = await this.registerVideoMedia(accessToken);
                await this.uploadVideoToS3(upload_url, upload_parameters, videoPathOrBuffer);
                await this.waitForMediaReady(media_id, accessToken);

                const body = {
                    board_id: boardId,
                    title,
                    media_source: {
                        source_type: 'video_id',
                        cover_image_url: coverImageUrl,
                        media_id
                    }
                };
                if (description) body.description = description;

                const response = await axios.post(
                    `${this.apiBaseUrl}/pins`,
                    body,
                    {
                        headers: {
                            'Authorization': `Bearer ${accessToken}`,
                            'Content-Type': 'application/json'
                        },
                        timeout: 120000
                    }
                );

                if (tempFramePath && fs.existsSync(tempFramePath)) {
                    try { fs.unlinkSync(tempFramePath); } catch (e) { /* ignore */ }
                }

                const pin = response.data;
                const pinId = pin.id;
                const pinUrl = pin.link || (pin.id ? `https://www.pinterest.com/pin/${pinId}` : null);
                return { success: true, postId: pinId, url: pinUrl };
            }

            // Pin image uniquement
            if (images.length === 0) {
                throw new Error('Pinterest nécessite au moins une image ou une vidéo.');
            }
            const mediaSource = await this.getMediaSource(images[0]);
            const body = {
                board_id: boardId,
                title,
                media_source: mediaSource
            };
            if (description) body.description = description;

            const response = await axios.post(
                `${this.apiBaseUrl}/pins`,
                body,
                {
                    headers: {
                        'Authorization': `Bearer ${accessToken}`,
                        'Content-Type': 'application/json'
                    },
                    timeout: 120000
                }
            );

            const pin = response.data;
            const pinId = pin.id;
            const pinUrl = pin.link || (pin.id ? `https://www.pinterest.com/pin/${pinId}` : null);
            return { success: true, postId: pinId, url: pinUrl };
        } catch (error) {
            const err = error.response?.data || error.message;
            const errMsg = typeof err === 'object' && err.message ? err.message : String(err);
            console.error('Pinterest publish error:', err);
            throw new Error(`Publication Pinterest échouée: ${errMsg}`);
        }
    }

    async delete(postId, accessToken) {
        try {
            await axios.delete(
                `${this.apiBaseUrl}/pins/${postId}`,
                {
                    headers: { 'Authorization': `Bearer ${accessToken}` },
                    timeout: 30000
                }
            );
            return true;
        } catch (error) {
            if (error.response?.status === 404) return true;
            console.error('Pinterest delete error:', error.response?.data || error.message);
            throw new Error(`Suppression du pin échouée: ${error.response?.data?.message || error.message}`);
        }
    }

    async getAnalytics(postId, accessToken) {
        try {
            const response = await axios.get(
                `${this.apiBaseUrl}/pins/${postId}/analytics`,
                {
                    params: { metric_types: 'IMPRESSION,SAVE,OUTBOUND_CLICK' },
                    headers: { 'Authorization': `Bearer ${accessToken}` },
                    timeout: 10000
                }
            );
            const metrics = response.data?.daily_metrics || [];
            const last = metrics[metrics.length - 1] || {};
            return {
                likes: last.save || 0,
                views: last.impression || 0,
                comments: 0,
                shares: last.outbound_click || 0
            };
        } catch (error) {
            console.warn('Pinterest getAnalytics:', error.response?.data || error.message);
            return { likes: 0, views: 0, comments: 0, shares: 0 };
        }
    }
}

module.exports = PinterestPublicationAdapter;
