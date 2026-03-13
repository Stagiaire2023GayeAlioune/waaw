const BasePublicationAdapter = require('./basePublicationAdapter');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const { Readable } = require('stream');
const facebookOAuthAdapter = require('../oauth/facebookAdapter');
const metaRateLimitService = require('../../services/metaRateLimitService');

/**
 * Adapter de publication pour Facebook
 * Documentation: https://developers.facebook.com/docs/graph-api/reference/page/feed
 * Version API: v21.0+ (v18.0 expire le 26 janvier 2026)
 */
class FacebookPublicationAdapter extends BasePublicationAdapter {
    constructor() {
        super('facebook');
        // Utiliser v21.0+ pour éviter l'expiration proche de v18.0
        // v21.0 est supportée jusqu'en octobre 2026 minimum
        this.apiBaseUrl = process.env.FACEBOOK_API_VERSION 
            ? `https://graph.facebook.com/${process.env.FACEBOOK_API_VERSION}`
            : 'https://graph.facebook.com/v21.0';
        this.currentUserId = null; // Sera défini lors de la publication
    }
    
    /**
     * Capture les headers de rate limit Meta depuis une réponse
     * @param {Object} response - Réponse axios
     * @param {number} userId - ID utilisateur (optionnel)
     */
    captureRateLimitHeaders(response, userId = null) {
        if (!response || !response.headers) return;
        
        try {
            const rateLimitInfo = metaRateLimitService.parseRateLimitHeaders(response);
            if (rateLimitInfo.usagePercentage > 0 && userId) {
                metaRateLimitService.updateUsageCache(userId, 'facebook', rateLimitInfo);
                if (rateLimitInfo.usagePercentage > 70) {
                    console.log(`[Facebook] ⚠️ Rate limit: ${rateLimitInfo.usagePercentage}% d'utilisation`);
                }
            }
        } catch (error) {
            // Ignorer les erreurs de parsing des headers
        }
    }
    
    /**
     * Facebook ne permet pas de combiner vidéo + images dans un même post
     */
    canCombineVideoAndImages() {
        return false;
    }
    
    /**
     * Publie sur Facebook (page uniquement - l'API profil est dépréciée)
     * @param {Object} content - { text, images: [], videos: [], accessToken }
     * @param {Object} options - { pageId?: string, pageAccessToken?: string }
     */
    async publish(content, options = {}) {
        try {
            const { text, images = [], videos = [], accessToken } = content;
            let { pageId, pageAccessToken } = options;
            
            // Stocker l'ID utilisateur pour le rate limiting
            this.currentUserId = options.userId || null;
            
            // Si pas de page spécifiée, récupérer les pages de l'utilisateur
            if (!pageId || !pageAccessToken) {
                const pages = await this.getUserPages(accessToken);
                if (pages.length === 0) {
                    // Message d'erreur plus détaillé
                    const errorMsg = 'Aucune page Facebook trouvée. ' +
                        'Pour publier sur Facebook, vous devez :\n' +
                        '1. Créer une page Facebook (facebook.com/pages/create)\n' +
                        '2. Vous assurer d\'être administrateur de la page\n' +
                        '3. Reconnecter votre compte Facebook avec les permissions "pages_show_list" et "pages_read_engagement"';
                    throw new Error(errorMsg);
                }
                // Utiliser la première page disponible
                pageId = pageId || pages[0].id;
                pageAccessToken = pageAccessToken || pages[0].access_token;
                console.log(`Facebook: Utilisation de la page "${pages[0].name}" (ID: ${pageId})`);
            }
            
            // Utiliser le token de la page (obligatoire pour publier)
            const token = pageAccessToken;
            const targetId = pageId;
            
            // Construire le message avec titre si disponible
            const { title } = content;
            const finalText = this.buildTextWithTitle(text, title);
            
            // Si plusieurs vidéos, publier en plusieurs posts
            if (videos.length > 1) {
                console.log(`Facebook: Publication de ${videos.length} vidéo(s) en posts séparés (Facebook limite à 1 vidéo par post)`);
                return await this.publishMultipleVideos(finalText, videos, images, content, { ...options, pageId: targetId, pageAccessToken: token });
            }
            
            // Si on a vidéo + images, Facebook ne permet pas de les combiner dans un même post
            // On publie donc la vidéo, puis les images dans un post séparé
            if (videos.length > 0 && images.length > 0) {
                console.log('Facebook: Publication avec vidéo + images (Facebook ne permet pas de combiner dans un même post)');
                console.log('Facebook: Publication de la vidéo, puis des images dans un post séparé');
                return await this.publishVideoAndImagesSeparately(finalText, videos[0], images, token, targetId);
            }
            
            // Si on a une vidéo seule
            if (videos.length > 0) {
                return await this.publishWithVideo(finalText, videos[0], token, targetId);
            }
            
            // Si on a des images, utiliser l'API photos
            if (images.length > 0) {
                return await this.publishWithImages(finalText, images, token, targetId);
            }
            
            // Sinon, publication texte simple
            return await this.publishText(finalText, token, targetId);
            
        } catch (error) {
            // Capturer les headers de rate limit même en cas d'erreur
            if (error.response && this.currentUserId) {
                this.captureRateLimitHeaders(error.response, this.currentUserId);
            }
            
            console.error('Facebook publication error:', error.response?.data || error.message);
            
            // Gestion améliorée des erreurs Facebook
            if (error.response?.data?.error) {
                const fbError = error.response.data.error;
                const errorCode = fbError.code;
                const errorType = fbError.type;
                const errorSubcode = fbError.error_subcode;
                
                // Erreurs transitoires (retry recommandé)
                const isTransientError = errorCode === 1 || errorCode === 2 || 
                                       errorCode === 368 || // Rate limit
                                       (errorCode === 17 && errorSubcode === 1390008); // Rate limit subcode
                
                // Erreurs de permissions (reconnexion nécessaire)
                const isPermissionError = errorCode === 200 || errorType === 'OAuthException' ||
                                         errorCode === 102 || errorCode === 190;
                
                // Erreurs de contenu (non retry)
                const isContentError = errorCode === 100 || errorCode === 368;
                
                let errorMessage = fbError.error_user_msg || fbError.message || error.message;
                
                if (isTransientError) {
                    errorMessage = `Erreur temporaire Facebook: ${errorMessage}. Veuillez réessayer dans quelques instants.`;
                } else if (isPermissionError) {
                    errorMessage = `Permission Facebook manquante: ${errorMessage}. Veuillez reconnecter votre compte Facebook.`;
                }
                
                return {
                    success: false,
                    error: errorMessage,
                    errorCode: errorCode,
                    errorType: errorType,
                    errorSubcode: errorSubcode,
                    isTransientError: isTransientError,
                    isPermissionError: isPermissionError,
                    fbtrace_id: fbError.fbtrace_id
                };
            }
            
            return {
                success: false,
                error: error.message || 'Erreur inconnue lors de la publication Facebook'
            };
        }
    }
    
