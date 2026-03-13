const Bull = require('bull');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { connect } = require('../config/redis');
// Note: publicationService n'est plus importé ici pour éviter la dépendance circulaire
// La méthode savePublication est dupliquée dans savePublicationToDatabase
const publicationAdapterFactory = require('../adapters/publication/publicationAdapterFactory');
const oauthManager = require('./oauthManager');
const { query } = require('../config/database');
const auditLogService = require('./auditLogService');
const crypto = require('crypto');

function safeRandomId() {
    return (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${crypto.randomBytes(8).toString('hex')}`);
}

const metaRateLimitService = require('./metaRateLimitService');
const whatsappWebStatusService = require('./whatsappWebStatusService');

/**
 * Détecte si une erreur indique un token expiré/invalide (nécessite refresh ou reconnexion)
 */
function isTokenError(err) {
    if (!err) return false;
    const msg = (err.message || '').toLowerCase();
    const code = err.response?.data?.error?.code;
    const apiMsg = (err.response?.data?.error?.message || '').toLowerCase();
    return (
        code === 190 || // Meta/Instagram OAuthException
        msg.includes('invalid oauth access token') ||
        msg.includes('invalid_grant') ||
        msg.includes('token expiré') ||
        msg.includes('token invalide') ||
        (msg.includes('token d\'accès') && (msg.includes('invalide') || msg.includes('expiré'))) ||
        apiMsg.includes('invalid oauth') ||
        apiMsg.includes('cannot parse access token')
    );
}

function stripBuffersForQueue(content) {
    // Bull stocke job.data dans Redis. Mettre des Buffers dedans explose la RAM/Redis pour gros volumes.
    // On préfère s'appuyer sur `path` (fichier persistant sur disque).
    const clone = { ...content };
    if (Array.isArray(clone.images)) {
        clone.images = clone.images.map(img => {
            const { buffer, ...rest } = img || {};
            return rest;
        });
    }
    if (Array.isArray(clone.videos)) {
        clone.videos = clone.videos.map(vid => {
            const { buffer, ...rest } = vid || {};
            return rest;
        });
    }
    if (Array.isArray(clone.audios)) {
        clone.audios = clone.audios.map(a => {
            const { buffer, ...rest } = a || {};
            return rest;
        });
    }
    if (Array.isArray(clone.documents)) {
        clone.documents = clone.documents.map(d => {
            const { buffer, ...rest } = d || {};
            return rest;
        });
    }
    return clone;
}

/**
 * Service de queue pour les publications asynchrones
 * Utilise Bull/Redis pour traiter les publications en arrière-plan
 * Conforme au cahier des charges Section 5.4 et Jour 13-15
 */
class PublicationQueueService {
    constructor() {
        this.queue = null;
        this.initialized = false;
        this.currentUserId = null; // Pour capturer les headers Meta dans les erreurs
        // Verrous par utilisateur pour Instagram (éviter plusieurs jobs en parallèle pour le même user)
        this.userLocks = new Map(); // userId -> { network -> lockPromise }
    }
    
    /**
     * Initialise la queue Bull
     */
    async initialize() {
        if (this.initialized) {
            return;
        }
        
        try {
            const redisClient = await connect();
            
            // Configuration optimisée pour volume élevé (milliers d'utilisateurs)
            // Concurrency élevée pour traiter plusieurs publications en parallèle
            const concurrency = parseInt(process.env.PUBLICATION_QUEUE_CONCURRENCY || '15', 10);
            
            // Rate limiters PAR RÉSEAU (pas global) pour respecter les quotas API
            // YouTube: ~6 uploads/heure (non vérifié) à 100+ (vérifié)
            // Facebook: ~600 posts/heure par page
            // Instagram: ~25 posts/heure
            // Google Business: ~60 requêtes/minute (quota par défaut), on limite à 50/minute pour sécurité
            const networkLimiters = {
                youtube: {
                    max: parseInt(process.env.YOUTUBE_RATE_LIMIT_MAX || '6', 10), // 6 par jour par défaut (basé sur quota de 10,000 unités/jour)
                    duration: parseInt(process.env.YOUTUBE_RATE_LIMIT_DURATION_MS || '86400000', 10) // 24 heures (quota YouTube se réinitialise à minuit PT)
                },
                facebook: {
                    max: parseInt(process.env.FACEBOOK_RATE_LIMIT_MAX || '100', 10), // 100 par heure
                    duration: parseInt(process.env.FACEBOOK_RATE_LIMIT_DURATION_MS || '3600000', 10)
                },
                instagram: {
                max: parseInt(process.env.INSTAGRAM_RATE_LIMIT_MAX || '200', 10), // 200 par heure par utilisateur (Meta standard)
                    duration: parseInt(process.env.INSTAGRAM_RATE_LIMIT_DURATION_MS || '3600000', 10)
                },
                google: {
                    max: parseInt(process.env.GOOGLE_RATE_LIMIT_MAX || '50', 10), // 50 par minute (sécurité)
                    duration: parseInt(process.env.GOOGLE_RATE_LIMIT_DURATION_MS || '60000', 10) // 1 minute
                },
                snapchat: {
                    max: parseInt(process.env.SNAPCHAT_RATE_LIMIT_MAX || '50', 10),
                    duration: parseInt(process.env.SNAPCHAT_RATE_LIMIT_DURATION_MS || '3600000', 10) // 1 heure
                },
                tiktok: {
                    max: parseInt(process.env.TIKTOK_RATE_LIMIT_MAX || '6', 10), // 6 init/min par user (doc TikTok)
                    duration: parseInt(process.env.TIKTOK_RATE_LIMIT_DURATION_MS || '60000', 10) // 1 minute
                },
                // Tumblr: limite observée ~4 posts / fenêtre courte (évite échec systématique à partir du 5e)
                tumblr: {
                    max: parseInt(process.env.TUMBLR_RATE_LIMIT_MAX || '4', 10),
                    duration: parseInt(process.env.TUMBLR_RATE_LIMIT_DURATION_MS || '120000', 10) // 2 minutes
                }
            };

            this.queue = new Bull('publications', {
                redis: {
                    host: process.env.REDIS_HOST || 'localhost',
                    port: parseInt(process.env.REDIS_PORT, 10) || 6379,
                    password: process.env.REDIS_PASSWORD || undefined
                },
                defaultJobOptions: {
                    attempts: 1, // 1 seule tentative - pas de retry automatique (le retry se fait via le bouton "relancer")
                    // Pas de backoff automatique - les retries sont gérés manuellement via le bouton "relancer"
                    timeout: parseInt(process.env.PUBLICATION_JOB_TIMEOUT || '600000', 10), // 10 minutes par défaut (600000 ms)
                    removeOnComplete: {
                        age: 24 * 3600, // Garder les jobs complétés pendant 24h
                        count: 5000 // Augmenté pour volume élevé
                    },
                    removeOnFail: {
                        age: 7 * 24 * 3600 // Garder les jobs échoués pendant 7 jours
                    }
                }
            });
            
            // Traitement des jobs de publication avec concurrency élevée
            this.queue.process('publish', Math.max(1, concurrency), async (job) => {
                // Le verrou et currentUserId sont gérés dans processPublication
                return await this.processPublication(job.data);
            });
            
            // Rate limiters par réseau (création de queues séparées par réseau si nécessaire)
            // Note: Bull supporte les limiters par job via job options, mais pour un contrôle fin,
            // on peut créer des queues séparées ou utiliser des groupes de jobs
            this.networkLimiters = networkLimiters;
            
            // Gestion des événements avec métriques
            let metrics = {
                completed: 0,
                failed: 0,
                byNetwork: {}
            };
            
            // Reset métriques toutes les heures (pour monitoring)
            setInterval(() => {
                console.log('[Queue Metrics]', JSON.stringify(metrics, null, 2));
                metrics = { completed: 0, failed: 0, byNetwork: {} };
            }, 3600000);
            
            this.queue.on('completed', async (job, result) => {
                // Si le résultat indique que la publication a été "skipped", ne pas compter comme "completed"
                if (result && result.skipped === true) {
                    console.log(`[${job.data.networkName}] Publication job ${job.id} skipped:`, result.message || 'Contenu invalide');
                    // Le statut "skipped" a déjà été sauvegardé dans processPublication
                    return;
                }
                
                metrics.completed++;
                const network = job.data.networkName;
                if (!metrics.byNetwork[network]) {
                    metrics.byNetwork[network] = { completed: 0, failed: 0 };
                }
                metrics.byNetwork[network].completed++;
                
                console.log(`[${network}] Publication job ${job.id} completed:`, result.postId || 'N/A');
                // Log d'audit
                await auditLogService.logAction(job.data.userId, 'publish_success', 'publication', result.publicationId, {
                    network: job.data.networkName,
                    postId: result.postId
                });
            });
            
            this.queue.on('failed', async (job, err) => {
                metrics.failed++;
                const network = job.data.networkName;
                if (!metrics.byNetwork[network]) {
                    metrics.byNetwork[network] = { completed: 0, failed: 0 };
                }
                metrics.byNetwork[network].failed++;
                
                // Détecter les erreurs de quota (ne pas retry automatiquement)
                // YouTube: quotaExceeded, dailyLimitExceeded
                // Erreurs 402 / crédits épuisés (ex. anciennes APIs payantes)
                // Autres: uploadLimitExceeded, Quota dépassé, etc.
                const isCreditsDepletedError = err.isCreditsError === true ||
                                            err.response?.status === 402 ||
                                            err.message?.includes('CreditsDepleted') ||
                                            err.message?.includes('n\'a plus de crédits');
                
                const isQuotaError = err.isQuotaError === true ||
                                   isCreditsDepletedError ||
                                   err.message?.includes('uploadLimitExceeded') ||
                                   err.message?.includes('Quota YouTube API dépassé') ||
                                   err.message?.includes('Limite quotidienne YouTube dépassée') ||
                                   err.message?.includes('quotaExceeded') ||
                                   err.message?.includes('dailyLimitExceeded') ||
                                   (err.response?.data?.error?.errors?.[0]?.reason === 'quotaExceeded') ||
                                   (err.response?.data?.error?.errors?.[0]?.reason === 'dailyLimitExceeded') ||
                                   // Ne pas inclure les rate limits dans les quota errors
                                   (err.message?.includes('Quota') && !err.message?.includes('rate limit') && !err.message?.includes('Rate limit') && !err.message?.includes('taux')) ||
                                   err.message?.includes('RESOURCE_EXHAUSTED');
                
                // Détecter si c'est un rate limit transitoire (retry possible) ou permanent (no retry)
                const isTransientRateLimit = err.message?.includes('[RATE_LIMIT]') || 
                                           err.message?.includes('Application request limit reached') ||
                                           (err.isRateLimit === true && err.isTransient !== false);
                
                // Détecter les erreurs de contenu invalide (devraient être rares maintenant avec les validations)
                const errorMessageLower = (err.message || '').toLowerCase();
                const isInvalidContentError = 
                    errorMessageLower.includes('nécessite') && errorMessageLower.includes('obligatoire') ||
                    errorMessageLower.includes('requis') && (errorMessageLower.includes('vidéo') || errorMessageLower.includes('image')) ||
                    errorMessageLower.includes('aucun contenu valide') ||
                    errorMessageLower.includes('no valid content') ||
                    errorMessageLower.includes('skipped');
                
                // Si c'est une erreur de contenu invalide, marquer comme "skipped" plutôt que "failed"
                if (isInvalidContentError) {
                    console.log(`[${network}] Publication job ${job.id} skipped (contenu invalide):`, err.message);
                    const pubId = job.data.publicationId ?? job.data.options?.existingPublicationId;
                    await this.updatePublicationStatus(pubId, job.data.networkName, 'skipped', err.message);
                    await auditLogService.logAction(job.data.userId, 'publish_skipped', 'publication', pubId, {
                        network: job.data.networkName,
                        reason: 'Contenu invalide pour ce réseau'
                    });
                    return; // Ne pas continuer avec le traitement "failed"
                }
                
                const errorMessage = (err && err.message) ? String(err.message) : (err ? String(err) : 'Erreur inconnue');
                console.error(`[${network}] Publication job ${job.id} failed${isQuotaError ? (isTransientRateLimit ? ' (RATE_LIMIT - retry avec délai)' : ' (QUOTA - no retry)') : ''}:`, errorMessage);
                
                // PAS DE RETRY AUTOMATIQUE - Les publications échouées doivent être relancées manuellement via le bouton "relancer"
                console.log(`[${network}] Publication échouée. Utilisez le bouton "relancer" dans l'historique pour réessayer.`);
                
                // Mettre à jour le statut "pending" -> "failed" (important pour les relances qui échouent)
                const pubId = job.data.publicationId ?? job.data.options?.existingPublicationId ?? job.data.existingPublicationId;
                if (!pubId) {
                    console.error(`[${network}] Publication job ${job.id} failed: publicationId manquant dans job.data, impossible de mettre à jour le statut (reste "En attente")`);
                } else {
                    await this.updatePublicationStatus(pubId, job.data.networkName, 'failed', errorMessage);
                    console.log(`[${network}] Statut publication ${pubId} (réseau ${network}) mis à jour: failed`);
                }
                await auditLogService.logAction(job.data.userId, 'publish_failed', 'publication', pubId || null, {
                    network: job.data.networkName,
                    error: errorMessage,
                    isQuotaError
                });
            });
            
            this.queue.on('stalled', (job) => {
                console.warn(`[${job.data.networkName}] Publication job ${job.id} stalled`);
            });
            
            this.initialized = true;
            console.log(`[Queue] Publication queue initialized (Redis OK, concurrency=${concurrency})`);
            
        } catch (error) {
            console.error('[Queue] Erreur initialisation (Redis ou Bull):', error.message);
            console.error('[Queue] Stack:', error.stack);
            if (error.code) console.error('[Queue] Code:', error.code);
            throw error;
        }
    }
    
    /**
     * Crée une publication "en cours" (une ligne publications + une par réseau en pending)
     * pour que le frontend puisse suivre uniquement cette publication.
     */
    async createPendingPublication(userId, content, networkNames) {
        let publicationResult;
        try {
            publicationResult = await query(
                `INSERT INTO publications (user_id, text_content, title, status, created_at, updated_at)
                 OUTPUT INSERTED.id
                 VALUES (@userId, @textContent, @title, 'pending', GETDATE(), GETDATE())`,
                {
                    userId: userId,
                    textContent: content.text || null,
                    title: content.title || null
                }
            );
        } catch (err) {
            if (err.message && err.message.includes('Invalid column name')) {
                publicationResult = await query(
                    `INSERT INTO publications (user_id, text_content, status, created_at, updated_at)
                     OUTPUT INSERTED.id
                     VALUES (@userId, @textContent, 'pending', GETDATE(), GETDATE())`,
                    { userId: userId, textContent: content.text || null }
                );
            } else {
                throw err;
            }
        }
        const publicationId = publicationResult.recordset[0].id;
        for (const networkName of networkNames) {
            const networkResult = await query(
                'SELECT id FROM social_networks WHERE name = @networkName',
                { networkName: networkName }
            );
            if (networkResult.recordset.length > 0) {
                const networkId = networkResult.recordset[0].id;
                await query(
                    `INSERT INTO publication_networks (publication_id, social_network_id, social_post_id, social_post_url, status, created_at, updated_at)
                     VALUES (@publicationId, @networkId, NULL, NULL, 'pending', GETDATE(), GETDATE())`,
                    { publicationId: publicationId, networkId: networkId }
                );
            }
        }
        if (content.images && content.images.length > 0) {
            for (let i = 0; i < content.images.length; i++) {
                const img = content.images[i];
                await query(
                    `INSERT INTO publication_media (publication_id, media_type, file_path, file_url, file_name, file_size, mime_type, display_order, created_at)
                     VALUES (@publicationId, 'image', @filePath, @fileUrl, @fileName, @fileSize, @mimeType, @displayOrder, GETDATE())`,
                    {
                        publicationId: publicationId,
                        filePath: img.path || null,
                        fileUrl: img.url || null,
                        fileName: img.originalname || img.name || null,
                        fileSize: img.size || null,
                        mimeType: img.mimetype || null,
                        displayOrder: i
                    }
                );
            }
        }
        if (content.videos && content.videos.length > 0) {
            for (let i = 0; i < content.videos.length; i++) {
                const vid = content.videos[i];
                await query(
                    `INSERT INTO publication_media (publication_id, media_type, file_path, file_url, file_name, file_size, mime_type, display_order, created_at)
                     VALUES (@publicationId, 'video', @filePath, @fileUrl, @fileName, @fileSize, @mimeType, @displayOrder, GETDATE())`,
                    {
                        publicationId: publicationId,
                        filePath: vid.path || null,
                        fileUrl: vid.url || null,
                        fileName: vid.originalname || vid.name || null,
                        fileSize: vid.size || null,
                        mimeType: vid.mimetype || null,
                        displayOrder: i
                    }
                );
            }
        }
        return publicationId;
    }

    /**
     * Ajoute une publication à la queue (ancienne méthode - pour compatibilité)
     * @param {number} userId - ID de l'utilisateur
     * @param {Object} content - Contenu à publier
     * @param {Array<string>} networkNames - Réseaux où publier
     * @param {Object} options - Options supplémentaires
     * @returns {Promise<Object>} - { jobIds, publicationId } - publicationId pour suivre cette publication uniquement
     */
    async queuePublication(userId, content, networkNames, options = {}) {
        if (!this.initialized) {
            await this.initialize();
        }
        
        const queueContent = stripBuffersForQueue(content);
        // Nouvelle publication : créer une entrée "en cours" pour que le frontend suive uniquement celle-ci
        // Relance (retry) : garder l'id existant
        const publicationId = options.existingPublicationId
            ? options.existingPublicationId
            : await this.createPendingPublication(userId, queueContent, networkNames);
        
        const jobIds = {};
        
        for (const networkName of networkNames) {
            const limiter = this.networkLimiters?.[networkName.toLowerCase()];
            // WhatsApp : priorité haute (1) pour envoi immédiat
            const isWhatsApp = networkName.toLowerCase() === 'whatsapp';
            const jobOptions = {
                jobId: `${userId}-${networkName}-${safeRandomId()}`,
                priority: isWhatsApp ? 1 : (options.priority || 0)
            };
            
            if (limiter && Number.isFinite(limiter.max) && Number.isFinite(limiter.duration)) {
                jobOptions.limiter = {
                    max: limiter.max,
                    duration: limiter.duration,
                    groupKey: `network:${networkName.toLowerCase()}`
                };
            }

            const networkTimeouts = {
                youtube: 15 * 60 * 1000,
                instagram: 10 * 60 * 1000,
                facebook: 10 * 60 * 1000,
                telegram: 10 * 60 * 1000,
                whatsapp: 15 * 60 * 1000,  // 15 min (compression vidéo 40 Mo + envoi WhatsApp Web)
                google: 5 * 60 * 1000,
                snapchat: 10 * 60 * 1000,
                tiktok: 15 * 60 * 1000,
                default: 10 * 60 * 1000
            };
            const networkTimeout = networkTimeouts[networkName.toLowerCase()] || networkTimeouts.default;
            jobOptions.timeout = networkTimeout;

            // Pas de retry automatique - toutes les publications échouées doivent être relancées manuellement

            const hasVideos = content.videos && content.videos.length > 0;
            if (hasVideos && ['youtube', 'instagram', 'facebook', 'telegram', 'tiktok', 'whatsapp'].includes(networkName.toLowerCase())) {
                if (content.videos.length > 1 || networkName.toLowerCase() === 'tiktok') {
                    jobOptions.timeout = Math.max(jobOptions.timeout, 20 * 60 * 1000);
                } else if (networkName.toLowerCase() === 'whatsapp') {
                    jobOptions.timeout = Math.max(jobOptions.timeout, 15 * 60 * 1000);
                }
            }

            const networkOptions = {
                ...(options[networkName] || {}),
                existingPublicationId: publicationId
            };
            if (networkName.toLowerCase() === 'whatsapp' && options.whatsapp) {
                networkOptions.to = options.whatsapp.to;
                networkOptions.whatsapp = options.whatsapp;
                if (options.whatsapp.phoneNumberId) networkOptions.phoneNumberId = options.whatsapp.phoneNumberId;
                if (options.whatsapp.template) networkOptions.whatsappTemplate = options.whatsapp.template;
            }
            if (networkName.toLowerCase() === 'snapchat' && options.snapchat) {
                if (options.snapchat.profileId) networkOptions.profileId = options.snapchat.profileId;
            }
            
            const job = await this.queue.add('publish', {
                userId,
                networkName,
                content: queueContent,
                options: networkOptions,
                publicationId
            }, jobOptions);
            
            jobIds[networkName] = job.id;
        }

        return { jobIds, publicationId };
    }
    
    /**
     * Ajoute une publication unique (un post) à la queue
     * Utilisé pour la nouvelle architecture multi-posts où chaque post = une publication
     * @param {number} userId - ID de l'utilisateur
     * @param {string} networkName - Réseau où publier
     * @param {Object} content - Contenu à publier (pour ce post spécifique)
     * @param {Object} options - Options supplémentaires (peut contenir postIndex pour calculer le délai)
     * @param {number} publicationId - ID de la publication déjà créée
     * @returns {Promise<string|null>} - Job ID ou null
     */
    async queueSinglePublication(userId, networkName, content, options = {}, publicationId = null) {
        if (!this.initialized) {
            await this.initialize();
        }
        
        if (!publicationId) {
            throw new Error('publicationId est requis pour queueSinglePublication');
        }
        
        const queueContent = stripBuffersForQueue(content);
        const isTumblrVideo = networkName.toLowerCase() === 'tumblr' && queueContent.videos && queueContent.videos.length > 0;
        let limiter = this.networkLimiters?.[networkName.toLowerCase()];
        
        // Délais minimum entre publications du même réseau (en millisecondes)
        // Configurables via variables d'environnement
        const networkDelays = {
            instagram: parseInt(process.env.INSTAGRAM_DELAY_MS || '18000', 10),       // 18 secondes (200/heure = 1 post/18s)
            facebook: parseInt(process.env.FACEBOOK_DELAY_MS || '6000', 10),          // 6 secondes par défaut
            telegram: parseInt(process.env.TELEGRAM_DELAY_MS || '2000', 10),          // 2 secondes par défaut
            tumblr: parseInt(process.env.TUMBLR_DELAY_MS || '30000', 10),             // 30 s (évite blocage à partir du 5e post)
            youtube: parseInt(process.env.YOUTUBE_DELAY_MS || '360000', 10),         // 6 minutes par défaut
            google: parseInt(process.env.GOOGLE_DELAY_MS || '1200', 10),              // 1.2 secondes par défaut
            whatsapp: parseInt(process.env.WHATSAPP_DELAY_MS || '1000', 10),         // 1 seconde par défaut (Web ou Facebook)
            tiktok: parseInt(process.env.TIKTOK_DELAY_MS || '120000', 10),            // 2 minutes par défaut
            snapchat: parseInt(process.env.SNAPCHAT_DELAY_MS || '5000', 10),         // 5 secondes par défaut
            default: parseInt(process.env.DEFAULT_DELAY_MS || '5000', 10)             // 5 secondes par défaut
        };
        
        // Calculer le délai basé sur l'index du post pour ce réseau
        // postIndex = 1 pour le premier post, 2 pour le deuxième, etc.
        const postIndex = options.postIndex || 1;
        let networkDelay = networkDelays[networkName.toLowerCase()] || networkDelays.default;
        if (networkName.toLowerCase() === 'tumblr') {
            if (isTumblrVideo) {
                // Doc Tumblr : 20 vidéos/jour, 60 min/jour — espacer les vidéos (2 min) pour éviter 2e refusée
                networkDelay = parseInt(process.env.TUMBLR_VIDEO_DELAY_MS || '120000', 10); // 2 min entre 2 vidéos
            }
            if (networkDelay < 30000) {
                networkDelay = parseInt(process.env.TUMBLR_DELAY_MS || '30000', 10);
            }
        }
        
        // Phase 1: Ajuster le délai selon l'utilisation réelle Meta (pour Instagram/Facebook/WhatsApp)
        if (['instagram', 'facebook', 'whatsapp'].includes(networkName.toLowerCase())) {
            const cachedUsage = metaRateLimitService.getCachedUsage(userId, networkName);
            if (cachedUsage !== null) {
                // Ajuster le délai selon l'utilisation
                networkDelay = metaRateLimitService.calculateAdjustedDelay(cachedUsage, networkDelay);
                if (cachedUsage >= 70) {
                    console.log(`[${networkName}] Délai ajusté selon utilisation Meta: ${cachedUsage}% -> ${(networkDelay / 1000).toFixed(1)}s`);
                }
            }
        }
        
        // Délai progressif : Post 1 = 0ms, Post 2 = X ms, Post 3 = 2X ms, etc.
        // Le premier post n'a pas de délai, les suivants sont espacés
        let delay = (postIndex - 1) * networkDelay;
        
        // Si c'est un retry avec délai spécifique (rate limit), utiliser ce délai à la place
        if (options.retryDelay && options.retryDelay > 0) {
            delay = options.retryDelay;
            console.log(`[${networkName}] Retry avec délai spécifique (rate limit): ${(delay / 1000 / 60).toFixed(1)} min`);
        }
        
        // WhatsApp : priorité haute (1) pour envoi immédiat, délai minimal
        const isWhatsApp = networkName.toLowerCase() === 'whatsapp';
        const jobOptions = {
            jobId: `${userId}-${networkName}-${publicationId}-${safeRandomId()}`,
            priority: isWhatsApp ? 1 : (options.priority || 0),
            delay: delay  // Délai avant traitement du job
        };
        
        // Logger le délai pour debugging
        if (delay > 0) {
            console.log(`[${networkName}] Post ${postIndex} mis en queue avec délai de ${(delay / 1000).toFixed(1)}s (${(delay / 60000).toFixed(1)} min)`);
            if (networkName.toLowerCase() === 'tumblr') {
                if (isTumblrVideo) {
                    console.log(`[tumblr] Post vidéo: délai ${networkDelay} ms (doc: 20 vidéos/jour, 60 min/jour — 1 vidéo / 2 min)`);
                } else {
                    console.log(`[tumblr] Délai entre posts: ${networkDelay} ms (max 4/2min pour éviter échec 5e post)`);
                }
            }
        }
        
        // Tumblr vidéo : 1 seule vidéo traitée par fenêtre (doc: 20 vidéos/jour, 60 min/jour — la 2e en rafale échoue souvent)
        if (isTumblrVideo) {
            const videoMax = parseInt(process.env.TUMBLR_VIDEO_RATE_LIMIT_MAX || '1', 10);
            const videoDuration = parseInt(process.env.TUMBLR_VIDEO_RATE_LIMIT_DURATION_MS || '120000', 10);
            jobOptions.limiter = {
                max: videoMax,
                duration: videoDuration,
                groupKey: 'network:tumblr:video'
            };
        } else if (limiter && Number.isFinite(limiter.max) && Number.isFinite(limiter.duration)) {
            // Phase 2: Limite par utilisateur (200/heure par utilisateur pour Instagram)
            const usePerUserLimit = networkName.toLowerCase() === 'instagram';
            jobOptions.limiter = {
                max: limiter.max,
                duration: limiter.duration,
                groupKey: usePerUserLimit 
                    ? `user:${userId}:network:${networkName.toLowerCase()}`
                    : `network:${networkName.toLowerCase()}`
            };
            if (usePerUserLimit) {
                console.log(`[${networkName}] Limite par utilisateur activée: ${limiter.max}/heure pour user ${userId}`);
            }
        }
        
        const networkTimeouts = {
            youtube: 15 * 60 * 1000,
            instagram: 10 * 60 * 1000,
            facebook: 10 * 60 * 1000,
            telegram: 10 * 60 * 1000,
            tumblr: 10 * 60 * 1000,
            whatsapp: 15 * 60 * 1000,  // 15 min (compression vidéo 40 Mo + envoi WhatsApp Web)
            google: 5 * 60 * 1000,
            default: 10 * 60 * 1000
        };
        const networkTimeout = networkTimeouts[networkName.toLowerCase()] || networkTimeouts.default;
        jobOptions.timeout = networkTimeout;
        
        // Backoff spécifique selon le réseau
        // Pas de retry automatique - toutes les publications échouées doivent être relancées manuellement
        // via le bouton "relancer" dans l'historique
        
        const hasVideos = content.videos && content.videos.length > 0;
        if (hasVideos && ['youtube', 'instagram', 'facebook', 'telegram', 'tiktok', 'whatsapp'].includes(networkName.toLowerCase())) {
            if (content.videos.length > 1 || networkName.toLowerCase() === 'tiktok') {
                jobOptions.timeout = Math.max(jobOptions.timeout, 20 * 60 * 1000);
            } else if (networkName.toLowerCase() === 'whatsapp') {
                // Compression vidéo WhatsApp (ex. 40 Mo) + envoi WhatsApp Web peut prendre 10+ min
                jobOptions.timeout = Math.max(jobOptions.timeout, 15 * 60 * 1000);
            }
        }
        
        const networkOptions = {
            ...options,
            ...(options[networkName] || {}),
            existingPublicationId: publicationId
        };
        if (networkName.toLowerCase() === 'whatsapp' && options.whatsapp) {
            networkOptions.to = options.whatsapp.to;
            networkOptions.whatsapp = options.whatsapp;
            if (options.whatsapp.phoneNumberId) networkOptions.phoneNumberId = options.whatsapp.phoneNumberId;
            if (options.whatsapp.template) networkOptions.whatsappTemplate = options.whatsapp.template;
        }
        if (networkName.toLowerCase() === 'snapchat' && options.snapchat) {
            if (options.snapchat.profileId) networkOptions.profileId = options.snapchat.profileId;
        }
        if (networkName.toLowerCase() === 'slack' && options.slack) {
            if (options.slack.channelId) networkOptions.channelId = options.slack.channelId;
        }
        if (networkName.toLowerCase() === 'pinterest' && options.pinterest) {
            if (options.pinterest.boardId) networkOptions.boardId = options.pinterest.boardId;
        }
        if (networkName.toLowerCase() === 'tumblr' && options.tumblr) {
            if (options.tumblr.tumblr_blog) networkOptions.tumblr_blog = options.tumblr.tumblr_blog;
        }
        
        let job;
        try {
            job = await this.queue.add('publish', {
                userId,
                networkName,
                content: queueContent,
                options: networkOptions,
                publicationId
            }, jobOptions);
        } catch (addErr) {
            console.error(`[Queue] Échec ajout job (${networkName}, publicationId=${publicationId}):`, addErr.message);
            if (addErr.code) console.error('[Queue] Code:', addErr.code);
            throw addErr;
        }
        
        return job.id;
    }
    
    /**
     * Traite une publication pour un réseau spécifique
     * @param {Object} params - { userId, networkName, content, options }
     * @param {number} params.options.existingPublicationId - ID de publication existante (pour relance)
     */
    async processPublication({ userId, networkName, content, options }) {
        // Stocker userId pour utilisation dans les erreurs
        this.currentUserId = userId;
        
        // Phase 2: Verrouillage par utilisateur pour Instagram (éviter plusieurs jobs en parallèle)
        // Cela garantit qu'un seul job Instagram par utilisateur tourne à la fois
        let releaseLock = null;
        if (networkName.toLowerCase() === 'instagram') {
            const lockKey = `user:${userId}:instagram`;
            const existingLock = this.userLocks.get(lockKey);
            
            if (existingLock) {
                // Attendre que le job précédent se termine
                console.log(`[Instagram] ⏸️ Attente du verrou pour user ${userId} (job précédent en cours)`);
                await existingLock;
            }
            
            // Créer un nouveau verrou pour ce job
            let lockResolve;
            const newLockPromise = new Promise((resolve) => {
                lockResolve = resolve;
            });
            this.userLocks.set(lockKey, newLockPromise);
            releaseLock = () => {
                lockResolve();
                this.userLocks.delete(lockKey);
                console.log(`[Instagram] 🔓 Verrou libéré pour user ${userId}`);
            };
        }
        
        try {
            // Récupérer le token
            const tokenData = await oauthManager.getToken(userId, networkName);
            if (!tokenData) {
                const networkLabel = { tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook', telegram: 'Telegram', snapchat: 'Snapchat', slack: 'Slack', youtube: 'YouTube', whatsapp: 'WhatsApp' }[networkName.toLowerCase()] || networkName;
                throw new Error(`${networkLabel} n'est pas connecté pour cet utilisateur. Connectez votre compte dans l'onglet « Connexions » avant de publier.`);
            }
            
            // Filtrer le contenu selon les contraintes du réseau (ignorer les médias non supportés)
            // Si adaptation médias active : ne pas filtrer les médias trop volumineux, laisser la compression les traiter
            const constraintsService = require('./constraintsService');
            const willAdaptMedia = (networkName.toLowerCase() === 'instagram') || (options.autoAdaptMedia !== false) || !!options.existingPublicationId;
            const filterResult = constraintsService.filterContentForNetwork(content, networkName, {
                skipOversizedMediaFilter: willAdaptMedia
            });
            const filteredContent = filterResult.filteredContent;
            
            // Logger les warnings si des médias ont été ignorés
            if (filterResult.warnings.length > 0) {
                console.log(`[${networkName}] Médias filtrés:`, filterResult.warnings.join(', '));
            }
            
            // Vérifier qu'il reste quelque chose à publier (WhatsApp peut être template seul ou réaction/localisation)
            const hasWhatsAppSpecial = networkName.toLowerCase() === 'whatsapp' && (
                (options.whatsappTemplate && options.whatsappTemplate.name) ||
                (filteredContent.whatsappReaction && filteredContent.whatsappReaction.message_id) ||
                (filteredContent.whatsappLocation && filteredContent.whatsappLocation.latitude != null)
            );
            const hasNormalContent = filteredContent.text || (filteredContent.images && filteredContent.images.length > 0) || (filteredContent.videos && filteredContent.videos.length > 0) ||
                (filteredContent.audios && filteredContent.audios.length > 0) || (filteredContent.documents && filteredContent.documents.length > 0);
            if (!hasNormalContent && !hasWhatsAppSpecial) {
                // Marquer comme "skipped" plutôt que "failed" - le contenu n'était pas adapté à ce réseau
                const publicationId = options.existingPublicationId;
                if (publicationId) {
                    await this.updatePublicationStatus(publicationId, networkName, 'skipped', `Aucun contenu valide pour ${networkName} après filtrage`);
                    await query(
                        `UPDATE publications 
                         SET status = 'skipped', updated_at = GETDATE()
                         WHERE id = @publicationId`,
                        { publicationId: publicationId }
                    );
                }
                // Retourner un résultat "skipped" plutôt que de lancer une erreur
                return {
                    success: false,
                    skipped: true,
                    publicationId: publicationId,
                    message: `Publication ignorée - aucun contenu valide pour ${networkName}`
                };
            }
            
            // Charger les fichiers depuis le disque si on a seulement path (pas de buffer)
            // Optimisation: on ne stocke plus les buffers dans Redis, seulement path
            const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
            const processedContent = {
                ...filteredContent,
                images: filteredContent.images ? await Promise.all(filteredContent.images.map(async (img) => {
                    // Si on a un path mais pas de buffer, charger depuis le disque
                    if (img.path && !img.buffer) {
                        const filePath = path.isAbsolute(img.path) 
                            ? img.path 
                            : path.join(uploadDir, img.path);
                        if (fs.existsSync(filePath)) {
                            img.buffer = fs.readFileSync(filePath);
                            img.path = filePath; // Garder le path absolu pour les adapters
                        } else if (img.url && (img.url.startsWith('http://') || img.url.startsWith('https://'))) {
                            // Relance : fichier manquant mais URL dispo → récupérer l'image pour adaptation (ex. Instagram)
                            try {
                                const res = await axios.get(img.url, { responseType: 'arraybuffer', timeout: 30000, maxRedirects: 3 });
                                const ct = (res.headers['content-type'] || '').toLowerCase();
                                if (!ct.includes('image/')) {
                                    throw new Error(`L'URL n'a pas renvoyé une image (Content-Type: ${ct || 'absent'}). Republiez depuis la page Publication.`);
                                }
                                img.buffer = Buffer.from(res.data);
                                const mediaAdapt = require('./mediaAdaptService');
                                if (networkName.toLowerCase() === 'instagram' && mediaAdapt.validateImageBuffer) {
                                    const valid = await mediaAdapt.validateImageBuffer(img.buffer);
                                    if (!valid) throw new Error('Image récupérée invalide.');
                                }
                            } catch (e) {
                                if (e.message && (e.message.includes('Content-Type') || e.message.includes('invalide'))) throw e;
                                throw new Error(`Fichier image non trouvé (${filePath}) et impossible de récupérer depuis l'URL. Republiez depuis la page Publication.`);
                            }
                        } else {
                            throw new Error(`Fichier image non trouvé: ${filePath}`);
                        }
                    } else if (!img.buffer && img.url && (img.url.startsWith('http://') || img.url.startsWith('https://'))) {
                        // Pas de path ni buffer (ex. relance avec seulement file_url en base) : récupérer depuis l'URL
                        try {
                            const res = await axios.get(img.url, { responseType: 'arraybuffer', timeout: 30000, maxRedirects: 3 });
                            const ct = (res.headers['content-type'] || '').toLowerCase();
                            if (!ct.includes('image/')) {
                                throw new Error(`L'URL n'a pas renvoyé une image (Content-Type: ${ct || 'absent'}). En relance avec tunnel Cloudflare, republiez depuis la page Publication.`);
                            }
                            img.buffer = Buffer.from(res.data);
                            // Vérifier que le buffer est bien une image (évite HTML / erreur → "proportions ()" sur Instagram)
                            const mediaAdaptService = require('./mediaAdaptService');
                            if (mediaAdaptService.validateImageBuffer && networkName.toLowerCase() === 'instagram') {
                                const valid = await mediaAdaptService.validateImageBuffer(img.buffer);
                                if (!valid) {
                                    throw new Error(`L'image récupérée depuis l'URL n'est pas valide (relance). Republiez depuis la page Publication.`);
                                }
                            }
                        } catch (e) {
                            if (e.message && (e.message.includes('Content-Type') || e.message.includes('n\'est pas valide'))) throw e;
                            throw new Error(`Impossible de récupérer l'image depuis l'URL pour la relance. Republiez depuis la page Publication.`);
                        }
                    } else if (img.buffer && !Buffer.isBuffer(img.buffer)) {
                        // Fallback: si buffer sérialisé (ancien format), le convertir
                        if (img.buffer.type === 'Buffer' && Array.isArray(img.buffer.data)) {
                            img.buffer = Buffer.from(img.buffer.data);
                        }
                    }
                    return img;
                })) : [],
                videos: filteredContent.videos ? await Promise.all(filteredContent.videos.map(async (vid, idx) => {
                    // Si on a un path mais pas de buffer, charger depuis le disque
                    if (vid.path && !vid.buffer) {
                        const filePath = path.isAbsolute(vid.path) 
                            ? vid.path 
                            : path.join(uploadDir, vid.path);
                        if (fs.existsSync(filePath)) {
                            vid.buffer = fs.readFileSync(filePath);
                            vid.path = filePath; // Garder le path absolu pour les adapters
                        } else if (vid.url && (vid.url.startsWith('http://') || vid.url.startsWith('https://'))) {
                            try {
                                const res = await axios.get(vid.url, { responseType: 'arraybuffer', timeout: 60000, maxRedirects: 3 });
                                vid.buffer = Buffer.from(res.data);
                            } catch (e) {
                                throw new Error(`Fichier vidéo non trouvé (${filePath}) et impossible de récupérer depuis l'URL. Republiez depuis la page Publication.`);
                            }
                        } else {
                            throw new Error(`Fichier vidéo non trouvé: ${filePath}`);
                        }
                    } else if (!vid.buffer && vid.url && (vid.url.startsWith('http://') || vid.url.startsWith('https://'))) {
                        // Relance avec seulement file_url en base : récupérer depuis l'URL
                        try {
                            const res = await axios.get(vid.url, { responseType: 'arraybuffer', timeout: 60000, maxRedirects: 3 });
                            vid.buffer = Buffer.from(res.data);
                        } catch (e) {
                            throw new Error(`Impossible de récupérer la vidéo depuis l'URL pour la relance. Republiez depuis la page Publication.`);
                        }
                    } else if (vid.buffer && !Buffer.isBuffer(vid.buffer)) {
                        // Fallback: si buffer sérialisé (ancien format), le convertir
                        if (vid.buffer.type === 'Buffer' && Array.isArray(vid.buffer.data)) {
                            vid.buffer = Buffer.from(vid.buffer.data);
                        }
                    }
                    // Pour l'adaptation vidéo (compression WhatsApp, etc.), ffmpeg nécessite un fichier sur disque.
                    // Si on a un buffer mais pas de path valide, écrire le buffer dans un fichier temporaire.
                    if (Buffer.isBuffer(vid.buffer)) {
                        const absPath = vid.path && path.isAbsolute(vid.path) ? vid.path : (vid.path ? path.join(uploadDir, vid.path) : null);
                        if (!absPath || !fs.existsSync(absPath)) {
                            const ext = (vid.mimetype && vid.mimetype.includes('webm')) ? '.webm' : '.mp4';
                            const tempPath = path.join(uploadDir, `video_temp_${Date.now()}_${idx}${ext}`);
                            fs.writeFileSync(tempPath, vid.buffer);
                            vid.path = tempPath;
                            vid.size = vid.buffer.length;
                        }
                    }
                    return vid;
                })) : [],
                audios: filteredContent.audios ? await Promise.all((filteredContent.audios || []).map(async (a) => {
                    if (a.path && !a.buffer) {
                        const filePath = path.isAbsolute(a.path) ? a.path : path.join(uploadDir, a.path);
                        if (fs.existsSync(filePath)) {
                            a.buffer = fs.readFileSync(filePath);
                            a.path = filePath;
                        } else {
                            throw new Error(`Fichier audio non trouvé: ${filePath}`);
                        }
                    }
                    return a;
                })) : [],
                documents: filteredContent.documents ? await Promise.all((filteredContent.documents || []).map(async (d) => {
                    if (d.path && !d.buffer) {
                        const filePath = path.isAbsolute(d.path) ? d.path : path.join(uploadDir, d.path);
                        if (fs.existsSync(filePath)) {
                            d.buffer = fs.readFileSync(filePath);
                            d.path = filePath;
                        } else {
                            throw new Error(`Fichier document non trouvé: ${filePath}`);
                        }
                    }
                    return d;
                })) : [],
                whatsappTemplate: filteredContent.whatsappTemplate,
                whatsappInteractive: filteredContent.whatsappInteractive,
                whatsappReaction: filteredContent.whatsappReaction,
                whatsappLocation: filteredContent.whatsappLocation
            };
            
            // Adapter automatiquement les images/vidéos aux contraintes du réseau (redimensionnement, proportions, durée)
            // Toujours appliquer en relance (bouton "Relancer") pour corriger les médias qui avaient échoué
            // Pour Instagram : toujours adapter les images (proportions 1.91:1 à 4:5) pour ne pas bloquer la publication
            const mediaAdaptService = require('./mediaAdaptService');
            // Instagram : si vidéos seules (sans images), extraire une frame via ffmpeg pour satisfaire l'API et éviter les rejets
            if (networkName.toLowerCase() === 'instagram' && processedContent.videos && processedContent.videos.length > 0
                && (!processedContent.images || processedContent.images.length === 0) && mediaAdaptService.extractFrameFromVideo) {
                const firstVideo = processedContent.videos[0];
                const videoInput = firstVideo.path || (firstVideo.buffer && Buffer.isBuffer(firstVideo.buffer) ? firstVideo.buffer : null);
                if (videoInput) {
                    const frame = await mediaAdaptService.extractFrameFromVideo(videoInput, 0);
                    if (frame) {
                        if (!processedContent.images) processedContent.images = [];
                        processedContent.images.unshift({ path: frame.path, buffer: frame.buffer, mimetype: frame.mimetype });
                        console.log(`[Instagram] Image extraite depuis la vidéo (ffmpeg) pour publication vidéo sans image`);
                    }
                }
            }
            const isRetry = !!options.existingPublicationId;
            const forceAdaptForNetwork = ['instagram', 'whatsapp'].includes(networkName.toLowerCase());
            const shouldAdaptMedia = forceAdaptForNetwork || options.autoAdaptMedia !== false || isRetry;
            if (isRetry && shouldAdaptMedia) {
                console.log(`[${networkName}] Relance: application des adaptations médias (images/vidéos) comme en publication initiale`);
            }
            if (mediaAdaptService.canAdaptImages()) {
                await mediaAdaptService.adaptContentImagesForNetwork(processedContent, networkName, shouldAdaptMedia);
            }
            // Pour Instagram et WhatsApp : forcer l'utilisation du buffer adapté
            // en retirant image.url pour que l'adaptateur uploade le buffer au lieu de l'URL d'origine
            if (['instagram', 'whatsapp'].includes(networkName.toLowerCase()) && processedContent.images && processedContent.images.length > 0) {
                for (const img of processedContent.images) delete img.url;
            }
            if (processedContent.videos && processedContent.videos.length > 0 && shouldAdaptMedia) {
                await mediaAdaptService.adaptContentVideosForNetwork(processedContent, networkName, null, true);
            }
            if (processedContent.audios && processedContent.audios.length > 0 && shouldAdaptMedia) {
                await mediaAdaptService.adaptContentAudiosForNetwork(processedContent, networkName, true);
            }
            if (processedContent.documents && processedContent.documents.length > 0 && shouldAdaptMedia) {
                await mediaAdaptService.adaptContentDocumentsForNetwork(processedContent, networkName, true);
            }
            
            // WhatsApp : choisir l'adapter selon login_provider (facebook vs whatsapp_web)
            const isWhatsAppWeb = networkName.toLowerCase() === 'whatsapp' && tokenData.login_provider === 'whatsapp_web';
            const effectiveNetworkForAdapter = isWhatsAppWeb ? 'whatsapp_web' : networkName;
            const adapter = publicationAdapterFactory.getAdapter(effectiveNetworkForAdapter);
            
            // Pour Instagram avec la nouvelle API (Instagram Login), on utilise directement le token Instagram
            // Plus besoin de Page Access Token - le token Instagram fonctionne directement
            let accessTokenToUse = tokenData.access_token;
            if (networkName.toLowerCase() === 'instagram') {
                // Avec la nouvelle API, on utilise directement le token Instagram
                // IMPORTANT: refresh_token n'est PAS un access token - c'est un token pour obtenir un nouveau access token
                // On utilise toujours access_token pour publier
                // Si le token est expiré, le service de rafraîchissement le rafraîchira automatiquement
                console.log(`Instagram: Utilisation du token pour la publication (token présent: ${!!accessTokenToUse})`);
                if (!accessTokenToUse) {
                    throw new Error('Token d\'accès Instagram manquant. Veuillez reconnecter votre compte Instagram.');
                }
                // Log du début du token pour debug (sans exposer le token complet)
                if (accessTokenToUse && typeof accessTokenToUse === 'string') {
                    console.log(`Instagram: Token length: ${accessTokenToUse.length}, starts with: ${accessTokenToUse.substring(0, 20)}...`);
                    const isPageToken = tokenData.login_provider === 'facebook' && !String(accessTokenToUse).trim().startsWith('IGAA');
                    // graph.instagram.com/me ne fonctionne qu'avec un token Instagram (IGAA). Pour Facebook Login (Page token), valider via graph.facebook.com
                    const validateToken = async (token) => {
                        if (isPageToken && tokenData.social_user_id) {
                            const res = await axios.get(`https://graph.facebook.com/v18.0/${tokenData.social_user_id}`, {
                                params: { access_token: token, fields: 'id,username' },
                                timeout: 30000
                            });
                            return res;
                        }
                        const igApiVersion = process.env.INSTAGRAM_API_VERSION || 'v18.0';
                        return axios.get(`https://graph.instagram.com/${igApiVersion}/me`, {
                            params: { access_token: token, fields: 'id,username' },
                            timeout: 30000
                        });
                    };
                    try {
                        const testResponse = await validateToken(accessTokenToUse);
                        console.log(`Instagram: Token validé - Compte: ${testResponse.data?.username || testResponse.data?.id || 'OK'}`);
                    } catch (tokenError) {
                        if (tokenError.response?.data?.error?.code === 190) {
                            // Token expiré/invalide : tenter un refresh avant d'échouer (sauf Page token : pas de refresh simple)
                            if (isPageToken) {
                                throw new Error('Token d\'accès Instagram (Page) invalide ou expiré. Veuillez reconnecter votre compte Instagram via Facebook.');
                            }
                            console.log(`[DEBUG] Instagram: Erreur 190 détectée, tentative de refresh du token (userId=${userId})...`);
                            try {
                                await oauthManager.refreshToken(userId, networkName);
                                const newTokenData = await oauthManager.getToken(userId, networkName);
                                if (newTokenData?.access_token) {
                                    accessTokenToUse = newTokenData.access_token;
                                    Object.assign(tokenData, newTokenData); // Mettre à jour pour publicationOptions
                                    const retryTest = await validateToken(accessTokenToUse);
                                    console.log(`Instagram: Token rafraîchi avec succès - Compte: ${retryTest.data?.username || retryTest.data?.id}`);
                                } else {
                                    throw new Error('Token d\'accès Instagram invalide ou expiré. Veuillez reconnecter votre compte Instagram.');
                                }
                            } catch (refreshErr) {
                                console.error(`Instagram: Échec du refresh:`, refreshErr.message);
                                // Propager le message du refresh s'il indique une reconnexion (ex: Page token)
                                const msg = refreshErr.message && String(refreshErr.message).includes('reconnecter')
                                    ? refreshErr.message
                                    : 'Token d\'accès Instagram invalide ou expiré. Veuillez reconnecter votre compte Instagram.';
                                throw new Error(msg);
                            }
                        } else {
                            throw tokenError;
                        }
                    }
                } else {
                    console.error(`Instagram: Token invalide - type: ${typeof accessTokenToUse}, value: ${accessTokenToUse}`);
                    throw new Error('Token d\'accès Instagram invalide. Veuillez reconnecter votre compte Instagram.');
                }
            }
            
            // Préparer le contenu avec le token
            const publicationContent = {
                ...processedContent,
                accessToken: accessTokenToUse
            };
            
            // Pour Instagram, ajouter l'Instagram Business Account ID dans les options
            // Pour WhatsApp, extraire et ajouter le Phone Number ID
            // userId passé pour tous les réseaux (ex: Instagram, Telegram, etc.)
            const publicationOptions = { ...options, userId: userId };
            if (networkName.toLowerCase() === 'instagram') {
                if (!tokenData.social_user_id) {
                    throw new Error('Instagram Business Account ID requis. Veuillez reconnecter votre compte Instagram. Assurez-vous que votre compte Instagram est un compte Business ou Creator.');
                }
                publicationOptions.instagramBusinessAccountId = tokenData.social_user_id;
                publicationOptions.userId = userId; // Passer userId pour capturer les headers Meta
                // Token IGAA... = Instagram Login (graph.instagram.com). Sinon Facebook Login = graph.facebook.com
                const isInstagramToken = tokenData.access_token && String(tokenData.access_token).trim().startsWith('IGAA');
                if (tokenData.login_provider === 'facebook' && !isInstagramToken) {
                    publicationOptions.use_facebook_api = true;
                    publicationOptions.instagram_login_provider = 'facebook';
                }
                console.log(`Instagram: Utilisation de l'Instagram Business Account ID: ${tokenData.social_user_id}${(tokenData.login_provider === 'facebook' && !isInstagramToken) ? ' (Facebook Login)' : ' (Instagram Login)'}`);
            }
            
            // Pour WhatsApp (Facebook/OAuth) : extraire le Phone Number ID et récupérer le numéro destinataire
            if (networkName.toLowerCase() === 'whatsapp' && tokenData.login_provider !== 'whatsapp_web') {
                console.log(`WhatsApp: Options reçues dans processPublication:`, JSON.stringify(options, null, 2));
                console.log(`WhatsApp: social_user_id depuis tokenData: ${tokenData.social_user_id}`);
                console.log(`WhatsApp: phone_number_id depuis tokenData: ${tokenData.phone_number_id}`);
                
                // Priorité 0: Utiliser le Phone Number ID saisi manuellement dans les options de publication
                if (options.phoneNumberId && String(options.phoneNumberId).trim()) {
                    publicationOptions.phoneNumberId = String(options.phoneNumberId).trim();
                    console.log(`WhatsApp: Phone Number ID fourni par l'utilisateur: ${publicationOptions.phoneNumberId}`);
                }
                // Priorité 1: Utiliser phone_number_id stocké directement dans tokenData
                else if (tokenData.phone_number_id) {
                    publicationOptions.phoneNumberId = tokenData.phone_number_id;
                    console.log(`WhatsApp: Phone Number ID trouvé dans tokenData.phone_number_id: ${tokenData.phone_number_id}`);
                }
                // Priorité 2: Extraire depuis social_user_id (format: "user_id|phone_number_id", tolère userId|phoneId|... si dupliqué)
                else if (tokenData.social_user_id) {
                    const parts = tokenData.social_user_id.split('|');
                    if (parts.length >= 2) {
                        publicationOptions.phoneNumberId = parts[1];
                        console.log(`WhatsApp: Phone Number ID extrait depuis social_user_id: ${parts[1]}`);
                        if (parts.length > 2) {
                            const normalized = `${parts[0]}|${parts[1]}`;
                            oauthManager.updateConnectionSocialUserId(userId, 'whatsapp', normalized).catch(() => {});
                        }
                    } else {
                        console.warn(`WhatsApp: Format social_user_id incorrect (attendu: "user_id|phone_number_id", reçu: "${tokenData.social_user_id}")`);
                    }
                }
                
                // Si pas de Phone Number ID, le récupérer via l'API officielle : businesses → owned_whatsapp_business_accounts → phone_numbers
                if (!publicationOptions.phoneNumberId) {
                    console.log('WhatsApp: Récupération automatique du Phone Number ID via API...');
                    try {
                        const apiBase = 'https://graph.facebook.com/v18.0';
                        const accessToken = tokenData.access_token;
                        const businessResponse = await axios.get(`${apiBase}/me/businesses`, {
                            params: { access_token: accessToken }
                        });
                        
                        if (businessResponse.data.data && businessResponse.data.data.length > 0) {
                            for (const business of businessResponse.data.data) {
                                try {
                                    const wabaResponse = await axios.get(`${apiBase}/${business.id}/owned_whatsapp_business_accounts`, {
                                        params: { access_token: accessToken }
                                    });
                                    if (!wabaResponse.data.data || wabaResponse.data.data.length === 0) continue;
                                    
                                    for (const waba of wabaResponse.data.data) {
                                        try {
                                            const phoneResponse = await axios.get(`${apiBase}/${waba.id}/phone_numbers`, {
                                                params: { access_token: accessToken }
                                            });
                                            if (phoneResponse.data.data && phoneResponse.data.data.length > 0) {
                                                publicationOptions.phoneNumberId = phoneResponse.data.data[0].id;
                                                console.log(`WhatsApp: Phone Number ID récupéré automatiquement: ${publicationOptions.phoneNumberId}`);
                                                // Sauvegarder pour les prochaines publications (plus besoin de ressaisir)
                                                const userIdPart = (tokenData.social_user_id || '').split('|')[0] || tokenData.social_user_id || '';
                                                const newSocialUserId = userIdPart ? `${userIdPart}|${publicationOptions.phoneNumberId}` : String(publicationOptions.phoneNumberId);
                                                await oauthManager.updateConnectionSocialUserId(userId, 'whatsapp', newSocialUserId).catch(() => {});
                                                break;
                                            }
                                        } catch (e) { /* next waba */ }
                                    }
                                    if (publicationOptions.phoneNumberId) break;
                                } catch (e) { /* next business */ }
                            }
                        }
                        if (!publicationOptions.phoneNumberId) {
                            console.warn('WhatsApp: Aucun Phone Number ID trouvé via API (businesses → WABA → phone_numbers)');
                        }
                    } catch (apiError) {
                        const err = apiError.response?.data?.error;
                        console.warn('WhatsApp: Erreur API récupération Phone Number ID:', err?.message || apiError.message);
                        if (err?.code === 100) {
                            console.error('WhatsApp: Reconnectez le compte avec les permissions: whatsapp_business_management, whatsapp_business_messaging, business_management');
                        }
                    }
                }
                
                // Récupérer le numéro de téléphone destinataire depuis les options
                if (options.whatsappTemplate) {
                    publicationOptions.whatsappTemplate = options.whatsappTemplate;
                }
                const toNumber = options.to || (options.whatsapp && options.whatsapp.to);
                if (toNumber) {
                    publicationOptions.to = toNumber;
                    console.log(`WhatsApp: Numéro destinataire récupéré depuis options: ${toNumber}`);
                } else {
                    throw new Error('Numéro de téléphone destinataire requis pour WhatsApp. Veuillez spécifier le numéro dans les options de publication.');
                }
                
                // Vérifier que le Phone Number ID est présent
                if (!publicationOptions.phoneNumberId) {
                    throw new Error('Configuration WhatsApp incomplète. Veuillez reconnecter votre compte WhatsApp Business.');
                }
            }

            // Configuration spécifique pour WhatsApp Web (login_provider=whatsapp_web, whatsapp-web.js)
            if (networkName.toLowerCase() === 'whatsapp' && tokenData.login_provider === 'whatsapp_web') {
                publicationOptions.userId = userId;
                const toRaw = options.to || (options.whatsapp && options.whatsapp.to);
                if (toRaw) {
                    const toArr = Array.isArray(toRaw) ? toRaw : [toRaw];
                    const toNumbers = toArr.map(t => (typeof t === 'string' ? t.trim() : String(t || '').trim())).filter(Boolean);
                    if (toNumbers.length === 0) {
                        throw new Error('Au moins un numéro de téléphone destinataire requis pour WhatsApp.');
                    }
                    publicationOptions.to = toNumbers;
                } else {
                    throw new Error('Numéro de téléphone destinataire requis pour WhatsApp.');
                }
            }
            
            // Configuration spécifique pour Snapchat (Public Profile ID requis pour publier des Stories)
            if (networkName.toLowerCase() === 'snapchat') {
                publicationOptions.profileId = options.profileId || options.snapchat?.profileId || tokenData.social_user_id;
                if (!publicationOptions.profileId) {
                    throw new Error('Snapchat: Public Profile ID requis. Indiquez-le dans les options de publication (champ "Public Profile ID") ou reconnectez le compte Snapchat.');
                }
                console.log(`Snapchat: Utilisation du Public Profile ID: ${publicationOptions.profileId}`);
            }

            // Configuration spécifique pour Slack (canal requis)
            if (networkName.toLowerCase() === 'slack') {
                if (options.channelId) {
                    publicationOptions.channelId = options.channelId;
                    console.log(`Slack: channel_id fourni: ${options.channelId}`);
                } else {
                    throw new Error('Slack nécessite un canal. Sélectionnez un canal dans les options de publication.');
                }
            }

            // Configuration spécifique pour Telegram (canal requis)
            if (networkName.toLowerCase() === 'telegram') {
                if (options.channelId) {
                    publicationOptions.channelId = options.channelId;
                    console.log(`Telegram: channel_id fourni: ${options.channelId}`);
                } else {
                    throw new Error('Telegram nécessite un canal. Ajoutez le bot à vos canaux en tant qu\'admin, puis sélectionnez un canal.');
                }
            }

            // Configuration spécifique pour Pinterest (board requis)
            if (networkName.toLowerCase() === 'pinterest') {
                if (options.boardId) {
                    publicationOptions.boardId = options.boardId;
                    console.log(`Pinterest: board_id fourni: ${options.boardId}`);
                } else {
                    throw new Error('Pinterest nécessite un board. Sélectionnez un board dans les options de publication.');
                }
            }

            // Bluesky: did (repo) et handle pour l'URL du post
            if (networkName.toLowerCase() === 'bluesky') {
                publicationOptions.did = tokenData.social_user_id;
                publicationOptions.handle = tokenData.social_username || tokenData.social_user_id;
                publicationOptions.dpop_key_pair = tokenData.dpop_key_pair;
            }

            // Configuration spécifique pour Tumblr (blog choisi à la publication ou en relance depuis le token)
            if (networkName.toLowerCase() === 'tumblr') {
                if (options.tumblr_blog) publicationOptions.tumblr_blog = options.tumblr_blog;
                else if (options.tumblr && options.tumblr.tumblr_blog) publicationOptions.tumblr_blog = options.tumblr.tumblr_blog;
                else {
                    // Relance depuis l'historique : pas de blog dans les options → récupérer le blog principal via l'API Tumblr
                    try {
                        const tumblrUserRes = await axios.get('https://api.tumblr.com/v2/user/info', {
                            headers: {
                                'Authorization': `Bearer ${tokenData.access_token}`,
                                'User-Agent': 'WaaW-Interface/1.0 (https://waaw.cloud)'
                            },
                            timeout: 10000
                        });
                        const blogs = tumblrUserRes.data?.response?.user?.blogs || [];
                        const primary = blogs.find(b => b.primary) || blogs[0];
                        if (primary) {
                            const url = (primary.url || '').replace(/^https?:\/\//, '').replace(/\/$/, '').trim();
                            const blogViewMatch = url.match(/^(?:www\.)?tumblr\.com\/blog\/view\/([^/?#]+)/i);
                            const hostname = blogViewMatch ? `${blogViewMatch[1]}.tumblr.com` : (url && url.includes('.tumblr.com') && !url.startsWith('www.tumblr.com/') ? url : `${(primary.name || '').replace(/\.tumblr\.com$/i, '')}.tumblr.com`);
                            if (hostname) publicationOptions.tumblr_blog = hostname;
                        }
                    } catch (tumblrBlogErr) {
                        console.warn('[tumblr] Impossible de récupérer le blog pour la relance:', tumblrBlogErr.message);
                    }
                }
            }
            
            // Publier (avec retry si erreur token expiré - pour tous les réseaux)
            let result;
            for (let publishAttempt = 1; publishAttempt <= 2; publishAttempt++) {
                try {
                    result = await adapter.publish(publicationContent, publicationOptions);
                    break;
                } catch (publishErr) {
                    if (publishAttempt === 1 && isTokenError(publishErr)) {
                        // Instagram (Facebook Login) : le refresh ne fonctionne pas pour les Page tokens
                        const isInstagramPageToken = networkName.toLowerCase() === 'instagram' &&
                            tokenData.login_provider === 'facebook' &&
                            tokenData.access_token && String(tokenData.access_token).trim().startsWith('EAA');
                        if (isInstagramPageToken) {
                            throw new Error(
                                'Le token Instagram (connexion via Facebook) a expiré ou a été révoqué. ' +
                                'Déconnectez-vous puis reconnectez votre compte Instagram dans l\'onglet « Connexions ». ' +
                                'Astuce : la connexion directe via Instagram permet un rafraîchissement automatique du token.'
                            );
                        }
                        console.log(`[${networkName}] Erreur token détectée lors de la publication, tentative de refresh...`);
                        try {
                            await oauthManager.refreshToken(userId, networkName);
                            const newTokenData = await oauthManager.getToken(userId, networkName);
                            if (newTokenData?.access_token) {
                                publicationContent.accessToken = newTokenData.access_token;
                                Object.assign(tokenData, newTokenData);
                                if (networkName.toLowerCase() === 'instagram') {
                                    publicationOptions.instagramBusinessAccountId = newTokenData.social_user_id;
                                }
                                if (networkName.toLowerCase() === 'whatsapp' && newTokenData.social_user_id) {
                                    const parts = String(newTokenData.social_user_id).split('|');
                                    if (parts.length >= 2) publicationOptions.phoneNumberId = parts[1];
                                }
                                if (networkName.toLowerCase() === 'bluesky') {
                                    publicationOptions.dpop_key_pair = newTokenData.dpop_key_pair;
                                }
                                continue; // retry
                            }
                        } catch (refreshErr) {
                            console.error(`[${networkName}] Échec du refresh avant retry:`, refreshErr.message);
                            // Si le message indique une reconnexion manuelle, le propager à l'utilisateur
                            if (refreshErr.message && String(refreshErr.message).includes('reconnecter')) {
                                throw refreshErr;
                            }
                        }
                    }
                    throw publishErr;
                }
            }
            
            if (result.success) {
                // Statuts WhatsApp : même session que les messages (whatsapp-web.js 1.34+)
                if (isWhatsAppWeb && (options.whatsapp?.alsoPublishToStatus || options.alsoPublishToStatus)) {
                    try {
                        const hasSession = whatsappWebStatusService.hasSessionForUser(userId);
                        if (hasSession) {
                            const statusRes = await whatsappWebStatusService.publishStatusFromContent(userId, processedContent, uploadDir);
                            if (!statusRes.success && statusRes.error) {
                                console.warn('[WhatsApp Web] Publication statut échouée:', statusRes.error);
                                result.warning = (result.warning ? result.warning + ' | ' : '') + 'Statut: ' + statusRes.error;
                            }
                        }
                    } catch (statusErr) {
                        console.warn('[WhatsApp Web] Erreur publication statut:', statusErr.message);
                        result.warning = (result.warning ? result.warning + ' | ' : '') + 'Statut: ' + statusErr.message;
                    }
                }

                // Dans la nouvelle architecture, publicationId est toujours fourni (publication déjà créée)
                const publicationId = options.existingPublicationId;
                if (!publicationId) {
                    throw new Error('publicationId manquant - la publication doit être créée avant la mise en queue');
                }
                
                // IMPORTANT: Sauvegarder le post_id IMMÉDIATEMENT après le succès de la publication
                // Cela évite que les erreurs ultérieures (rate limit lors de la récupération du permalink, etc.)
                // ne marquent la publication comme "failed" alors qu'elle a réussi
                try {
                    // Mettre à jour l'entrée publication_networks existante
                    // Dans la nouvelle architecture : 1 publication = 1 post = 1 réseau
                    await this.updateExistingPublicationNetwork(
                        publicationId,
                        networkName,
                        result
                    );
                    
                    // Mettre à jour le statut de la publication
                await query(
                    `UPDATE publications 
                     SET status = 'published', published_at = GETDATE(), updated_at = GETDATE()
                     WHERE id = @publicationId`,
                    { publicationId: publicationId }
                );
                } catch (saveError) {
                    // Si la sauvegarde échoue mais que la publication a réussi (result.success = true),
                    // ne pas afficher une "erreur" alarmante : la publication est bien partie (ex. sur Instagram)
                    console.warn(
                        `[${networkName}] La publication a bien été envoyée sur ${networkName}, mais l'enregistrement en base a échoué (postId/statut non sauvegardés). Vous pouvez ignorer ce message. Détail:`,
                        saveError?.message || saveError
                    );
                    // La publication a réussi sur le réseau social, même si la sauvegarde DB a échoué
                    // On continue pour retourner le résultat
                }
                
                const response = {
                    success: true,
                    publicationId,
                    postId: result.postId || (result.posts && result.posts.length > 0 ? result.posts[0].postId : null),
                    url: result.url || (result.posts && result.posts.length > 0 ? result.posts[0].url : null)
                };
                
                // Ajouter le warning si présent (ex: miniature YouTube non uploadée)
                if (result.warning) {
                    response.warning = result.warning;
                }
                
                // Ajouter les posts multiples si présents
                if (result.posts && Array.isArray(result.posts)) {
                    response.posts = result.posts;
                }
                
                return response;
            } else {
                // Même en cas d'échec, sauvegarder la publication pour l'historique
                // Récupérer le message d'erreur détaillé
                const errorMessage = result.error || result.message || 'Publication échouée';
                
                console.log(`[${networkName}] Publication échouée, message d'erreur:`, errorMessage);
                
                try {
                    // Dans la nouvelle architecture, publicationId est toujours fourni
                    const publicationId = options.existingPublicationId;
                    if (publicationId) {
                        await this.updatePublicationStatus(publicationId, networkName, 'failed', errorMessage);
                        // Mettre à jour le statut global de la publication
                        await query(
                            `UPDATE publications 
                             SET status = 'failed', updated_at = GETDATE()
                             WHERE id = @publicationId`,
                            { publicationId: publicationId }
                        );
                    }
                } catch (saveError) {
                    console.error('Erreur lors de la sauvegarde de la publication échouée:', saveError);
                }
                
                throw new Error(errorMessage);
            }
            
        } catch (error) {
            console.error(`Erreur lors de la publication sur ${networkName}:`, error);
            
            // Si erreur token et pas encore retenté : refresh puis retry une fois (pour tous les réseaux)
            if (isTokenError(error) && !options._tokenRetried) {
                console.log(`[DEBUG] [${networkName}] Erreur token en catch global (userId=${userId}), tentative de refresh et retry...`);
                try {
                    await oauthManager.refreshToken(userId, networkName);
                    return await this.processPublication({
                        userId,
                        networkName,
                        content,
                        options: { ...options, _tokenRetried: true }
                    });
                } catch (refreshErr) {
                    console.error(`[${networkName}] Échec du refresh avant retry:`, refreshErr.message);
                    // Continuer pour afficher l'erreur d'origine
                }
            }
            
            // Détecter les erreurs de contenu invalide (devraient être rares maintenant avec les validations)
            const errorMessageLower = (error.message || '').toLowerCase();
            const isInvalidContentError = 
                errorMessageLower.includes('nécessite') && errorMessageLower.includes('obligatoire') ||
                errorMessageLower.includes('requis') && (errorMessageLower.includes('vidéo') || errorMessageLower.includes('image')) ||
                errorMessageLower.includes('aucun contenu valide') ||
                errorMessageLower.includes('no valid content');
            
            // Récupérer le message d'erreur détaillé depuis plusieurs sources possibles
            let errorMessage = error.message || 
                              error.response?.data?.error?.message || 
                              error.response?.data?.error || 
                              error.response?.data?.message ||
                              (error.response?.data?.errors ? error.response.data.errors.map(e => e.message || e).join(', ') : null) ||
                              'Erreur inconnue';
            
            // Si c'est une erreur de contenu invalide, marquer comme "skipped" plutôt que "failed"
            if (isInvalidContentError) {
                const publicationId = options.existingPublicationId;
                if (publicationId) {
                    console.log(`[${networkName}] Contenu invalide détecté - marquage comme "skipped"`);
                    await this.updatePublicationStatus(publicationId, networkName, 'skipped', errorMessage);
                    await query(
                        `UPDATE publications 
                         SET status = 'skipped', updated_at = GETDATE()
                         WHERE id = @publicationId`,
                        { publicationId: publicationId }
                    );
                }
                // Retourner un résultat "skipped" plutôt que de propager l'erreur
                return {
                    success: false,
                    skipped: true,
                    publicationId: publicationId,
                    message: errorMessage
                };
            }
            
            // Pour Snapchat 403 "not allowlisted" (Create Media / Post Story) : message clair
            if (networkName.toLowerCase() === 'snapchat' && error.response?.status === 403) {
                const grpcMsg = (error.response.headers && (error.response.headers['grpc-message'] || error.response.headers['Grpc-Message'])) || '';
                const combined = `${grpcMsg} ${errorMessage}`.toLowerCase();
                if (combined.includes('allowlist') || combined.includes('createmedia')) {
                    errorMessage = 'Snapchat : votre application n\'est pas encore autorisée (allowlist) à publier des Stories. Demandez l\'accès à l\'API Public Profile (Create Media / Post Story) auprès de Snapchat avec votre Client ID.';
                }
            }
            
            // Pour Instagram, utiliser le message utilisateur si disponible
            if (networkName.toLowerCase() === 'instagram') {
                const igError = error.response?.data?.error || {};
                
                // Détecter les erreurs transitoires (code 2 avec is_transient: true)
                const isTransientError = error.isTransientError === true ||
                                        (igError.code === 2 && igError.is_transient === true) ||
                                        (igError.message && igError.message.toLowerCase().includes('unexpected error') && igError.message.toLowerCase().includes('retry'));
                
                const userMessage = igError.error_user_msg || igError.error_user_title;
                if (userMessage) {
                    errorMessage = userMessage;
                } else if (error.instagramErrorMessage) {
                    errorMessage = error.instagramErrorMessage;
                } else if (igError.message) {
                    errorMessage = igError.message;
                }
                
                // Améliorer le message pour les erreurs transitoires si pas déjà amélioré par l'adapter
                if (isTransientError && !errorMessage.includes('temporairement') && !errorMessage.includes('quelques instants')) {
                    errorMessage = 'Instagram rencontre temporairement un problème. Veuillez réessayer dans quelques instants en utilisant le bouton "Relancer" dans l\'historique.';
                    console.log(`[${networkName}] Erreur transitoire détectée - message amélioré`);
                }
                
                // Ajouter le code d'erreur Instagram si disponible pour le diagnostic
                if (error.instagramErrorCode || igError.code) {
                    const errorCode = error.instagramErrorCode || igError.code;
                    console.log(`[${networkName}] Code d'erreur Instagram: ${errorCode}${isTransientError ? ' (transitoire)' : ''}`);
                    if (igError.error_subcode) {
                        console.log(`[${networkName}] Subcode Instagram: ${igError.error_subcode}`);
                    }
                }
            }
            
            console.log(`[${networkName}] Message d'erreur récupéré:`, errorMessage);
            
            // Capturer les headers Meta même en cas d'erreur (pour connaître l'utilisation réelle)
            const currentUserId = userId || this.currentUserId;
            if (error.response && ['instagram', 'facebook', 'whatsapp'].includes(networkName.toLowerCase())) {
                try {
                    const rateLimitInfo = metaRateLimitService.parseRateLimitHeaders(error.response);
                    if (rateLimitInfo.usagePercentage > 0 && currentUserId) {
                        metaRateLimitService.updateUsageCache(currentUserId, networkName, rateLimitInfo);
                        console.log(`[${networkName}] Headers Meta capturés depuis erreur: ${rateLimitInfo.usagePercentage}% d'utilisation`);
                    }
                } catch (headerError) {
                    // Ignorer les erreurs de parsing des headers
                }
            }
            
            // Détecter les erreurs de rate limit (429, Instagram "Application request limit reached", etc.)
            const errorData = error.response?.data?.error || {};
            const isInstagramRateLimit = networkName.toLowerCase() === 'instagram' && 
                                        (errorMessage.includes('Application request limit reached') ||
                                         errorData.error_subcode === 2207051 ||
                                         errorData.error_subcode === 1349210);
            
            // Détecter les erreurs YouTube spécifiques
            const isYouTubeQuotaError = networkName.toLowerCase() === 'youtube' && 
                                       (error.isQuotaError === true ||
                                        error.response?.data?.error?.errors?.[0]?.reason === 'quotaExceeded' ||
                                        error.response?.data?.error?.errors?.[0]?.reason === 'dailyLimitExceeded');
            
            const isYouTubeRateLimit = networkName.toLowerCase() === 'youtube' && 
                                      (error.response?.status === 429 ||
                                       error.isRateLimitError === true ||
                                       error.response?.data?.error?.errors?.[0]?.reason === 'rateLimitExceeded');
            
            const is429Error = error.response?.status === 429 || 
                              (error.isQuotaError === true && !isYouTubeQuotaError) || // Ne pas traiter quota YouTube comme 429
                              error.message?.includes('429') ||
                              (error.message?.includes('Quota') && !isYouTubeQuotaError) ||
                              error.message?.includes('RESOURCE_EXHAUSTED') ||
                              isInstagramRateLimit ||
                              isYouTubeRateLimit;
            
            // Si erreur de rate limit, marquer l'erreur avec un marqueur spécial pour le retry
            if (is429Error || isInstagramRateLimit) {
                // Ajouter un marqueur dans le message d'erreur pour identifier les rate limits lors du retry
                const rateLimitMarker = '[RATE_LIMIT]';
                if (!errorMessage.includes(rateLimitMarker)) {
                    errorMessage = `${rateLimitMarker} ${errorMessage}`;
                }
                
                // Calculer le délai de retry selon l'utilisation Meta si disponible
                let retryAfter = error.retryAfter;
                if (!retryAfter && currentUserId) {
                    const cachedUsage = metaRateLimitService.getCachedUsage(currentUserId, networkName);
                    if (cachedUsage !== null) {
                        retryAfter = metaRateLimitService.getRetryAfter(cachedUsage);
                        console.log(`[${networkName}] Délai de retry calculé selon utilisation Meta (${cachedUsage}%): ${retryAfter}s`);
                    }
                }
                
                // Délai par défaut si non calculé
                if (!retryAfter) {
                    retryAfter = isInstagramRateLimit ? 300 : 60; // 5 min pour Instagram, 60s pour autres
                }
                
                const enhancedError = new Error(errorMessage);
                enhancedError.isQuotaError = true;
                enhancedError.isRateLimit = true;
                enhancedError.isTransient = true; // Marquer comme transitoire pour permettre retry
                enhancedError.retryAfter = retryAfter;
                // Bull utilisera le backoff exponentiel configuré, mais on peut forcer un délai minimum
                enhancedError.delay = retryAfter * 1000; // Convertir en millisecondes
                
                console.warn(`[${networkName}] ⚠️ Rate limit détecté. Délai recommandé avant retry: ${retryAfter}s`);
                throw enhancedError;
            }
            
            // Sauvegarder l'échec dans la base de données si possible
            // MAIS vérifier d'abord si la publication a déjà réussi (a un post_id)
            try {
                // Dans la nouvelle architecture, publicationId est toujours fourni
                const publicationId = options.existingPublicationId;
                if (publicationId) {
                    // Vérifier si la publication a déjà un post_id (signe qu'elle a réussi)
                    const networkResult = await query(
                        'SELECT id FROM social_networks WHERE name = @networkName',
                        { networkName: networkName }
                    );
                    
                    if (networkResult.recordset.length > 0) {
                        const networkId = networkResult.recordset[0].id;
                        const existingPubCheck = await query(
                            `SELECT social_post_id, status
                             FROM publication_networks
                             WHERE publication_id = @publicationId 
                             AND social_network_id = @networkId`,
                            {
                                publicationId: publicationId,
                                networkId: networkId
                            }
                        );
                        
                        // Si la publication a déjà un post_id, elle a réussi même si une erreur survient après
                        if (existingPubCheck.recordset.length > 0 && existingPubCheck.recordset[0].social_post_id) {
                            const postId = existingPubCheck.recordset[0].social_post_id;
                            console.log(`[${networkName}] ⚠️ Erreur après publication réussie (post_id: ${postId}). La publication reste marquée comme "published".`);
                            // Ne pas marquer comme "failed" - la publication a réussi
                            // Mettre à jour le statut à "published" si ce n'est pas déjà le cas
                            if (existingPubCheck.recordset[0].status !== 'published') {
                                await query(
                                    `UPDATE publication_networks
                                     SET status = 'published', error_message = NULL, updated_at = GETDATE()
                                     WHERE publication_id = @publicationId 
                                     AND social_network_id = @networkId`,
                                    {
                                        publicationId: publicationId,
                                        networkId: networkId
                                    }
                                );
                                await query(
                                    `UPDATE publications 
                                     SET status = 'published', published_at = GETDATE(), updated_at = GETDATE()
                                     WHERE id = @publicationId`,
                                    { publicationId: publicationId }
                                );
                            }
                            // Ne pas throw l'erreur - la publication a réussi
                            return {
                                success: true,
                                publicationId: publicationId,
                                postId: postId,
                                warning: `Publication réussie mais erreur lors de la récupération des détails: ${errorMessage}`
                            };
                        }
                    }
                    
                    // Si pas de post_id, c'est un vrai échec
                    await this.updatePublicationStatus(publicationId, networkName, 'failed', errorMessage);
                    // Mettre à jour le statut global de la publication
                    await query(
                        `UPDATE publications 
                         SET status = 'failed', updated_at = GETDATE()
                         WHERE id = @publicationId`,
                        { publicationId: publicationId }
                    );
                }
            } catch (saveError) {
                console.error('Erreur lors de la sauvegarde de la publication échouée:', saveError);
            }
            
            throw error;
        } finally {
            // Libérer le verrou Instagram si présent
            if (releaseLock) {
                releaseLock();
            }
            // Réinitialiser currentUserId après traitement
            this.currentUserId = null;
        }
    }
    
    /**
     * Sauvegarde une publication dans la base de données
     * (Dupliqué ici pour éviter la dépendance circulaire avec publicationService)
     * Gère les posts multiples (ex: plusieurs vidéos Instagram)
     */
    async savePublicationToDatabase(userId, networkName, content, result) {
        try {
            // Récupérer l'ID du réseau
            const networkResult = await query(
                'SELECT id FROM social_networks WHERE name = @networkName',
                { networkName: networkName }
            );
            
            if (networkResult.recordset.length === 0) {
                throw new Error(`Réseau ${networkName} non trouvé`);
            }
            
            const networkId = networkResult.recordset[0].id;
            
            // Insérer la publication
            const publicationResult = await query(
                `INSERT INTO publications (user_id, text_content, created_at, updated_at)
                 OUTPUT INSERTED.id
                 VALUES (@userId, @textContent, GETDATE(), GETDATE())`,
                {
                    userId: userId,
                    textContent: content.text || null
                }
            );
            
            const publicationId = publicationResult.recordset[0].id;
            
            // Gérer les posts multiples (ex: Instagram avec plusieurs vidéos)
            if (result.posts && Array.isArray(result.posts) && result.posts.length > 0) {
                // Sauvegarder chaque post individuellement
                let videoPostIndex = 0; // Compteur pour les posts vidéo
                
                for (const post of result.posts) {
                    const postStatus = post.success === false ? 'failed' : 'published';
                    const errorMessage = post.success === false 
                        ? (post.error || 'Publication échouée') 
                        : null;
                    
                    // Déterminer quels médias appartiennent à ce post
                    // Pour les posts vidéo : une vidéo par post (basé sur post.index)
                    // Pour les posts images : toutes les images
                    let mediaIndices = null;
                    if (post.type === 'video' && post.index !== undefined) {
                        // Post vidéo : utiliser l'index de la vidéo (1-based -> 0-based)
                        const videoIndex = post.index - 1;
                        mediaIndices = JSON.stringify({
                            videos: [videoIndex],
                            images: []
                        });
                    } else if (post.type === 'images') {
                        // Post images : toutes les images
                        const imageIndices = content.images ? content.images.map((_, idx) => idx) : [];
                        mediaIndices = JSON.stringify({
                            videos: [],
                            images: imageIndices
                        });
                    }
                    
                    // Stocker media_indices dans error_message temporairement (ou dans un champ séparé si disponible)
                    // Pour l'instant, on va stocker dans un champ JSON dans publication_networks
                    // Si la colonne n'existe pas, on utilisera une approche différente
                    try {
                        await query(
                            `INSERT INTO publication_networks (publication_id, social_network_id, social_post_id, social_post_url, status, error_message, published_at, created_at, updated_at)
                             VALUES (@publicationId, @networkId, @socialPostId, @socialPostUrl, @status, @errorMessage, @publishedAt, GETDATE(), GETDATE())`,
                            {
                                publicationId: publicationId,
                                networkId: networkId,
                                socialPostId: post.postId || null,
                                socialPostUrl: post.url || null,
                                status: postStatus,
                                errorMessage: errorMessage,
                                publishedAt: postStatus === 'published' ? new Date() : null
                            }
                        );
                        
                        // Stocker media_indices dans une table séparée ou dans un champ JSON
                        // Pour l'instant, on va utiliser une approche logique côté frontend
                        // basée sur l'ordre des posts et des médias
                    } catch (insertError) {
                        console.error('Erreur lors de l\'insertion du post:', insertError);
                        // Violation contrainte UNIQUE (publication_id, social_network_id) : il faut autoriser plusieurs posts par réseau
                        const isDuplicateKey = insertError.code === 'EREQUEST' && (insertError.number === 2627 || (insertError.originalError && insertError.originalError.message && insertError.originalError.message.includes('UQ_publication_network')));
                        if (isDuplicateKey) {
                            throw new Error('Erreur base de données : plusieurs posts pour ce réseau (ex. Instagram). Exécutez le script backend/scripts/allow_multiple_posts_per_network.sql sur votre base, puis réessayez.');
                        }
                        throw insertError;
                    }
                }
            } else {
                // Post unique (comportement classique) : tous les médias
            await query(
                `INSERT INTO publication_networks (publication_id, social_network_id, social_post_id, social_post_url, status, published_at, created_at, updated_at)
                 VALUES (@publicationId, @networkId, @socialPostId, @socialPostUrl, 'published', GETDATE(), GETDATE(), GETDATE())`,
                {
                    publicationId: publicationId,
                    networkId: networkId,
                    socialPostId: result.postId,
                    socialPostUrl: result.url || null
                }
            );
            }
            
            // Insérer les médias si présents
            if (content.images && content.images.length > 0) {
                for (let index = 0; index < content.images.length; index++) {
                    const image = content.images[index];
                    await query(
                        `INSERT INTO publication_media (publication_id, media_type, file_path, file_url, file_name, file_size, mime_type, display_order, created_at)
                         VALUES (@publicationId, 'image', @filePath, @fileUrl, @fileName, @fileSize, @mimeType, @displayOrder, GETDATE())`,
                        {
                            publicationId: publicationId,
                            filePath: image.path || null,
                            fileUrl: image.url || null,
                            fileName: image.originalname || image.name || null,
                            fileSize: image.size || null,
                            mimeType: image.mimetype || null,
                            displayOrder: index
                        }
                    );
                }
            }
            
            if (content.videos && content.videos.length > 0) {
                for (let index = 0; index < content.videos.length; index++) {
                    const video = content.videos[index];
                    await query(
                        `INSERT INTO publication_media (publication_id, media_type, file_path, file_url, file_name, file_size, mime_type, display_order, created_at)
                         VALUES (@publicationId, 'video', @filePath, @fileUrl, @fileName, @fileSize, @mimeType, @displayOrder, GETDATE())`,
                        {
                            publicationId: publicationId,
                            filePath: video.path || null,
                            fileUrl: video.url || null,
                            fileName: video.originalname || video.name || null,
                            fileSize: video.size || null,
                            mimeType: video.mimetype || null,
                            displayOrder: index
                        }
                    );
                }
            }
            
            return publicationId;
        } catch (error) {
            console.error('Erreur lors de la sauvegarde de la publication:', error);
            throw error;
        }
    }
    
    /**
     * Sauvegarde une publication échouée dans la base de données
     */
    async saveFailedPublicationToDatabase(userId, networkName, content, errorMessage) {
        try {
            // Récupérer l'ID du réseau
            const networkResult = await query(
                'SELECT id FROM social_networks WHERE name = @networkName',
                { networkName: networkName }
            );
            
            if (networkResult.recordset.length === 0) {
                throw new Error(`Réseau ${networkName} non trouvé`);
            }
            
            const networkId = networkResult.recordset[0].id;
            
            // Insérer la publication (essayer avec title si la colonne existe)
            let publicationResult;
            try {
                // Essayer d'abord avec title
                publicationResult = await query(
                    `INSERT INTO publications (user_id, text_content, title, status, created_at, updated_at)
                     OUTPUT INSERTED.id
                     VALUES (@userId, @textContent, @title, 'failed', GETDATE(), GETDATE())`,
                    {
                        userId: userId,
                        textContent: content.text || null,
                        title: content.title || null
                    }
                );
            } catch (error) {
                // Si la colonne title n'existe pas, insérer sans title
                if (error.message && error.message.includes('Invalid column name')) {
                    publicationResult = await query(
                `INSERT INTO publications (user_id, text_content, status, created_at, updated_at)
                 OUTPUT INSERTED.id
                 VALUES (@userId, @textContent, 'failed', GETDATE(), GETDATE())`,
                {
                    userId: userId,
                    textContent: content.text || null
                }
            );
                } else {
                    throw error;
                }
            }
            
            const publicationId = publicationResult.recordset[0].id;
            
            // Insérer le lien avec le réseau (statut "failed")
            await query(
                `INSERT INTO publication_networks (publication_id, social_network_id, social_post_id, social_post_url, status, error_message, created_at, updated_at)
                 VALUES (@publicationId, @networkId, NULL, NULL, 'failed', @errorMessage, GETDATE(), GETDATE())`,
                {
                    publicationId: publicationId,
                    networkId: networkId,
                    errorMessage: errorMessage || 'Publication échouée'
                }
            );
            
            // Insérer les médias si présents (même pour les échecs, pour l'historique)
            if (content.images && content.images.length > 0) {
                for (let index = 0; index < content.images.length; index++) {
                    const image = content.images[index];
                    await query(
                        `INSERT INTO publication_media (publication_id, media_type, file_path, file_url, file_name, file_size, mime_type, display_order, created_at)
                         VALUES (@publicationId, 'image', @filePath, @fileUrl, @fileName, @fileSize, @mimeType, @displayOrder, GETDATE())`,
                        {
                            publicationId: publicationId,
                            filePath: image.path || null,
                            fileUrl: image.url || null,
                            fileName: image.originalname || image.name || null,
                            fileSize: image.size || null,
                            mimeType: image.mimetype || null,
                            displayOrder: index
                        }
                    );
                }
            }
            
            if (content.videos && content.videos.length > 0) {
                for (let index = 0; index < content.videos.length; index++) {
                    const video = content.videos[index];
                    await query(
                        `INSERT INTO publication_media (publication_id, media_type, file_path, file_url, file_name, file_size, mime_type, display_order, created_at)
                         VALUES (@publicationId, 'video', @filePath, @fileUrl, @fileName, @fileSize, @mimeType, @displayOrder, GETDATE())`,
                        {
                            publicationId: publicationId,
                            filePath: video.path || null,
                            fileUrl: video.url || null,
                            fileName: video.originalname || video.name || null,
                            fileSize: video.size || null,
                            mimeType: video.mimetype || null,
                            displayOrder: index
                        }
                    );
                }
            }
            
            return publicationId;
        } catch (error) {
            console.error('Erreur lors de la sauvegarde de la publication échouée:', error);
            throw error;
        }
    }
    
    /**
     * Met à jour une entrée existante dans publication_networks lors d'une relance.
     * Si l'adapter retourne plusieurs posts (ex. Instagram : plusieurs carrousels), crée une ligne
     * publication_networks par post pour que chaque post ait son entrée dans l'historique, la suppression et les stats.
     * Nécessite que la contrainte UNIQUE (publication_id, social_network_id) soit supprimée (script allow_multiple_posts_per_network.sql).
     */
    async updateExistingPublicationNetwork(publicationId, networkName, result) {
        try {
            const networkResult = await query(
                'SELECT id FROM social_networks WHERE name = @networkName',
                { networkName: networkName }
            );
            
            if (networkResult.recordset.length === 0) {
                throw new Error(`Réseau ${networkName} non trouvé dans social_networks`);
            }
            
            const networkId = networkResult.recordset[0].id;
            // Normaliser la liste des posts : tous les réseaux (Instagram, Facebook, Telegram, YouTube, WhatsApp, etc.)
            // peuvent retourner result.posts[]. Ne garder que les posts réellement publiés (postId présent, success !== false).
            let posts = (result.posts && Array.isArray(result.posts) ? result.posts : [])
                .filter(p => p && (p.postId != null || p.url != null) && p.success !== false)
                .map(p => ({ postId: p.postId != null ? p.postId : null, url: p.url != null ? p.url : null }));
            if (posts.length === 0 && (result.postId != null || result.url != null)) {
                posts = [{ postId: result.postId || null, url: result.url || null }];
            }

            if (posts.length === 0) {
                const socialPostId = result.postId != null ? String(result.postId) : null;
                const socialPostUrl = result.url != null ? String(result.url) : null;
                const updateResult = await query(
                `UPDATE publication_networks
                 SET social_post_id = @socialPostId,
                     social_post_url = @socialPostUrl,
                     status = 'published',
                     published_at = GETDATE(),
                     error_message = NULL,
                     updated_at = GETDATE()
                 WHERE publication_id = @publicationId 
                 AND social_network_id = @networkId`,
                    { publicationId, networkId, socialPostId: socialPostId || null, socialPostUrl: socialPostUrl || null }
                );
                if ((updateResult.rowsAffected?.[0] ?? 0) === 0) {
                    throw new Error(`Aucune ligne publication_networks trouvée pour publication_id=${publicationId} et réseau=${networkName}.`);
                }
                return;
            }

            // Récupérer l'id de la première ligne publication_networks (celle en "pending") pour la mettre à jour
            const existingRow = await query(
                `SELECT TOP 1 id FROM publication_networks
                 WHERE publication_id = @publicationId AND social_network_id = @networkId
                 ORDER BY id ASC`,
                { publicationId, networkId }
            );
            if (existingRow.recordset.length === 0) {
                throw new Error(`Aucune ligne publication_networks trouvée pour publication_id=${publicationId} et réseau=${networkName}.`);
            }
            const firstRowId = existingRow.recordset[0].id;

            // Premier post : mettre à jour la ligne existante
            const first = posts[0];
            await query(
                `UPDATE publication_networks
                 SET social_post_id = @socialPostId,
                     social_post_url = @socialPostUrl,
                     status = 'published',
                     published_at = GETDATE(),
                     error_message = NULL,
                     updated_at = GETDATE()
                 WHERE id = @firstRowId`,
                {
                    firstRowId,
                    socialPostId: first.postId != null ? String(first.postId) : null,
                    socialPostUrl: first.url != null ? String(first.url) : null
                }
            );

            // Posts suivants : insérer une nouvelle ligne par post (chaque post = une entrée dans l'historique / delete / stats)
            for (let i = 1; i < posts.length; i++) {
                const p = posts[i];
                await query(
                    `INSERT INTO publication_networks (publication_id, social_network_id, social_post_id, social_post_url, status, published_at, created_at, updated_at)
                     VALUES (@publicationId, @networkId, @socialPostId, @socialPostUrl, 'published', GETDATE(), GETDATE(), GETDATE())`,
                    {
                        publicationId,
                        networkId,
                        socialPostId: p.postId != null ? String(p.postId) : null,
                        socialPostUrl: p.url != null ? String(p.url) : null
                    }
                );
            }
            if (posts.length > 1) {
                console.log(`[${networkName}] ${posts.length} post(s) enregistré(s) pour publication ${publicationId} (historique / suppression / stats par post).`);
            }
        } catch (error) {
            console.error(
                'Erreur lors de la mise à jour de la publication existante:',
                error.message,
                error.code ? `(code: ${error.code})` : '',
                error.number ? `(SQL: ${error.number})` : ''
            );
            throw error;
        }
    }
    
    /**
     * Met à jour le statut d'une publication dans la base de données
     */
    async updatePublicationStatus(publicationId, networkName, status, errorMessage = null, jobId = null) {
        try {
            if (!publicationId) {
                return;
            }
            if (!networkName) {
                console.error('updatePublicationStatus: networkName manquant');
                return;
            }
            
            const networkResult = await query(
                'SELECT id FROM social_networks WHERE name = @networkName',
                { networkName: networkName }
            );
            
            if (networkResult.recordset.length === 0) {
                console.error('updatePublicationStatus: réseau non trouvé:', networkName);
                return;
            }
            
            const networkId = networkResult.recordset[0].id;
            const safeErrorMessage = errorMessage != null ? String(errorMessage) : null;
            
            await query(
                `UPDATE publication_networks
                 SET status = @status,
                     error_message = @errorMessage,
                     updated_at = GETDATE()
                 WHERE publication_id = @publicationId AND social_network_id = @networkId`,
                {
                    publicationId: publicationId,
                    networkId: networkId,
                    status: status,
                    errorMessage: safeErrorMessage
                }
            );
        } catch (error) {
            console.error('Erreur lors de la mise à jour du statut (publicationId=%s, network=%s, status=%s):', publicationId, networkName, status, error.message || error);
        }
    }
    
    /**
     * Relance une publication échouée
     * Conforme au cahier des charges Section 5.4
     * Met à jour les entrées existantes au lieu de créer de nouvelles publications
     */
    async retryPublication(userId, publicationId, networkNames) {
        if (!this.initialized) {
            await this.initialize();
        }
        
        // Vérifier que la publication existe et récupérer le contenu
        // Note: On essaie de récupérer title si la colonne existe (peut ne pas exister dans certaines bases)
        let publicationResult;
        try {
            // Essayer d'abord avec title (si la colonne existe)
            publicationResult = await query(
                `SELECT text_content, status, title
                 FROM publications
                 WHERE id = @publicationId AND user_id = @userId`,
                {
                    publicationId: publicationId,
                    userId: userId
                }
            );
        } catch (error) {
            // Si la colonne title n'existe pas, réessayer sans
            if (error.message && error.message.includes('Invalid column name')) {
                publicationResult = await query(
            `SELECT text_content, status
             FROM publications
             WHERE id = @publicationId AND user_id = @userId`,
            {
                publicationId: publicationId,
                userId: userId
            }
        );
            } else {
                throw error;
            }
        }
        
        if (publicationResult.recordset.length === 0) {
            throw new Error('Publication non trouvée');
        }
        
        const publicationData = publicationResult.recordset[0];
        
        // Reconstruire le contenu (même structure que publication initiale pour appliquer les mêmes adaptations)
        const content = {
            text: publicationData.text_content || '',
            title: publicationData.title || '',
            images: [],
            videos: [],
            audios: [],
            documents: []
        };
        
        const mediaResult = await query(
            `SELECT media_type, file_url, file_path, file_name, file_size, mime_type
             FROM publication_media
             WHERE publication_id = @publicationId
             ORDER BY display_order`,
            {
                publicationId: publicationId
            }
        );
        
        const toMediaItem = (row) => ({
                    url: row.file_url,
            path: row.file_path ? path.normalize(row.file_path) : null,
                    name: row.file_name,
                    size: row.file_size,
                    mimetype: row.mime_type
                });
        
        for (const row of mediaResult.recordset) {
            if (row.media_type === 'image') {
                content.images.push(toMediaItem(row));
            } else if (row.media_type === 'video') {
                content.videos.push(toMediaItem(row));
            } else if (row.media_type === 'audio') {
                content.audios.push(toMediaItem(row));
            } else if (row.media_type === 'document' || row.media_type === 'file') {
                content.documents.push(toMediaItem(row));
            }
        }
        
        // Récupérer les IDs des réseaux pour mettre à jour les entrées existantes
        const networkIdsResult = await query(
            `SELECT sn.id, sn.name
             FROM social_networks sn
             WHERE sn.name IN (${networkNames.map((_, i) => `@networkName${i}`).join(',')})`,
            networkNames.reduce((params, name, i) => {
                params[`networkName${i}`] = name;
                return params;
            }, {})
        );
        
        const networkIds = {};
        for (const row of networkIdsResult.recordset) {
            networkIds[row.name] = row.id;
        }
        
        // Vérifier si l'erreur précédente était un rate limit pour ajouter un délai
        const rateLimitDelays = {
            instagram: 5 * 60 * 1000,      // 5 minutes pour Instagram
            facebook: 2 * 60 * 1000,       // 2 minutes pour Facebook
            telegram: 2 * 60 * 1000,       // 2 minutes pour Telegram
            tumblr: 5 * 60 * 1000,         // 5 minutes (limite 250 posts/jour, 1000 appels/h)
            youtube: 5 * 60 * 1000,       // 5 minutes pour YouTube
            default: 2 * 60 * 1000         // 2 minutes par défaut
        };
        
        const jobIds = {};
        const constraintsService = require('./constraintsService');
        
        // Mettre à jour les statuts des réseaux en échec à "pending" pour relancer
        // Vérifier si l'erreur précédente était un rate limit
        for (const networkName of networkNames) {
            const networkId = networkIds[networkName];
            if (!networkId) continue;
            
            // Vérifier d'abord si la publication a déjà réussi (a un post_id)
            // Si oui, ne pas retry pour éviter les doublons
            const existingPublicationCheck = await query(
                `SELECT social_post_id, status
                 FROM publication_networks
                 WHERE publication_id = @publicationId 
                 AND social_network_id = @networkId`,
                {
                    publicationId: publicationId,
                    networkId: networkId
                }
            );
            
            if (existingPublicationCheck.recordset.length > 0) {
                const existingPub = existingPublicationCheck.recordset[0];
                
                // PROTECTION: Si la publication est déjà en cours de traitement (pending ou processing),
                // ne pas la relancer pour éviter les doublons
                if (existingPub.status === 'pending' || existingPub.status === 'processing') {
                    console.log(`[${networkName}] ⚠️ Publication ${publicationId} est déjà en cours de traitement (status: ${existingPub.status}). Ignorer le retry pour éviter les doublons.`);
                    continue; // Ne pas retry cette publication
                }
                
                // Si la publication a déjà un post_id, elle a réussi même si le statut est "failed"
                // Cela peut arriver si une erreur de rate limit survient après la publication réussie
                if (existingPub.social_post_id && existingPub.status === 'published') {
                    console.log(`[${networkName}] ⚠️ Publication ${publicationId} a déjà réussi (post_id: ${existingPub.social_post_id}). Ignorer le retry pour éviter les doublons.`);
                    continue; // Ne pas retry cette publication
                }
                
                // Si le statut est "published" mais pas de post_id, c'est suspect mais on continue
                if (existingPub.status === 'published' && !existingPub.social_post_id) {
                    console.warn(`[${networkName}] ⚠️ Publication ${publicationId} marquée comme "published" mais sans post_id. Vérification nécessaire.`);
                }
            }
            
            // Récupérer l'erreur précédente pour vérifier si c'était un rate limit
            const previousErrorResult = await query(
                `SELECT error_message, updated_at, social_post_id, status
                 FROM publication_networks
                 WHERE publication_id = @publicationId 
                 AND social_network_id = @networkId
                 AND status = 'failed'`,
                {
                    publicationId: publicationId,
                    networkId: networkId
                }
            );
            
            // Si aucune entrée "failed" trouvée, vérifier si elle est déjà en cours ou publiée
            if (previousErrorResult.recordset.length === 0) {
                if (existingPublicationCheck.recordset.length > 0) {
                    const currentStatus = existingPublicationCheck.recordset[0].status;
                    if (currentStatus === 'published' || currentStatus === 'pending' || currentStatus === 'processing') {
                        console.log(`[${networkName}] ⚠️ Publication ${publicationId} n'est pas en échec (status: ${currentStatus}). Ignorer le retry.`);
                        continue;
                    }
                } else {
                    console.log(`[${networkName}] ⚠️ Aucune publication trouvée pour ${publicationId} sur ${networkName}. Ignorer le retry.`);
                    continue;
                }
            }
            
            // Si la publication a un post_id même si le statut est "failed", c'est qu'elle a réussi
            // Ne pas retry pour éviter les doublons
            if (previousErrorResult.recordset.length > 0 && previousErrorResult.recordset[0].social_post_id) {
                const postId = previousErrorResult.recordset[0].social_post_id;
                console.log(`[${networkName}] ⚠️ Publication ${publicationId} a un post_id (${postId}) malgré le statut "failed". La publication a probablement réussi. Ignorer le retry pour éviter les doublons.`);
                // Mettre à jour le statut à "published" au lieu de retry
                await query(
                    `UPDATE publication_networks
                     SET status = 'published', error_message = NULL, updated_at = GETDATE()
                     WHERE publication_id = @publicationId 
                     AND social_network_id = @networkId`,
                    {
                        publicationId: publicationId,
                        networkId: networkId
                    }
                );
                // Mettre à jour aussi le statut global de la publication
                await query(
                    `UPDATE publications 
                     SET status = 'published', published_at = GETDATE(), updated_at = GETDATE()
                     WHERE id = @publicationId`,
                    { publicationId: publicationId }
                );
                continue; // Ne pas retry cette publication
            }
            
            let delay = 0;
            if (previousErrorResult.recordset.length > 0) {
                const previousError = previousErrorResult.recordset[0].error_message || '';
                const isRateLimit = previousError.includes('[RATE_LIMIT]') ||
                                  previousError.includes('Application request limit reached') ||
                                  previousError.includes('rate limit') ||
                                  previousError.includes('Limite de débit') ||
                                  previousError.includes('Limite quotidienne Tumblr') ||
                                  previousError.includes('Limite Tumblr atteinte') ||
                                  previousError.includes('exceeded your daily post') ||
                                  previousError.includes('daily post or media limit');
                
                if (isRateLimit) {
                    const lastAttempt = new Date(previousErrorResult.recordset[0].updated_at);
                    const timeSinceLastAttempt = Date.now() - lastAttempt.getTime();
                    let networkDelay = rateLimitDelays[networkName.toLowerCase()] || rateLimitDelays.default;
                    // Tumblr 403/8004 : même délai que les autres (5 min) pour ne pas bloquer trop longtemps
                    if (networkName.toLowerCase() === 'tumblr' && (previousError.includes('Limite Tumblr') || previousError.includes('daily post or media limit'))) {
                        networkDelay = 5 * 60 * 1000; // 5 minutes
                    }
                    if (timeSinceLastAttempt < networkDelay) {
                        delay = networkDelay - timeSinceLastAttempt;
                        console.log(`[${networkName}] ⏳ Rate limit détecté lors du dernier échec. Délai ajouté avant retry: ${(delay / 1000 / 60).toFixed(1)} min`);
                    } else {
                        console.log(`[${networkName}] ✅ Suffisamment de temps écoulé depuis le rate limit (${(timeSinceLastAttempt / 1000 / 60).toFixed(1)} min), retry immédiat`);
                    }
                }
            }
            
            // Mettre à jour le statut à "pending"
                await query(
                    `UPDATE publication_networks
                     SET status = 'pending', error_message = NULL, updated_at = GETDATE()
                     WHERE publication_id = @publicationId 
                     AND social_network_id = @networkId
                     AND status = 'failed'`,
                    {
                        publicationId: publicationId,
                        networkId: networkId
                    }
                );
            
            // Filtrer le contenu pour ce réseau (garder les médias trop volumineux pour adaptation ultérieure)
            const filterResult = constraintsService.filterContentForNetwork(content, networkName, {
                skipOversizedMediaFilter: true
            });
            const filteredContent = filterResult.filteredContent;
            
            // Mettre en queue avec délai si nécessaire
            // Forcer l'adaptation des médias (redimensionnement images, proportions, durée vidéo) comme en publication initiale
            const jobId = await this.queueSinglePublication(
                userId,
                networkName,
                filteredContent,
                { 
                    existingPublicationId: publicationId,
                    postIndex: 1,
                    retryDelay: delay > 0 ? delay : undefined,
                    autoAdaptMedia: true  // Toujours appliquer les mêmes corrections que "tout à l'heure"
                },
                publicationId
            );
            
            if (jobId) {
                jobIds[networkName] = jobId;
            }
            
            if (delay > 0) {
                console.log(`[${networkName}] Publication ${publicationId} remise en queue avec délai de ${(delay / 1000 / 60).toFixed(1)} min (rate limit)`);
            }
        }
        
        return { jobIds, publicationId };
    }
    
    /**
     * Récupère le statut d'un job
     */
    async getJobStatus(jobId) {
        if (!this.initialized) {
            await this.initialize();
        }
        
        const job = await this.queue.getJob(jobId);
        if (!job) {
            return null;
        }
        
        return {
            id: job.id,
            state: await job.getState(),
            progress: job.progress(),
            data: job.data,
            result: job.returnvalue,
            failedReason: job.failedReason,
            attemptsMade: job.attemptsMade,
            timestamp: job.timestamp
        };
    }
    
    /**
     * Récupère tous les jobs en attente/actifs/échoués
     */
    async getQueueStatus() {
        if (!this.initialized) {
            await this.initialize();
        }
        
        const [waiting, active, completed, failed] = await Promise.all([
            this.queue.getWaiting(),
            this.queue.getActive(),
            this.queue.getCompleted(),
            this.queue.getFailed()
        ]);
        
        return {
            waiting: waiting.length,
            active: active.length,
            completed: completed.length,
            failed: failed.length
        };
    }
}

module.exports = new PublicationQueueService();

