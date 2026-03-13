const BasePublicationAdapter = require('./basePublicationAdapter');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getBackendUrl } = require('../../config/urls');
const metaRateLimitService = require('../../services/metaRateLimitService');

/**
 * Adapter de publication pour Instagram
 * Documentation: https://developers.facebook.com/docs/instagram-api/guides/content-publishing
 * Note: Instagram nécessite un compte Business et utilise l'API Instagram Graph
 */
/** Délai (ms) entre chaque item d'un carrousel (rate limit Instagram) */
const INSTAGRAM_CAROUSEL_ITEM_DELAY_MS = Number(process.env.INSTAGRAM_CAROUSEL_ITEM_DELAY_MS) || 3000;
/** Max images par post Instagram (carrousel ou single) */
const INSTAGRAM_MAX_IMAGES_PER_POST = 3;
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

class InstagramPublicationAdapter extends BasePublicationAdapter {
    constructor() {
        super('instagram');
        // Avec la nouvelle API Instagram Login, on utilise graph.instagram.com
        // Au lieu de graph.facebook.com pour la publication
        // Note: graph.instagram.com est l'endpoint pour Instagram Login API
        // graph.facebook.com est pour l'ancienne API avec Facebook Login
        this.apiBaseUrl = 'https://graph.instagram.com/v18.0';
        this.currentUserId = null; // Sera défini lors de la publication
        this._currentApiBase = null; // Override temporaire pour Facebook Login (publication/delete)
    }

    /**
     * Helper pour capturer les headers de rate limit Meta après chaque requête
     * @param {Object} response - Réponse axios
     * @param {number} userId - ID utilisateur (optionnel)
     */
    captureRateLimitHeaders(response, userId = null) {
        if (!response) return;

        const rateLimitInfo = metaRateLimitService.parseRateLimitHeaders(response);
        
        if (rateLimitInfo.usagePercentage > 0 && userId) {
            // Mettre à jour le cache d'utilisation
            metaRateLimitService.updateUsageCache(userId, 'instagram', rateLimitInfo);
            
            // Logger si utilisation élevée
            if (rateLimitInfo.usagePercentage >= 70) {
                console.log(`[Instagram] Rate limit usage: ${rateLimitInfo.usagePercentage}% (call_count: ${rateLimitInfo.callCount})`);
            }
            
            // Alerte si critique
            if (metaRateLimitService.shouldStop(rateLimitInfo.usagePercentage)) {
                console.error(`[Instagram] ⚠️ CRITIQUE: Rate limit à ${rateLimitInfo.usagePercentage}% - Arrêt temporaire recommandé`);
            } else if (metaRateLimitService.shouldThrottle(rateLimitInfo.usagePercentage)) {
                console.warn(`[Instagram] ⚠️ Rate limit élevé: ${rateLimitInfo.usagePercentage}% - Ralentissement recommandé`);
            }
        }

        return rateLimitInfo;
    }
    
    /**
     * Instagram permet de combiner vidéo + images dans un carrousel mixte
     */
    canCombineVideoAndImages() {
        return true;
    }

    /**
     * Formate une erreur Instagram/Meta pour affichage (détection des erreurs transitoires)
     * @param {Error} error - Erreur axios ou Error
     * @returns {{ message: string, is_transient?: boolean }}
     */
    formatInstagramError(error) {
        const ig = error.response?.data?.error || {};
        let message = ig.error_user_msg || ig.message || error.message || 'Erreur lors de la publication Instagram.';
        const isTransient = ig.is_transient === true || ig.code === 2;
        // Erreur 190 = token invalide/expiré → message clair pour reconnexion (évite timeout/retries inutiles)
        if (ig.code === 190 || String(ig.message || '').toLowerCase().includes('invalid oauth access token')) {
            return {
                message: 'Token d\'accès Instagram invalide ou expiré. Déconnectez-vous puis reconnectez votre compte Instagram dans l\'onglet « Connexions ».',
                is_transient: false
            };
        }
        // Erreur 36003 "proportions ()" : souvent une image pas encore prête dans un carrousel
        if (ig.code === 36003 && ig.error_subcode === 2207009 && String(message).includes('()')) {
            message += ' Une image était peut-être encore en cours de traitement : relancez dans 1 minute.';
        }
        return {
            message: isTransient ? `${message} (Erreur temporaire Instagram – réessayez dans quelques minutes.)` : message,
            is_transient: isTransient
        };
    }
    
    /**
     * Publie sur Instagram
     * Instagram nécessite un compte Business et utilise l'API Instagram Graph
     * @param {Object} content - { text, images: [], videos: [], accessToken }
     * @param {Object} options - { instagramBusinessAccountId: string }
     */
    /**
     * Base URL API selon le type de connexion (Instagram Login vs Facebook Login)
     */
    _getApiBase(options = {}) {
        if (options.use_facebook_api === true || options.instagram_login_provider === 'facebook') {
            return 'https://graph.facebook.com/v18.0';
        }
        return (this._currentApiBase || this.apiBaseUrl);
    }

    async publish(content, options = {}) {
        try {
            const { text, title, images = [], videos = [], accessToken } = content;
            const { instagramBusinessAccountId, userId } = options;
            this._currentApiBase = this._getApiBase(options);
            
            // Stocker l'userId pour capturer les headers
            if (userId) {
                this.currentUserId = userId;
            }
            
            if (!instagramBusinessAccountId) {
                throw new Error('Instagram Business Account ID requis');
            }
            
            // Construire le texte final avec titre si disponible
            const finalText = this.buildTextWithTitle(text, title);
            
            // Instagram nécessite au moins 1 image ou 1 vidéo
            if (images.length === 0 && videos.length === 0) {
                throw new Error('Instagram nécessite au moins une image ou une vidéo');
            }
            
            // Stratégie fiable : images dans un post (single ou carousel), chaque vidéo dans son propre post (pas de carousel mixte)
            if (videos.length > 0 && images.length > 0) {
                console.log('Instagram: Publication séparée (1 post images + 1 post par vidéo)');
                return await this.publishImagesAndVideosSeparately(finalText, images, videos, accessToken, instagramBusinessAccountId);
            }
            
            // Plusieurs vidéos seules : un post par vidéo
            if (videos.length > 1) {
                console.log(`Instagram: Publication de ${videos.length} vidéo(s) en ${videos.length} post(s) séparé(s)`);
                return await this.publishMultipleVideos(finalText, videos, accessToken, instagramBusinessAccountId);
            }
            
            // Une vidéo seule
            if (videos.length === 1) {
                return await this.publishVideo(finalText, videos[0], accessToken, instagramBusinessAccountId);
            }
            
            // Images seules : max 3 images par post ; si plus de 3, plusieurs posts (carrousels de 3 max)
            if (images.length === 1) {
                return await this.publishSingleImage(finalText, images[0], accessToken, instagramBusinessAccountId);
            }
            if (images.length >= 2 && images.length <= 3) {
                return await this.publishCarousel(finalText, images, accessToken, instagramBusinessAccountId);
            }
            if (images.length > 3) {
                console.log(`Instagram: ${images.length} image(s) → publication en ${Math.ceil(images.length / 3)} post(s) (max 3 images par post)`);
                return await this.publishImagesInBatches(finalText, images, accessToken, instagramBusinessAccountId);
            }
            
        } catch (error) {
            console.error('Instagram publication error:', error.response?.data || error.message);
            
            // Formater l'erreur avec détection des erreurs transitoires
            const formattedError = this.formatInstagramError(error);
            
            return {
                success: false,
                error: formattedError.message || error.response?.data?.error?.message || error.message
            };
        } finally {
            this._currentApiBase = null;
        }
    }
    