    /**
     * Récupère les pages Facebook de l'utilisateur
     * @param {string} userAccessToken - Token d'accès utilisateur
     * @returns {Promise<Array>} - Liste des pages avec leurs access tokens
     */
    async getUserPages(userAccessToken) {
        try {
            console.log('Facebook: Tentative de recuperation des pages...');
            
            // D'abord, vérifier les permissions du token
            try {
                const debugTokenResponse = await axios.get(`${this.apiBaseUrl}/debug_token`, {
                    params: {
                        input_token: userAccessToken,
                        access_token: process.env.FACEBOOK_CLIENT_ID + '|' + process.env.FACEBOOK_CLIENT_SECRET
                    },
                    timeout: 30000 // 30 secondes pour debug token
                });
                
                const tokenData = debugTokenResponse.data.data;
                console.log('Facebook: Permissions du token:', tokenData.scopes?.join(', ') || 'Aucune permission trouvée');
                
                if (!tokenData.scopes || !tokenData.scopes.includes('pages_show_list')) {
                    console.warn('Facebook: ⚠️ Le token n\'a pas la permission "pages_show_list"');
                    console.warn('Facebook: Reconnectez votre compte Facebook pour obtenir cette permission');
                }
            } catch (debugError) {
                console.warn('Facebook: Impossible de vérifier les permissions du token:', debugError.message);
            }
            
            // Récupérer les pages avec les permissions nécessaires pour publier
            // Important: demander explicitement les permissions pages_manage_posts dans le Page Access Token
            const response = await axios.get(`${this.apiBaseUrl}/me/accounts`, {
                params: {
                    access_token: userAccessToken,
                    fields: 'id,name,access_token,category',
                    // Demander explicitement les permissions de publication pour le Page Access Token
                    permissions: 'pages_manage_posts,pages_read_engagement'
                }
            });
            
            // Capturer les headers de rate limit
            this.captureRateLimitHeaders(response, this.currentUserId);
            
            const pages = response.data.data || [];
            console.log(`Facebook: ${pages.length} page(s) trouvee(s) pour l'utilisateur`);
            
            if (pages.length === 0) {
                console.warn('Facebook: Aucune page trouvée. Vérifiez que:');
                console.warn('  1. L\'utilisateur a au moins une page Facebook (facebook.com/pages/create)');
                console.warn('  2. Le token a la permission "pages_show_list"');
                console.warn('  3. L\'utilisateur est administrateur de la page');
                console.warn('  4. La page n\'est pas supprimée ou désactivée');
                
                // Essayer aussi /me/pages comme alternative
                try {
                    console.log('Facebook: Tentative alternative avec /me/pages...');
                    const pagesAltResponse = await axios.get(`${this.apiBaseUrl}/me/pages`, {
                        params: {
                            access_token: userAccessToken,
                            fields: 'id,name,access_token'
                        },
                        timeout: 60000 // 1 minute pour récupérer les pages (alternative)
                    });
                    const altPages = pagesAltResponse.data.data || [];
                    if (altPages.length > 0) {
                        console.log(`Facebook: ✓ ${altPages.length} page(s) trouvee(s) via /me/pages`);
                        return altPages;
                    }
                } catch (altError) {
                    console.warn('Facebook: /me/pages également vide ou erreur:', altError.message);
                }
            } else {
                pages.forEach((page, index) => {
                    console.log(`  Page ${index + 1}: ${page.name} (ID: ${page.id})`);
                });
            }
            
            return pages;
        } catch (error) {
            console.error('Facebook getPages error:', error.response?.data || error.message);
            if (error.response?.data?.error) {
                const fbError = error.response.data.error;
                console.error(`Facebook API Error: ${fbError.message} (Code: ${fbError.code}, Type: ${fbError.type})`);
                
                // Si c'est une erreur de permissions, donner plus de détails
                if (fbError.code === 200 || fbError.type === 'OAuthException') {
                    console.error('Facebook: Erreur de permissions OAuth');
                    console.error('Facebook: Vérifiez que le scope "pages_show_list" est inclus dans les permissions OAuth');
                    console.error('Facebook: Reconnectez votre compte Facebook pour obtenir les nouvelles permissions');
                }
            }
            return [];
        }
    }
    
