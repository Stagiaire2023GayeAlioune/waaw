const express = require('express');
const router = express.Router();
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { query } = require('../config/database');
const publicationService = require('../services/publicationService');
const analyticsService = require('../services/analyticsService');
const constraintsService = require('../services/constraintsService');
const publicationQueue = require('../services/publicationQueue');
const postPlanningService = require('../services/postPlanningService');
const { validatePublication, validateModification, validatePagination, validateSearch } = require('../middleware/validation');
const { requireWaawUser } = require('../middleware/waawSession');
const crypto = require('crypto');

// Configuration multer pour l'upload de fichiers
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 500 * 1024 * 1024 // 500 Mo max par fichier
    }
});

function ensureUploadsDir() {
    const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
    const resolved = path.resolve(uploadDir);
    if (!fs.existsSync(resolved)) {
        fs.mkdirSync(resolved, { recursive: true });
    }
    return resolved;
}

function safeBaseName(name) {
    return (name || 'file')
        .replace(/[/\\\\?%*:|"<>]/g, '_')
        .replace(/\s+/g, ' ')
        .trim();
}

function persistMemoryFile(file, uploadDir) {
    if (!file?.buffer || !Buffer.isBuffer(file.buffer)) return null;
    const original = safeBaseName(file.originalname);
    const ext = path.extname(original) || '';
    const base = ext ? original.slice(0, -ext.length) : original;
    const unique = `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
    const fileName = `${base || 'file'}-${unique}${ext}`;
    const absPath = path.join(uploadDir, fileName);
    fs.writeFileSync(absPath, file.buffer);
    // On stocke un chemin relatif pour rester portable
    return fileName;
}

/**
 * POST /api/publications/publish
 * Publie un contenu sur plusieurs réseaux sociaux
 */
router.post('/publish', requireWaawUser, upload.fields([
    { name: 'images', maxCount: 100 }, // Augmenté pour permettre beaucoup d'images
    { name: 'videos', maxCount: 50 }, // Augmenté pour permettre beaucoup de vidéos
    { name: 'audios', maxCount: 10 },
    { name: 'documents', maxCount: 10 }
]), async (req, res) => {
    try {
        const userId = req.waawUserId;
        
        // Extraire les données du formulaire
        const text = req.body.text || '';
        const title = req.body.title || '';
        const networks = JSON.parse(req.body.networks || '[]');
        const options = req.body.options ? JSON.parse(req.body.options) : {};
        
        // Log explicite pour diagnostic prod (savoir ce que reçoit vraiment la route)
        const receivedImages = (req.files?.images || []).length;
        const receivedVideos = (req.files?.videos || []).length;
        const receivedAudios = (req.files?.audios || []).length;
        const receivedDocs = (req.files?.documents || []).length;
        console.log('[PUBLISH] Reçu:', {
            networks,
            textLength: text.length,
            titleLength: title.length,
            images: receivedImages,
            videos: receivedVideos,
            audios: receivedAudios,
            documents: receivedDocs
        });
        
        // Validation
        if (!networks || networks.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'Au moins un réseau social doit être sélectionné'
            });
        }
        
        // Traiter les fichiers uploadés
        const uploadDir = ensureUploadsDir();
        const images = (req.files?.images || []).map(file => ({
            buffer: file.buffer,
            originalname: file.originalname,
            mimetype: file.mimetype,
            size: file.size,
            // IMPORTANT: persister sur disque pour l'historique/lecture vidéo
            path: persistMemoryFile(file, uploadDir)
        }));
        
        const videos = (req.files?.videos || []).map(file => ({
            buffer: file.buffer,
            originalname: file.originalname,
            mimetype: file.mimetype,
            size: file.size,
            path: persistMemoryFile(file, uploadDir)
        }));
        const audios = (req.files?.audios || []).map(file => ({
            buffer: file.buffer,
            originalname: file.originalname,
            mimetype: file.mimetype,
            size: file.size,
            name: file.originalname,
            path: persistMemoryFile(file, uploadDir)
        }));
        const documents = (req.files?.documents || []).map(file => ({
            buffer: file.buffer,
            originalname: file.originalname,
            mimetype: file.mimetype,
            size: file.size,
            name: file.originalname,
            filename: file.originalname,
            path: persistMemoryFile(file, uploadDir)
        }));
        
        const whatsappTemplate = (options.whatsapp && options.whatsapp.template) ? options.whatsapp.template : (req.body.whatsappTemplate ? JSON.parse(req.body.whatsappTemplate || 'null') : null);
        const whatsappInteractive = req.body.whatsappInteractive ? JSON.parse(req.body.whatsappInteractive || 'null') : null;
        const whatsappReaction = req.body.whatsappReaction ? JSON.parse(req.body.whatsappReaction || 'null') : null;
        const whatsappLocation = req.body.whatsappLocation ? JSON.parse(req.body.whatsappLocation || 'null') : null;
        
        // Contenu complet (sans validation stricte - on permet tout)
        const baseContent = { text, title, images, videos, audios, documents, whatsappTemplate, whatsappInteractive, whatsappReaction, whatsappLocation };
        
        // Validation (seulement pour afficher des warnings, pas pour bloquer)
        const validation = constraintsService.validatePublicationPack(
            { text, title, images, videos, audios: audios || [], documents: documents || [] },
            networks
        );
        
        // Ne jamais bloquer pour taille/durée des médias : tout est envoyé au backend qui redimensionne/compresse puis publie.
        const autoAdaptMedia = options.autoAdaptMedia !== false;
        const isMediaSizeOrDurationError = (e) => typeof e === 'string' && (
            e.includes('trop volumineuse') || e.includes('trop volumineux') ||
            (e.includes('Maximum pour') && /(\d+\.?\d*)\s*Mo/.test(e)) ||
            (e.toLowerCase().includes('vidéo') && (e.includes('durée') || e.includes('Durée')))
        );
        let criticalErrors = validation.errors.filter(err => {
            if (err.includes('OBLIGATOIRE')) return true;
            if (err.includes('trop long') && err.includes('caractères')) return true;
            if (autoAdaptMedia && isMediaSizeOrDurationError(err)) return false;
            return true;
        });
        if (autoAdaptMedia && criticalErrors.length >= 1 && criticalErrors.every(e => typeof e === 'string' && e.includes('PUBLICATION BLOQUÉE'))) {
            criticalErrors = [];
        }
        
        if (criticalErrors.length > 0) {
            console.log('[PUBLISH] 400 Erreurs critiques:', criticalErrors.slice(0, 5));
            return res.status(400).json({
                success: false,
                error: criticalErrors[0] || 'Erreurs critiques détectées',
                errors: criticalErrors,
                warnings: validation.warnings || []
            });
        }
        
        // Planifier les posts pour chaque réseau
        const postPlan = postPlanningService.planPosts(baseContent, networks);
        const totalPosts = postPlanningService.getTotalPostsCount(postPlan);
        
        if (totalPosts === 0) {
            return res.status(400).json({
                success: false,
                error: 'Aucun post ne peut être créé avec le contenu fourni pour les réseaux sélectionnés'
            });
        }
        
        // Générer un batch ID (UUID) pour lier tous les posts
        const batchId = crypto.randomUUID();
        
        // Créer une publication par post et mettre en queue
        const publicationIds = [];
        const jobIds = [];
        let postGlobalIndex = 0;
        
        // Compteur de posts par réseau pour calculer le délai progressif
        const networkPostCounters = {};
        for (const networkName of networks) {
            networkPostCounters[networkName] = 0;
        }
        
        for (const networkName of networks) {
            const posts = postPlan[networkName] || [];
            
            // VALIDATION ROBUSTE: Vérifier que chaque post a le contenu requis pour son réseau
            // avant de créer les publications en DB
            const constraints = constraintsService.getNetworkConstraints(networkName);
            if (constraints) {
                const requiresVideo = constraints.videos?.required === true;
                const requiresImage = constraints.images?.min && constraints.images.min > 0;
                
                // Filtrer les posts invalides (sans médias requis)
                const validPosts = posts.filter(post => {
                    const hasVideo = post.videos && post.videos.length > 0;
                    const hasImage = post.images && post.images.length > 0;
                    const hasText = post.text && post.text.trim().length > 0;
                    
                    // Vérifier les médias requis
                    if (requiresVideo && !hasVideo) {
                        console.warn(`[Publication] ${networkName}: Post ignoré - vidéo requise mais absente`);
                        return false;
                    }
                    if (requiresImage && !hasImage && !hasVideo) {
                        // Certains réseaux acceptent soit image soit vidéo (ex: Instagram)
                        console.warn(`[Publication] ${networkName}: Post ignoré - image requise mais absente`);
                        return false;
                    }
                    
                    // Vérifier qu'il y a au moins du contenu (texte ou média)
                    if (!hasText && !hasImage && !hasVideo && 
                        (!post.audios || post.audios.length === 0) && 
                        (!post.documents || post.documents.length === 0)) {
                        console.warn(`[Publication] ${networkName}: Post ignoré - aucun contenu valide`);
                        return false;
                    }
                    
                    return true;
                });
                
                if (validPosts.length === 0 && posts.length > 0) {
                    console.warn(`[Publication] ${networkName}: Tous les posts ont été filtrés - aucun post valide pour ce réseau`);
                    // Ne pas créer de publications pour ce réseau
                    continue;
                }
                
                // Utiliser uniquement les posts valides
                posts.splice(0, posts.length, ...validPosts);
            }
            
            for (let postIndex = 0; postIndex < posts.length; postIndex++) {
                postGlobalIndex++;
                const postContent = posts[postIndex];
                
                // Incrémenter le compteur pour ce réseau (commence à 1 pour le premier post)
                networkPostCounters[networkName]++;
                const networkPostIndex = networkPostCounters[networkName];
                
                // Créer une publication pour ce post
                const publicationResult = await query(
                    `INSERT INTO publications (user_id, text_content, title, publication_batch_id, post_index, total_posts, status, created_at, updated_at)
                     OUTPUT INSERTED.id
                     VALUES (@userId, @textContent, @title, @batchId, @postIndex, @totalPosts, 'pending', GETDATE(), GETDATE())`,
                    {
                        userId: userId,
                        textContent: postContent.text || null,
                        title: postContent.title || null,
                        batchId: batchId,
                        postIndex: postGlobalIndex,
                        totalPosts: totalPosts
                    }
                );
                
                const publicationId = publicationResult.recordset[0].id;
                publicationIds.push(publicationId);
                
                // Sauvegarder les médias pour cette publication
                const allMedia = [
                    ...(postContent.images || []).map((img, idx) => ({ ...img, type: 'image', originalIndex: postContent.mediaIndices.images[idx] })),
                    ...(postContent.videos || []).map((vid, idx) => ({ ...vid, type: 'video', originalIndex: postContent.mediaIndices.videos[idx] })),
                    ...(postContent.audios || []).map((aud, idx) => ({ ...aud, type: 'audio', originalIndex: postContent.mediaIndices.audios[idx] })),
                    ...(postContent.documents || []).map((doc, idx) => ({ ...doc, type: 'document', originalIndex: postContent.mediaIndices.documents[idx] }))
                ];
                
                for (let i = 0; i < allMedia.length; i++) {
                    const media = allMedia[i];
                    await query(
                        `INSERT INTO publication_media (publication_id, media_type, file_path, file_url, file_name, file_size, mime_type, display_order, created_at)
                         VALUES (@publicationId, @mediaType, @filePath, @fileUrl, @fileName, @fileSize, @mimeType, @displayOrder, GETDATE())`,
                        {
                            publicationId: publicationId,
                            mediaType: media.type,
                            filePath: media.path || null,
                            fileUrl: media.url || null,
                            fileName: media.name || media.originalname || null,
                            fileSize: media.size || null,
                            mimeType: media.mimetype || media.type || null,
                            displayOrder: i
                        }
                    );
                }
                
                // Créer l'entrée publication_networks (status: pending)
                const networkResult = await query(
                    'SELECT id FROM social_networks WHERE name = @networkName',
                    { networkName: networkName }
                );
                
                if (networkResult.recordset.length > 0) {
                    const networkId = networkResult.recordset[0].id;
                    await query(
                        `INSERT INTO publication_networks (publication_id, social_network_id, status, created_at, updated_at)
                         VALUES (@publicationId, @networkId, 'pending', GETDATE(), GETDATE())`,
                        {
                            publicationId: publicationId,
                            networkId: networkId
                        }
                    );
                }
                
                // Préparer le contenu pour la queue (avec les médias complets)
                const queueContent = {
                    text: postContent.text || '',
                    title: postContent.title || '',
                    images: postContent.images || [],
                    videos: postContent.videos || [],
                    audios: postContent.audios || [],
                    documents: postContent.documents || [],
                    whatsappTemplate: postContent.whatsappTemplate || whatsappTemplate,
                    whatsappInteractive: postContent.whatsappInteractive || whatsappInteractive,
                    whatsappReaction: postContent.whatsappReaction || whatsappReaction,
                    whatsappLocation: postContent.whatsappLocation || whatsappLocation
                };
                
                // Mettre en queue la publication (une publication = un post)
                // Passer networkPostIndex pour calculer le délai progressif entre posts du même réseau
                const jobId = await publicationQueue.queueSinglePublication(
                    userId,
                    networkName,
                    queueContent,
                    { 
                        ...options, 
                        publicationId: publicationId,
                        postIndex: networkPostIndex  // Index du post pour ce réseau (1, 2, 3...)
                    },
                    publicationId
                );
                
                if (jobId) {
                    jobIds.push(jobId);
                }
            }
        }
        
        // Aucune publication créée (tous les posts filtrés par les contraintes réseau, ex. YouTube sans vidéo)
        if (publicationIds.length === 0) {
            console.warn('[PUBLISH] 400 Aucune publication créée: tous les posts filtrés (ex. YouTube exige une vidéo). Reçu:', { images: (req.files?.images || []).length, videos: (req.files?.videos || []).length });
            return res.status(400).json({
                success: false,
                error: 'Aucun post valide pour les réseaux sélectionnés. YouTube exige au moins une vidéo et un titre. Vérifiez que les vidéos sont bien envoyées (taille max, format).',
                errors: []
            });
        }
        
        console.log('[PUBLISH] Succès: publicationIds=', publicationIds.length, 'jobIds=', jobIds.length);
        // Retourner les résultats
        return res.json({
            success: true,
            async: true,
            batchId: batchId,
            publicationIds: publicationIds,
            jobIds: jobIds,
            totalPosts: totalPosts,
            networks: networks,
            message: `${totalPosts} post(s) planifié(s) pour ${networks.length} réseau(x). Publication en cours...`,
            warnings: validation.warnings || []
        });
        
    } catch (error) {
        console.error('[PUBLISH_ERROR] Erreur lors de la publication:', error.message);
        console.error('[PUBLISH_ERROR] Stack:', error.stack);
        if (error.code) console.error('[PUBLISH_ERROR] Code:', error.code);
        if (error.response) console.error('[PUBLISH_ERROR] Response:', error.response?.status, error.response?.data);
        res.status(500).json({
            success: false,
            error: error.message || 'Erreur serveur lors de la publication. Vérifiez les logs backend (Redis, base de données).'
        });
    }
});

/**
 * POST /api/publications/delete
 * Supprime une ou plusieurs publications sur un ou plusieurs réseaux
 * Format: { deletions: [{ publicationId, network, postId }] }
 */
router.post('/delete', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const { deletions = [] } = req.body;
        
        if (deletions.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'Au moins une publication doit être sélectionnée'
            });
        }
        
        const results = {};
        let deletedCount = 0;
        
        // Traiter chaque suppression individuellement (pour gérer les posts individuels)
        for (const del of deletions) {
            try {
                const { publicationId, network, postId, publicationNetworkId } = del;
                
                // Si on a publicationNetworkId, supprimer ce post spécifique
                if (publicationNetworkId) {
                    // Suppression "historique seulement" (post en échec ou sans post_id) : pas besoin de token
                    if (postId == null) {
                        const updateResult = await query(
                            `UPDATE publication_networks
                             SET status = 'deleted', deleted_at = GETDATE(), updated_at = GETDATE()
                             WHERE id = @publicationNetworkId AND publication_id = @publicationId`,
                            {
                                publicationNetworkId: parseInt(publicationNetworkId),
                                publicationId: parseInt(publicationId)
                            }
                        );
                        deletedCount++;
                        results[`${publicationId}-${network || 'all'}`] = { success: true, message: 'Supprimé de l\'historique' };
                        continue;
                    }

                    // Post publié sur le réseau : récupérer les infos et appeler le service (suppression côté API + base)
                    const postInfo = await query(
                        `SELECT 
                            pn.social_post_id,
                            pn.social_network_id,
                            pn.status,
                            sn.name as network_name
                         FROM publication_networks pn
                         INNER JOIN social_networks sn ON pn.social_network_id = sn.id
                         WHERE pn.id = @publicationNetworkId AND pn.publication_id = @publicationId`,
                        {
                            publicationNetworkId: parseInt(publicationNetworkId),
                            publicationId: parseInt(publicationId)
                        }
                    );
                    
                    if (postInfo.recordset.length === 0) {
                        results[`${publicationId}-${network}`] = {
                            success: false,
                            error: 'Post non trouvé'
                        };
                        continue;
                    }
                    
                    const postData = postInfo.recordset[0];
                    const networkName = postData.network_name;
                    
                const deleteResults = await publicationService.delete(
                    userId,
                        parseInt(publicationId),
                        [networkName],
                        { publicationNetworkId: parseInt(publicationNetworkId) }
                );
                
                    Object.entries(deleteResults).forEach(([net, result]) => {
                    if (result.success) {
                        deletedCount++;
                    }
                        results[`${publicationId}-${net}`] = result;
                    });
                } else {
                    // Comportement classique : supprimer par réseau
                    const deleteResults = await publicationService.delete(
                        userId,
                        parseInt(publicationId),
                        [network]
                    );
                    
                    Object.entries(deleteResults).forEach(([net, result]) => {
                        if (result.success) {
                            deletedCount++;
                        }
                        results[`${publicationId}-${net}`] = result;
                    });
                }
            } catch (error) {
                console.error(`Error deleting publication ${del.publicationId}:`, error);
                results[`${del.publicationId}-${del.network}`] = {
                        success: false,
                        error: error.message
                    };
            }
        }
        
        // Message d'erreur explicite si aucune suppression n'a réussi
        const firstError = Object.values(results).find(r => r && r.error);
        const errorMessage = firstError ? firstError.error : 'Erreur lors de la suppression';
        
        res.json({
            success: deletedCount > 0,
            deletedCount: deletedCount,
            results: results,
            error: deletedCount > 0 ? undefined : errorMessage
        });
        
    } catch (error) {
        console.error('Erreur lors de la suppression:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/publications/history
 * Récupère l'historique des publications
 * Paramètre optionnel: pageType ('history', 'statistics', 'delete')
 * - history: retourne tout (succès, échecs, en attente)
 * - statistics: retourne seulement les publications réussies (status='published')
 * - delete: retourne seulement les publications réussies (status='published')
 */
router.get('/history', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const { status, network, search, limit = 50, offset = 0, pageType = 'history', publicationId } = req.query;

        let effectiveStatus = status;
        if (pageType === 'statistics' || pageType === 'delete') {
            effectiveStatus = 'published';
        }
        
        const history = await publicationService.getPublicationHistory(userId, {
            status: effectiveStatus,
            network,
            search,
            limit: parseInt(limit),
            offset: parseInt(offset),
            publicationId: publicationId || undefined
        });
        
        res.json({
            success: true,
            publications: history
        });
        
    } catch (error) {
        console.error('Erreur lors de la récupération de l\'historique:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * PUT /api/publications/:publicationId
 * Modifie une publication (si le réseau le permet)
 * Conforme au cahier des charges Section 6.5
 */
router.put('/:publicationId', requireWaawUser, upload.fields([
    { name: 'images', maxCount: 10 },
    { name: 'videos', maxCount: 5 }
]), async (req, res) => {
    try {
        const userId = req.waawUserId;
        const { publicationId } = req.params;
        const text = req.body.text || '';
        const title = req.body.title || '';
        const networks = JSON.parse(req.body.networks || '[]');
        
        if (networks.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'Au moins un réseau social doit être sélectionné'
            });
        }
        
        // Traiter les fichiers uploadés
        const uploadDir = ensureUploadsDir();
        const images = (req.files?.images || []).map(file => ({
            buffer: file.buffer,
            originalname: file.originalname,
            mimetype: file.mimetype,
            size: file.size,
            path: persistMemoryFile(file, uploadDir)
        }));
        
        const videos = (req.files?.videos || []).map(file => ({
            buffer: file.buffer,
            originalname: file.originalname,
            mimetype: file.mimetype,
            size: file.size,
            path: persistMemoryFile(file, uploadDir)
        }));
        
        const results = await publicationService.modifyPublication(
            userId,
            parseInt(publicationId),
            { text, title, images, videos },
            networks
        );
        
        const successCount = Object.values(results).filter(r => r.success).length;
        
        res.json({
            success: successCount > 0,
            results: results,
            summary: {
                total: networks.length,
                success: successCount,
                failed: networks.length - successCount
            }
        });
        
    } catch (error) {
        console.error('Erreur lors de la modification:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * POST /api/publications/:publicationId/retry
 * Relance les publications échouées
 * Conforme au cahier des charges Section 5.4
 */
router.post('/:publicationId/retry', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const { publicationId } = req.params;
        const { networks = [] } = req.body;
        
        if (networks.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'Au moins un réseau social doit être sélectionné'
            });
        }
        
        // Vérifier que la publication existe et est bien en échec avant de relancer
        const publicationCheck = await query(
            `SELECT p.status, pn.status as network_status, pn.social_post_id, pn.social_network_id, sn.name as network_name
             FROM publications p
             LEFT JOIN publication_networks pn ON p.id = pn.publication_id
             LEFT JOIN social_networks sn ON pn.social_network_id = sn.id
             WHERE p.id = @publicationId AND p.user_id = @userId
             AND sn.name IN (${networks.map((_, i) => `@networkName${i}`).join(',')})`,
            {
                publicationId: parseInt(publicationId),
                userId: userId,
                ...networks.reduce((params, name, i) => {
                    params[`networkName${i}`] = name;
                    return params;
                }, {})
            }
        );
        
        if (publicationCheck.recordset.length === 0) {
            return res.status(404).json({
                success: false,
                error: 'Publication non trouvée ou aucun réseau correspondant'
            });
        }
        
        // Vérifier qu'il y a au moins un réseau en échec à relancer
        const failedNetworks = publicationCheck.recordset.filter(row => 
            row.network_status === 'failed' && 
            networks.includes(row.network_name)
        );
        
        if (failedNetworks.length === 0) {
            // Vérifier si les publications sont déjà en cours ou publiées
            const pendingOrPublished = publicationCheck.recordset.filter(row => 
                (row.network_status === 'pending' || row.network_status === 'processing' || row.network_status === 'published') &&
                networks.includes(row.network_name)
            );
            
            if (pendingOrPublished.length > 0) {
                return res.status(400).json({
                    success: false,
                    error: 'Ces publications sont déjà en cours de traitement ou ont déjà réussi. Impossible de les relancer.'
                });
            }
            
            return res.status(400).json({
                success: false,
                error: 'Aucune publication échouée à relancer pour les réseaux sélectionnés'
            });
        }
        
        // Utiliser directement publicationQueue.retryPublication qui gère les délais de rate limit
        const result = await publicationQueue.retryPublication(
            userId,
            parseInt(publicationId),
            networks
        );
        
        // Vérifier si des délais ont été ajoutés (rate limit)
        const hasDelays = Object.values(result.jobIds || {}).some(jobId => jobId !== null);
        
        res.json({
            success: true,
            jobIds: result.jobIds || {},
            publicationId: result.publicationId,
            message: hasDelays 
                ? 'Publications relancées. Si un rate limit était détecté, un délai a été ajouté automatiquement.'
                : 'Publications relancées, traitement en cours'
        });
        
    } catch (error) {
        console.error('Erreur lors de la relance:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/publications/jobs/:jobId
 * Récupère le statut d'un job de publication
 */
router.get('/jobs/:jobId', async (req, res) => {
    try {
        const { jobId } = req.params;
        const status = await publicationQueue.getJobStatus(jobId);
        
        if (!status) {
            return res.status(404).json({
                success: false,
                error: 'Job non trouvé'
            });
        }
        
        res.json({
            success: true,
            data: status
        });
        
    } catch (error) {
        console.error('Erreur lors de la récupération du statut:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/publications/queue/status
 * Récupère le statut de la queue
 */
router.get('/queue/status', async (req, res) => {
    try {
        const status = await publicationQueue.getQueueStatus();
        res.json({
            success: true,
            data: status
        });
    } catch (error) {
        console.error('Erreur lors de la récupération du statut de la queue:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/publications/analytics/bulk
 * Récupère les analytics sauvegardées pour plusieurs publications (ids=1,2,3).
 * Utilisé par la page Statistiques pour afficher les tableaux par réseau et la comparaison.
 */
router.get('/analytics/bulk', async (req, res) => {
    try {
        const idsParam = req.query.ids;
        if (!idsParam || typeof idsParam !== 'string') {
            return res.status(400).json({
                success: false,
                error: 'Paramètre ids requis (ex: ids=1,2,3)'
            });
        }
        const ids = idsParam.split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n) && n > 0);
        if (ids.length === 0) {
            return res.json({ success: true, analyticsByPublication: {} });
        }
        if (ids.length > 100) {
            return res.status(400).json({
                success: false,
                error: 'Maximum 100 publications par requête'
            });
        }
        const analyticsByPublication = {};
        for (const id of ids) {
            try {
                const analytics = await analyticsService.getSavedAnalytics(id);
                analyticsByPublication[id] = analytics || {};
            } catch (err) {
                console.error(`[analytics/bulk] Erreur pour publication ${id}:`, err);
                analyticsByPublication[id] = {};
            }
        }
        res.json({
            success: true,
            analyticsByPublication
        });
    } catch (error) {
        console.error('Erreur lors de la récupération des analytics en masse:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/publications/:publicationId/analytics
 * Récupère les métriques d'une publication
 * Si refresh=true, récupère en temps réel depuis les APIs
 * Sinon, récupère les métriques sauvegardées, et si elles sont vides ou anciennes (> 1h), récupère en temps réel
 */
router.get('/:publicationId/analytics', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const { publicationId } = req.params;
        const { refresh = false } = req.query;
        
        let analytics;
        
        if (refresh === 'true') {
            // Récupérer les métriques en temps réel depuis les APIs
            analytics = await analyticsService.getPublicationAnalytics(userId, parseInt(publicationId));
        } else {
            // Récupérer les métriques sauvegardées
            analytics = await analyticsService.getSavedAnalytics(parseInt(publicationId));
            
            // Si aucune analytics sauvegardée ou si elles sont vides, récupérer en temps réel
            if (!analytics || Object.keys(analytics).length === 0) {
                console.log(`Aucune analytics sauvegardée pour la publication ${publicationId}, récupération en temps réel...`);
                try {
                    analytics = await analyticsService.getPublicationAnalytics(userId, parseInt(publicationId));
                } catch (realTimeError) {
                    console.error('Erreur lors de la récupération en temps réel:', realTimeError);
                    // Continuer avec analytics vide plutôt que d'échouer
                    analytics = {};
                }
            } else {
                // Vérifier si les analytics sont récentes (moins de 1 heure)
                const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
                let needsRefresh = false;
                
                for (const [networkName, stats] of Object.entries(analytics)) {
                    if (stats.fetchedAt) {
                        const fetchedDate = new Date(stats.fetchedAt);
                        if (fetchedDate < oneHourAgo) {
                            needsRefresh = true;
                            break;
                        }
                    } else {
                        // Si pas de fetchedAt, considérer comme ancien
                        needsRefresh = true;
                        break;
                    }
                }
                
                if (needsRefresh) {
                    console.log(`Analytics anciennes pour la publication ${publicationId}, mise à jour en temps réel...`);
                    try {
                        const freshAnalytics = await analyticsService.getPublicationAnalytics(userId, parseInt(publicationId));
                        // Fusionner avec les anciennes (en cas d'erreur partielle)
                        analytics = { ...analytics, ...freshAnalytics };
                    } catch (refreshError) {
                        console.error('Erreur lors de la mise à jour en temps réel:', refreshError);
                        // Continuer avec les analytics sauvegardées
                    }
                }
            }
        }
        
        res.json({
            success: true,
            analytics: analytics || {}
        });
        
    } catch (error) {
        console.error('Erreur lors de la récupération des analytics:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * Indique si une erreur signifie "post supprimé ou introuvable sur le réseau" (pour la sync)
 */
function isPostNotFoundErrorSync(error) {
    if (!error) return false;
    const status = error.response?.status;
    if (status === 404 || status === 410) return true;
    const msg = (error.message || error.response?.data?.message || '').toLowerCase();
    return /not found|deleted|supprimé|n'existe pas|410|404/.test(msg);
}

/**
 * POST /api/publications/sync-deletions
 * Synchronise les suppressions : vérifie si les publications ont été supprimées sur les réseaux sociaux
 * et met à jour leur statut dans la base de données.
 * Supporte tous les réseaux qui permettent la suppression (Facebook, Instagram, YouTube, Telegram, LinkedIn, Bluesky, etc.)
 * Corps : { network: 'all' | 'bluesky' | ... }
 */
router.post('/sync-deletions', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const { network = 'all' } = req.body;
        
        let sql = `
            SELECT pn.id as publication_network_id, pn.publication_id, pn.social_post_id, sn.name as network_name
            FROM publication_networks pn
            INNER JOIN social_networks sn ON pn.social_network_id = sn.id
            INNER JOIN publications p ON pn.publication_id = p.id
            WHERE p.user_id = @userId 
            AND pn.status = 'published'
            AND pn.social_post_id IS NOT NULL
        `;
        const params = { userId: userId };
        if (network !== 'all') {
            sql += ' AND sn.name = @networkName';
            params.networkName = network;
        }
        const publicationsResult = await query(sql, params);
        const rows = publicationsResult.recordset || [];
        
        const oauthManager = require('../services/oauthManager');
        const publicationAdapterFactory = require('../adapters/publication/publicationAdapterFactory');
        const constraintsService = require('../services/constraintsService');
        
        let syncedCount = 0;
        const results = [];
        
        for (const pub of rows) {
            try {
                const tokenData = await oauthManager.getToken(userId, pub.network_name);
                if (!tokenData) continue;
                
                const constraints = constraintsService.getNetworkConstraints(pub.network_name);
                if (!constraints || !constraints.canDelete) continue;
                
                const adapter = publicationAdapterFactory.getAdapter(pub.network_name);
                let exists = true;
                try {
                    if (typeof adapter.exists === 'function') {
                        exists = await adapter.exists(pub.social_post_id, tokenData.access_token);
                    } else if (typeof adapter.getAnalytics === 'function') {
                        await adapter.getAnalytics(pub.social_post_id, tokenData.access_token);
                        exists = true;
                    }
                } catch (err) {
                    if (isPostNotFoundErrorSync(err)) {
                        exists = false;
                    } else {
                        console.warn(`[sync-deletions] ${pub.network_name} (${pub.social_post_id}):`, err.message);
                        continue;
                    }
                }
                
                if (!exists) {
                    await query(
                        `UPDATE publication_networks
                         SET status = 'deleted', deleted_at = GETDATE(), updated_at = GETDATE()
                         WHERE id = @publicationNetworkId`,
                        { publicationNetworkId: pub.publication_network_id }
                    );
                    syncedCount++;
                    results.push({
                        publicationId: pub.publication_id,
                        network: pub.network_name,
                        postId: pub.social_post_id,
                        action: 'deleted'
                    });
                }
            } catch (err) {
                console.error(`[sync-deletions] Publication ${pub.publication_id} (${pub.network_name}):`, err.message);
            }
        }
        
        res.json({
            success: true,
            syncedCount,
            results
        });
            } catch (error) {
        console.error('Erreur lors de la synchronisation des suppressions:', error);
        res.status(500).json({
            success: false,
            error: error.message || 'Erreur lors de la synchronisation'
        });
    }
});

/**
 * POST /api/publications/:publicationId/restore
 * Restaure un post supprimé (met le statut à 'published')
 */
router.post('/:publicationId/restore', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const { publicationId } = req.params;
        const { network, publicationNetworkId } = req.body;
        
        if (!network && !publicationNetworkId) {
            return res.status(400).json({
                success: false,
                error: 'Network ou publicationNetworkId requis'
            });
        }
        
        // Si on a publicationNetworkId, restaurer directement ce post
        if (publicationNetworkId) {
            await query(
                `UPDATE publication_networks
                 SET status = 'published', deleted_at = NULL, updated_at = GETDATE()
                 WHERE id = @publicationNetworkId AND publication_id = @publicationId`,
                {
                    publicationNetworkId: parseInt(publicationNetworkId),
                    publicationId: parseInt(publicationId)
                }
            );
        } else if (network) {
            // Sinon, restaurer par réseau
            await query(
                `UPDATE publication_networks
                 SET status = 'published', deleted_at = NULL, updated_at = GETDATE()
                 WHERE publication_id = @publicationId 
                 AND social_network_id = (SELECT id FROM social_networks WHERE name = @network)`,
                {
                    publicationId: parseInt(publicationId),
                    network: network
                }
            );
        }
        
        // Mettre à jour le statut global de la publication si nécessaire
        const remainingNetworks = await query(
            `SELECT COUNT(*) as count
             FROM publication_networks
             WHERE publication_id = @publicationId AND status != 'deleted'`,
            { publicationId: parseInt(publicationId) }
        );
        
        if (remainingNetworks.recordset[0].count > 0) {
            await query(
                `UPDATE publications
                 SET status = 'published', updated_at = GETDATE()
                 WHERE id = @publicationId`,
                { publicationId: parseInt(publicationId) }
            );
        }
        
        res.json({
            success: true,
            message: 'Post restauré avec succès'
        });
        
    } catch (error) {
        console.error('Erreur lors de la restauration:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

module.exports = router;