    /**
     * Publie une image unique
     */
    async publishSingleImage(text, image, token, accountId) {
        try {
            // Ne jamais envoyer une URL Cloudflare/tunnel à Instagram : Meta ne peut souvent pas la récupérer → "proportions ()"
            const urlIsTunnel = image.url && String(image.url).includes('trycloudflare');
            if (urlIsTunnel && !(image.buffer && Buffer.isBuffer(image.buffer)) && !image.path) {
                throw new Error(
                    'Instagram ne peut pas récupérer les images depuis une URL de tunnel (Cloudflare). ' +
                    'Utilisez un domaine HTTPS public en production, ou republiez depuis la page Publication avec la même image.'
                );
            }
            const useUpload = (image.buffer && Buffer.isBuffer(image.buffer)) || image.path || urlIsTunnel;
            const imageUrl = useUpload
                ? await this.uploadImageToServer(image, token)
                : (image.url || await this.uploadImageToServer(image, token));
            console.log(`Instagram: Publication image - URL: ${imageUrl.substring(0, 50)}..., Account ID: ${accountId}`);
            
            // Vérifier que l'URL renvoie bien une image (évite "proportions ()" si tunnel inaccessible par Meta)
            const backendUrl = getBackendUrl().toLowerCase();
            if (backendUrl.includes('trycloudflare') && imageUrl.startsWith('http')) {
                try {
                    const check = await axios.get(imageUrl, { responseType: 'arraybuffer', timeout: 10000, maxRedirects: 2 });
                    const ct = (check.headers['content-type'] || '').toLowerCase();
                    if (check.status !== 200 || !ct.includes('image/')) {
                        throw new Error(
                            'L\'URL de l\'image n\'est pas accessible correctement (réponse ' + check.status + '). ' +
                            'Avec un tunnel Cloudflare, les serveurs Instagram ne peuvent souvent pas récupérer l\'image. ' +
                            'Utilisez un domaine HTTPS public en production.'
                        );
                    }
                } catch (checkErr) {
                    if (checkErr.message && checkErr.message.includes('L\'URL de l\'image')) throw checkErr;
                    throw new Error(
                        'Impossible de vérifier l\'URL de l\'image (tunnel peut être inaccessible par Instagram). ' +
                        'Utilisez un domaine HTTPS public en production ou republiez depuis la page Publication.'
                    );
                }
            }
            
        // Étape 1: Créer le container de média
        const containerResponse = await axios.post(
            `${(this._currentApiBase || this.apiBaseUrl)}/${accountId}/media`,
            null,
            {
                params: {
                        image_url: imageUrl,
                    caption: text || '',
                    access_token: token
                    },
                    timeout: 120000 // 2 minutes pour créer le container
            }
        );
            
            // Capturer les headers de rate limit
            this.captureRateLimitHeaders(containerResponse, this.currentUserId);
        
        const containerId = containerResponse.data.id;
            console.log(`Instagram: Container image créé (ID: ${containerId})`);
            
            // Étape 2: Attendre que le container soit prêt (6 tentatives pour limiter les 9007 "Media ID is not available")
            const isReady = await this.waitForContainerReady(containerId, token, 6);
            if (!isReady) {
                console.warn(`Instagram: Container ${containerId} pas encore prêt, tentative de publication (retry 9007 dans publishContainer si besoin)...`);
            }
            
            // Étape 3: Publier le container
        return await this.publishContainer(containerId, token, accountId);
        } catch (error) {
            // Log détaillé de l'erreur Instagram
            const errorDetails = error.response?.data || error.message;
            console.error(`Instagram: Erreur publication image:`, errorDetails);
            
            // Si c'est une erreur de waitForContainerReady, utiliser les détails de l'erreur
            if (error.instagramErrorCode || error.instagramErrorMessage) {
                const detailedError = new Error(
                    error.instagramErrorMessage || error.message || 'Erreur lors du traitement du média Instagram'
                );
                detailedError.instagramErrorCode = error.instagramErrorCode;
                detailedError.instagramErrorType = error.instagramErrorType;
                throw detailedError;
            }
            
            if (error.response?.data?.error) {
                const igError = error.response.data.error;
                console.error(`Instagram API Error: ${igError.message} (Code: ${igError.code}, Type: ${igError.type})`);
                if (igError.error_subcode) {
                    console.error(`Instagram Error Subcode: ${igError.error_subcode}`);
                }
                if (igError.error_user_title) {
                    console.error(`Instagram Error User Title: ${igError.error_user_title}`);
                }
                if (igError.error_user_msg) {
                    console.error(`Instagram Error User Message: ${igError.error_user_msg}`);
                }
                
                // Gestion spécifique de l'erreur de proportions ("proportions ()" = Instagram n'a pas pu récupérer l'image, souvent avec tunnel)
                if (igError.code === 36003 && igError.error_subcode === 2207009) {
                    const backendUrl = getBackendUrl().toLowerCase();
                    const isTunnel = backendUrl.includes('trycloudflare');
                    const aspectRatioError = new Error(
                        'Proportions d\'image non supportées par Instagram. ' +
                        'Les images doivent avoir des proportions entre 1.91:1 (paysage) et 4:5 (portrait). Ratio recommandé : 1:1 (carré). ' +
                        (isTunnel
                            ? ' Avec un tunnel Cloudflare, les serveurs Instagram ne peuvent souvent pas récupérer l\'image. Utilisez un domaine HTTPS public (production) ou republiez depuis la page Publication (première publication, pas relance).'
                            : ' Veuillez redimensionner votre image avant de la republier.')
                    );
                    aspectRatioError.name = 'InstagramAspectRatioError';
                    aspectRatioError.code = 36003;
                    throw aspectRatioError;
                }
                
                // Utiliser le message utilisateur si disponible, sinon le message technique
                const userMessage = igError.error_user_msg || igError.error_user_title || igError.message;
                if (userMessage && userMessage !== error.message) {
                    const enhancedError = new Error(userMessage);
                    enhancedError.instagramErrorCode = igError.code;
                    enhancedError.instagramErrorType = igError.type;
                    enhancedError.instagramErrorSubcode = igError.error_subcode;
                    throw enhancedError;
                }
            }
            throw error;
        }
    }
    
