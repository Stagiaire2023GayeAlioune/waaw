const BasePublicationAdapter = require('./basePublicationAdapter');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');

/**
 * Adapter de publication pour YouTube
 * Documentation: https://developers.google.com/youtube/v3/guides/uploading_a_video
 * Note: YouTube nécessite une vidéo obligatoire
 */
class YouTubePublicationAdapter extends BasePublicationAdapter {
    constructor() {
        super('youtube');
        this.apiBaseUrl = 'https://www.googleapis.com/upload/youtube/v3';
        this.dataApiUrl = 'https://www.googleapis.com/youtube/v3';
        
        // Limites YouTube selon documentation
        this.maxVideoSize = 256 * 1024 * 1024 * 1024; // 256GB en bytes
        this.maxTitleLength = 100;
        this.maxDescriptionLength = 5000;
    }
    
    /**
     * Retry avec backoff exponentiel pour les erreurs transitoires YouTube
     * @param {Function} fn - Fonction à exécuter
     * @param {number} maxRetries - Nombre maximum de tentatives (défaut: 3)
     * @returns {Promise} - Résultat de la fonction
     */
    async retryWithBackoff(fn, maxRetries = 3) {
        for (let attempt = 0; attempt < maxRetries; attempt++) {
            try {
                return await fn();
            } catch (error) {
                const isRateLimit = error.response?.status === 429 || 
                                   error.response?.data?.error?.errors?.[0]?.reason === 'rateLimitExceeded';
                
                // Ne pas retry pour erreurs permanentes
                const isPermanentError = error.response?.status === 403 && 
                                       (error.response?.data?.error?.errors?.[0]?.reason === 'quotaExceeded' ||
                                        error.response?.data?.error?.errors?.[0]?.reason === 'youtubeSignupRequired');
                
                if (isPermanentError) {
                    throw error; // Propager immédiatement les erreurs permanentes
                }
                
                if (isRateLimit && attempt < maxRetries - 1) {
                    // Backoff exponentiel: 2s, 4s, 8s...
                    const baseDelay = Math.pow(2, attempt) * 2000;
                    // Ajouter de la randomisation (jitter)
                    const jitter = Math.random() * 1000;
                    const delay = baseDelay + jitter;
                    
                    console.warn(`YouTube: Rate limit détecté, attente de ${Math.round(delay)}ms avant retry (tentative ${attempt + 1}/${maxRetries})`);
                    await new Promise(resolve => setTimeout(resolve, delay));
                    continue;
                }
                
                throw error;
            }
        }
    }
    
    /**
     * YouTube utilise les images comme thumbnails, donc c'est "combinable"
     */
    canCombineVideoAndImages() {
        return true; // Les images sont utilisées comme thumbnails
    }
    
