const BasePublicationAdapter = require('./basePublicationAdapter');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');
const { getBackendUrl } = require('../../config/urls');

/**
 * Adapter de publication pour Google Business Profile
 * Documentation: https://developers.google.com/my-business/content/local-posts
 * API: 
 * - Account Management & Business Information: v1
 * - Local Posts: v4 (https://mybusiness.googleapis.com/v4)
 */
class GooglePublicationAdapter extends BasePublicationAdapter {
    constructor() {
        super('google');
        // APIs v1 pour account management et business information
        this.accountManagementApi = 'https://mybusinessaccountmanagement.googleapis.com/v1';
        this.businessInfoApi = 'https://mybusinessbusinessinformation.googleapis.com/v1';
        
        // API v4 pour local posts (version actuelle recommandée)
        this.localPostsApi = 'https://mybusiness.googleapis.com/v4';
        
        // Cache pour éviter de récupérer le compte Business à chaque publication
        // Structure: { userId: { account: {...}, locations: [...], expiresAt: timestamp } }
        this.cache = new Map();
        this.cacheExpiration = 30 * 60 * 1000; // 30 minutes
        
        // Rate limit: 300 requêtes/minute par défaut
        // 10 éditions/minute par location (non augmentable)
        this.rateLimitQPM = 300;
        this.rateLimitEditsPerMinute = 10;
    }
    
    /**
     * Google Business Profile ne supporte que les images dans les posts
     */
    canCombineVideoAndImages() {
        return false; // Les vidéos ne sont pas supportées dans les posts
    }
    
    /**
     * Retry avec backoff exponentiel pour les erreurs de rate limit (429)
     * Documentation Google: https://developers.google.com/my-business/content/limits
     * @param {Function} fn - Fonction à exécuter
     * @param {number} maxRetries - Nombre maximum de tentatives (défaut: 3)
     * @returns {Promise} - Résultat de la fonction
     */
    async retryWithBackoff(fn, maxRetries = 3) {
        for (let attempt = 0; attempt < maxRetries; attempt++) {
            try {
                return await fn();
            } catch (error) {
                const isRateLimit = error.response?.status === 429 || error.isQuotaError;
                
                if (isRateLimit && attempt < maxRetries - 1) {
                    // Backoff exponentiel: 1s, 2s, 4s...
                    const baseDelay = Math.pow(2, attempt) * 1000;
                    // Ajouter de la randomisation (jitter) pour éviter les collisions
                    const jitter = Math.random() * 1000;
                    const delay = baseDelay + jitter;
                    
                    console.warn(`Google Business: Rate limit détecté, attente de ${Math.round(delay)}ms avant retry (tentative ${attempt + 1}/${maxRetries})`);
                    await new Promise(resolve => setTimeout(resolve, delay));
                    continue;
                }
                
                throw error;
            }
        }
    }
    
    /**
     * Nettoie le cache expiré
     */
    _cleanExpiredCache() {
        const now = Date.now();
        for (const [key, value] of this.cache.entries()) {
            if (value.expiresAt < now) {
                this.cache.delete(key);
            }
        }
    }
    
    /**
     * Génère une clé de cache basée sur l'access token (hash)
     */
    _getCacheKey(accessToken) {
        // Utiliser un hash simple du token pour la clé de cache
        const crypto = require('crypto');
        return crypto.createHash('md5').update(accessToken.substring(0, 20)).digest('hex');
    }
    