    /**
     * Publie un carrousel d'images
     */
    async publishCarousel(text, images, token, accountId) {
        // Instagram carousel nécessite 2-10 images
        if (images.length < 2 || images.length > 10) {
            throw new Error('Instagram carousel nécessite entre 2 et 10 images');
        }
        
        // Créer les containers pour chaque image (délai entre chaque pour éviter le rate limit Instagram)
        const children = [];
        const failedImages = [];
        for (let i = 0; i < images.length; i++) {
            if (i > 0) {
                await sleep(INSTAGRAM_CAROUSEL_ITEM_DELAY_MS);
            }
            const image = images[i];
            try {
                const urlIsExternal = image.url && String(image.url).includes('trycloudflare');
                const useUpload = (image.buffer && Buffer.isBuffer(image.buffer)) || urlIsExternal;
                const imageUrl = useUpload ? await this.uploadImageToServer(image, token) : (image.url || await this.uploadImageToServer(image, token));
            const containerResponse = await axios.post(
                `${(this._currentApiBase || this.apiBaseUrl)}/${accountId}/media`,
                null,
                {
                    params: {
                            image_url: imageUrl,
                        is_carousel_item: true,
                        access_token: token
                        },
                        timeout: 120000 // 2 minutes pour créer le container carrousel
                    }
                );
                
                // Capturer les headers de rate limit (tous les 3 appels pour éviter le spam)
                if (i % 3 === 0) {
                    this.captureRateLimitHeaders(containerResponse, this.currentUserId);
                }
                
                const containerId = containerResponse.data.id;
                // Attendre que l'image soit prête avant de l'ajouter (ne pas inclure un container IN_PROGRESS → erreur 9007 à la publication)
                const imageReady = await this.waitForContainerReady(containerId, token, 6);
                if (!imageReady) {
                    failedImages.push({
                        index: i + 1,
                        error: 'Container pas prêt à temps (Instagram en cours de traitement)'
                    });
                    console.warn(`Instagram: Image ${i + 1}/${images.length} non prête à temps, exclue du carrousel (ID: ${containerId})`);
                    continue;
                }
                children.push(containerId);
                console.log(`Instagram: Image ${i + 1}/${images.length} ajoutée au carrousel (Container ID: ${containerId})`);
            } catch (error) {
                console.error(`Instagram: Erreur lors de la création du container pour l'image ${i + 1}/${images.length}:`, error.response?.data || error.message);
                if (error.response?.data?.error) {
                    const igError = error.response.data.error;
                    // Gestion spécifique de l'erreur de proportions d'image
                    if (igError.code === 36003 && igError.error_subcode === 2207009) {
                        failedImages.push({
                            index: i + 1,
                            error: 'Proportions non supportées (doit être entre 1.91:1 et 4:5)'
                        });
                        console.error(`Instagram: Image ${i + 1} rejetée - proportions non supportées`);
                    } else {
                        failedImages.push({
                            index: i + 1,
                            error: igError.error_user_msg || igError.message
                        });
                    }
                } else {
                    failedImages.push({
                        index: i + 1,
                        error: error.message
                    });
                }
            }
        }
        
        // Si toutes les images ont échoué, lever une erreur
        if (children.length === 0) {
            throw new Error(`Toutes les images ont échoué. Erreurs: ${failedImages.map(f => `Image ${f.index}: ${f.error}`).join(', ')}`);
        }
        
        // Si certaines images ont échoué, avertir mais continuer avec les images valides
        if (failedImages.length > 0) {
            console.warn(`Instagram: ${failedImages.length} image(s) ont échoué et seront exclues du carrousel. ${children.length} image(s) valide(s) restante(s).`);
            if (children.length < 2) {
                // Si on n'a plus assez d'images pour un carrousel, publier l'image restante comme image simple
                if (children.length === 1) {
                    console.log(`Instagram: Une seule image valide restante, publication en tant qu'image simple au lieu d'un carrousel`);
                    // Récupérer l'image valide (la première qui a réussi)
                    const validImageIndex = images.findIndex((img, idx) => !failedImages.find(f => f.index === idx + 1));
                    if (validImageIndex !== -1) {
                        return await this.publishSingleImage(text, images[validImageIndex], token, accountId);
                    }
                }
                throw new Error(`Pas assez d'images valides pour créer un carrousel (minimum 2). ${failedImages.length} image(s) ont échoué.`);
            }
        }
        
        // Créer le container parent
        const parentResponse = await axios.post(
            `${(this._currentApiBase || this.apiBaseUrl)}/${accountId}/media`,
            null,
            {
                params: {
                    media_type: 'CAROUSEL',
                    children: children.join(','),
                    caption: text || '',
                    access_token: token
                }
            }
        );
        
        // Capturer les headers de rate limit
        this.captureRateLimitHeaders(parentResponse, this.currentUserId);
        
            const parentContainerId = parentResponse.data.id;
            console.log(`Instagram: Container parent CAROUSEL créé (ID: ${parentContainerId})`);
            
            // Attendre que le container parent soit prêt avant media_publish (sinon erreur 9007 "Le contenu n'est pas prêt")
            const isParentReady = await this.waitForContainerReady(parentContainerId, token, 12);
            if (!isParentReady) {
                // Dernière chance : attendre 10s puis réessayer une fois la vérification du statut
                console.warn(`Instagram: Container parent ${parentContainerId} pas encore prêt après 12 tentatives. Attente 10s puis nouvelle vérification...`);
                await sleep(10000);
                const retryReady = await this.waitForContainerReady(parentContainerId, token, 3);
                if (!retryReady) {
                    throw new Error(
                        'Le carrousel n\'était pas prêt à temps (Instagram en cours de traitement). Veuillez relancer la publication dans 1 à 2 minutes.'
                    );
                }
            }
            
            return await this.publishContainer(parentContainerId, token, accountId);
    }
    
    /**
     * Publie une vidéo
     * Essaie REELS d'abord ; si erreur "carousel item" (bug Meta connu), fallback sur VIDEO pour le fil.
     */
    async publishVideo(text, video, token, accountId) {
        try {
            // Ne jamais envoyer une URL tunnel à Instagram : Meta ne peut souvent pas la récupérer
            const urlIsTunnel = video.url && String(video.url).includes('trycloudflare');
            const backendUrl = getBackendUrl().toLowerCase();
            const isTunnelEnv = backendUrl.includes('trycloudflare');
            if (urlIsTunnel || (video.url && isTunnelEnv)) {
                if (!(video.buffer && Buffer.isBuffer(video.buffer)) && !video.path) {
                    throw new Error(
                        'Instagram ne peut pas récupérer les vidéos depuis une URL de tunnel (Cloudflare). ' +
                        'Utilisez un domaine HTTPS public en production, ou republiez depuis la page Publication avec la même vidéo.'
                    );
                }
            }
            const videoUrl = (video.buffer && Buffer.isBuffer(video.buffer)) || video.path || urlIsTunnel || isTunnelEnv
                ? await this.uploadVideoToServer(video, token)
                : (video.url || await this.uploadVideoToServer(video, token));
            console.log(`Instagram: Publication vidéo - URL: ${videoUrl.substring(0, 50)}..., Account ID: ${accountId}`);

            // Essayer REELS puis VIDEO en fallback (bug Meta : REELS parfois traité comme carousel)
            const mediaTypes = ['REELS', 'VIDEO'];
            let lastError = null;
            for (const mediaType of mediaTypes) {
                try {
                    const result = await this._publishVideoWithMediaType(text, videoUrl, mediaType, token, accountId);
                    if (result) return result;
                } catch (err) {
                    lastError = err;
                    const errMsg = String(err.response?.data?.error?.message || err.message || '').toLowerCase();
                    const isCarouselError = errMsg.includes('carousel') || errMsg.includes('carousel item');
                    const isUnsupported = errMsg.includes('unsupported') || errMsg.includes('not supported');
                    if ((isCarouselError || isUnsupported) && mediaType === 'REELS') {
                        console.warn(`Instagram: REELS rejeté (${errMsg.substring(0, 80)}...), essai avec VIDEO...`);
                        continue;
                    }
                    throw err;
                }
            }
            throw lastError || new Error('Échec publication vidéo Instagram');
        } catch (error) {
            // Log détaillé de l'erreur Instagram
            const errorDetails = error.response?.data || error.message;
            console.error(`Instagram: Erreur publication vidéo:`, errorDetails);
            if (error.response?.data?.error) {
                const igError = error.response.data.error;
                console.error(`Instagram API Error: ${igError.message} (Code: ${igError.code}, Type: ${igError.type})`);
                if (igError.error_subcode) {
                    console.error(`Instagram Error Subcode: ${igError.error_subcode}`);
                }
                if (igError.error_user_title) {
                    console.error(`Instagram Error User Title: ${igError.error_user_title}`);
                }
                if (igError.error_user_msg) {
                    console.error(`Instagram Error User Message: ${igError.error_user_msg}`);
                }
            }
            throw error;
        }
    }