    /**
     * Publie une vidéo sur YouTube
     * @param {Object} content - { text (description), title, videos: [], images: [] (thumbnail), accessToken }
     * @param {Object} options - { channelId?: string }
     */
    async publish(content, options = {}) {
        try {
            const { text, title, videos = [], images = [], accessToken } = content;
            
            // YouTube nécessite une vidéo obligatoire
            if (!videos || videos.length === 0) {
                throw new Error('YouTube nécessite une vidéo obligatoire');
            }
            
            // Si plusieurs vidéos, publier en plusieurs vidéos YouTube (chaque vidéo = publication séparée)
            if (videos.length > 1) {
                console.log(`YouTube: Publication de ${videos.length} vidéo(s) (chaque vidéo sera publiée séparément sur YouTube)`);
                return await this.publishMultipleVideos(text, videos, images, content, options);
            }
            
            // Si pas de titre, utiliser le texte (description) comme titre, ou un titre par défaut
            let finalTitle = title;
            if (!finalTitle || finalTitle.trim() === '') {
                if (text && text.trim() !== '') {
                    // Utiliser les 100 premiers caractères du texte comme titre
                    finalTitle = text.substring(0, 100).trim();
                    console.log(`YouTube: Titre généré depuis le texte: "${finalTitle}"`);
                } else {
                    throw new Error('YouTube nécessite un titre obligatoire. Veuillez remplir le champ "Titre" ou "Texte"');
                }
            }
            
            // Valider la longueur du titre (max 100 caractères)
            if (finalTitle.length > 100) {
                throw new Error(`Le titre est trop long (${finalTitle.length} caractères). Maximum : 100 caractères`);
            }
            
            // Valider la longueur de la description (max 5000 caractères)
            if (text && text.length > 5000) {
                throw new Error(`La description est trop longue (${text.length} caractères). Maximum : 5000 caractères`);
            }
            
            const video = videos[0];
            
            // Valider la taille de la vidéo (max 256GB selon documentation YouTube)
            const videoSize = video.size || (video.path ? fs.statSync(video.path).size : (video.buffer?.length || 0));
            if (videoSize > this.maxVideoSize) {
                const sizeGB = (videoSize / (1024 * 1024 * 1024)).toFixed(2);
                throw new Error(`La vidéo est trop grande (${sizeGB} GB). Maximum : 256 GB selon les limites YouTube.`);
            }
            
            // Étape 1: Uploader la vidéo avec le titre final
            console.log(`YouTube: Upload de la vidéo avec le titre: "${finalTitle}"`);
            const videoId = await this.uploadVideo(video, finalTitle, text || '', accessToken);
            
            // Étape 2: Uploader le thumbnail si disponible (optionnel, ne fait pas échouer la publication)
            let thumbnailWarning = null;
            if (images.length > 0) {
                try {
                    await this.uploadThumbnail(videoId, images[0], accessToken);
                    console.log(`YouTube: Miniature uploadée avec succès pour la vidéo ${videoId}`);
                } catch (thumbnailError) {
                    // L'upload de la miniature est optionnel, on ne fait pas échouer la publication
                    console.warn(`YouTube: Échec de l'upload de la miniature (non bloquant):`, thumbnailError.message);
                    thumbnailWarning = `La vidéo a été publiée avec succès, mais la miniature n'a pas pu être ajoutée. ${thumbnailError.message}`;
                }
            }
            
            const result = {
                success: true,
                postId: videoId,
                url: `https://www.youtube.com/watch?v=${videoId}`
            };
            
            if (thumbnailWarning) {
                result.warning = thumbnailWarning;
            }
            
            return result;
            
        } catch (error) {
            console.error('YouTube publication error:', error.response?.data || error.message);
            
            // Gestion améliorée des erreurs avec messages utilisateur-friendly
            let errorMessage = error.message || 'Erreur lors de la publication sur YouTube';
            
            // Si c'est une erreur de quota, utiliser le message spécifique
            if (error.isQuotaError) {
                errorMessage = error.message;
            } else if (error.isRateLimitError) {
                errorMessage = error.message;
            } else if (error.response?.data?.error) {
                const errorData = error.response.data.error;
                const firstError = errorData.errors?.[0];
                
                // Utiliser le message d'erreur spécifique si disponible
                if (firstError?.message) {
                    errorMessage = firstError.message;
                } else if (errorData.message) {
                    errorMessage = errorData.message;
                }
            }
            
            return {
                success: false,
                error: errorMessage,
                isQuotaError: error.isQuotaError || false,
                isRateLimitError: error.isRateLimitError || false,
                retryAfter: error.retryAfter || null
            };
        }
    }
    
