const BasePublicationAdapter = require('./basePublicationAdapter');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const crypto = require('crypto');
const oauthManager = require('../../services/oauthManager');

/**
 * Adapter de publication pour Twitter/X
 * Documentation: https://developer.twitter.com/en/docs/twitter-api/tweets/manage-tweets
 * Note: Twitter/X utilise l'API v2 pour les tweets
 */
class TwitterPublicationAdapter extends BasePublicationAdapter {
    constructor() {
        super('twitter');
        this.apiBaseUrl = 'https://api.twitter.com/2';
        this.uploadApiUrl = 'https://upload.twitter.com/1.1';

        const ck = process.env.TWITTER_CONSUMER_KEY;
        const cs = process.env.TWITTER_CONSUMER_SECRET;
        const hasConsumerKey = typeof ck === 'string' && ck.trim() !== '';
        const hasConsumerSecret = typeof cs === 'string' && cs.trim() !== '';

        this.consumerKey = hasConsumerKey ? ck.trim() : (process.env.TWITTER_CLIENT_ID || '');
        this.consumerSecret = hasConsumerSecret ? cs.trim() : (process.env.TWITTER_CLIENT_SECRET || '');

        // Limites Twitter selon documentation
        this.maxImageSize = 5 * 1024 * 1024; // 5MB
        this.maxGifSize = 15 * 1024 * 1024; // 15MB
        this.maxVideoSize = 512 * 1024 * 1024; // 512MB
        this.maxTextLength = 280; // 280 caractères pour comptes gratuits

        if (process.env.DEBUG_TWITTER === '1') {
            if (hasConsumerKey && hasConsumerSecret) {
                console.log('✓ TwitterPublicationAdapter: TWITTER_CONSUMER_KEY/SECRET pour OAuth 1.0a');
            } else {
                console.warn('⚠️  TwitterPublicationAdapter: TWITTER_CLIENT_ID/SECRET utilisés pour OAuth 1.0a');
            }
        }
    }
    
    /**
     * Retry avec backoff exponentiel pour les erreurs transitoires Twitter
     * @param {Function} fn - Fonction à exécuter
     * @param {number} maxRetries - Nombre maximum de tentatives (défaut: 3)
     * @param {Object} responseHeaders - Headers de la réponse précédente (pour x-rate-limit-reset)
     * @returns {Promise} - Résultat de la fonction
     */
    async retryWithBackoff(fn, maxRetries = 3, responseHeaders = null) {
        for (let attempt = 0; attempt < maxRetries; attempt++) {
            try {
                const result = await fn();
                
                // Parser les headers de rate limit pour monitoring
                if (result?.response?.headers) {
                    const rateLimitRemaining = result.response.headers['x-rate-limit-remaining'];
                    const rateLimitReset = result.response.headers['x-rate-limit-reset'];
                    
                    if (rateLimitRemaining !== undefined) {
                        console.log(`Twitter: Rate limit remaining: ${rateLimitRemaining}`);
                    }
                    if (rateLimitReset) {
                        const resetTime = new Date(parseInt(rateLimitReset) * 1000);
                        console.log(`Twitter: Rate limit reset at: ${resetTime.toISOString()}`);
                    }
                }
                
                return result;
            } catch (error) {
                const isRateLimit = error.response?.status === 429;
                const isCreditsError = error.response?.status === 402;
                const isPermanentError = error.response?.status === 401 || 
                                       error.response?.status === 403 ||
                                       isCreditsError;
                
                // Ne pas retry pour erreurs permanentes
                if (isPermanentError) {
                    throw error;
                }
                
                if (isRateLimit && attempt < maxRetries - 1) {
                    // Calculer le délai de retry
                    let delay = 60000; // 1 minute par défaut
                    
                    // Utiliser x-rate-limit-reset si disponible
                    const rateLimitReset = error.response?.headers?.['x-rate-limit-reset'];
                    if (rateLimitReset) {
                        const resetTimestamp = parseInt(rateLimitReset) * 1000;
                        const now = Date.now();
                        const timeUntilReset = resetTimestamp - now;
                        
                        if (timeUntilReset > 0) {
                            delay = timeUntilReset;
                            console.log(`Twitter: Rate limit reset dans ${Math.round(delay / 1000)}s`);
                        } else {
                            // Backoff exponentiel: 1 min, 2 min, 4 min...
                            delay = Math.pow(2, attempt) * 60000;
                        }
        } else {
                        // Backoff exponentiel: 1 min, 2 min, 4 min...
                        delay = Math.pow(2, attempt) * 60000;
                    }
                    
                    // Ajouter de la randomisation (jitter) pour éviter les collisions
                    const jitter = Math.random() * 10000; // 0-10 secondes
                    delay = delay + jitter;
                    
                    console.warn(`Twitter: Rate limit détecté, attente de ${Math.round(delay / 1000)}s avant retry (tentative ${attempt + 1}/${maxRetries})`);
                    await new Promise(resolve => setTimeout(resolve, delay));
                    continue;
                }
                
                // Erreur réseau ou autre erreur transitoire
                if (attempt < maxRetries - 1) {
                    const baseDelay = Math.pow(2, attempt) * 5000; // 5s, 10s, 20s...
                    const jitter = Math.random() * 2000; // 0-2 secondes
                    const delay = baseDelay + jitter;
                    
                    console.warn(`Twitter: Erreur transitoire, attente de ${Math.round(delay / 1000)}s avant retry (tentative ${attempt + 1}/${maxRetries})`);
                    await new Promise(resolve => setTimeout(resolve, delay));
                    continue;
                }
                
                throw error;
            }
        }
    }
    