    /**
     * Crée le container vidéo et publie (REELS ou VIDEO)
     * @private
     */
    async _publishVideoWithMediaType(text, videoUrl, mediaType, token, accountId) {
        const containerResponse = await axios.post(
            `${(this._currentApiBase || this.apiBaseUrl)}/${accountId}/media`,
            null,
            {
                params: {
                    media_type: mediaType,
                    video_url: videoUrl,
                    caption: text || '',
                    access_token: token
                },
                timeout: 120000
            }
        );
        this.captureRateLimitHeaders(containerResponse, this.currentUserId);
        const containerId = containerResponse.data.id;
        console.log(`Instagram: Container vidéo (${mediaType}) créé (ID: ${containerId})`);

        await this.waitForVideoProcessing(containerId, token);
        return await this.publishContainer(containerId, token, accountId);
    }
    
    /**
     * Publie les images en plusieurs posts (max 3 images par post).
     * @param {string} text - Légende
     * @param {Array} images - Liste d'images
     * @param {string} token - Access token
     * @param {string} accountId - Instagram Business Account ID
     * @returns {Promise<{ success: boolean, postId?: string, url?: string, posts?: Array, warning?: string }>}
     */
    async publishImagesInBatches(text, images, token, accountId) {
        const posts = [];
        for (let i = 0; i < images.length; i += INSTAGRAM_MAX_IMAGES_PER_POST) {
            if (posts.length > 0) await sleep(INSTAGRAM_CAROUSEL_ITEM_DELAY_MS);
            const chunk = images.slice(i, i + INSTAGRAM_MAX_IMAGES_PER_POST);
            if (chunk.length === 1) {
                const res = await this.publishSingleImage(text, chunk[0], token, accountId);
                if (res.success && res.postId) posts.push({ postId: res.postId, url: res.url });
            } else {
                const res = await this.publishCarousel(text, chunk, token, accountId);
                if (res.success && res.postId) posts.push({ postId: res.postId, url: res.url });
            }
        }
        if (posts.length === 0) return { success: false, error: 'Aucun post images publié' };
        const first = posts[0];
        return {
            success: true,
            postId: first.postId,
            url: first.url,
            posts,
            warning: posts.length > 1 ? `${posts.length} post(s) publié(s) sur Instagram (max 3 images par post).` : undefined
        };
    }

    /**
     * Publie images et vidéos en posts séparés : images par lots de 3 max par post, 1 post par vidéo.
     * Évite le carrousel mixte (instable côté API Instagram).
     */
    async publishImagesAndVideosSeparately(text, images, videos, token, accountId) {
        const posts = [];
        // 1. Posts images (max 3 images par post)
        if (images.length === 1) {
            const res = await this.publishSingleImage(text, images[0], token, accountId);
            if (res.success && res.postId) posts.push({ postId: res.postId, url: res.url });
        } else if (images.length >= 2 && images.length <= INSTAGRAM_MAX_IMAGES_PER_POST) {
            const res = await this.publishCarousel(text, images, token, accountId);
            if (res.success && res.postId) posts.push({ postId: res.postId, url: res.url });
        } else if (images.length > INSTAGRAM_MAX_IMAGES_PER_POST) {
            for (let i = 0; i < images.length; i += INSTAGRAM_MAX_IMAGES_PER_POST) {
                if (posts.length > 0) await sleep(INSTAGRAM_CAROUSEL_ITEM_DELAY_MS);
                const chunk = images.slice(i, i + INSTAGRAM_MAX_IMAGES_PER_POST);
                if (chunk.length === 1) {
                    const res = await this.publishSingleImage(text, chunk[0], token, accountId);
                    if (res.success && res.postId) posts.push({ postId: res.postId, url: res.url });
                } else {
                    const res = await this.publishCarousel(text, chunk, token, accountId);
                    if (res.success && res.postId) posts.push({ postId: res.postId, url: res.url });
                }
            }
        }
        // 2. Un post par vidéo (délai entre chaque pour limiter le rate limit)
        for (let i = 0; i < videos.length; i++) {
            if (i > 0) await sleep(INSTAGRAM_CAROUSEL_ITEM_DELAY_MS);
            const res = await this.publishVideo(text, videos[i], token, accountId);
            if (res.success && res.postId) posts.push({ postId: res.postId, url: res.url });
        }
        if (posts.length === 0) {
            return { success: false, error: 'Aucun post publié (images ou vidéos)' };
        }
        const first = posts[0];
        return {
            success: true,
            postId: first.postId,
            url: first.url,
            posts,
            warning: posts.length > 1 ? `${posts.length} post(s) publié(s) sur Instagram.` : undefined
        };
    }
    
    /**
     * Publie plusieurs vidéos : un post par vidéo.
     */
    async publishMultipleVideos(text, videos, token, accountId) {
        const posts = [];
        for (let i = 0; i < videos.length; i++) {
            if (i > 0) await sleep(INSTAGRAM_CAROUSEL_ITEM_DELAY_MS);
            const res = await this.publishVideo(text, videos[i], token, accountId);
            if (res.success && res.postId) posts.push({ postId: res.postId, url: res.url });
        }
        if (posts.length === 0) {
            return { success: false, error: 'Aucune vidéo publiée' };
        }
        const first = posts[0];
        return {
            success: true,
            postId: first.postId,
            url: first.url,
            posts,
            warning: posts.length > 1 ? `${posts.length} post(s) publié(s) sur Instagram.` : undefined
        };
    }
    