    /**
     * Récupère le compte Business de l'utilisateur (avec cache)
     */
    async getBusinessAccount(accessToken) {
        // Nettoyer le cache expiré
        this._cleanExpiredCache();
        
        // Vérifier le cache
        const cacheKey = this._getCacheKey(accessToken);
        const cached = this.cache.get(cacheKey);
        
        if (cached && cached.account && cached.expiresAt > Date.now()) {
            console.log('Google Business: Utilisation du compte en cache');
            return cached.account;
        }
        
        try {
            // Utiliser retry avec backoff pour gérer les rate limits
            const response = await this.retryWithBackoff(async () => {
                return await axios.get(`${this.accountManagementApi}/accounts`, {
                    headers: {
                        'Authorization': `Bearer ${accessToken}`
                    },
                    timeout: 60000 // 1 minute pour récupérer les comptes
                });
            });
            
            if (response.data.accounts && response.data.accounts.length > 0) {
                const account = response.data.accounts[0];
                
                // Mettre en cache
                if (!this.cache.has(cacheKey)) {
                    this.cache.set(cacheKey, {
                        account: account,
                        locations: null,
                        expiresAt: Date.now() + this.cacheExpiration
                    });
                } else {
                    this.cache.get(cacheKey).account = account;
                    this.cache.get(cacheKey).expiresAt = Date.now() + this.cacheExpiration;
                }
                
                return account;
            }
            
            throw new Error('Aucun compte Google Business trouvé. Veuillez créer un compte Business Profile.');
        } catch (error) {
            console.error('Error getting business account:', error.response?.data || error.message);
            
            // Gérer l'erreur 429 (Quota dépassé)
            if (error.response?.status === 429) {
                const errorData = error.response?.data?.error;
                let errorMessage = 'Quota de requêtes Google Business Profile dépassé.\n\n';
                errorMessage += 'Le nombre de requêtes par minute a été dépassé.\n';
                errorMessage += 'Veuillez attendre 1-2 minutes avant de réessayer.\n\n';
                errorMessage += 'Pour augmenter le quota, allez sur :\n';
                errorMessage += 'https://console.cloud.google.com/apis/api/mybusinessaccountmanagement.googleapis.com/quotas';
                
                const quotaError = new Error(errorMessage);
                quotaError.isQuotaError = true;
                quotaError.retryAfter = 60; // Attendre 60 secondes
                throw quotaError;
            }
            
            if (error.response?.status === 403) {
                const errorData = error.response?.data?.error;
                const msg = (errorData?.message || '').toLowerCase();
                
                // Accès refusé ou quota 0 = demande d'accès GBP non approuvée
                if (msg.includes('quota') || msg.includes('access not configured') || msg.includes('permission denied') || msg.includes('not enabled') || msg.includes('has not been used') || msg.includes('disabled')) {
                    let errorMessage = 'L\'accès à l\'API Google Business Profile n\'est pas encore accordé pour ce projet.\n\n';
                    errorMessage += 'Google exige une demande d\'accès séparée (même après avoir activé l\'API) :\n';
                    errorMessage += '1. Allez sur : https://support.google.com/business/contact/api_default\n';
                    errorMessage += '2. Choisissez « Application for Basic API Access » dans le menu\n';
                    errorMessage += '3. Renseignez le numéro de projet (Dashboard Google Cloud → Project info) et les infos demandées\n';
                    errorMessage += '4. Votre Business Profile doit être vérifié et actif depuis au moins 60 jours\n\n';
                    errorMessage += 'Une fois approuvé, le quota passera à 300 requêtes/min. En attendant, tous les appels échouent (quota 0).';
                    throw new Error(errorMessage);
                }
                
                // Scopes OAuth insuffisants
                throw new Error('Permissions insuffisantes. Veuillez déconnecter et reconnecter votre compte Google avec les permissions Business Profile.');
            }
            throw error;
        }
    }
    
    /**
     * Récupère les locations d'un compte Business (avec cache)
     */
    async getLocations(accountName, accessToken) {
        // Nettoyer le cache expiré
        this._cleanExpiredCache();
        
        // Vérifier le cache
        const cacheKey = this._getCacheKey(accessToken);
        const cached = this.cache.get(cacheKey);
        
        if (cached && cached.locations && cached.expiresAt > Date.now()) {
            console.log('Google Business: Utilisation des locations en cache');
            return cached.locations;
        }
        
        try {
            // L'API Google Business Profile utilise le format: accounts/{account}/locations
            // Utiliser retry avec backoff pour gérer les rate limits
            const response = await this.retryWithBackoff(async () => {
                return await axios.get(`${this.businessInfoApi}/${accountName}/locations`, {
                    headers: {
                        'Authorization': `Bearer ${accessToken}`
                    },
                    params: {
                        readMask: 'name,title,storefrontAddress'
                    }
                });
            });
            
            if (response.data.locations && response.data.locations.length > 0) {
                // Mettre en cache
                if (!this.cache.has(cacheKey)) {
                    this.cache.set(cacheKey, {
                        account: null,
                        locations: response.data.locations,
                        expiresAt: Date.now() + this.cacheExpiration
                    });
                } else {
                    this.cache.get(cacheKey).locations = response.data.locations;
                    this.cache.get(cacheKey).expiresAt = Date.now() + this.cacheExpiration;
                }
                
                return response.data.locations;
            }
            
            throw new Error('Aucune location Google Business trouvée. Veuillez créer une location dans votre compte Business.');
        } catch (error) {
            console.error('Error getting locations:', error.response?.data || error.message);
            
            // Gérer l'erreur 429 (Quota dépassé)
            if (error.response?.status === 429) {
                const errorData = error.response?.data?.error;
                let errorMessage = 'Quota de requêtes Google Business Profile dépassé.\n\n';
                errorMessage += 'Le nombre de requêtes par minute a été dépassé.\n';
                errorMessage += 'Veuillez attendre 1-2 minutes avant de réessayer.\n\n';
                errorMessage += 'Pour augmenter le quota, allez sur :\n';
                errorMessage += 'https://console.cloud.google.com/apis/api/mybusinessaccountmanagement.googleapis.com/quotas';
                
                const quotaError = new Error(errorMessage);
                quotaError.isQuotaError = true;
                quotaError.retryAfter = 60; // Attendre 60 secondes
                throw quotaError;
            }
            
            // Si erreur 404, le compte n'a peut-être pas de locations
            if (error.response?.status === 404) {
                throw new Error('Aucune location Google Business trouvée. Veuillez créer une location dans Google Business Profile.');
            }
            
            throw error;
        }
    }
    