    /**
     * Upload une vidéo sur YouTube (résumable upload)
     */
    async uploadVideo(video, title, description, token) {
        // YouTube utilise un upload résumable en 3 étapes
        
        // Vérifier que le token est valide
        if (!token) {
            throw new Error('Token YouTube manquant. Veuillez reconnecter votre compte YouTube.');
        }
        
        // Étape 1: Initialiser l'upload
        // Valider et nettoyer le titre
        const cleanTitle = (title || '').trim();
        if (!cleanTitle || cleanTitle.length === 0) {
            throw new Error('Le titre est obligatoire pour YouTube');
        }
        if (cleanTitle.length > 100) {
            throw new Error(`Le titre est trop long (${cleanTitle.length} caractères). Maximum : 100 caractères`);
        }
        
        // Valider la description
        const cleanDescription = (description || '').trim();
        if (cleanDescription.length > 5000) {
            throw new Error(`La description est trop longue (${cleanDescription.length} caractères). Maximum : 5000 caractères`);
        }
        
        const metadata = {
            snippet: {
                title: cleanTitle,
                description: cleanDescription,
                categoryId: '22' // People & Blogs (par défaut)
            },
            status: {
                privacyStatus: 'public' // ou 'unlisted', 'private'
            }
        };
        
        try {
            const videoSize = video.size || (video.path ? fs.statSync(video.path).size : (video.buffer?.length || 0));
            
            if (!videoSize || videoSize === 0) {
                throw new Error('Impossible de déterminer la taille de la vidéo');
            }
            
            // Déterminer le Content-Type de la vidéo
            let videoContentType = 'video/*';
            if (video.mimetype) {
                videoContentType = video.mimetype;
            } else if (video.originalname) {
                const ext = video.originalname.split('.').pop().toLowerCase();
                const mimeTypes = {
                    'mp4': 'video/mp4',
                    'mov': 'video/quicktime',
                    'avi': 'video/x-msvideo',
                    'wmv': 'video/x-ms-wmv',
                    'flv': 'video/x-flv',
                    'webm': 'video/webm',
                    'mkv': 'video/x-matroska'
                };
                videoContentType = mimeTypes[ext] || 'video/*';
            }
            
            console.log(`YouTube: Initialisation de l'upload avec titre: "${cleanTitle}"`);
            console.log(`YouTube: Taille de la vidéo: ${(videoSize / 1024 / 1024).toFixed(2)} Mo`);
            console.log(`YouTube: Content-Type: ${videoContentType}`);
            console.log(`YouTube: Métadonnées:`, JSON.stringify(metadata, null, 2));
            
            // L'initialisation doit utiliser l'endpoint d'upload, pas l'API data
            const initResponse = await axios.post(
                `${this.apiBaseUrl}/videos?uploadType=resumable&part=snippet,status`,
                metadata,
                {
                    headers: {
                        'Authorization': `Bearer ${token}`,
                        'Content-Type': 'application/json',
                        'X-Upload-Content-Type': videoContentType, // Utiliser le Content-Type réel
                        'X-Upload-Content-Length': videoSize.toString() // Doit être une string
                    },
                    timeout: 60000 // 1 minute pour l'initialisation
                }
            );
            
            const uploadUrl = initResponse.headers.location;
            
            if (!uploadUrl) {
                throw new Error('Impossible d\'obtenir l\'URL d\'upload YouTube');
            }
            
            // Étape 2: Uploader la vidéo
            const { Readable } = require('stream');
            let videoStream;
            let actualVideoSize = videoSize;
            let contentType = 'video/*';
            
            // Déterminer le Content-Type basé sur le mimetype ou l'extension
            if (video.mimetype) {
                contentType = video.mimetype;
            } else if (video.originalname) {
                const ext = video.originalname.split('.').pop().toLowerCase();
                const mimeTypes = {
                    'mp4': 'video/mp4',
                    'mov': 'video/quicktime',
                    'avi': 'video/x-msvideo',
                    'wmv': 'video/x-ms-wmv',
                    'flv': 'video/x-flv',
                    'webm': 'video/webm'
                };
                contentType = mimeTypes[ext] || 'video/*';
            }
            
            console.log(`YouTube: Content-Type détecté: ${contentType}`);
            
            if (video.buffer) {
                // Priorité au buffer (contenu adapté) sur le path
                videoStream = new Readable();
                videoStream.push(video.buffer);
                videoStream.push(null);
                actualVideoSize = video.buffer.length;
            } else if (video.path) {
                videoStream = fs.createReadStream(video.path);
                actualVideoSize = fs.statSync(video.path).size;
            } else if (video.url && !String(video.url).includes('trycloudflare')) {
                const videoResponse = await axios.get(video.url, {
                    responseType: 'stream',
                    timeout: 300000
                });
                videoStream = videoResponse.data;
                actualVideoSize = parseInt(videoResponse.headers['content-length'] || videoSize);
            } else {
                throw new Error('Format de vidéo non supporté (buffer ou path requis ; URL Cloudflare non utilisée).');
            }
            
            // Vérifier que la taille correspond
            if (actualVideoSize !== videoSize) {
                console.warn(`YouTube: Taille détectée (${actualVideoSize}) différente de la taille déclarée (${videoSize})`);
            }
            
            // Utiliser retry avec backoff pour l'upload (gère les erreurs réseau et rate limits)
            // Timeout adaptatif selon la taille de la vidéo
            const videoSizeMB = actualVideoSize / (1024 * 1024);
            const adaptiveTimeout = Math.max(900000, Math.min(3600000, videoSizeMB * 60000)); // 15min minimum, 1h max, ~1min par MB
            
            console.log(`YouTube: Timeout adaptatif: ${Math.round(adaptiveTimeout / 1000)}s pour ${videoSizeMB.toFixed(2)} MB`);
            
            const uploadResponse = await this.retryWithBackoff(async () => {
                return await axios.put(
                    uploadUrl,
                    videoStream,
                    {
                        headers: {
                            'Content-Type': contentType,
                            'Content-Length': actualVideoSize.toString()
                        },
                        maxContentLength: Infinity,
                        maxBodyLength: Infinity,
                        timeout: adaptiveTimeout,
                        onUploadProgress: (progressEvent) => {
                            if (progressEvent.total) {
                                const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
                                console.log(`YouTube: Upload progress: ${percentCompleted}%`);
                            }
                        }
                    }
                );
            });
            
            if (!uploadResponse.data || !uploadResponse.data.id) {
                throw new Error('Réponse YouTube invalide: aucun ID de vidéo retourné');
            }
            
            console.log(`YouTube: Vidéo uploadée avec succès. ID: ${uploadResponse.data.id}`);
            return uploadResponse.data.id;
        } catch (error) {
            // Améliorer les logs d'erreur
            if (error.response?.status === 400) {
                console.error('YouTube: Erreur 400 Bad Request - Arguments invalides');
                console.error('YouTube: Détails complets:', JSON.stringify(error.response?.data, null, 2));
                
                const errorDetails = error.response?.data?.error;
                if (errorDetails?.errors && errorDetails.errors.length > 0) {
                    const firstError = errorDetails.errors[0];
                    console.error(`YouTube: Raison: ${firstError.reason}, Message: ${firstError.message}`);
                    console.error(`YouTube: Localisation: ${firstError.location}`);
                    
                    if (firstError.reason === 'invalidContentType' || firstError.location === 'X-Upload-Content-Type') {
                        throw new Error('Type de contenu vidéo invalide. Vérifiez le format de la vidéo.');
                    } else if (firstError.location === 'X-Upload-Content-Length') {
                        throw new Error('Taille de vidéo invalide. Vérifiez que la vidéo n\'est pas corrompue.');
                    } else if (firstError.location === 'snippet.title') {
                        throw new Error('Titre invalide. Le titre doit être non vide et respecter les limites de YouTube.');
                    } else if (firstError.reason === 'uploadLimitExceeded') {
                        throw new Error('Limite d\'upload YouTube atteinte. Votre compte YouTube a atteint la limite quotidienne ou mensuelle d\'upload de vidéos. Veuillez réessayer plus tard ou vérifier les limites de votre compte YouTube.');
                    }
                }
                
                throw new Error(`Requête YouTube invalide: ${errorDetails?.message || 'Arguments invalides'}`);
            }
            if (error.response?.status === 401) {
                console.error('YouTube: Erreur 401 Unauthorized');
                console.error('YouTube: Détails:', JSON.stringify(error.response?.data, null, 2));
                
                const errorDetails = error.response?.data?.error;
                const reason = errorDetails?.errors?.[0]?.reason;
                
                if (reason === 'youtubeSignupRequired') {
                    throw new Error('Votre compte Google n\'a pas de chaîne YouTube active. Veuillez créer une chaîne YouTube sur youtube.com avant de publier.');
                } else if (reason === 'authError' || reason === 'invalidCredentials') {
                    throw new Error('Token YouTube invalide ou expiré. Veuillez reconnecter votre compte YouTube.');
                } else {
                    throw new Error('Erreur d\'authentification YouTube. Veuillez reconnecter votre compte YouTube.');
                }
            }
            if (error.response?.status === 403) {
                console.error('YouTube: Erreur 403 Forbidden - Permissions insuffisantes');
                console.error('YouTube: Détails:', JSON.stringify(error.response?.data, null, 2));
                throw new Error('Permissions YouTube insuffisantes. Vérifiez que le scope "youtube.upload" est inclus.');
            }
            throw error;
        }
    }
    