    /**
     * Publie un carrousel mixte (vidéo + images) — déprécié, conservé pour référence.
     * Remplacé par publishImagesAndVideosSeparately pour éviter les erreurs "proportions ()" et rate limit.
     */
    async publishMixedCarousel(text, video, images, token, accountId) {
        try {
            const children = [];
            
            // Ajouter la vidéo comme premier élément
            const videoUrl = video.url || await this.uploadVideoToServer(video, token);
            const videoContainerResponse = await axios.post(
                `${(this._currentApiBase || this.apiBaseUrl)}/${accountId}/media`,
                null,
                {
                    params: {
                        media_type: 'VIDEO',
                        video_url: videoUrl,
                        is_carousel_item: true,
                        access_token: token
                    },
                    timeout: 120000 // 2 minutes pour créer le container vidéo carrousel
                }
            );
            
            // Capturer les headers de rate limit
            this.captureRateLimitHeaders(videoContainerResponse, this.currentUserId);
            
            const videoContainerId = videoContainerResponse.data.id;
            // Ne pas ajouter la vidéo aux children tant qu'elle n'est pas prête (sinon erreur "proportions ()" à la création du parent)
            const isVideoReady = await this.waitForVideoProcessing(videoContainerId, token);
            if (!isVideoReady) {
                throw new Error(
                    'La vidéo n\'était pas prête à temps (Instagram ou limite de requêtes). Veuillez relancer la publication dans 1 à 2 minutes.'
                );
            }
            children.push(videoContainerId);
            console.log(`Instagram: Vidéo prête et ajoutée au carrousel (ID: ${videoContainerId})`);
            await sleep(INSTAGRAM_CAROUSEL_ITEM_DELAY_MS);
            
            // Ajouter les images (délai entre chaque pour éviter le rate limit)
            for (let idx = 0; idx < images.length; idx++) {
                if (idx > 0) await sleep(INSTAGRAM_CAROUSEL_ITEM_DELAY_MS);
                const image = images[idx];
                const urlIsExternal = image.url && String(image.url).includes('trycloudflare');
                const useUpload = (image.buffer && Buffer.isBuffer(image.buffer)) || urlIsExternal;
                const imageUrl = useUpload ? await this.uploadImageToServer(image, token) : (image.url || await this.uploadImageToServer(image, token));
                const imageContainerResponse = await axios.post(
                    `${(this._currentApiBase || this.apiBaseUrl)}/${accountId}/media`,
                    null,
                    {
                        params: {
                            image_url: imageUrl,
                            is_carousel_item: true,
                            access_token: token
                        },
                        timeout: 120000 // 2 minutes pour créer le container image carrousel
                    }
                );
                
                // Capturer les headers de rate limit (tous les 3 appels pour éviter le spam)
                if (idx % 3 === 0) {
                    this.captureRateLimitHeaders(imageContainerResponse, this.currentUserId);
                }
                
                const imageContainerId = imageContainerResponse.data.id;
                // Attendre que l'image soit prête avant de l'ajouter (plus de tentatives pour éviter d'inclure un container IN_PROGRESS → erreur "proportions ()")
                const imageReady = await this.waitForContainerReady(imageContainerId, token, 6);
                if (!imageReady) {
                    throw new Error(
                        `L'image ${idx + 1} n'était pas prête à temps (Instagram en cours de traitement). ` +
                        'Veuillez relancer la publication dans 1 minute.'
                    );
                }
                children.push(imageContainerId);
                console.log(`Instagram: Image ajoutée au carrousel (ID: ${imageContainerId})`);
            }
            
            console.log(`Instagram: ${children.length} élément(s) dans le carrousel (1 vidéo + ${images.length} image(s))`);
            
            // Créer le container parent
            const parentResponse = await axios.post(
                `${(this._currentApiBase || this.apiBaseUrl)}/${accountId}/media`,
                null,
                {
                    params: {
                        media_type: 'CAROUSEL',
                        children: children.join(','),
                        caption: text || '',
                        access_token: token
                    },
                    timeout: 120000 // 2 minutes pour créer le container parent carrousel mixte
                }
            );
            
            // Capturer les headers de rate limit
            this.captureRateLimitHeaders(parentResponse, this.currentUserId);
            
            const parentContainerId = parentResponse.data.id;
            console.log(`Instagram: Container parent CAROUSEL mixte créé (ID: ${parentContainerId})`);
            
            // Doc Meta : le container doit être FINISHED avant media_publish. Erreur 9007 = "Media ID is not available" si on publie trop tôt.
            // Le parent carrousel (vidéo + images) peut mettre 30–60 s à passer en FINISHED → attendre comme pour une vidéo (18 tentatives, 3 s).
            const isParentReady = await this.waitForContainerReady(parentContainerId, token, 18);
            if (!isParentReady) {
                console.warn(`Instagram: Container parent ${parentContainerId} pas encore prêt après 18 tentatives, tentative de publication directe...`);
            }
            
            return await this.publishContainer(parentContainerId, token, accountId);
        } catch (error) {
            // Log détaillé de l'erreur Instagram
            const errorDetails = error.response?.data || error.message;
            console.error(`Instagram: Erreur publication carrousel mixte:`, errorDetails);
            
            // Si c'est une erreur de waitForContainerReady, utiliser les détails de l'erreur
            if (error.instagramErrorCode || error.instagramErrorMessage) {
                const detailedError = new Error(
                    error.instagramErrorMessage || error.message || 'Erreur lors du traitement du média Instagram'
                );
                detailedError.instagramErrorCode = error.instagramErrorCode;
                detailedError.instagramErrorType = error.instagramErrorType;
                throw detailedError;
            }
            
            // Formater l'erreur avec détection des erreurs transitoires
            const formattedError = this.formatInstagramError(error);
            
            // Logger les détails de l'erreur
            if (error.response?.data?.error) {
                const igError = error.response.data.error;
                console.error(`Instagram API Error: ${igError.message} (Code: ${igError.code}, Type: ${igError.type})`);
                if (igError.error_subcode) {
                    console.error(`Instagram Error Subcode: ${igError.error_subcode}`);
                }
                if (igError.error_user_title) {
                    console.error(`Instagram Error User Title: ${igError.error_user_title}`);
                }
                if (igError.error_user_msg) {
                    console.error(`Instagram Error User Message: ${igError.error_user_msg}`);
                }
            }
            
            throw formattedError;
        }
    }
    