    /**
     * Génère une URL publique pour un média (pour local posts)
     * IMPORTANT: Google Business Profile Local Posts nécessite des URLs publiques, pas des bytes
     * Documentation: https://developers.google.com/my-business/content/upload-photos
     */
    async getMediaPublicUrl(mediaItem) {
        const crypto = require('crypto');
        
        // Ne pas utiliser une URL Cloudflare (tunnel) ; privilégier buffer/path pour cohérence
        if (mediaItem.url && (mediaItem.url.startsWith('http://') || mediaItem.url.startsWith('https://')) && !String(mediaItem.url).includes('trycloudflare')) {
            return mediaItem.url;
        }
        
        // Sinon, créer une URL publique via le backend
        // Utiliser le même système que Instagram pour servir les médias
        let relativePath = null;
        
        if (mediaItem.buffer && Buffer.isBuffer(mediaItem.buffer)) {
            // Priorité au buffer (contenu adapté) sur le path
            // Sauvegarder temporairement si c'est un buffer
            const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../../uploads');
            if (!fs.existsSync(uploadDir)) {
                fs.mkdirSync(uploadDir, { recursive: true });
            }
            
            const tempFileName = `temp_google_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${path.extname(mediaItem.originalname || mediaItem.name || '.jpg')}`;
            const tempPath = path.join(uploadDir, tempFileName);
            fs.writeFileSync(tempPath, mediaItem.buffer);
            relativePath = tempFileName;
        } else if (mediaItem.path) {
            // Utiliser le path relatif
            const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../../uploads');
            const uploadDirResolved = path.resolve(path.normalize(uploadDir));
            const filePath = path.isAbsolute(mediaItem.path) ? mediaItem.path : path.join(uploadDirResolved, mediaItem.path);
            
            if (fs.existsSync(filePath)) {
                relativePath = path.relative(uploadDirResolved, filePath).replace(/\\/g, '/');
            }
        }
        
        if (!relativePath) {
            throw new Error('Impossible de créer une URL publique pour le média. Fournissez mediaItem.url, mediaItem.path ou mediaItem.buffer.');
        }
        
        // Calculer le hash pour l'URL sécurisée
        const hash = crypto.createHash('md5')
            .update(relativePath + (process.env.MEDIA_HASH_SECRET || 'default-secret'))
            .digest('hex');
        
        // Construire l'URL publique
        const backendUrl = getBackendUrl();
        return `${backendUrl}/api/media/temp/${hash}`;
    }
    