    /**
     * Publie un texte simple
     */
    async publishText(text, token, targetId) {
        const response = await axios.post(
            `${this.apiBaseUrl}/${targetId}/feed`,
            null,
            {
                params: {
                    message: text || '',
                    access_token: token
                },
                timeout: 60000 // 60 secondes pour les posts texte simples
            }
        );
        
        // Capturer les headers de rate limit
        this.captureRateLimitHeaders(response, this.currentUserId);
        
        return {
            success: true,
            postId: response.data.id,
            url: `https://www.facebook.com/${response.data.id}`
        };
    }
    
    /**
     * Publie avec des images (carrousel)
     */
    async publishWithImages(text, images, token, targetId) {
        // Facebook supporte jusqu'à 10 images
        
        // Vérifier que les images sont valides
        if (!images || images.length === 0) {
            throw new Error('Aucune image fournie pour la publication');
        }
        
        // Vérifier la longueur du texte (Facebook limite à 63206 caractères)
        const maxTextLength = 63206;
        let finalText = text || '';
        if (finalText.length > maxTextLength) {
            console.warn(`Facebook: Le texte est trop long (${finalText.length} caractères). Tronqué à ${maxTextLength} caractères.`);
            finalText = finalText.substring(0, maxTextLength - 3) + '...';
        }
        
        // Si une seule image, uploader et publier directement
        if (images.length === 1) {
            const formData = new FormData();
            const image = images[0];
            
            // Priorité buffer puis path ; ne pas utiliser une URL Cloudflare (tunnel) pour éviter incohérences
            const urlOk = image.url && !String(image.url).includes('trycloudflare');
            if (image.buffer) {
                let buffer = image.buffer;
                if (!Buffer.isBuffer(buffer)) {
                    if (buffer.type === 'Buffer' && Array.isArray(buffer.data)) {
                        buffer = Buffer.from(buffer.data);
                    } else {
                        throw new Error('Format de buffer invalide');
                    }
                }
                if (buffer.length === 0) {
                    throw new Error('Le buffer de l\'image est vide');
                }
                const bufferStream = new Readable();
                bufferStream.push(buffer);
                bufferStream.push(null);
                formData.append('source', bufferStream, {
                    filename: image.originalname || image.name || 'photo.jpg',
                    contentType: image.mimetype || 'image/jpeg'
                });
            } else if (image.path && fs.existsSync(image.path)) {
                formData.append('source', fs.createReadStream(image.path));
            } else if (urlOk) {
                const imageResponse = await axios.get(image.url, {
                    responseType: 'stream',
                    timeout: 120000
                });
                formData.append('source', imageResponse.data, {
                    filename: image.name || 'photo.jpg',
                    contentType: imageResponse.headers['content-type'] || 'image/jpeg'
                });
            } else {
                throw new Error('Format d\'image non supporté. L\'image doit avoir un buffer ou un path (URL Cloudflare non utilisée pour la publication).');
            }
            
            formData.append('message', finalText || '');
            formData.append('access_token', token);
            
            console.log(`Facebook: Upload d'une image vers ${targetId}/photos...`);
            // Uploader et publier en une seule étape
            const response = await axios.post(
                `${this.apiBaseUrl}/${targetId}/photos`,
                formData,
                {
                    headers: formData.getHeaders(),
                    maxContentLength: Infinity,
                    maxBodyLength: Infinity
                }
            );
            
            // Capturer les headers de rate limit
            this.captureRateLimitHeaders(response, this.currentUserId);
            
            return {
                success: true,
                postId: response.data.id,
                url: `https://www.facebook.com/${response.data.id}`
            };
        }
        
        // Plusieurs images : uploader d'abord, puis créer un post avec carrousel
        console.log(`Facebook: Upload de ${images.length} image(s) pour créer un carrousel...`);
        const imageIds = [];
        for (let i = 0; i < images.length; i++) {
            const image = images[i];
            try {
                console.log(`Facebook: Upload image ${i + 1}/${images.length}...`);
                const photoId = await this.uploadPhoto(image, token, targetId);
                if (photoId) {
                    imageIds.push(photoId);
                    console.log(`Facebook: Image ${i + 1} uploadée avec succès (ID: ${photoId})`);
                } else {
                    console.warn(`Facebook: Image ${i + 1} uploadée mais aucun ID retourné`);
                }
            } catch (error) {
                console.error(`Facebook: Erreur upload image ${i + 1}:`, error.response?.data?.error || error.message);
                // Continuer avec les autres images
            }
        }
        
        if (imageIds.length === 0) {
            throw new Error('Aucune image n\'a pu être uploadée. Vérifiez que les images sont valides et accessibles.');
        }
        
        if (imageIds.length < images.length) {
            console.warn(`Facebook: Seulement ${imageIds.length}/${images.length} image(s) ont pu être uploadées. Publication du carrousel avec ${imageIds.length} image(s).`);
        }
        
        // Créer un post avec carrousel
        console.log(`Facebook: Création du post avec carrousel de ${imageIds.length} image(s)...`);
        const attachedMedia = imageIds.map(id => ({ media_fbid: id }));
        const response = await axios.post(
            `${this.apiBaseUrl}/${targetId}/feed`,
            null,
            {
                params: {
                    message: finalText || '',
                    attached_media: JSON.stringify(attachedMedia),
                    access_token: token
                },
                timeout: 120000 // 2 minutes pour créer le post avec carrousel
            }
        );
        
        // Capturer les headers de rate limit
        this.captureRateLimitHeaders(response, this.currentUserId);
        
        return {
            success: true,
            postId: response.data.id,
            url: `https://www.facebook.com/${response.data.id}`
        };
    }
    