    /**
     * Publie un container Instagram
     * Version simplifiée : pas de retry automatique, les échecs seront gérés depuis l'historique
     */
    async publishContainer(containerId, token, accountId) {
        try {
        const response = await axios.post(
            `${(this._currentApiBase || this.apiBaseUrl)}/${accountId}/media_publish`,
            null,
            {
                params: {
                    creation_id: containerId,
                    access_token: token
                    },
                    timeout: 30000 // 30 secondes max pour publier
                }
            );
            
            // Capturer les headers de rate limit
            this.captureRateLimitHeaders(response, this.currentUserId);
            
            const mediaId = response.data.id;
            let postUrl = `https://www.instagram.com/p/${mediaId}/`; // URL par défaut avec ID
            
            // Essayer de récupérer le permalink rapidement (une seule tentative, pas de retry)
            try {
                await sleep(1000); // 1 seconde seulement
                
                const mediaResponse = await axios.get(
                    `${(this._currentApiBase || this.apiBaseUrl)}/${mediaId}`,
                    {
                        params: {
                            fields: 'id,permalink,timestamp',
                            access_token: token
                        },
                        timeout: 10000 // 10 secondes max
                    }
                );
                
                // Capturer les headers de rate limit
                this.captureRateLimitHeaders(mediaResponse, this.currentUserId);
                
                if (mediaResponse.data?.permalink) {
                    postUrl = mediaResponse.data.permalink;
                    console.log(`Instagram: Permalink récupéré: ${postUrl}`);
                }
            } catch (permalinkError) {
                // Si la récupération du permalink échoue, utiliser l'URL par défaut
                // La publication a réussi (mediaId existe), donc on retourne success: true
                const isRateLimit = permalinkError.response?.status === 429 || 
                                   permalinkError.response?.data?.error?.code === 4;
                
                if (isRateLimit) {
                    console.warn(`Instagram: Rate limit lors de la récupération du permalink pour ${mediaId}. La publication a réussi, utilisation de l'URL par défaut.`);
                } else {
                    console.warn(`Instagram: Impossible de récupérer le permalink pour ${mediaId}:`, permalinkError.message);
                }
                // On retourne quand même success: true car la publication a réussi
            }
        
        return {
            success: true,
                postId: mediaId,
                url: postUrl
            };
            
        } catch (error) {
            // Cas particulier : rate limit (code 4, subcode 2207051) sur media_publish alors que le container
            // était FINISHED. Instagram peut avoir publié le post tout en renvoyant cette erreur.
            const err = error.response?.data?.error || {};
            const isRateLimitOnPublish = err.code === 4 && err.error_subcode === 2207051;
            if (isRateLimitOnPublish) {
                await sleep(5000); // Délai pour laisser Instagram finaliser et éviter rate limit sur le GET
                try {
                    const checkResponse = await axios.get(
                        `${(this._currentApiBase || this.apiBaseUrl)}/${containerId}`,
                        {
                            params: {
                                fields: 'id,status_code',
                                access_token: token
                            },
                            timeout: 10000
                        }
                    );
                    const statusCode = checkResponse.data?.status_code;
                    if (statusCode === 'PUBLISHED') {
                        const publishedId = checkResponse.data?.id || containerId;
                        console.log(`Instagram: Rate limit sur media_publish mais le container ${containerId} est PUBLISHED → succès.`);
                        return {
                            success: true,
                            postId: publishedId,
                            url: `https://www.instagram.com/p/${publishedId}/`
                        };
                    }
                    if (statusCode === 'FINISHED' || statusCode === 'IN_PROGRESS') {
                        // Container prêt ou en cours : le post peut apparaître sur Instagram malgré l'erreur rate limit
                        console.log(`Instagram: Rate limit sur media_publish, container ${containerId} (${statusCode}) → succès optimiste.`);
                        return {
                            success: true,
                            postId: checkResponse.data?.id || containerId,
                            url: `https://www.instagram.com/p/${checkResponse.data?.id || containerId}/`
                        };
                    }
                    // ERROR ou EXPIRED : ne pas considérer comme succès
                    throw error;
                } catch (verifyError) {
                    // GET en rate limit ou autre erreur : on considère succès (container était FINISHED avant l'appel)
                    console.log(`Instagram: Rate limit sur media_publish, vérification impossible → succès optimiste pour ${containerId}.`);
                    return {
                        success: true,
                        postId: containerId,
                        url: `https://www.instagram.com/p/${containerId}/`
                    };
                }
            }
            // Erreur 9007 "Media ID is not available" = container pas encore FINISHED (Meta recommande d'attendre avant media_publish)
            const isMediaNotReady = err.code === 9007;
            if (isMediaNotReady) {
                const retryDelays = [30000, 45000, 60000, 75000, 90000]; // 30s, 45s, 60s, 75s, 90s (5 essais après le 1er)
                for (let attempt = 0; attempt < retryDelays.length; attempt++) {
                    console.log(`Instagram: Container ${containerId} pas encore prêt (9007). Attente ${retryDelays[attempt] / 1000}s puis essai media_publish ${attempt + 2}/${retryDelays.length + 1}...`);
                    await sleep(retryDelays[attempt]);
                    try {
                        const retryResponse = await axios.post(
                            `${(this._currentApiBase || this.apiBaseUrl)}/${accountId}/media_publish`,
                            null,
                            {
                                params: { creation_id: containerId, access_token: token },
                                timeout: 30000
                            }
                        );
                        this.captureRateLimitHeaders(retryResponse, this.currentUserId);
                        const mediaId = retryResponse.data.id;
                        console.log(`Instagram: media_publish réussi à l'essai ${attempt + 2} (ID: ${mediaId}).`);
                        return {
                            success: true,
                            postId: mediaId,
                            url: `https://www.instagram.com/p/${mediaId}/`
                        };
                    } catch (retryErr) {
                        if (retryErr.response?.data?.error?.code === 9007 && attempt < retryDelays.length - 1) {
                            continue;
                        }
                        throw retryErr.response?.data?.error?.error_user_msg
                            ? new Error(retryErr.response.data.error.error_user_msg)
                            : retryErr;
                    }
                }
            }
            throw error;
        }
    }
    