    /**
     * Publie sur Google Business Profile
     * @param {Object} content - { text, images: [], videos: [], accessToken }
     * @param {Object} options - { locationName?: string, accountName?: string }
     */
    async publish(content, options = {}) {
        try {
            const { text, title, images = [], videos = [], accessToken } = content;
            
            if (!accessToken) {
                throw new Error('Token d\'accès Google requis');
            }
            
            // Construire le texte final avec titre si disponible
            const finalText = this.buildTextWithTitle(text, title);
            
            // Si vidéo + images, Google Business Profile ne supporte que les images
            // On publie donc seulement les images avec le titre et le texte
            if (videos && videos.length > 0 && images && images.length > 0) {
                console.log('Google Business Profile: Publication avec vidéo + images (seules les images seront publiées, les vidéos ne sont pas supportées)');
                // Continuer avec la publication des images seulement
            }
            
            // Récupérer le compte Business
            const account = await this.getBusinessAccount(accessToken);
            const accountName = account.name;
            
            // Récupérer les locations
            const locations = await this.getLocations(accountName, accessToken);
            
            if (locations.length === 0) {
                throw new Error('Aucune location trouvée. Veuillez créer une location dans Google Business Profile.');
            }
            
            // Utiliser la première location ou celle spécifiée dans options
            const location = options.locationName 
                ? locations.find(loc => loc.name === options.locationName)
                : locations[0];
            
            if (!location) {
                throw new Error('Location spécifiée non trouvée');
            }
            
            const locationName = location.name;
            
            // Préparer les médias (images uniquement) — doc: LocalPost MediaItem ne supporte que sourceUrl (URL publique)
            const mediaUrls = [];
            if (images && images.length > 0) {
                for (const image of images.slice(0, 10)) { // Max 10 images
                    try {
                        const url = await this.getMediaPublicUrl(image);
                        mediaUrls.push(url);
                    } catch (mediaError) {
                        console.warn('Erreur lors de l\'URL publique pour une image:', mediaError.message);
                    }
                }
            }
            
            // Google Business Profile ne supporte pas les vidéos - les ignorer silencieusement
            if (videos && videos.length > 0) {
                console.warn('Google Business Profile: Les vidéos ne sont pas supportées et seront ignorées. Seules les images seront publiées.');
            }
            
            // Si pas d'images et pas de texte, on ne peut pas publier
            if ((!images || images.length === 0) && !finalText.trim()) {
                throw new Error('Google Business Profile nécessite au moins du texte ou des images pour publier.');
            }
            
            // Créer le post local
            // IMPORTANT: Utiliser l'API v4 pour les local posts
            // Documentation: https://developers.google.com/my-business/reference/rest/v4/accounts.locations.localPosts
            const postData = {
                languageCode: 'fr',
                summary: finalText || '',
                topicType: 'STANDARD' // STANDARD, EVENT, PRODUCT, OFFER
            };
            
            // Ajouter les médias si disponibles
            // Format requis pour v4: MediaItem avec sourceUrl (URL publique uniquement)
            if (mediaUrls.length > 0) {
                postData.media = mediaUrls.map(url => ({
                    mediaFormat: 'PHOTO',
                    sourceUrl: url // URL publique requise pour local posts
                }));
            }
            
            // Extraire accountId et locationId depuis les noms de ressources
            // Format: accounts/{accountId} et locations/{locationId}
            const accountId = accountName.split('/').pop();
            const locationId = locationName.split('/').pop();
            
            // Endpoint v4 pour créer un post local
            // Format: POST /v4/{parent=accounts/*/locations/*}/localPosts
            const localPostsEndpoint = `${this.localPostsApi}/accounts/${accountId}/locations/${locationId}/localPosts`;
            
            console.log(`Google Business: Création du post local via API v4: ${localPostsEndpoint}`);
            
            // Doc: X-GOOG-API-FORMAT-VERSION: 2 pour des messages d'erreur détaillés
            const response = await this.retryWithBackoff(async () => {
                return await axios.post(
                    localPostsEndpoint,
                    postData,
                    {
                        headers: {
                            'Authorization': `Bearer ${accessToken}`,
                            'Content-Type': 'application/json',
                            'X-GOOG-API-FORMAT-VERSION': '2'
                        },
                        timeout: 120000
                    }
                );
            });
            
            const post = response.data;
            // Doc: searchUrl est le lien partageable du post (Output only)
            const postUrl = post.searchUrl || (post.name ? `https://business.google.com/posts/${post.name}` : null);
            
            return {
                success: true,
                postId: post.name || post.id,
                url: postUrl,
                message: 'Publication créée avec succès sur Google Business Profile'
            };
            
        } catch (error) {
            console.error('Google publication error:', error.response?.data || error.message);
            
            // Gérer l'erreur LOCATION_DISABLED_FOR_LOCAL_POST_API
            const errorData = error.response?.data?.error;
            if (errorData?.code === 'LOCATION_DISABLED_FOR_LOCAL_POST_API' || 
                errorData?.message?.includes('LOCATION_DISABLED_FOR_LOCAL_POST_API')) {
                return {
                    success: false,
                    error: 'Cette location Google Business ne peut pas créer de posts via l\'API. ' +
                           'Vérifiez les paramètres de votre location dans Google Business Profile. ' +
                           'Assurez-vous que les posts locaux sont activés pour cette location.'
                };
            }
            
            // Gérer l'erreur 429 (Quota dépassé)
            if (error.response?.status === 429 || error.isQuotaError) {
                let errorMessage = 'Quota de requêtes Google Business Profile dépassé.\n\n';
                errorMessage += 'Limites Google:\n';
                errorMessage += '- 300 requêtes/minute (QPM) par défaut\n';
                errorMessage += '- 10 éditions/minute par location (non augmentable)\n\n';
                errorMessage += 'Veuillez attendre 1-2 minutes avant de réessayer.\n\n';
                errorMessage += 'Pour augmenter le quota QPM, allez sur :\n';
                errorMessage += 'https://console.cloud.google.com/apis/api/mybusinessaccountmanagement.googleapis.com/quotas';
                
                return {
                    success: false,
                    error: errorMessage,
                    isQuotaError: true,
                    retryAfter: 60 // Secondes à attendre
                };
            }
            
            // Gérer les erreurs spécifiques
            if (error.response?.status === 403) {
                // Vérifier si c'est une erreur d'API non activée
                if (errorData?.message && (errorData.message.includes('has not been used') || errorData.message.includes('disabled'))) {
                    const projectMatch = errorData.message.match(/project (\d+)/);
                    const projectId = projectMatch ? projectMatch[1] : null;
                    
                    let errorMessage = 'L\'API Google Business Profile n\'est pas activée dans votre projet Google Cloud.\n\n';
                    errorMessage += 'Pour activer l\'API :\n';
                    errorMessage += '1. Allez sur : https://console.cloud.google.com/apis/library\n';
                    errorMessage += '2. Recherchez et activez : "My Business Account Management API"\n';
                    errorMessage += '3. Recherchez et activez : "My Business Business Information API"\n';
                    errorMessage += '4. Recherchez et activez : "My Business API" (v4 pour local posts)\n';
                    
                    if (projectId) {
                        errorMessage += `\nLien direct pour activer l'API :\n`;
                        errorMessage += `https://console.developers.google.com/apis/api/mybusinessaccountmanagement.googleapis.com/overview?project=${projectId}\n`;
                    }
                    
                    errorMessage += '\nAprès activation, attendez 2-3 minutes puis réessayez.';
                    
                    return {
                        success: false,
                        error: errorMessage
                    };
                }
                
                // Autre erreur 403 (scopes insuffisants)
                return {
                    success: false,
                    error: 'Permissions insuffisantes. Déconnectez et reconnectez votre compte Google avec les permissions Business Profile suivantes:\n' +
                           '- https://www.googleapis.com/auth/plus.business.manage\n' +
                           '- https://www.googleapis.com/auth/business.manage'
                };
            }
            
            if (error.response?.status === 404) {
                return {
                    success: false,
                    error: 'Compte ou location Google Business non trouvé. Vérifiez que vous avez un compte Business Profile actif avec au moins une location.'
                };
            }
            
            return {
                success: false,
                error: error.message || 'Erreur lors de la publication sur Google Business Profile'
            };
        }
    }
    