    /**
     * Parse les headers de rate limit Twitter
     * @param {Object} headers - Headers de la réponse
     * @returns {Object} - { remaining, reset, limit }
     */
    parseRateLimitHeaders(headers) {
        const remaining = headers?.['x-rate-limit-remaining'];
        const reset = headers?.['x-rate-limit-reset'];
        const limit = headers?.['x-rate-limit-limit'];
        
        return {
            remaining: remaining ? parseInt(remaining) : null,
            reset: reset ? new Date(parseInt(reset) * 1000) : null,
            limit: limit ? parseInt(limit) : null
        };
    }
    
    /**
     * Twitter ne permet pas de combiner vidéo + images
     */
    canCombineVideoAndImages() {
        return false;
    }
    
    /**
     * Génère une signature OAuth 1.0a pour les requêtes Twitter
     * @param {string} method - Méthode HTTP (GET, POST, etc.)
     * @param {string} url - URL complète de la requête
     * @param {Object} params - Paramètres de la requête
     * @param {string} accessToken - Access Token OAuth 1.0a
     * @param {string} accessTokenSecret - Access Token Secret OAuth 1.0a
     * @returns {string} - Signature OAuth 1.0a
     */
    generateOAuth1Signature(method, url, params, accessToken, accessTokenSecret) {
        // 1. Normaliser les paramètres
        const allParams = {
            ...params,
            oauth_consumer_key: this.consumerKey,
            oauth_token: accessToken,
            oauth_nonce: crypto.randomBytes(32).toString('hex'),
            oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
            oauth_signature_method: 'HMAC-SHA1',
            oauth_version: '1.0'
        };
        
        // 2. Trier et encoder les paramètres
        const sortedParams = Object.keys(allParams)
            .sort()
            .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(allParams[key])}`)
            .join('&');
        
        // 3. Créer la string de base pour la signature
        const baseString = `${method.toUpperCase()}&${encodeURIComponent(url)}&${encodeURIComponent(sortedParams)}`;
        
        // 4. Créer la clé de signature
        const signingKey = `${encodeURIComponent(this.consumerSecret)}&${encodeURIComponent(accessTokenSecret || '')}`;
        
        // 5. Générer la signature HMAC-SHA1
        const signature = crypto
            .createHmac('sha1', signingKey)
            .update(baseString)
            .digest('base64');
        
        // 6. Ajouter la signature aux paramètres OAuth
        allParams.oauth_signature = signature;
        
        // 7. Créer l'en-tête Authorization
        const oauthParams = Object.keys(allParams)
            .filter(key => key.startsWith('oauth_'))
            .sort()
            .map(key => `${encodeURIComponent(key)}="${encodeURIComponent(allParams[key])}"`)
            .join(', ');
        
        return `OAuth ${oauthParams}`;
    }
    
    /**
     * Récupère les tokens OAuth 1.0a pour un utilisateur
     * Note: Pour l'instant, on utilise les tokens OAuth 2.0 comme fallback
     * TODO: Implémenter un flux OAuth 1.0a complet pour obtenir les vrais tokens
     * @param {number} userId - ID de l'utilisateur
     * @returns {Promise<Object>} - { accessToken, accessTokenSecret }
     */
    async getOAuth1Tokens(userId) {
        try {
            // Essayer de récupérer les tokens OAuth 1.0a depuis la base de données
            const tokenData = await oauthManager.getToken(userId, 'twitter');
            
            // Log pour debug
            console.log(`[DEBUG] Récupération tokens OAuth 1.0a pour userId ${userId}:`);
            console.log(`[DEBUG] - tokenData existe: ${!!tokenData}`);
            console.log(`[DEBUG] - oauth1_access_token existe: ${!!tokenData?.oauth1_access_token}`);
            console.log(`[DEBUG] - oauth1_access_token_secret existe: ${!!tokenData?.oauth1_access_token_secret}`);
            if (tokenData?.oauth1_access_token) {
                console.log(`[DEBUG] - oauth1_access_token (premiers 10 chars): ${tokenData.oauth1_access_token.substring(0, 10)}...`);
            }
            
            if (tokenData && tokenData.oauth1_access_token && tokenData.oauth1_access_token_secret) {
                console.log(`✓ Tokens OAuth 1.0a trouvés pour userId ${userId}`);
                return {
                    accessToken: tokenData.oauth1_access_token,
                    accessTokenSecret: tokenData.oauth1_access_token_secret
                };
            }
            
            // ⚠️ LIMITATION: Les tokens OAuth 2.0 ne peuvent pas être utilisés pour OAuth 1.0a
            // Twitter rejette cette approche car les tokens sont fondamentalement différents
            // Les tokens OAuth 1.0a doivent être obtenus via un flux OAuth 1.0a complet
            console.error(`✗ Tokens OAuth 1.0a non trouvés pour userId ${userId}`);
            throw new Error(
                'Tokens OAuth 1.0a non trouvés pour l\'upload de médias. ' +
                'Twitter nécessite OAuth 1.0a pour l\'upload de médias, mais vous êtes connecté avec OAuth 2.0. ' +
                'Pour publier avec des médias, veuillez vous reconnecter avec OAuth 1.0a. ' +
                'Pour l\'instant, vous pouvez publier uniquement du texte sans médias.'
            );
        } catch (error) {
            console.error('Error getting OAuth 1.0a tokens:', error);
            throw error;
        }
    }
    
    /**
     * Publie un tweet sur Twitter/X
     * @param {Object} content - { text, images: [], videos: [], accessToken }
     * @param {Object} options - Options supplémentaires { userId }
     */
    async publish(content, options = {}) {
        try {
            const { text, title, images = [], videos = [], accessToken } = content;
            const { userId } = options;
            
            // Construire le texte final avec titre si disponible
            const finalText = this.buildTextWithTitle(text, title);
            
            // Twitter nécessite au moins du texte ou un média
            if (!finalText && images.length === 0 && videos.length === 0) {
                throw new Error('Twitter nécessite au moins du texte ou un média (image/vidéo)');
            }
            
            // Valider la longueur du texte (280 caractères pour les comptes gratuits, 5000 pour Premium)
            // Note: On valide finalText car il inclut le titre
            if (finalText && finalText.length > this.maxTextLength) {
                // Pour l'instant, on limite à 280 caractères (compte gratuit)
                // TODO: Détecter si le compte est Premium pour autoriser jusqu'à 5000 caractères
                throw new Error(`Le texte est trop long (${finalText.length} caractères). Maximum : ${this.maxTextLength} caractères pour les comptes gratuits`);
            }
            
            // Valider la taille des images (max 5MB selon documentation Twitter)
            for (let i = 0; i < images.length; i++) {
                const image = images[i];
                const imageSize = image.size || (image.path ? fs.statSync(image.path).size : (image.buffer?.length || 0));
                
                // Détecter si c'est un GIF (par extension ou mimetype)
                const isGif = image.mimetype === 'image/gif' || 
                             (image.originalname && image.originalname.toLowerCase().endsWith('.gif')) ||
                             (image.name && image.name.toLowerCase().endsWith('.gif'));
                
                if (isGif && imageSize > this.maxGifSize) {
                    const sizeMB = (imageSize / (1024 * 1024)).toFixed(2);
                    throw new Error(`Le GIF est trop grand (${sizeMB} MB). Maximum : 15 MB selon les limites Twitter.`);
                } else if (!isGif && imageSize > this.maxImageSize) {
                    const sizeMB = (imageSize / (1024 * 1024)).toFixed(2);
                    throw new Error(`L'image est trop grande (${sizeMB} MB). Maximum : 5 MB selon les limites Twitter.`);
                }
            }
            
            // Valider la taille des vidéos (max 512MB selon documentation Twitter)
            for (let i = 0; i < videos.length; i++) {
                const video = videos[i];
                const videoSize = video.size || (video.path ? fs.statSync(video.path).size : (video.buffer?.length || 0));
                
                if (videoSize > this.maxVideoSize) {
                    const sizeMB = (videoSize / (1024 * 1024)).toFixed(2);
                    throw new Error(`La vidéo est trop grande (${sizeMB} MB). Maximum : 512 MB selon les limites Twitter.`);
                }
            }
            
            // Préparer les médias avec OAuth 1.0a
            // ⚠️ IMPORTANT : Twitter ne permet PAS de combiner images et vidéos dans un même tweet
            // Règles Twitter :
            // - Soit jusqu'à 4 images
            // - Soit 1 vidéo
            // - Soit 1 GIF animé
            // Mais PAS de combinaison (images + vidéo)
            
            if ((images.length > 0 || videos.length > 0) && !userId) {
                throw new Error('userId requis pour l\'upload de médias Twitter. Les médias nécessitent OAuth 1.0a.');
            }
            
            // Si plusieurs vidéos, publier en plusieurs tweets
            if (videos.length > 1) {
                console.log(`Twitter: Publication de ${videos.length} vidéo(s) en tweets séparés (Twitter limite à 1 vidéo par tweet)`);
                return await this.publishMultipleVideos(finalText, videos, images, content, options);
            }
            
            // Si vidéo + images, publier en tweets séparés
            if (images.length > 0 && videos.length > 0) {
                console.log('Twitter: Publication en tweets séparés (Twitter ne permet pas de combiner vidéo + images)');
                return await this.publishVideoAndImagesSeparately(finalText, videos, images, content, options);
            }
            
            // Vérifier les limites Twitter
            if (images.length > 4) {
                throw new Error(`Twitter permet maximum 4 images par tweet. Vous avez sélectionné ${images.length} images.`);
            }
            
            if (videos.length > 1) {
                throw new Error(`Twitter permet maximum 1 vidéo par tweet. Vous avez sélectionné ${videos.length} vidéos.`);
            }
            
            const mediaIds = [];
            
            // Si une vidéo est présente, prioriser la vidéo (ignorer les images)
            if (videos.length > 0) {
                // Uploader la vidéo avec OAuth 1.0a
                for (const video of videos) {
                    try {
                        const mediaId = await this.uploadMedia(video, accessToken, 'video', userId);
                        mediaIds.push(mediaId);
                    } catch (error) {
                        console.error('Erreur upload vidéo Twitter:', error.message);
                        throw new Error(`Échec de l'upload de la vidéo: ${error.message}`);
                    }
                }
            } else if (images.length > 0) {
                // Uploader les images avec OAuth 1.0a
                for (const image of images) {
                    try {
                        const mediaId = await this.uploadMedia(image, accessToken, 'image', userId);
                        mediaIds.push(mediaId);
                    } catch (error) {
                        console.error('Erreur upload image Twitter:', error.message);
                        throw new Error(`Échec de l'upload de l'image: ${error.message}`);
                    }
                }
            }
            
            // Créer le tweet
            const tweetData = {
                text: finalText || ''
            };
            
            // Ajouter les médias si disponibles
            if (mediaIds.length > 0) {
                tweetData.media = {
                    media_ids: mediaIds
                };
            }
            
            // Utiliser retry avec backoff pour gérer les rate limits
            const response = await this.retryWithBackoff(async () => {
                return await axios.post(
                `${this.apiBaseUrl}/tweets`,
                tweetData,
                {
                    headers: {
                        'Authorization': `Bearer ${accessToken}`,
                        'Content-Type': 'application/json'
                    }
                }
            );
            });
            
            // Parser les headers de rate limit pour monitoring
            const rateLimitInfo = this.parseRateLimitHeaders(response.headers);
            if (rateLimitInfo.remaining !== null) {
                console.log(`Twitter: Rate limit remaining: ${rateLimitInfo.remaining}/${rateLimitInfo.limit || 'N/A'}`);
            }
            
            if (response.data.errors) {
                throw new Error(response.data.errors.map(e => e.message).join(', '));
            }
            
            const tweetId = response.data.data.id;
            const tweetUrl = `https://twitter.com/i/web/status/${tweetId}`;
            
            return {
                success: true,
                postId: tweetId,
                url: tweetUrl
            };
            
        } catch (error) {
            console.error('Twitter publication error:', error.response?.data || error.message);
            
            // Parser les headers de rate limit même en cas d'erreur
            if (error.response?.headers) {
                const rateLimitInfo = this.parseRateLimitHeaders(error.response.headers);
                if (rateLimitInfo.remaining !== null) {
                    console.log(`Twitter: Rate limit remaining: ${rateLimitInfo.remaining}/${rateLimitInfo.limit || 'N/A'}`);
                }
                if (rateLimitInfo.reset) {
                    console.log(`Twitter: Rate limit reset at: ${rateLimitInfo.reset.toISOString()}`);
                }
            }
            
            // Améliorer les messages d'erreur
            const status = error.response?.status;
            const errorData = error.response?.data;
            let errorMessage = errorData?.error?.message || error.message;
            
            if (status === 401) {
                errorMessage = 'Token d\'accès invalide ou expiré. Veuillez reconnecter votre compte Twitter/X.';
            } else if (status === 402) {
                // Erreur 402 : CreditsDepleted - Le compte n'a plus de crédits
                const creditsError = errorData;
                if (creditsError?.title === 'CreditsDepleted' || errorMessage?.includes('CreditsDepleted')) {
                    const creditsErrorObj = new Error(
                        'Votre compte Twitter/X n\'a plus de crédits pour publier. ' +
                        'Veuillez acheter des crédits sur https://developer.twitter.com/en/portal/products/basic pour continuer à publier. ' +
                        'Les comptes gratuits ont une limite de 50 tweets/24h. Pour plus de tweets, passez à un plan payant.'
                    );
                    creditsErrorObj.isCreditsError = true;
                    creditsErrorObj.isPermanentError = true;
                    throw creditsErrorObj;
                } else {
                    errorMessage = 'Erreur de paiement (402). Votre compte Twitter/X nécessite des crédits pour publier.';
                }
            } else if (status === 403) {
                errorMessage = 'Permissions insuffisantes. Vérifiez que votre application Twitter a les permissions nécessaires pour publier. Reconnectez votre compte si nécessaire.';
            } else if (status === 429) {
                const rateLimitReset = error.response?.headers?.['x-rate-limit-reset'];
                let resetMessage = '';
                if (rateLimitReset) {
                    const resetTime = new Date(parseInt(rateLimitReset) * 1000);
                    resetMessage = ` Le rate limit sera réinitialisé à ${resetTime.toLocaleTimeString()}.`;
                }
                errorMessage = `Limite de taux dépassée. Trop de requêtes ont été effectuées en peu de temps.${resetMessage} Veuillez patienter avant de réessayer.`;
                
                // Ajouter un flag pour indiquer que c'est un rate limit (peut être retry)
                const rateLimitError = new Error(errorMessage);
                rateLimitError.isRateLimitError = true;
                rateLimitError.retryAfter = rateLimitReset ? parseInt(rateLimitReset) - Math.floor(Date.now() / 1000) : 60;
                throw rateLimitError;
            } else if (error.code === 'ECONNRESET' || error.code === 'ETIMEDOUT' || error.message?.includes('timeout')) {
                errorMessage = `Erreur réseau lors de la publication Twitter: ${error.message}. Vérifiez votre connexion internet et réessayez.`;
            }
            
            return {
                success: false,
                error: errorMessage,
                isCreditsError: error.isCreditsError || false,
                isRateLimitError: error.isRateLimitError || false,
                retryAfter: error.retryAfter || null
            };
        }
    }
    
    /**
     * Upload un média (image ou vidéo) sur Twitter
     * Utilise OAuth 1.0a pour l'upload de médias (requis par Twitter)
     * @param {Object} media - { path, buffer, url, name, mimetype }
     * @param {string} oauth2Token - Token d'accès OAuth 2.0 (utilisé pour récupérer userId)
     * @param {string} type - 'image' ou 'video'
     * @param {number} userId - ID de l'utilisateur (pour récupérer les tokens OAuth 1.0a)
     * @returns {Promise<string>} - Media ID
     */
    async uploadMedia(media, oauth2Token, type, userId = null) {
        try {
            // Récupérer les tokens OAuth 1.0a
            if (!userId) {
                throw new Error('userId requis pour récupérer les tokens OAuth 1.0a');
            }
            
            const { accessToken, accessTokenSecret } = await this.getOAuth1Tokens(userId);
            
            if (!this.consumerKey || !this.consumerSecret) {
                throw new Error('Consumer Key/Secret Twitter non configurés. Vérifiez TWITTER_CLIENT_ID et TWITTER_CLIENT_SECRET dans .env');
            }
            
            let mediaData;
            let mediaSize;
            
            // Priorité au buffer (média déjà adapté aux contraintes)
            if (media.buffer && Buffer.isBuffer(media.buffer)) {
                mediaData = media.buffer;
                mediaSize = media.buffer.length;
            } else if (media.path && fs.existsSync(media.path)) {
                mediaData = fs.readFileSync(media.path);
                mediaSize = fs.statSync(media.path).size;
            } else if (media.url && !String(media.url).includes('trycloudflare')) {
                const response = await axios.get(media.url, { responseType: 'arraybuffer' });
                mediaData = Buffer.from(response.data);
                mediaSize = mediaData.length;
            } else {
                throw new Error('Format de média non supporté (buffer ou path requis ; URL Cloudflare non utilisée).');
            }
            
            // Pour les vidéos, utiliser l'upload chunked
            if (type === 'video') {
                return await this.uploadVideoChunkedOAuth1(mediaData, mediaSize, accessToken, accessTokenSecret);
            }
            
            // Pour les images, upload avec OAuth 1.0a
            // Twitter OAuth 1.0a nécessite FormData avec signature correcte
            const url = `${this.uploadApiUrl}/media/upload.json`;
            
            // Utiliser FormData (format recommandé par Twitter)
            const FormDataLib = require('form-data');
            const formData = new FormDataLib();
            formData.append('media', mediaData, {
                filename: media.name || `${type}.jpg`,
                contentType: media.mimetype || 'image/jpeg'
            });
            
            // Pour OAuth 1.0a avec FormData, on doit inclure les paramètres OAuth dans la signature
            // mais pas dans le FormData (Twitter les lit depuis l'en-tête Authorization)
            const params = {}; // Pas de paramètres dans le body pour FormData
            
            // Générer la signature OAuth 1.0a
            // Note: Pour FormData, Twitter n'inclut pas les paramètres du FormData dans la signature
            const oauthHeader = this.generateOAuth1Signature('POST', url, params, accessToken, accessTokenSecret);
            
            // Log pour debug
            console.log(`[DEBUG] Upload image Twitter OAuth 1.0a:`);
            console.log(`[DEBUG] - URL: ${url}`);
            console.log(`[DEBUG] - Consumer Key: ${this.consumerKey ? this.consumerKey.substring(0, 10) + '...' : 'NULL'}`);
            console.log(`[DEBUG] - Access Token: ${accessToken ? accessToken.substring(0, 10) + '...' : 'NULL'}`);
            console.log(`[DEBUG] - Access Token Secret: ${accessTokenSecret ? 'DÉFINI' : 'NULL'}`);
            
            const response = await axios.post(url, formData, {
                headers: {
                    ...formData.getHeaders(),
                    'Authorization': oauthHeader
                },
                maxContentLength: Infinity,
                maxBodyLength: Infinity,
                timeout: 300000 // 5 minutes pour l'upload de médias (images/vidéos)
            });
            
            if (response.data.errors) {
                throw new Error(response.data.errors.map(e => e.message).join(', '));
            }
            
            return response.data.media_id_string;
            
        } catch (error) {
            console.error(`Twitter ${type} upload error:`, error.response?.data || error.message);
            throw new Error(`Échec de l'upload du média: ${error.message}`);
        }
    }
    
    /**
     * Upload une vidéo en chunks avec OAuth 1.0a (requis pour Twitter)
     * @param {Buffer} videoData - Données de la vidéo
     * @param {number} videoSize - Taille de la vidéo
     * @param {string} accessToken - Access Token OAuth 1.0a
     * @param {string} accessTokenSecret - Access Token Secret OAuth 1.0a
     * @returns {Promise<string>} - Media ID
     */
    async uploadVideoChunkedOAuth1(videoData, videoSize, accessToken, accessTokenSecret) {
        const CHUNK_SIZE = 5 * 1024 * 1024; // 5 Mo par chunk
        
        // Étape 1: INIT avec OAuth 1.0a
        const initUrl = `${this.uploadApiUrl}/media/upload.json`;
        const initParams = {
            command: 'INIT',
            media_type: 'video/mp4',
            total_bytes: videoSize.toString()
        };
        const initOAuthHeader = this.generateOAuth1Signature('POST', initUrl, initParams, accessToken, accessTokenSecret);
        
        const initResponse = await axios.post(
            initUrl,
            new URLSearchParams(initParams),
            {
                headers: {
                    'Authorization': initOAuthHeader,
                    'Content-Type': 'application/x-www-form-urlencoded'
                },
                timeout: 60000 // 1 minute pour l'initialisation
            }
        );
        
        const mediaId = initResponse.data.media_id_string;
        
        // Étape 2: APPEND (en chunks) avec OAuth 1.0a
        let segmentIndex = 0;
        for (let offset = 0; offset < videoSize; offset += CHUNK_SIZE) {
            const chunk = videoData.slice(offset, offset + CHUNK_SIZE);
            
            const formData = new FormData();
            formData.append('media', chunk, {
                filename: 'chunk.mp4',
                contentType: 'video/mp4'
            });
            formData.append('command', 'APPEND');
            formData.append('media_id', mediaId);
            formData.append('segment_index', segmentIndex.toString());
            
            // Pour FormData avec OAuth 1.0a, Twitter n'inclut PAS les paramètres du FormData dans la signature
            // Seuls les paramètres OAuth sont dans la signature
            const appendParams = {}; // Pas de paramètres dans le body pour la signature FormData
            const appendOAuthHeader = this.generateOAuth1Signature('POST', initUrl, appendParams, accessToken, accessTokenSecret);
            
            await axios.post(
                initUrl,
                formData,
                {
                    headers: {
                        ...formData.getHeaders(),
                        'Authorization': appendOAuthHeader
                    },
                    timeout: 300000, // 5 minutes pour l'upload de chunks (peut être long pour grandes vidéos)
                    maxContentLength: Infinity,
                    maxBodyLength: Infinity
                }
            );
            
            segmentIndex++;
        }
        
        // Étape 3: FINALIZE avec OAuth 1.0a
        const finalizeParams = {
            command: 'FINALIZE',
            media_id: mediaId
        };
        const finalizeOAuthHeader = this.generateOAuth1Signature('POST', initUrl, finalizeParams, accessToken, accessTokenSecret);
        
        await axios.post(
            initUrl,
            new URLSearchParams(finalizeParams),
            {
                headers: {
                    'Authorization': finalizeOAuthHeader,
                    'Content-Type': 'application/x-www-form-urlencoded'
                },
                timeout: 60000 // 1 minute pour finaliser l'upload
            }
        );
        
        // Attendre que le traitement soit terminé
        // Twitter peut prendre plusieurs minutes pour traiter une vidéo
        // Les statuts possibles: 'pending', 'in_progress', 'succeeded', 'failed'
        let status = 'pending';
        let attempts = 0;
        const maxAttempts = 300; // 5 minutes max (300 secondes)
        const startTime = Date.now();
        const maxWaitTime = 5 * 60 * 1000; // 5 minutes en millisecondes
        
        // Continuer tant que le statut est 'pending' ou 'in_progress' (traitement en cours)
        while ((status === 'pending' || status === 'in_progress') && attempts < maxAttempts && (Date.now() - startTime) < maxWaitTime) {
            const statusParams = {
                command: 'STATUS',
                media_id: mediaId
            };
            const statusOAuthHeader = this.generateOAuth1Signature('GET', initUrl, statusParams, accessToken, accessTokenSecret);
            
            const statusResponse = await axios.get(
                initUrl,
                {
                    params: statusParams,
                    headers: {
                        'Authorization': statusOAuthHeader
                    },
                    timeout: 60000 // 1 minute pour vérifier le statut
                }
            );
            
            const processingInfo = statusResponse.data.processing_info;
            status = processingInfo?.state || 'succeeded';
            
            if (status === 'failed') {
                const errorMessage = processingInfo?.error?.message || 'Le traitement de la vidéo a échoué';
                throw new Error(`Le traitement de la vidéo a échoué: ${errorMessage}`);
            }
            
            // Si le traitement est terminé, sortir de la boucle
            if (status === 'succeeded') {
                break;
            }
            
            // Utiliser le délai recommandé par Twitter (check_after_secs)
            // Sinon attendre 2 secondes par défaut
            const waitTime = processingInfo?.check_after_secs ? processingInfo.check_after_secs * 1000 : 2000;
            
            console.log(`Twitter: Vidéo en cours de traitement (statut: ${status}, tentative ${attempts + 1}/${maxAttempts}), attente ${waitTime/1000}s...`);
            await new Promise(resolve => setTimeout(resolve, waitTime));
            
            attempts++;
        }
        
        if (status !== 'succeeded') {
            if (status === 'pending' || status === 'in_progress') {
                throw new Error('Le traitement de la vidéo a pris trop de temps (plus de 5 minutes). La vidéo est peut-être trop longue ou trop volumineuse.');
            } else {
                throw new Error(`Le traitement de la vidéo a échoué avec le statut: ${status}`);
            }
        }
        
        console.log(`✓ Twitter: Vidéo traitée avec succès après ${attempts} tentatives (${Math.round((Date.now() - startTime) / 1000)}s)`);
        
        return mediaId;
    }
    
    /**
     * Supprime un tweet
     */
    async delete(tweetId, accessToken) {
        try {
            const response = await axios.delete(
                `${this.apiBaseUrl}/tweets/${tweetId}`,
                {
                    headers: {
                        'Authorization': `Bearer ${accessToken}`
                    },
                    timeout: 30000 // 30 secondes pour supprimer un tweet
                }
            );
            
            return response.data.data?.deleted === true;
        } catch (error) {
            console.error('Twitter delete error:', error.response?.data || error.message);
            return false;
        }
    }
    
    /**
     * Récupère les métriques d'un tweet
     */
    async getAnalytics(tweetId, accessToken) {
        try {
            const response = await axios.get(
                `${this.apiBaseUrl}/tweets/${tweetId}`,
                {
                    params: {
                        'tweet.fields': 'public_metrics',
                        expansions: 'author_id'
                    },
                    headers: {
                        'Authorization': `Bearer ${accessToken}`
                    },
                    timeout: 30000 // 30 secondes pour récupérer les analytics
                }
            );
            
            const metrics = response.data.data?.public_metrics || {};
            
            return {
                likes: metrics.like_count || 0,
                views: metrics.impression_count || 0,
                comments: metrics.reply_count || 0,
                shares: metrics.retweet_count || 0
            };
        } catch (error) {
            console.error('Twitter analytics error:', error.response?.data || error.message);
            return {
                likes: 0,
                views: 0,
                comments: 0,
                shares: 0
            };
        }
    }
    
    /**
     * Vérifie si un tweet existe encore
     */
    async exists(tweetId, accessToken) {
        try {
            const response = await axios.get(
                `${this.apiBaseUrl}/tweets/${tweetId}`,
                {
                    headers: {
                        'Authorization': `Bearer ${accessToken}`
                    }
                }
            );
            
            return response.data.data !== undefined;
        } catch (error) {
            if (error.response?.status === 404) {
                return false;
            }
            return true; // En cas d'erreur, on assume que le tweet existe encore
        }
    }
    
    /**
     * Valide le contenu selon les contraintes Twitter/X
     */
    validateContent(content) {
        const errors = [];
        const warnings = [];
        
        // ⚠️ IMPORTANT : Twitter ne permet PAS de combiner images et vidéos dans un même tweet
        const imageCount = content.images ? content.images.length : 0;
        const videoCount = content.videos ? content.videos.length : 0;
        
        if (imageCount > 0 && videoCount > 0) {
            errors.push('Twitter ne permet pas de combiner des images et une vidéo dans un même tweet. Choisissez soit des images (max 4), soit une vidéo.');
        }
        
        // Texte : max 280 caractères (5000 pour Premium, mais on limite à 280 pour l'instant)
        if (content.text && content.text.length > 280) {
            errors.push(`Le texte est trop long (${content.text.length} caractères). Maximum : 280 caractères`);
        }
        
        // Images : max 4
        if (imageCount > 4) {
            errors.push(`Trop d'images (${imageCount}). Maximum : 4 images`);
        }
        
        // Vidéos : max 1
        if (videoCount > 1) {
            errors.push(`Trop de vidéos (${videoCount}). Maximum : 1 vidéo`);
        }
        
        // Taille des images : max 5MB (15MB pour GIFs)
        if (imageCount > 0) {
            for (const image of content.images) {
                const imageSize = image.size || (image.path ? fs.statSync(image.path).size : (image.buffer?.length || 0));
                const isGif = image.mimetype === 'image/gif' || 
                             (image.originalname && image.originalname.toLowerCase().endsWith('.gif')) ||
                             (image.name && image.name.toLowerCase().endsWith('.gif'));
                
                if (isGif && imageSize > 15 * 1024 * 1024) {
                    errors.push(`Le GIF est trop grand (${(imageSize / 1024 / 1024).toFixed(2)} MB). Maximum : 15 MB`);
                } else if (!isGif && imageSize > 5 * 1024 * 1024) {
                    errors.push(`L'image est trop grande (${(imageSize / 1024 / 1024).toFixed(2)} MB). Maximum : 5 MB`);
                }
            }
        }
        
        // Taille des vidéos : max 512 MB
        if (videoCount > 0) {
            const video = content.videos[0];
            const videoSize = video.size || (video.path ? fs.statSync(video.path).size : (video.buffer?.length || 0));
            if (videoSize > 512 * 1024 * 1024) {
                errors.push(`La vidéo est trop grande (${(videoSize / 1024 / 1024).toFixed(2)} MB). Maximum : 512 MB`);
            }
        }
        
        // Au moins du texte ou un média requis
        if (!content.text && imageCount === 0 && videoCount === 0) {
            errors.push('Twitter nécessite au moins du texte ou un média (image/vidéo)');
        }
        
        return {
            valid: errors.length === 0,
            errors: errors,
            warnings: warnings
        };
    }
    
    /**
     * Publie plusieurs vidéos en tweets séparés pour Twitter
     */
    async publishMultipleVideos(text, videos, images, content, options) {
        const results = {
            success: true,
            posts: [],
            message: `Publication en ${videos.length} tweet(s) vidéo + ${images.length > 0 ? '1 tweet images' : '0 tweet images'}`
        };
        
        // Publier chaque vidéo dans un tweet séparé
        for (let i = 0; i < videos.length; i++) {
            const video = videos[i];
            try {
                // Ajouter un préfixe pour les vidéos suivantes
                let videoText = text;
                if (videos.length > 1 && i > 0) {
                    const videoPrefix = `🎥 Vidéo ${i + 1}/${videos.length}\n\n`;
                    videoText = videoPrefix + text;
                }
                
                const videoContent = {
                    ...content,
                    text: videoText,
                    images: [],
                    videos: [video]
                };
                
                const videoResult = await this.publish(videoContent, options);
                results.posts.push({
                    type: 'video',
                    index: i + 1,
                    total: videos.length,
                    ...videoResult
                });
                console.log(`Twitter: Vidéo ${i + 1}/${videos.length} publiée (ID: ${videoResult.postId})`);
            } catch (error) {
                console.error(`Twitter: Erreur publication vidéo ${i + 1}:`, error.message);
                results.posts.push({
                    type: 'video',
                    index: i + 1,
                    total: videos.length,
                    success: false,
                    error: error.message
                });
            }
        }
        
        // Si on a des images, les publier dans un tweet séparé
        if (images && images.length > 0) {
            try {
                const imagesPrefix = images.length > 1 
                    ? `📸 ${images.length} images supplémentaires\n\n` 
                    : '📸 Image supplémentaire\n\n';
                const imagesTextWithTitle = this.buildTextWithTitle(
                    imagesPrefix + (content.text || ''),
                    content.title || ''
                );
                const imagesContent = {
                    ...content,
                    text: imagesTextWithTitle,
                    images: images,
                    videos: []
                };
                const imagesResult = await this.publish(imagesContent, options);
                results.posts.push({
                    type: 'images',
                    ...imagesResult
                });
                console.log(`Twitter: ${images.length} image(s) publiée(s) (ID: ${imagesResult.postId})`);
            } catch (error) {
                console.error(`Twitter: Erreur publication images:`, error.message);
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
            results.error = 'Aucun tweet n\'a pu être publié';
        }
        
        return results;
    }
    
    /**
     * Publie vidéo et images dans des tweets séparés pour Twitter
     */
    async publishVideoAndImagesSeparately(text, videos, images, content, options) {
        const results = {
            success: true,
            posts: [],
            message: `Publication en ${videos.length + 1} tweet(s) séparé(s)`
        };
        
        // Publier la vidéo principale
        try {
            const videoContent = { ...content, images: [], videos: videos };
            const videoResult = await this.publish(videoContent, options);
            results.posts.push({
                type: 'video',
                ...videoResult
            });
            console.log(`Twitter: Vidéo publiée (ID: ${videoResult.postId})`);
        } catch (error) {
            console.error(`Twitter: Erreur publication vidéo:`, error.message);
            results.posts.push({
                type: 'video',
                success: false,
                error: error.message
            });
        }
        
        // Publier les images dans un tweet séparé avec le titre et le texte original
        try {
            // Garder le titre et le texte original, avec un préfixe indiquant que ce sont des images supplémentaires
            const imagesPrefix = images.length > 1 
                ? `📸 ${images.length} images supplémentaires\n\n` 
                : '📸 Image supplémentaire\n\n';
            // Construire le texte final avec titre + préfixe + texte original
            const imagesTextWithTitle = this.buildTextWithTitle(
                imagesPrefix + (content.text || ''), 
                content.title || ''
            );
            const imagesContent = { 
                ...content, 
                text: imagesTextWithTitle,
                // Le titre sera inclus dans le texte via buildTextWithTitle
                images: images, 
                videos: [] 
            };
            const imagesResult = await this.publish(imagesContent, options);
            results.posts.push({
                type: 'images',
                ...imagesResult
            });
            console.log(`Twitter: ${images.length} image(s) publiée(s) (ID: ${imagesResult.postId})`);
        } catch (error) {
            console.error(`Twitter: Erreur publication images:`, error.message);
            results.posts.push({
                type: 'images',
                success: false,
                error: error.message
            });
        }
        
        // Si au moins un tweet a réussi, considérer comme succès
        const hasSuccess = results.posts.some(p => p.success);
        if (!hasSuccess) {
            results.success = false;
            results.error = 'Aucun tweet n\'a pu être publié';
        }
        
        return results;
    }
}

module.exports = TwitterPublicationAdapter;