    /**
     * Attend que le container soit prêt (pour images et vidéos)
     * maxAttempts=2 pour images, 15+ pour vidéos (délai plus long entre tentatives)
     * Les échecs seront gérés depuis l'historique avec le bouton "relancer"
     */
    async waitForContainerReady(containerId, token, maxAttempts = 2) {
        const delayMs = maxAttempts > 5 ? 5000 : 1000; // Vidéos : 5 s entre tentatives pour limiter le rate limit
        for (let i = 0; i < maxAttempts; i++) {
            try {
            const statusResponse = await axios.get(
                `${(this._currentApiBase || this.apiBaseUrl)}/${containerId}`,
                {
                    params: {
                            fields: 'status_code,status',
                        access_token: token
                        },
                        timeout: 10000 // 10 secondes max par tentative (vidéos)
                    }
                );
                
                const statusCode = statusResponse.data.status_code;
                const statusDetail = statusResponse.data.status;
                
                if (statusCode === 'FINISHED' || statusCode === 'PUBLISHED') {
                    console.log(`Instagram: Container ${containerId} prêt (status: ${statusCode})`);
                return true;
                } else if (statusCode === 'EXPIRED') {
                    throw new Error('Le container a expiré (non publié dans les 24 heures)');
                } else if (statusCode === 'ERROR') {
                    // Instagram n'a pas pu traiter le média (vidéo ou image) : format, codec, durée, proportions, etc.
                    const rawDetail = statusDetail && String(statusDetail).trim() && statusDetail !== 'ERROR'
                        ? statusDetail
                        : null;
                    if (rawDetail) {
                        console.error(`Instagram: Container ${containerId} en ERROR, détail API:`, statusResponse.data);
                    }
                    const errorMessage = rawDetail
                        ? `Instagram n'a pas pu traiter le média: ${rawDetail}`
                        : 'Instagram n\'a pas pu traiter le média. Vidéo : MP4, H.264, AAC, durée max 90 s. Reels : format vertical 9:16. Fil : proportions 1.91:1 à 4:5. Utilisez un domaine HTTPS public (pas de tunnel).';
                    const detailedError = new Error(errorMessage);
                    detailedError.instagramErrorCode = 'CONTAINER_ERROR';
                    detailedError.instagramErrorMessage = errorMessage;
                    throw detailedError;
                }
                
                // Status IN_PROGRESS - attendre avant prochaine tentative
                if (i < maxAttempts - 1) {
                    console.log(`Instagram: Container ${containerId} en cours de traitement (status: ${statusCode}), tentative ${i + 1}/${maxAttempts} (attente ${delayMs / 1000}s)`);
                    await new Promise(resolve => setTimeout(resolve, delayMs));
                }
            } catch (error) {
                // Si c'est un rate limit, ne pas retry - laisser publishContainer essayer quand même
                const isRateLimit = error.response?.status === 429 || 
                                   error.response?.data?.error?.code === 4 ||
                                   error.response?.data?.error?.error_subcode === 2207051 ||
                                   error.response?.data?.error?.error_subcode === 1349210 ||
                                   error.message?.includes('rate limit') ||
                                   error.message?.includes('Application request limit');
                
                if (isRateLimit) {
                    // Attendre sans appeler l'API pour laisser le rate limit Meta se réinitialiser (souvent 1–2 min)
                    const waitAfterRateLimitMs = 90000; // 90 s
                    console.log(`Instagram: Rate limit lors de la vérification du container ${containerId}. Attente ${waitAfterRateLimitMs / 1000}s sans appel API, puis nouvelle vérification...`);
                    await new Promise(resolve => setTimeout(resolve, waitAfterRateLimitMs));
                    // Réessayer la vérification du statut (3 tentatives, 15s entre chaque pour ne pas re-trigger le rate limit)
                    for (let retry = 0; retry < 3; retry++) {
                        try {
                            const retryResponse = await axios.get(
                                `${(this._currentApiBase || this.apiBaseUrl)}/${containerId}`,
                                {
                                    params: { fields: 'status_code,status', access_token: token },
                                    timeout: 10000
                                }
                            );
                            const retryStatus = retryResponse.data?.status_code;
                            if (retryStatus === 'FINISHED' || retryStatus === 'PUBLISHED') {
                                console.log(`Instagram: Container ${containerId} prêt après attente rate limit (status: ${retryStatus}).`);
                                return true;
                            }
                            if (retryStatus === 'ERROR' || retryStatus === 'EXPIRED') break;
                            if (retry < 2) await new Promise(resolve => setTimeout(resolve, 15000));
                        } catch (retryErr) {
                            if (retry === 2) {
                                // Dernière chance : attendre 60s sans appel puis 2 vérifications espacées
                                const extraWaitMs = 60000;
                                console.log(`Instagram: Attente supplémentaire ${extraWaitMs / 1000}s avant 2 dernières vérifications pour ${containerId}...`);
                                await new Promise(resolve => setTimeout(resolve, extraWaitMs));
                                for (let last = 0; last < 2; last++) {
                                    try {
                                        const lastResponse = await axios.get(
                                            `${(this._currentApiBase || this.apiBaseUrl)}/${containerId}`,
                                            { params: { fields: 'status_code,status', access_token: token }, timeout: 10000 }
                                        );
                                        const lastStatus = lastResponse.data?.status_code;
                                        if (lastStatus === 'FINISHED' || lastStatus === 'PUBLISHED') {
                                            console.log(`Instagram: Container ${containerId} prêt après attente supplémentaire (status: ${lastStatus}).`);
                                            return true;
                                        }
                                        if (lastStatus === 'ERROR' || lastStatus === 'EXPIRED') break;
                                    } catch (_) {}
                                    if (last < 1) await new Promise(resolve => setTimeout(resolve, 15000));
                                }
                                console.warn(`Instagram: Container ${containerId} toujours inaccessible après rate limit.`);
                                return false;
                            }
                            await new Promise(resolve => setTimeout(resolve, 15000));
                        }
                    }
                    return false;
                }
                
                // Si c'est "Media ID is not available" (code 9007), c'est normal au début
                if (error.response?.data?.error?.code === 9007 && i < maxAttempts - 1) {
                    console.log(`Instagram: Container ${containerId} pas encore disponible (code 9007), tentative ${i + 1}/${maxAttempts}`);
                    await new Promise(resolve => setTimeout(resolve, delayMs));
                    continue;
                }
                
                // Pour les autres erreurs, propager immédiatement (pas de retry)
                throw error;
            }
        }
        
        // Si on arrive ici, le container n'est pas prêt après les tentatives
        // Ne pas throw - laisser publishContainer essayer quand même
        // Si ça échoue, ce sera géré depuis l'historique
        console.warn(`Instagram: Container ${containerId} toujours en traitement après ${maxAttempts} tentatives. Tentative de publication directe...`);
        return false;
    }
    
    /**
     * Attend que la vidéo soit traitée (carrousel ou post vidéo)
     * Plus de tentatives et délai plus long (3 s) : les vidéos mettent souvent 15–45 s à être prêtes
     */
    async waitForVideoProcessing(containerId, token, maxAttempts = 18) {
        return await this.waitForContainerReady(containerId, token, maxAttempts);
    }
    
    /**
     * Upload une image sur un serveur temporaire
     * Génère une URL publique accessible depuis Internet
     */
    async uploadImageToServer(image, token) {
        try {
            // Priorité au buffer (image déjà adaptée aux contraintes par le service d'adaptation)
            if (image.buffer && Buffer.isBuffer(image.buffer)) {
                const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../../uploads');
                // Extension cohérente avec le contenu (adaptation Instagram → souvent JPEG) pour que Meta reçoive image/jpeg
                const mimetype = (image.mimetype || image.mime_type || '').toLowerCase();
                const ext = mimetype.includes('png') ? '.png' : '.jpg';
                const tempFileName = `temp_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${ext}`;
                const tempPath = path.join(uploadDir, tempFileName);
                
                // Créer le dossier s'il n'existe pas
                if (!fs.existsSync(uploadDir)) {
                    fs.mkdirSync(uploadDir, { recursive: true });
                }
                
                fs.writeFileSync(tempPath, image.buffer);
                
                // Calculer le hash (même logique que la route GET /api/media/temp/:hash)
                const relativePath = tempFileName;
                const hash = crypto.createHash('md5')
                    .update(relativePath + (process.env.MEDIA_HASH_SECRET || 'default-secret'))
                    .digest('hex');
                
                const backendUrl = getBackendUrl().replace(/\/$/, '');
                const imageUrl = `${backendUrl}/api/media/temp/${hash}`;
                return imageUrl;
            }
            
            // Sinon utiliser le fichier depuis le path (fichier original)
            if (image.path) {
                const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../../uploads');
                const uploadDirResolved = path.resolve(path.normalize(uploadDir));
                const filePath = path.isAbsolute(image.path) ? image.path : path.join(uploadDirResolved, image.path);
                
                if (fs.existsSync(filePath)) {
                    const relativePath = path.relative(uploadDirResolved, filePath).replace(/\\/g, '/');
                    const hash = crypto.createHash('md5')
                        .update(relativePath + (process.env.MEDIA_HASH_SECRET || 'default-secret'))
                        .digest('hex');
                const backendUrl = getBackendUrl();
                return `${backendUrl}/api/media/temp/${hash}`;
                }
            }
            
            // Ne jamais renvoyer une URL Cloudflare à Instagram (Meta ne peut souvent pas la récupérer)
            if (image.url && String(image.url).includes('trycloudflare')) {
                throw new Error(
                    'Instagram ne peut pas utiliser une URL de tunnel (Cloudflare). ' +
                    'Utilisez un domaine HTTPS public en production, ou republiez depuis la page Publication.'
                );
            }
            throw new Error('Impossible de créer une URL publique pour l\'image. Fournissez image.path ou image.buffer (ou republiez depuis la page Publication).');
        } catch (error) {
            console.error('Erreur lors de l\'upload d\'image pour Instagram:', error);
            throw new Error(`Erreur lors de l'upload d'image: ${error.message}`);
        }
    }
    