    /**
     * Upload une photo sur Facebook
     */
    async uploadPhoto(image, token, targetId) {
        const formData = new FormData();
        
        // Priorité au buffer (image déjà adaptée aux contraintes)
        if (image.buffer) {
            // S'assurer que c'est un Buffer valide
            let buffer = image.buffer;
            if (!Buffer.isBuffer(buffer)) {
                // Si c'est un objet sérialisé depuis Redis/Bull
                if (buffer.type === 'Buffer' && Array.isArray(buffer.data)) {
                    buffer = Buffer.from(buffer.data);
                } else {
                    throw new Error('Format de buffer invalide');
                }
            }
            
            // Vérifier que le buffer n'est pas vide
            if (buffer.length === 0) {
                throw new Error('Le buffer de l\'image est vide');
            }
            
            // Convertir le Buffer en stream pour FormData
            const bufferStream = new Readable();
            bufferStream.push(buffer);
            bufferStream.push(null); // Fin du stream
            formData.append('source', bufferStream, {
                filename: image.originalname || image.name || 'photo.jpg',
                contentType: image.mimetype || 'image/jpeg'
            });
        } else if (image.path && fs.existsSync(image.path)) {
            formData.append('source', fs.createReadStream(image.path));
        } else if (image.url && !String(image.url).includes('trycloudflare')) {
            const imageResponse = await axios.get(image.url, { responseType: 'stream' });
            formData.append('source', imageResponse.data, {
                filename: image.name || 'photo.jpg',
                contentType: imageResponse.headers['content-type'] || 'image/jpeg'
            });
        } else {
            throw new Error('Format d\'image non supporté. L\'image doit avoir un buffer ou un path (URL Cloudflare non utilisée).');
        }
        
        formData.append('access_token', token);
        if (targetId !== 'me') {
            formData.append('published', 'false'); // Upload sans publier
        }
        
        try {
        const response = await axios.post(
            `${this.apiBaseUrl}/${targetId}/photos`,
            formData,
            {
                    headers: formData.getHeaders(),
                    maxContentLength: Infinity,
                    maxBodyLength: Infinity,
                    timeout: 300000 // 5 minutes pour l'upload de photos
            }
        );
            
            // Capturer les headers de rate limit
            this.captureRateLimitHeaders(response, this.currentUserId);
        
        return response.data.id;
        } catch (error) {
            // Capturer les headers même en cas d'erreur
            if (error.response && this.currentUserId) {
                this.captureRateLimitHeaders(error.response, this.currentUserId);
            }
            
            const errorDetails = error.response?.data || error.message;
            console.error('Facebook uploadPhoto error:', errorDetails);
            if (error.response?.data?.error) {
                const fbError = error.response.data.error;
                throw new Error(`Facebook API Error: ${fbError.message} (Code: ${fbError.code})`);
            }
            throw error;
        }
    }
    