    /**
     * Vérifie si une publication existe
     */
    async exists(postId, accessToken) {
        try {
            const response = await axios.get(
                `${this.businessInfoApi}/${postId}`,
                {
                    headers: {
                        'Authorization': `Bearer ${accessToken}`
                    }
                }
            );
            return response.status === 200;
        } catch (error) {
            if (error.response?.status === 404) {
                return false;
            }
            throw error;
        }
    }
    
    /**
     * Supprime une publication Google Business Profile
     */
    async delete(postId, accessToken) {
        try {
            // Le postId est le nom complet de la ressource (ex: accounts/xxx/locations/xxx/localPosts/xxx)
            await axios.delete(
                `${this.businessInfoApi}/${postId}`,
                {
                    headers: {
                        'Authorization': `Bearer ${accessToken}`
                    }
                }
            );
            
            return true;
        } catch (error) {
            console.error('Google delete error:', error.response?.data || error.message);
            if (error.response?.status === 404) {
                // La publication n'existe plus, considérer comme supprimée
                return true;
            }
            return false;
        }
    }
    
    /**
     * Récupère les métriques Google Business Profile
     * Note: L'API Google Business Profile ne fournit pas de métriques détaillées pour les posts locaux
     */
    async getAnalytics(postId, accessToken) {
        try {
            // Google Business Profile API ne fournit pas de métriques détaillées pour les posts locaux
            // On retourne des valeurs par défaut
            return {
                views: 0,
                likes: 0,
                comments: 0,
                shares: 0,
                reach: 0,
                clicks: 0
            };
        } catch (error) {
            console.error('Google analytics error:', error.response?.data || error.message);
            return {
                views: 0,
                likes: 0,
                comments: 0,
                shares: 0,
                reach: 0,
                clicks: 0
            };
        }
    }
    
    /**
     * Valide le contenu selon les contraintes Google
     */
    validateContent(content) {
        const errors = [];
        const warnings = [];
        
        // Texte : max 5000 caractères
        if (content.text && content.text.length > 5000) {
            errors.push(`Le texte est trop long (${content.text.length} caractères). Maximum : 5000 caractères`);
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

module.exports = GooglePublicationAdapter;