    /**
     * Upload une vidéo sur un serveur temporaire
     * Génère une URL publique accessible depuis Internet
     */
    async uploadVideoToServer(video, token) {
        try {
            // Priorité au buffer (vidéo déjà adaptée aux contraintes par le service d'adaptation)
            if (video.buffer && Buffer.isBuffer(video.buffer)) {
                const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../../uploads');
                const tempFileName = `temp_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${path.extname(video.originalname || video.name || '.mp4')}`;
                const tempPath = path.join(uploadDir, tempFileName);
                
                // Créer le dossier s'il n'existe pas
                if (!fs.existsSync(uploadDir)) {
                    fs.mkdirSync(uploadDir, { recursive: true });
                }
                
                fs.writeFileSync(tempPath, video.buffer);
                
                // Calculer le hash
                const relativePath = tempFileName;
                const hash = crypto.createHash('md5')
                    .update(relativePath + (process.env.MEDIA_HASH_SECRET || 'default-secret'))
                    .digest('hex');
                
                const backendUrl = getBackendUrl();
                return `${backendUrl}/api/media/temp/${hash}`;
            }
            
            // Sinon utiliser le fichier depuis le path (fichier original)
            if (video.path) {
                const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../../uploads');
                const uploadDirResolved = path.resolve(path.normalize(uploadDir));
                const filePath = path.isAbsolute(video.path) ? video.path : path.join(uploadDirResolved, video.path);
                
                if (fs.existsSync(filePath)) {
                    const relativePath = path.relative(uploadDirResolved, filePath).replace(/\\/g, '/');
                    const hash = crypto.createHash('md5')
                        .update(relativePath + (process.env.MEDIA_HASH_SECRET || 'default-secret'))
                        .digest('hex');
                    const backendUrl = getBackendUrl();
                    return `${backendUrl}/api/media/temp/${hash}`;
                }
            }
            
            throw new Error('Impossible de créer une URL publique pour la vidéo. Fournissez video.url, video.path ou video.buffer.');
        } catch (error) {
            console.error('Erreur lors de l\'upload de vidéo pour Instagram:', error);
            throw new Error(`Erreur lors de l\'upload de vidéo: ${error.message}`);
        }
    }
    
    /**
     * Supprime une publication Instagram.
     * Limitation Meta : l'API Instagram avec "Instagram Login" (graph.instagram.com) ne propose pas
     * d'opération DELETE. La suppression via API n'est disponible qu'avec "Facebook Login" (graph.facebook.com).
     * Si l'API répond une erreur (does not exist, Unsupported delete request, Media Type Not Supported, etc.),
     * on retourne true pour que l'app marque le post comme supprimé en base ; l'entrée disparaît de l'historique.
     * Pour retirer le post sur Instagram, l'utilisateur doit le supprimer manuellement dans l'app Instagram.
     */
    async delete(postId, accessToken, options = {}) {
        const prevBase = this._currentApiBase;
        try {
            this._currentApiBase = this._getApiBase(options);
            const response = await axios.delete(
                `${(this._currentApiBase || this.apiBaseUrl)}/${postId}`,
                {
                    params: {
                        access_token: accessToken
                    }
                }
            );
            
            return response.data.success === true;
        } catch (error) {
            const err = error.response?.data?.error || {};
            const code = err.code;
            const subcode = err.error_subcode;
            const msg = (err.message || '').toLowerCase();
            const userMsg = (err.error_user_msg || '').toLowerCase();
            
            // Post déjà supprimé, n'existe plus, ou pas les permissions
            const alreadyGone = code === 100 && (subcode === 33 || msg.includes('does not exist') || msg.includes('cannot be loaded'));
            if (alreadyGone) {
                console.warn('Instagram: le post', postId, 'n\'existe plus ou n\'est plus accessible, marquage comme supprimé en base.');
                return true;
            }
            
            // API "Instagram Login" ne supporte pas DELETE : Unsupported delete request, Media Type Not Supported (2207073), etc.
            const deleteNotSupported = subcode === 2207073
                || msg.includes('unsupported')
                || msg.includes('not supported')
                || userMsg.includes('not supported')
                || userMsg.includes('media type is not supported');
            if (deleteNotSupported) {
                console.warn('Instagram: suppression non supportée par l\'API (Instagram Login). Le post reste sur Instagram ; marquage comme supprimé en base.');
                return true;
            }
            
            console.error('Instagram delete error:', error.response?.data || error.message);
            return false;
        } finally {
            this._currentApiBase = prevBase;
        }
    }
    
    /**
     * Récupère les métriques Instagram (limitée).
     * Certains nœuds (ex. MediaBuilder / conteneur) n'exposent pas like_count ; on tente d'abord
     * like_count+comments_count, puis en fallback comments_count seul pour éviter l'erreur 100.
     */
    async getAnalytics(postId, accessToken) {
        const baseUrl = `${(this._currentApiBase || this.apiBaseUrl)}/${postId}`;
        const defaultResult = { likes: 0, comments: 0, views: 0, shares: 0 };

        try {
            let response;
            try {
                response = await axios.get(baseUrl, {
                    params: {
                        fields: 'like_count,comments_count',
                        access_token: accessToken
                    }
                });
            } catch (firstError) {
                const errMsg = String(firstError.response?.data?.error?.message || firstError.message);
                const isMediaBuilderOrLikeCount = errMsg.includes('like_count') ||
                    errMsg.includes('MediaBuilder') ||
                    (firstError.response?.data?.error?.code === 100);
                if (isMediaBuilderOrLikeCount) {
                    response = await axios.get(baseUrl, {
                        params: {
                            fields: 'comments_count',
                            access_token: accessToken
                        }
                    });
                    if (response.data) {
            return {
                            likes: 0,
                comments: response.data.comments_count || 0,
                            views: 0,
                shares: 0
            };
                    }
                }
                throw firstError;
            }
            
            return {
                likes: response.data.like_count ?? 0,
                comments: response.data.comments_count ?? 0,
                views: 0,
                shares: 0
            };
        } catch (error) {
            console.error('Instagram analytics error:', error.response?.data || error.message);
            return defaultResult;
        }
    }
    
    /**
     * Valide le contenu selon les contraintes Instagram
     */
    validateContent(content) {
        const errors = [];
        const warnings = [];
        
        // Texte : max 2200 caractères
        if (content.text && content.text.length > 2200) {
            errors.push(`Le texte est trop long (${content.text.length} caractères). Maximum : 2200 caractères`);
        }
        
        // Images : min 1, max 10
        if (!content.images || content.images.length === 0) {
            if (!content.videos || content.videos.length === 0) {
                errors.push('Instagram nécessite au moins une image ou une vidéo');
            }
        }
        
        if (content.images && content.images.length > 10) {
            errors.push(`Trop d'images (${content.images.length}). Maximum : 10 images`);
        }
        
        // Avertissement sur les proportions d'images
        if (content.images && content.images.length > 0) {
            warnings.push(
                'Note : Les images Instagram doivent avoir des proportions entre 1.91:1 (paysage) et 4:5 (portrait). ' +
                'Ratio recommandé : 1:1 (carré). Les images avec des proportions non supportées seront rejetées.'
            );
        }
        
        // Vidéos : max 10 (1 post par vidéo)
        if (content.videos && content.videos.length > 10) {
            errors.push(`Trop de vidéos (${content.videos.length}). Maximum : 10 vidéos`);
        }
        
        return {
            valid: errors.length === 0,
            errors: errors,
            warnings: warnings
        };
    }
}

module.exports = InstagramPublicationAdapter;