    /**
     * Upload un thumbnail pour la vidéo.
     * YouTube exige : URL d'upload (upload/youtube/v3), corps binaire brut (pas multipart), max 2 Mo, image/jpeg ou image/png.
     */
    async uploadThumbnail(videoId, image, token) {
        const MAX_THUMB_SIZE = 2 * 1024 * 1024; // 2 MB
        try {
            let buffer;
            if (image.buffer && Buffer.isBuffer(image.buffer)) {
                buffer = image.buffer;
            } else if (image.path && fs.existsSync(image.path)) {
                buffer = fs.readFileSync(image.path);
            } else if (image.url && !String(image.url).includes('trycloudflare')) {
                const imageResponse = await axios.get(image.url, { responseType: 'arraybuffer' });
                buffer = Buffer.from(imageResponse.data);
            } else {
                throw new Error('Format d\'image non supporté (buffer ou path requis ; URL Cloudflare non utilisée).');
            }
            if (!buffer || buffer.length === 0) {
                throw new Error('Image miniature vide.');
            }
            if (buffer.length > MAX_THUMB_SIZE) {
                throw new Error(`Miniature trop volumineuse (${(buffer.length / 1024 / 1024).toFixed(2)} Mo). YouTube accepte au maximum 2 Mo.`);
            }
            const mime = (image.mimetype || '').toLowerCase();
            const contentType = (mime === 'image/png' || mime === 'image/jpeg') ? mime : 'image/jpeg';

            // YouTube exige l'URL d'upload et un corps binaire (pas de multipart) avec uploadType=media
            const uploadUrl = `${this.apiBaseUrl}/thumbnails/set?videoId=${videoId}&uploadType=media`;
            await axios.post(uploadUrl, buffer, {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': contentType,
                    'Content-Length': String(buffer.length)
                },
                maxBodyLength: Infinity,
                maxContentLength: Infinity,
                timeout: 60000
            });

            console.log(`YouTube: Miniature uploadée avec succès pour la vidéo ${videoId}`);
        } catch (error) {
            if (error.response?.status === 403) {
                const errorMessage = error.response?.data?.error?.message || error.message;
                if (errorMessage.includes('permissions to upload and set custom video thumbnails')) {
                    throw new Error('Votre compte YouTube n\'a pas les permissions nécessaires pour uploader des miniatures personnalisées. La vidéo a été publiée, mais YouTube utilisera une miniature automatique.');
                }
            }
            throw error;
        }
    }
    
    /**
     * Supprime une vidéo YouTube
     */
    async delete(videoId, accessToken) {
        try {
            console.log(`YouTube: Tentative de suppression de la vidéo ${videoId}`);
            const response = await axios.delete(
                `${this.dataApiUrl}/videos`,
                {
                    params: {
                        id: videoId
                    },
                    headers: {
                        'Authorization': `Bearer ${accessToken}`
                    },
                    timeout: 60000 // 1 minute pour supprimer une vidéo
                }
            );
            
            const success = response.status === 204; // YouTube retourne 204 No Content en cas de succès
            if (success) {
                console.log(`YouTube: Vidéo ${videoId} supprimée avec succès`);
            }
            return success;
        } catch (error) {
            console.error('YouTube delete error:', error.response?.data || error.message);
            
            // Si la vidéo n'existe plus (404), considérer comme supprimée
            if (error.response?.status === 404) {
                console.log(`YouTube: La vidéo ${videoId} n'existe plus (déjà supprimée)`);
                return true;
            }
            
            // Si accès refusé (403), la vidéo peut avoir été supprimée par l'utilisateur
            if (error.response?.status === 403) {
                console.warn(`YouTube: Accès refusé pour la vidéo ${videoId} - peut-être déjà supprimée`);
                return true; // Considérer comme supprimée
            }
            
            return false;
        }
    }
    
    /**
     * Récupère les métriques d'une vidéo YouTube
     */
    async getAnalytics(videoId, accessToken) {
        try {
            const response = await axios.get(
                `${this.dataApiUrl}/videos`,
                {
                    params: {
                        part: 'statistics,snippet',
                        id: videoId
                    },
                    headers: {
                        'Authorization': `Bearer ${accessToken}`
                    },
                    timeout: 30000 // 30 secondes pour récupérer les analytics
                }
            );
            
            if (!response.data.items || response.data.items.length === 0) {
                return {
                    likes: 0,
                    comments: 0,
                    views: 0,
                    shares: 0
                };
            }
            
            const stats = response.data.items[0].statistics;
            
            return {
                likes: parseInt(stats.likeCount || 0),
                comments: parseInt(stats.commentCount || 0),
                views: parseInt(stats.viewCount || 0),
                shares: 0 // YouTube ne fournit pas directement le nombre de partages
            };
        } catch (error) {
            console.error('YouTube analytics error:', error.response?.data || error.message);
            return {
                likes: 0,
                comments: 0,
                views: 0,
                shares: 0
            };
        }
    }
    
    /**
     * Modifie une vidéo YouTube (titre et description)
     * YouTube permet la modification via l'API Data v3
     */
    async modify(videoId, newContent, accessToken) {
        try {
            // Récupérer les détails actuels de la vidéo
            const currentResponse = await axios.get(
                `${this.dataApiUrl}/videos`,
                {
                    params: {
                        part: 'snippet',
                        id: videoId
                    },
                    headers: {
                        'Authorization': `Bearer ${accessToken}`
                    },
                    timeout: 30000 // 30 secondes pour récupérer les détails de la vidéo
                }
            );
            
            if (!currentResponse.data.items || currentResponse.data.items.length === 0) {
                throw new Error('Vidéo non trouvée');
            }
            
            const video = currentResponse.data.items[0];
            const snippet = video.snippet;
            
            // Mettre à jour avec le nouveau contenu
            const updatedSnippet = {
                ...snippet,
                title: newContent.title || snippet.title,
                description: newContent.text || snippet.description
            };
            
            const updateResponse = await axios.put(
                `${this.dataApiUrl}/videos`,
                {
                    id: videoId,
                    snippet: updatedSnippet
                },
                {
                    params: {
                        part: 'snippet'
                    },
                    headers: {
                        'Authorization': `Bearer ${accessToken}`,
                        'Content-Type': 'application/json'
                    },
                    timeout: 60000 // 1 minute pour modifier une vidéo
                }
            );
            
            return {
                success: true,
                postId: videoId
            };
        } catch (error) {
            console.error('YouTube modify error:', error.response?.data || error.message);
            return {
                success: false,
                error: error.response?.data?.error?.message || error.message
            };
        }
    }
    
    /**
     * Valide le contenu selon les contraintes YouTube
     */
    validateContent(content) {
        const errors = [];
        const warnings = [];
        
        // Titre obligatoire et max 100 caractères
        if (!content.title) {
            errors.push('YouTube nécessite un titre obligatoire');
        } else if (content.title.length > 100) {
            errors.push(`Le titre est trop long (${content.title.length} caractères). Maximum : 100 caractères`);
        }
        
        // Description : max 5000 caractères
        if (content.text && content.text.length > 5000) {
            errors.push(`La description est trop longue (${content.text.length} caractères). Maximum : 5000 caractères`);
        }
        
        // Vidéo obligatoire
        if (!content.videos || content.videos.length === 0) {
            errors.push('YouTube nécessite une vidéo obligatoire');
        } else if (content.videos.length > 1) {
            errors.push(`Trop de vidéos (${content.videos.length}). Maximum : 1 vidéo`);
        }
        
        // Thumbnail : max 1, max 2 Mo
        if (content.images && content.images.length > 1) {
            errors.push(`Trop d'images (${content.images.length}). Maximum : 1 image (thumbnail)`);
        }
        
        return {
            valid: errors.length === 0,
            errors: errors,
            warnings: warnings
        };
    }
    
    /**
     * Publie plusieurs vidéos sur YouTube (chaque vidéo = publication séparée)
     */
    async publishMultipleVideos(text, videos, images, content, options) {
        const results = {
            success: true,
            posts: [],
            message: `Publication de ${videos.length} vidéo(s) sur YouTube`
        };
        
        // Publier chaque vidéo séparément (YouTube = 1 vidéo = 1 publication)
        for (let i = 0; i < videos.length; i++) {
            const video = videos[i];
            try {
                // Pour chaque vidéo, utiliser le titre et le texte
                // Si plusieurs vidéos, on peut ajouter un suffixe au titre
                let videoTitle = content.title || '';
                if (videos.length > 1 && !videoTitle) {
                    // Si pas de titre, générer depuis le texte
                    videoTitle = (content.text || '').substring(0, 100).trim();
                }
                if (videos.length > 1 && videoTitle) {
                    // Ajouter un suffixe pour différencier les vidéos
                    const maxTitleLength = 90; // Réserver de l'espace pour le suffixe
                    if (videoTitle.length > maxTitleLength) {
                        videoTitle = videoTitle.substring(0, maxTitleLength);
                    }
                    videoTitle = `${videoTitle} (${i + 1}/${videos.length})`;
                }
                
                const videoContent = {
                    ...content,
                    title: videoTitle,
                    videos: [video],
                    images: i === 0 ? images : [] // Utiliser les images seulement pour la première vidéo (thumbnail)
                };
                
                const videoResult = await this.publish(videoContent, options);
                results.posts.push({
                    type: 'video',
                    index: i + 1,
                    total: videos.length,
                    ...videoResult
                });
                console.log(`YouTube: Vidéo ${i + 1}/${videos.length} publiée (ID: ${videoResult.postId})`);
            } catch (error) {
                console.error(`YouTube: Erreur publication vidéo ${i + 1}:`, error.message);
                results.posts.push({
                    type: 'video',
                    index: i + 1,
                    total: videos.length,
                    success: false,
                    error: error.message
                });
            }
        }
        
        const hasSuccess = results.posts.some(p => p.success);
        if (!hasSuccess) {
            results.success = false;
            results.error = 'Aucune vidéo n\'a pu être publiée';
        }
        
        return results;
    }
}

module.exports = YouTubePublicationAdapter;