    /**
     * Publie une vidéo
     */
    async publishWithVideo(text, video, token, targetId) {
        // Facebook nécessite un upload en plusieurs étapes pour les vidéos
        const formData = new FormData();
        
        // Priorité au buffer (vidéo déjà adaptée aux contraintes)
        if (video.buffer) {
            // S'assurer que c'est un Buffer valide
            let buffer = video.buffer;
            if (!Buffer.isBuffer(buffer)) {
                // Si c'est un objet sérialisé depuis Redis/Bull
                if (buffer.type === 'Buffer' && Array.isArray(buffer.data)) {
                    buffer = Buffer.from(buffer.data);
                } else {
                    throw new Error('Format de buffer invalide');
                }
            }
            
            // Convertir le Buffer en stream pour FormData
            const bufferStream = new Readable();
            bufferStream.push(buffer);
            bufferStream.push(null); // Fin du stream
            formData.append('source', bufferStream, {
                filename: video.originalname || video.name || 'video.mp4',
                contentType: video.mimetype || 'video/mp4'
            });
        } else if (video.path && fs.existsSync(video.path)) {
            formData.append('source', fs.createReadStream(video.path));
        } else {
            throw new Error('Format de vidéo non supporté');
        }
        
        // Utiliser le texte (qui peut contenir le titre) comme description
        formData.append('description', text || '');
        formData.append('access_token', token);
        
        const response = await axios.post(
            `${this.apiBaseUrl}/${targetId}/videos`,
            formData,
            {
                headers: formData.getHeaders(),
                maxContentLength: Infinity,
                maxBodyLength: Infinity,
                timeout: 600000 // 10 minutes pour l'upload de vidéos (peut être très long)
            }
        );
        
        // Capturer les headers de rate limit
        this.captureRateLimitHeaders(response, this.currentUserId);
        
        return {
            success: true,
            postId: response.data.id,
            url: `https://www.facebook.com/${response.data.id}`
        };
    }
    
    /**
     * Publie plusieurs vidéos en posts séparés pour Facebook
     */
    async publishMultipleVideos(text, videos, images, content, options) {
        const { pageId, pageAccessToken } = options;
        const token = pageAccessToken;
        const targetId = pageId;
        
        const results = {
            success: true,
            posts: [],
            message: `Publication en ${videos.length} post(s) vidéo + ${images.length > 0 ? '1 post images' : '0 post images'}`
        };
        
        // Délai entre les publications pour éviter le rate limiting (en millisecondes)
        const DELAY_BETWEEN_POSTS = 3000; // 3 secondes entre chaque post
        
        // Publier chaque vidéo dans un post séparé
        for (let i = 0; i < videos.length; i++) {
            const video = videos[i];
            try {
                // Ajouter un délai avant chaque publication (sauf la première)
                if (i > 0) {
                    console.log(`Facebook: Attente de ${DELAY_BETWEEN_POSTS}ms avant la publication de la vidéo ${i + 1}...`);
                    await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_POSTS));
                }
                
                // Ajouter un préfixe pour les vidéos suivantes
                let videoText = text;
                if (videos.length > 1 && i > 0) {
                    const videoPrefix = `🎥 Vidéo ${i + 1}/${videos.length}\n\n`;
                    videoText = videoPrefix + text;
                }
                
                const videoResult = await this.publishWithVideo(videoText, video, token, targetId);
                results.posts.push({
                    type: 'video',
                    index: i + 1,
                    total: videos.length,
                    ...videoResult
                });
                console.log(`Facebook: Vidéo ${i + 1}/${videos.length} publiée (ID: ${videoResult.postId})`);
            } catch (error) {
                // Log détaillé de l'erreur
                const errorDetails = error.response?.data || error.message;
                console.error(`Facebook: Erreur publication vidéo ${i + 1}:`, errorDetails);
                if (error.response?.data?.error) {
                    const fbError = error.response.data.error;
                    console.error(`Facebook API Error: ${fbError.message} (Code: ${fbError.code}, Type: ${fbError.type})`);
                    
                    // Si c'est un rate limit, suggérer d'attendre
                    if (fbError.code === 368 || fbError.error_subcode === 1390008) {
                        console.error(`Facebook: ⚠️ Rate limiting détecté. Attendez quelques minutes avant de réessayer.`);
                    }
                }
                
                results.posts.push({
                    type: 'video',
                    index: i + 1,
                    total: videos.length,
                    success: false,
                    error: error.response?.data?.error?.message || error.message,
                    errorCode: error.response?.data?.error?.code,
                    errorType: error.response?.data?.error?.type,
                    isRateLimit: error.response?.data?.error?.code === 368 || error.response?.data?.error?.error_subcode === 1390008
                });
            }
        }
        
        // Si on a des images, les publier dans un post séparé
        if (images && images.length > 0) {
            try {
                // Ajouter un délai avant de publier les images (pour éviter le rate limiting)
                if (videos.length > 0) {
                    console.log(`Facebook: Attente de ${DELAY_BETWEEN_POSTS}ms avant la publication des images...`);
                    await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_POSTS));
                }
                
                const imagesPrefix = images.length > 1 
                    ? `📸 ${images.length} images supplémentaires\n\n` 
                    : '📸 Image supplémentaire\n\n';
                const imagesText = imagesPrefix + text;
                
                // Vérifier la longueur du texte (Facebook limite à 63206 caractères)
                const maxTextLength = 63206;
                let finalImagesText = imagesText;
                if (imagesText.length > maxTextLength) {
                    console.warn(`Facebook: Le texte est trop long (${imagesText.length} caractères). Tronqué à ${maxTextLength} caractères.`);
                    finalImagesText = imagesText.substring(0, maxTextLength - 3) + '...';
                }
                
                console.log(`Facebook: Tentative de publication de ${images.length} image(s) avec texte (${finalImagesText.length} caractères)...`);
                const imagesResult = await this.publishWithImages(finalImagesText, images, token, targetId);
                results.posts.push({
                    type: 'images',
                    ...imagesResult
                });
                console.log(`Facebook: ${images.length} image(s) publiée(s) (ID: ${imagesResult.postId})`);
            } catch (error) {
                // Log détaillé de l'erreur
                const errorDetails = error.response?.data || error.message;
                console.error(`Facebook: Échec de publication des images:`, errorDetails);
                if (error.response?.data?.error) {
                    const fbError = error.response.data.error;
                    console.error(`Facebook API Error: ${fbError.message} (Code: ${fbError.code}, Type: ${fbError.type})`);
                    if (fbError.error_subcode) {
                        console.error(`Facebook Error Subcode: ${fbError.error_subcode}`);
                    }
                    
                    // Si c'est un rate limit, suggérer d'attendre
                    if (fbError.code === 368 || fbError.error_subcode === 1390008) {
                        console.error(`Facebook: ⚠️ Rate limiting détecté. Facebook limite le nombre de publications par période.`);
                        console.error(`Facebook: Les images ont été uploadées avec succès mais le post n'a pas pu être créé.`);
                        console.error(`Facebook: Attendez quelques minutes avant de réessayer, ou publiez moins de contenu en même temps.`);
                    }
                }
                
                results.posts.push({
                    type: 'images',
                    success: false,
                    error: error.response?.data?.error?.message || error.message,
                    errorCode: error.response?.data?.error?.code,
                    errorType: error.response?.data?.error?.type,
                    isRateLimit: error.response?.data?.error?.code === 368 || error.response?.data?.error?.error_subcode === 1390008
                });
            }
        }
        
        const hasSuccess = results.posts.some(p => p.success);
        if (!hasSuccess) {
            results.success = false;
            results.error = 'Aucun post n\'a pu être publié';
        }
        
        return results;
    }
    
    /**
     * Publie une vidéo et des images dans des posts séparés
     * Facebook ne permet pas de combiner vidéo + images dans un même post
     * @param {string} text - Texte avec titre déjà inclus
     * @param {Object} video - Objet vidéo
     * @param {Array} images - Liste des images
     * @param {string} token - Token d'accès
     * @param {string} targetId - ID de la page
     */
    async publishVideoAndImagesSeparately(text, video, images, token, targetId) {
        const DELAY_BETWEEN_POSTS = 3000; // 3 secondes entre chaque post
        
        // Étape 1: Publier la vidéo avec le texte
        const videoResult = await this.publishWithVideo(text, video, token, targetId);
        console.log(`Facebook: Vidéo publiée avec succès (ID: ${videoResult.postId})`);
        
        // Étape 2: Attendre avant de publier les images (pour éviter le rate limiting)
        console.log(`Facebook: Attente de ${DELAY_BETWEEN_POSTS}ms avant la publication des images...`);
        await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_POSTS));
        
        // Étape 3: Publier les images dans un post séparé avec le titre et le texte original
        // Ajouter un préfixe indiquant que ce sont des images supplémentaires, mais garder le titre et le texte
        const imagesPrefix = images.length > 1 
            ? `📸 ${images.length} images supplémentaires\n\n` 
            : '📸 Image supplémentaire\n\n';
        const imagesText = imagesPrefix + text; // Garder le texte original avec le préfixe
        
        try {
            const imagesResult = await this.publishWithImages(imagesText, images, token, targetId);
            console.log(`Facebook: ${images.length} image(s) publiée(s) dans un post séparé (ID: ${imagesResult.postId})`);
            
            // Retourner le résultat de la vidéo (post principal)
            // On pourrait aussi retourner les deux IDs, mais pour l'instant on garde la vidéo comme résultat principal
            return {
                ...videoResult,
                additionalPostId: imagesResult.postId,
                message: `Vidéo publiée. ${images.length} image(s) publiée(s) dans un post séparé (Facebook ne permet pas de combiner vidéo + images dans un même post).`
            };
        } catch (error) {
            // Log détaillé de l'erreur
            const errorDetails = error.response?.data || error.message;
            console.warn(`Facebook: Échec de publication des images séparées:`, errorDetails);
            if (error.response?.data?.error) {
                const fbError = error.response.data.error;
                console.error(`Facebook API Error: ${fbError.message} (Code: ${fbError.code}, Type: ${fbError.type})`);
                
                // Si c'est un rate limit, suggérer d'attendre
                if (fbError.code === 368 || fbError.error_subcode === 1390008) {
                    console.error(`Facebook: ⚠️ Rate limiting détecté. Les images ont été uploadées mais le post n'a pas pu être créé.`);
                    console.error(`Facebook: Attendez quelques minutes avant de réessayer.`);
                }
            }
            
            // Retourner quand même le résultat de la vidéo
            const errorMessage = error.response?.data?.error?.message || error.message;
            const isRateLimit = error.response?.data?.error?.code === 368 || error.response?.data?.error?.error_subcode === 1390008;
            
            return {
                ...videoResult,
                warning: isRateLimit 
                    ? `Vidéo publiée avec succès, mais les images n'ont pas pu être publiées à cause du rate limiting de Facebook. Attendez quelques minutes avant de réessayer.`
                    : `Vidéo publiée avec succès, mais les images n'ont pas pu être publiées: ${errorMessage}`
            };
        }
    }
    
    /**
     * Supprime une publication Facebook
     */
    async delete(postId, accessToken) {
        try {
            const response = await axios.delete(
                `${this.apiBaseUrl}/${postId}`,
                {
                    params: {
                        access_token: accessToken
                    }
                }
            );
            
            return response.data.success === true;
        } catch (error) {
            console.error('Facebook delete error:', error.response?.data || error.message);
            return false;
        }
    }
    
    /**
     * Récupère les métriques d'une publication Facebook.
     * Pour les posts de page, Facebook exige un Page access token pour lire l'engagement (likes, commentaires, partages).
     * On utilise le token utilisateur pour récupérer les pages, puis le token de la page concernée.
     */
    async getAnalytics(postId, accessToken) {
        let tokenToUse = accessToken;
        const pages = await this.getUserPages(accessToken);
        // Pour les posts de page (pageId_postId), utiliser le token de la page concernée.
        if (postId && String(postId).includes('_')) {
            const pageId = String(postId).split('_')[0];
            const page = pages.find(p => p.id === pageId);
            if (page && page.access_token) {
                tokenToUse = page.access_token;
            }
        } else if (pages.length === 1 && pages[0].access_token) {
            // ID sans "_" (ex. vidéo) : avec une seule page, utiliser son token (souvent requis pour les stats).
            tokenToUse = pages[0].access_token;
        }
        try {
            // Post : fields= likes, comments, shares. Video : ces métriques sont des edges (/likes, /comments) → #100.
            // On tente d'abord la requête "Post", puis en cas d'erreur #100 on utilise les edges (Video).
            let likes = 0;
            let comments = 0;
            let shares = 0;
            let impressions = 0;
            let reach = 0;

        try {
            const response = await axios.get(
                `${this.apiBaseUrl}/${postId}`,
                {
                    params: {
                            fields: 'likes.summary(true),comments.summary(true),shares',
                            access_token: tokenToUse
                        },
                        timeout: 15000
                    }
                );
                const data = response.data;
                likes = data.likes?.summary?.total_count ?? data.reactions?.summary?.total_count ?? 0;
                comments = data.comments?.summary?.total_count ?? 0;
                shares = (data.shares && typeof data.shares.count === 'number') ? data.shares.count : 0;

                // Impressions/portée : requête séparée (Post uniquement, pas Video).
                try {
                    const insightsRes = await axios.get(`${this.apiBaseUrl}/${postId}/insights`, {
                        params: { metric: 'post_impressions,post_reach', access_token: tokenToUse },
                        timeout: 10000
                    });
                    const insightsData = insightsRes.data?.data;
                    if (Array.isArray(insightsData)) {
                        impressions = Number(insightsData.find(i => i.name === 'post_impressions')?.values?.[0]?.value) || 0;
                        reach = Number(insightsData.find(i => i.name === 'post_reach')?.values?.[0]?.value) || 0;
                    }
                } catch (e) { /* ignoré */ }
            } catch (firstErr) {
                const code = firstErr.response?.data?.error?.code;
                const msg = firstErr.response?.data?.error?.message || '';
                if (code === 100 && (msg.includes('reactions') || msg.includes('likes') || msg.includes('Video'))) {
                    // Nœud de type Video : récupérer via les edges /likes et /comments.
                    try {
                        const [likesRes, commentsRes] = await Promise.all([
                            axios.get(`${this.apiBaseUrl}/${postId}/likes`, {
                                params: { summary: true, access_token: tokenToUse },
                                timeout: 10000
                            }).catch(() => ({ data: {} })),
                            axios.get(`${this.apiBaseUrl}/${postId}/comments`, {
                                params: { summary: true, access_token: tokenToUse },
                                timeout: 10000
                            }).catch(() => ({ data: {} }))
                        ]);
                        likes = likesRes.data?.summary?.total_count ?? 0;
                        comments = commentsRes.data?.summary?.total_count ?? 0;
                    } catch (edgeErr) {
                        throw firstErr;
                    }
                } else {
                    throw firstErr;
                }
            }
            
            return {
                likes: Number(likes) || 0,
                comments: Number(comments) || 0,
                shares: Number(shares) || 0,
                views: impressions,
                reach
            };
        } catch (error) {
            const errData = error.response?.data?.error || {};
            // Si #10 (pages_read_engagement), réessayer avec l'autre token (page → user, ou user → page).
            // Certains posts (ex. vidéos avec ID sans "_") n'utilisent que le token user : en cas de #10, essayer tous les tokens de page.
            if (errData.code === 10) {
                const pagesForRetry = await this.getUserPages(accessToken);
                const tokensToTry = [];
                if (tokenToUse !== accessToken) {
                    tokensToTry.push(accessToken);
                } else {
                    for (const p of pagesForRetry) {
                        if (p && p.access_token) tokensToTry.push(p.access_token);
                    }
                }
                for (const retryToken of tokensToTry) {
                    try {
                        const retryRes = await axios.get(`${this.apiBaseUrl}/${postId}`, {
                            params: {
                                fields: 'likes.summary(true),comments.summary(true),shares',
                                access_token: retryToken
                            },
                            timeout: 15000
                        });
                        const data = retryRes.data;
                        const likesVal = data.likes?.summary?.total_count ?? data.reactions?.summary?.total_count ?? 0;
                        const commentsVal = data.comments?.summary?.total_count ?? 0;
                        const sharesVal = (data.shares && typeof data.shares.count === 'number') ? data.shares.count : 0;
                        return {
                            likes: Number(likesVal) || 0,
                            comments: Number(commentsVal) || 0,
                            shares: Number(sharesVal) || 0,
                            views: 0,
                            reach: 0
                        };
                    } catch (retryErr) {
                        // Essayer le token suivant
                    }
                }
                // Pour les posts type Video (ID sans "_"), tenter les edges /likes et /comments avec chaque token.
                const postIdStr = String(postId);
                if (!postIdStr.includes('_')) {
                    for (const p of pagesForRetry || []) {
                        if (!p?.access_token) continue;
                        try {
                            const [likesRes, commentsRes] = await Promise.all([
                                axios.get(`${this.apiBaseUrl}/${postId}/likes`, {
                                    params: { summary: true, access_token: p.access_token },
                                    timeout: 10000
                                }).catch(() => ({ data: {} })),
                                axios.get(`${this.apiBaseUrl}/${postId}/comments`, {
                                    params: { summary: true, access_token: p.access_token },
                                    timeout: 10000
                                }).catch(() => ({ data: {} }))
                            ]);
                            const likesVal = likesRes.data?.summary?.total_count ?? 0;
                            const commentsVal = commentsRes.data?.summary?.total_count ?? 0;
                            return {
                                likes: Number(likesVal) || 0,
                                comments: Number(commentsVal) || 0,
                                shares: 0,
                                views: 0,
                                reach: 0
                            };
                        } catch (edgeErr) {
                            // page suivante
                        }
                    }
                }
                // Fallback pour posts carrousel (plusieurs images) : certains exigent la lecture via le feed de la page.
                if (postIdStr.includes('_')) {
                    const pageId = postIdStr.split('_')[0];
                    const page = (pagesForRetry || []).find(p => p.id === pageId);
                    if (page?.access_token) {
                        try {
                            const feedRes = await axios.get(`${this.apiBaseUrl}/${pageId}/feed`, {
                                params: {
                                    fields: 'id,likes.summary(true),comments.summary(true),shares',
                                    access_token: page.access_token,
                                    limit: 100
                                },
                                timeout: 15000
                            });
                            const feed = feedRes.data?.data;
                            const post = Array.isArray(feed) ? feed.find(entry => String(entry.id) === postIdStr) : null;
                            if (post) {
                                const likesVal = post.likes?.summary?.total_count ?? post.reactions?.summary?.total_count ?? 0;
                                const commentsVal = post.comments?.summary?.total_count ?? 0;
                                const sharesVal = (post.shares && typeof post.shares.count === 'number') ? post.shares.count : 0;
                                return {
                                    likes: Number(likesVal) || 0,
                                    comments: Number(commentsVal) || 0,
                                    shares: Number(sharesVal) || 0,
                                    views: 0,
                                    reach: 0
                                };
                            }
                        } catch (feedErr) {
                            // ignorer
                        }
                    }
                }
            }
            let userMessage = errData.message || error.message;
            if (errData.code === 10 || (userMessage && userMessage.includes('pages_read_engagement'))) {
                userMessage = 'Permission manquante : déconnectez puis reconnectez Facebook dans l\'application pour autoriser la lecture des statistiques (pages_read_engagement).';
            }
            if (errData.code === 100 && userMessage.includes('insights')) {
                userMessage = 'Statistiques d\'engagement récupérées (likes, commentaires, partages). Les impressions ne sont pas disponibles pour ce type de publication.';
            }
            console.error('Facebook analytics error:', errData.message || error.message, errData.code ? `(code: ${errData.code})` : '');
            return {
                likes: 0,
                comments: 0,
                shares: 0,
                views: 0,
                reach: 0,
                error: userMessage
            };
        }
    }
    
    /**
     * Modifie une publication Facebook
     * Facebook permet la modification du texte via l'API Graph
     */
    async modify(postId, newContent, accessToken) {
        try {
            // Facebook permet de modifier le message d'un post
            const params = {
                message: newContent.text || '',
                access_token: accessToken
            };
            
            const response = await axios.post(
                `${this.apiBaseUrl}/${postId}`,
                null,
                { params }
            );
            
            return {
                success: response.data.success === true,
                postId: postId
            };
        } catch (error) {
            console.error('Facebook modify error:', error.response?.data || error.message);
            return {
                success: false,
                error: error.response?.data?.error?.message || error.message
            };
        }
    }
    
    /**
     * Valide le contenu selon les contraintes Facebook
     */
    validateContent(content) {
        const errors = [];
        const warnings = [];
        
        // Texte : max 63206 caractères
        if (content.text && content.text.length > 63206) {
            errors.push(`Le texte est trop long (${content.text.length} caractères). Maximum : 63206 caractères`);
        }
        
        // Images : max 10
        if (content.images && content.images.length > 10) {
            errors.push(`Trop d'images (${content.images.length}). Maximum : 10 images`);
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

module.exports = FacebookPublicationAdapter;

