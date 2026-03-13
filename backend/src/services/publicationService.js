const { query } = require('../config/database');
const { decrypt } = require('../utils/encryption');
const publicationAdapterFactory = require('../adapters/publication/publicationAdapterFactory');
const constraintsService = require('./constraintsService');
const oauthManager = require('./oauthManager');
const publicationQueue = require('./publicationQueue');
const auditLogService = require('./auditLogService');

/**
 * Service de publication sur les réseaux sociaux
 * Gère la publication, la validation, et le stockage dans la base de données
 */
class PublicationService {
    /**
     * Publie un contenu sur plusieurs réseaux sociaux (utilise la queue asynchrone)
     * Conforme au cahier des charges Section 5.4 - Workers asynchrones
     * @param {number} userId - ID de l'utilisateur
     * @param {Object} content - { text, title?, images: [], videos: [] }
     * @param {Array<string>} networkNames - Liste des réseaux où publier
     * @param {Object} options - Options supplémentaires par réseau
     * @param {boolean} async - Si true, utilise la queue (par défaut true)
     * @returns {Promise<Object>} - Résultats de publication par réseau ou job IDs
     */
    async publish(userId, content, networkNames, options = {}, async = true) {
        // Filtrer le contenu pour chaque réseau (ignorer les médias non supportés)
        // Le filtrage est déjà fait dans la route, mais on peut le refaire ici pour sécurité
        // Note: filteredContentByNetwork peut être passé depuis la route
        const filteredContentByNetwork = content.filteredContentByNetwork || {};
        
        // Valider les contraintes : tout le contenu doit être accepté par TOUS les réseaux sélectionnés
        const validation = constraintsService.validatePublicationPack(content, networkNames);

        if (!validation.valid && validation.errors.length > 0) {
            const errorDetails = validation.errors.map((err, index) => `${index + 1}. ${err}`).join('\n');
            let errorMessage = `PUBLICATION BLOQUÉE : le contenu ne respecte pas les contraintes d'au moins un réseau sélectionné.\n\n${errorDetails}`;
            if (validation.byNetwork) {
                const networkDetails = Object.entries(validation.byNetwork)
                    .filter(([_, v]) => !v.valid)
                    .map(([network, v]) => `\n${network.toUpperCase()}:\n${(v.errors || []).map(e => `  - ${e}`).join('\n')}`)
                    .join('\n');
                if (networkDetails) {
                    errorMessage += `\n\nDétails par réseau :${networkDetails}`;
                }
            }
            throw new Error(errorMessage);
        }
        
        // Log d'audit
        await auditLogService.logAction(userId, 'publish', 'publication', null, {
            networks: networkNames,
            hasText: !!content.text,
            imageCount: content.images?.length || 0,
            videoCount: content.videos?.length || 0
        });
        
        // Utiliser la queue asynchrone (conforme au cahier des charges)
        if (async) {
            const { jobIds, publicationId } = await publicationQueue.queuePublication(userId, content, networkNames, options);
            return {
                async: true,
                jobIds,
                publicationId,
                message: 'Publications mises en queue, traitement en cours'
            };
        }
        
        // Mode synchrone (pour tests ou cas spéciaux)
        const results = {};
        for (const networkName of networkNames) {
            try {
                const tokenData = await oauthManager.getToken(userId, networkName);
                if (!tokenData) {
                    results[networkName] = {
                        success: false,
                        error: 'Réseau non connecté'
                    };
                    continue;
                }
                
                const adapter = publicationAdapterFactory.getAdapter(networkName);
                const publicationContent = {
                    ...content,
                    accessToken: tokenData.access_token
                };
                
                const result = await adapter.publish(publicationContent, options[networkName] || {});
                
                if (result.success) {
                    await this.savePublication(userId, networkName, content, result);
                }
                
                results[networkName] = result;
                
            } catch (error) {
                console.error(`Erreur lors de la publication sur ${networkName}:`, error);
                results[networkName] = {
                    success: false,
                    error: error.message
                };
            }
        }
        
        return results;
    }
    
    /**
     * Modifie une publication existante (si le réseau le permet)
     * Conforme au cahier des charges Section 6.5
     */
    async modifyPublication(userId, publicationId, newContent, networkNames) {
        // Log d'audit
        await auditLogService.logAction(userId, 'modify', 'publication', publicationId, {
            networks: networkNames
        });
        
        const results = {};
        
        for (const networkName of networkNames) {
            try {
                // Vérifier si le réseau supporte la modification
                const adapter = publicationAdapterFactory.getAdapter(networkName);
                if (!adapter.modify) {
                    results[networkName] = {
                        success: false,
                        error: 'La modification n\'est pas disponible pour ce réseau'
                    };
                    continue;
                }
                
                // Récupérer le token
                const tokenData = await oauthManager.getToken(userId, networkName);
                if (!tokenData) {
                    results[networkName] = {
                        success: false,
                        error: 'Réseau non connecté'
                    };
                    continue;
                }
                
                // Récupérer l'ID du post social
                const postResult = await query(
                    `SELECT pn.social_post_id, pn.social_network_id
                     FROM publication_networks pn
                     INNER JOIN social_networks sn ON pn.social_network_id = sn.id
                     WHERE pn.publication_id = @publicationId AND sn.name = @networkName`,
                    {
                        publicationId: publicationId,
                        networkName: networkName
                    }
                );
                
                if (postResult.recordset.length === 0) {
                    results[networkName] = {
                        success: false,
                        error: 'Publication non trouvée pour ce réseau'
                    };
                    continue;
                }
                
                const socialPostId = postResult.recordset[0].social_post_id;
                
                // Modifier via l'adapter
                const result = await adapter.modify(socialPostId, newContent, tokenData.access_token);
                
                if (result.success) {
                    // Mettre à jour dans la base
                    await query(
                        `UPDATE publications
                         SET text_content = @textContent, updated_at = GETDATE()
                         WHERE id = @publicationId`,
                        {
                            publicationId: publicationId,
                            textContent: newContent.text || null
                        }
                    );
                }
                
                results[networkName] = result;
                
            } catch (error) {
                console.error(`Erreur lors de la modification sur ${networkName}:`, error);
                results[networkName] = {
                    success: false,
                    error: error.message
                };
            }
        }
        
        return results;
    }
    
    /**
     * Relance les publications échouées
     * Conforme au cahier des charges Section 5.4
     */
    async retryFailedPublications(userId, publicationId, networkNames) {
        // Log d'audit
        await auditLogService.logAction(userId, 'retry', 'publication', publicationId, {
            networks: networkNames
        });
        
        return await publicationQueue.retryPublication(userId, publicationId, networkNames);
    }
    
    /**
     * Sauvegarde une publication dans la base de données
     * NOTE: Dans la nouvelle architecture, cette méthode n'est plus utilisée car
     * les publications sont créées directement dans la route /publish
     * Gardée pour compatibilité avec l'ancien code
     */
    async savePublication(userId, networkName, content, result) {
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
            
            // Insérer la publication (sans publication_batch_id pour compatibilité ancien format)
            const publicationResult = await query(
                `INSERT INTO publications (user_id, text_content, title, created_at, updated_at)
                 OUTPUT INSERTED.id
                 VALUES (@userId, @textContent, @title, GETDATE(), GETDATE())`,
                {
                    userId: userId,
                    textContent: content.text || null,
                    title: content.title || null
                }
            );
            
            const publicationId = publicationResult.recordset[0].id;
            
            // Insérer le lien avec le réseau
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
            
            // Insérer les médias si présents
            if (content.images && content.images.length > 0) {
                for (let i = 0; i < content.images.length; i++) {
                    const image = content.images[i];
                    await query(
                        `INSERT INTO publication_media (publication_id, media_type, file_url, file_path, file_name, file_size, mime_type, display_order, created_at)
                         VALUES (@publicationId, 'image', @fileUrl, @filePath, @fileName, @fileSize, @mimeType, @displayOrder, GETDATE())`,
                        {
                            publicationId: publicationId,
                            fileUrl: image.url || null,
                            filePath: image.path || null,
                            fileName: image.name || image.originalname || null,
                            fileSize: image.size || null,
                            mimeType: image.mimetype || image.type || null,
                            displayOrder: i
                        }
                    );
                }
            }
            
            if (content.videos && content.videos.length > 0) {
                for (let i = 0; i < content.videos.length; i++) {
                    const video = content.videos[i];
                    await query(
                        `INSERT INTO publication_media (publication_id, media_type, file_url, file_path, file_name, file_size, mime_type, display_order, created_at)
                         VALUES (@publicationId, 'video', @fileUrl, @filePath, @fileName, @fileSize, @mimeType, @displayOrder, GETDATE())`,
                        {
                            publicationId: publicationId,
                            fileUrl: video.url || null,
                            filePath: video.path || null,
                            fileName: video.name || video.originalname || null,
                            fileSize: video.size || null,
                            mimeType: video.mimetype || video.type || null,
                            displayOrder: i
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
     * Supprime une publication sur un ou plusieurs réseaux
     */
    async delete(userId, publicationId, networkNames, options = {}) {
        const results = {};
        const { publicationNetworkId } = options; // ID spécifique du post à supprimer
        
        for (const networkName of networkNames) {
            try {
                // Récupérer le token
                const tokenData = await oauthManager.getToken(userId, networkName);
                if (!tokenData) {
                    results[networkName] = {
                        success: false,
                        error: 'Réseau non connecté'
                    };
                    continue;
                }
                
                // Récupérer l'ID du post social depuis la base
                // Si publicationNetworkId est fourni, cibler ce post précis (plusieurs posts possibles par réseau)
                let postResult;
                if (publicationNetworkId) {
                    postResult = await query(
                        `SELECT pn.social_post_id, pn.social_network_id, pn.id as publication_network_id, pn.social_post_url
                         FROM publication_networks pn
                         INNER JOIN social_networks sn ON pn.social_network_id = sn.id
                         WHERE pn.id = @publicationNetworkId 
                         AND pn.publication_id = @publicationId
                         AND sn.name = @networkName`,
                        {
                            publicationNetworkId: parseInt(publicationNetworkId),
                            publicationId: publicationId,
                            networkName: networkName
                        }
                    );
                } else {
                    postResult = await query(
                        `SELECT TOP 1 pn.social_post_id, pn.social_network_id, pn.id as publication_network_id, pn.social_post_url
                     FROM publication_networks pn
                     INNER JOIN social_networks sn ON pn.social_network_id = sn.id
                         WHERE pn.publication_id = @publicationId 
                         AND sn.name = @networkName
                         AND pn.status != 'deleted'
                         ORDER BY pn.created_at ASC`,
                    {
                        publicationId: publicationId,
                        networkName: networkName
                    }
                );
                }
                
                if (postResult.recordset.length === 0) {
                    results[networkName] = {
                        success: false,
                        error: 'Publication non trouvée pour ce réseau ou déjà supprimée'
                    };
                    continue;
                }
                
                const socialPostId = postResult.recordset[0].social_post_id;
                const postNetworkId = postResult.recordset[0].publication_network_id;
                const finalPublicationNetworkId = publicationNetworkId ? parseInt(publicationNetworkId) : postNetworkId;
                
                // Vérifier si le réseau supporte la suppression
                const constraints = constraintsService.getNetworkConstraints(networkName);
                if (!constraints || !constraints.canDelete) {
                    results[networkName] = {
                        success: false,
                        error: 'La suppression n\'est pas disponible pour ce réseau'
                    };
                    continue;
                }
                
                // Obtenir l'adapter et supprimer
                const adapter = publicationAdapterFactory.getAdapter(networkName);
                
                // Si socialPostId est null, on supprime juste de la base de données
                if (!socialPostId) {
                    await query(
                        `UPDATE publication_networks
                         SET status = 'deleted', deleted_at = GETDATE(), updated_at = GETDATE()
                         WHERE id = @finalPublicationNetworkId`,
                        {
                            finalPublicationNetworkId: finalPublicationNetworkId
                        }
                    );
                    results[networkName] = {
                        success: true,
                        message: 'Publication supprimée de la base de données'
                    };
                    continue;
                }
                
                let deleted = false;
                const deleteOptions = networkName.toLowerCase() === 'instagram' && tokenData.login_provider === 'facebook'
                    ? { use_facebook_api: true }
                    : {};
                if (networkName.toLowerCase() === 'bluesky' && tokenData.dpop_key_pair) {
                    deleteOptions.dpop_key_pair = tokenData.dpop_key_pair;
                }
                // Tumblr : extraire le blog depuis l'URL stockée (ex. https://blog.tumblr.com/post/123 -> blog.tumblr.com)
                if (networkName.toLowerCase() === 'tumblr') {
                    const postUrl = postResult.recordset[0].social_post_url;
                    if (postUrl && postUrl.includes('tumblr.com')) {
                        try {
                            const u = new URL(postUrl);
                            deleteOptions.tumblr_blog = u.hostname;
                        } catch (_) {
                            // fallback: extraire xxx.tumblr.com du texte
                            const m = postUrl.match(/([a-zA-Z0-9-]+\.tumblr\.com)/);
                            if (m) deleteOptions.tumblr_blog = m[1];
                        }
                    }
                }
                try {
                    deleted = await adapter.delete(socialPostId, tokenData.access_token, deleteOptions);
                } catch (adapterErr) {
                    // Si la suppression sur le réseau échoue (ex: post déjà supprimé), marquer quand même en BDD
                    console.warn(`Suppression sur ${networkName} échouée, marquage en base:`, adapterErr.message);
                    deleted = true;
                }
                
                if (deleted) {
                    // Mettre à jour uniquement ce post (WHERE id = row id)
                    await query(
                        `UPDATE publication_networks
                         SET status = 'deleted', deleted_at = GETDATE(), updated_at = GETDATE()
                         WHERE id = @finalPublicationNetworkId`,
                        {
                            finalPublicationNetworkId: finalPublicationNetworkId
                        }
                    );
                    
                    // Si tous les réseaux de la publication sont supprimés, mettre à jour le statut global
                    const remainingNetworks = await query(
                        `SELECT COUNT(*) as count
                         FROM publication_networks
                         WHERE publication_id = @publicationId AND status != 'deleted'`,
                        { publicationId: publicationId }
                    );
                    
                    if (remainingNetworks.recordset[0].count === 0) {
                        await query(
                            `UPDATE publications
                             SET status = 'deleted', updated_at = GETDATE()
                             WHERE id = @publicationId`,
                            { publicationId: publicationId }
                        );
                    }
                }
                
                results[networkName] = {
                    success: deleted,
                    message: deleted ? 'Publication supprimée avec succès' : 'Erreur lors de la suppression'
                };
                
            } catch (error) {
                console.error(`Erreur lors de la suppression sur ${networkName}:`, error);
                results[networkName] = {
                    success: false,
                    error: error.message
                };
            }
        }
        
        return results;
    }
    
    /**
     * Récupère l'historique des publications d'un utilisateur
     */
    async getHistory(userId, limit = 50, offset = 0) {
        try {
            const result = await query(
                `SELECT 
                    p.id,
                    p.text_content,
                    p.created_at,
                    STRING_AGG(sn.name, ', ') as networks,
                    STRING_AGG(pn.status, ', ') as statuses
                 FROM publications p
                 LEFT JOIN publication_networks pn ON p.id = pn.publication_id
                 LEFT JOIN social_networks sn ON pn.social_network_id = sn.id
                 WHERE p.user_id = @userId
                 GROUP BY p.id, p.text_content, p.created_at
                 ORDER BY p.created_at DESC
                 OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
                {
                    userId: userId,
                    limit: limit,
                    offset: offset
                }
            );
            
            return result.recordset;
            
        } catch (error) {
            console.error('Erreur lors de la récupération de l\'historique:', error);
            throw error;
        }
    }
    
    /**
     * Récupère l'historique des publications avec détails des réseaux
     * @param {number} userId - ID de l'utilisateur
     * @param {Object} filters - { status, network, search, limit, offset }
     * @returns {Promise<Array>} - Liste des publications avec réseaux détaillés
     */
    async getPublicationHistory(userId, filters = {}) {
        try {
            // Nouvelle architecture : Chaque publication = un post individuel
            // On récupère toutes les publications avec leurs réseaux (1:1)
            let sql = `
                SELECT 
                    p.id,
                    p.text_content,
                    p.title,
                    p.status,
                    p.created_at,
                    p.published_at,
                    p.updated_at,
                    p.publication_batch_id,
                    p.post_index,
                    p.total_posts,
                    pn.id as publication_network_id,
                    sn.name as network_name,
                    sn.display_name as network_display_name,
                    pn.social_post_id as post_id,
                    pn.social_post_url as post_url,
                    pn.status as network_status,
                    pn.published_at as network_published_at,
                    pn.error_message,
                    pn.created_at as post_created_at
                FROM publications p
                LEFT JOIN publication_networks pn ON pn.publication_id = p.id
                LEFT JOIN social_networks sn ON sn.id = pn.social_network_id
                WHERE p.user_id = @userId
                AND p.status != 'deleted'
            `;
            
            const params = { userId: userId };
            
            // Filtre par statut (sur publication_networks.status ou publications.status)
            if (filters.status && filters.status !== 'all') {
                if (filters.status === 'deleted' || filters.status === 'trash') {
                    sql += ' AND p.status = @status';
                    params.status = 'deleted';
                } else {
                    sql += ' AND (pn.status = @status OR (pn.status IS NULL AND p.status = @status))';
                    params.status = filters.status;
                }
            }
            
            // Filtre par réseau
            if (filters.network && filters.network !== 'all') {
                sql += ' AND sn.name = @network';
                params.network = filters.network;
            }
            
            if (filters.search) {
                sql += ' AND p.text_content LIKE @search';
                params.search = `%${filters.search}%`;
            }

            // Un ou plusieurs IDs (ex. "7100" ou "7100,7101,7102" pour le suivi d'un batch)
            if (filters.publicationId) {
                const raw = String(filters.publicationId).trim();
                const ids = raw.split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n));
                if (ids.length === 1) {
                    sql += ' AND p.id = @publicationId';
                    params.publicationId = ids[0];
                } else if (ids.length > 1) {
                    sql += ` AND p.id IN (${ids.map((_, i) => `@pubId${i}`).join(',')})`;
                    ids.forEach((id, i) => { params[`pubId${i}`] = id; });
                }
            }
            
            sql += ' ORDER BY p.created_at DESC';
            
            if (filters.limit) {
                sql += ` OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`;
                params.offset = filters.offset || 0;
                params.limit = filters.limit;
            }
            
            const result = await query(sql, params);
            const rows = result.recordset;
            
            // Grouper par publication_id : une publication peut avoir plusieurs lignes publication_networks
            // (ex. Instagram : plusieurs posts = plusieurs lignes pour le même réseau)
            const byPublicationId = {};
            for (const row of rows) {
                const pid = row.id;
                if (!byPublicationId[pid]) {
                    byPublicationId[pid] = { row, networks: [] };
                }
                if (row.network_name) {
                    let postUrl = row.post_url;
                    // LinkedIn : URL directe au format feed/update/URN pour éviter "Un problème est survenu" (surtout pour les vidéos)
                    if (row.network_name === 'linkedin' && row.post_id) {
                        const urn = String(row.post_id).startsWith('urn:') ? row.post_id : `urn:li:ugcPost:${row.post_id}`;
                        postUrl = 'https://www.linkedin.com/feed/update/' + encodeURIComponent(urn);
                    }
                    // Tumblr : corriger les URLs type "blog view" qui n'ouvrent pas le post (rebuild canonique blog.tumblr.com/post/ID)
                    if (row.network_name.toLowerCase() === 'tumblr' && row.post_id) {
                        const tid = String(row.post_id);
                        const canonicalTumblr = /^https?:\/\/[^/]+\.tumblr\.com\/post\/[\d]+/.test(postUrl || '');
                        if (!canonicalTumblr && tid) {
                            let blogSegment = null;
                            let idFromUrl = null;
                            if (postUrl) {
                                const blogView = postUrl.match(/tumblr\.com\/blog\/view\/([^/?#]+)(?:\/([\d]+))?/i);
                                const subdomain = postUrl.match(/([a-zA-Z0-9-]+)\.tumblr\.com/);
                                if (blogView) {
                                    blogSegment = blogView[1];
                                    idFromUrl = blogView[2];
                                } else if (subdomain) {
                                    blogSegment = subdomain[1];
                                }
                            }
                            if (blogSegment) {
                                postUrl = `https://${blogSegment}.tumblr.com/post/${idFromUrl || tid}`;
                            }
                            // si pas de segment (URL manquante ou invalide), on garde postUrl tel quel
                        }
                    }
                    byPublicationId[pid].networks.push({
                        id: row.publication_network_id,
                        name: row.network_name,
                        display_name: row.network_display_name,
                        post_id: row.post_id,
                        post_url: postUrl,
                        status: row.network_status || 'pending',
                        published_at: row.network_published_at,
                        error_message: row.error_message,
                        post_created_at: row.post_created_at
                    });
                }
            }
            
            const publications = [];
            for (const pubId of Object.keys(byPublicationId)) {
                const { row, networks } = byPublicationId[pubId];
                
                const mediaResult = await query(
                    `SELECT 
                        id,
                        media_type,
                        file_path,
                        file_url,
                        file_name,
                        file_size,
                        mime_type,
                        display_order
                     FROM publication_media
                     WHERE publication_id = @publicationId
                     ORDER BY media_type, display_order`,
                    { publicationId: row.id }
                );
                
                const allMedia = mediaResult.recordset.map(m => ({
                    id: m.id,
                    media_type: m.media_type,
                    file_path: m.file_path,
                    file_url: m.file_url,
                    file_name: m.file_name,
                    file_size: m.file_size,
                    mime_type: m.mime_type,
                    display_order: m.display_order
                }));
                
                const firstNetwork = networks[0] || null;
                const publication = {
                    id: row.id,
                    text_content: row.text_content,
                    title: row.title,
                    status: firstNetwork?.status || row.status || 'pending',
                    created_at: row.created_at,
                    published_at: firstNetwork?.published_at || row.published_at,
                    updated_at: row.updated_at,
                    publication_batch_id: row.publication_batch_id,
                    post_index: row.post_index,
                    total_posts: row.total_posts,
                    media: allMedia,
                    network: firstNetwork,
                    networks
                };
                publications.push(publication);
            }
            
            // Trier par date de création décroissante (les clés peuvent être dans un ordre arbitraire)
            publications.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
            
            const totalPosts = rows.filter(r => r.network_name).length;
            // Log réduit : éviter le spam lors du polling (toutes les 2s). Activer DEBUG_PUBLICATION_HISTORY=1 pour voir les logs
            if (process.env.DEBUG_PUBLICATION_HISTORY === '1') {
                console.log(`[getPublicationHistory] ${rows.length} ligne(s) SQL -> ${publications.length} publication(s), ${totalPosts} post(s) reseau`);
            }
            
            // Appliquer le filtre de statut
            // Dans la nouvelle architecture : 1 publication = 1 post, donc le statut est directement celui du réseau
            const includeDeleted = filters.status === 'deleted' || filters.status === 'trash';
            
            let filteredPublications = publications;
            
            // Filtrer par statut
            if (filters.status && filters.status !== 'all' && !includeDeleted) {
                const beforeFilter = filteredPublications.length;
                filteredPublications = filteredPublications.filter(pub => {
                    const status = pub.status?.toLowerCase();
                    const filterStatus = filters.status.toLowerCase();
                    
                    let matches = false;
                    if (filterStatus === 'active') {
                        matches = status === 'published' || status === 'publishing';
                    } else if (filterStatus === 'published') {
                        matches = status === 'published';
                    } else if (filterStatus === 'publishing') {
                        matches = status === 'publishing' || status === 'pending';
                    } else if (filterStatus === 'failed') {
                        matches = status === 'failed';
                    } else {
                        matches = status === filterStatus;
                    }
                    
                    return matches;
                });
                console.log(`[getPublicationHistory] Filtre '${filters.status}': ${beforeFilter} -> ${filteredPublications.length} publications`);
            }
            
            // Filtrer les publications supprimées
            return filteredPublications.filter(pub => {
                if (includeDeleted) {
                    // Pour la corbeille, inclure les publications supprimées
                    return pub.status === 'deleted' || (pub.network && pub.network.status === 'deleted');
                }
                
                // Exclure les publications supprimées
                if (pub.status === 'deleted' || (pub.network && pub.network.status === 'deleted')) {
                    return false;
                }
                
                // IMPORTANT: Garder les publications même si elles n'ont pas de réseaux
                // (cas des anciennes publications qui ont pu être sauvegardées différemment)
                // Si un filtre de réseau est appliqué ET que la publication a des réseaux, filtrer
                // Sinon, garder la publication (ancienne publication sans réseaux)
                if (filters.network && filters.network !== 'all' && pub.networks.length > 0) {
                    // Filtrer par réseau seulement si la publication a des réseaux
                    // Exclure les réseaux supprimés du filtrage
                    const activeNetworks = pub.networks.filter(n => n.status !== 'deleted');
                    const hasMatchingNetwork = activeNetworks.some(n => n.name === filters.network);
                    if (!hasMatchingNetwork) {
                        console.log(`[getPublicationHistory] Publication ${pub.id} exclue: ne correspond pas au filtre réseau '${filters.network}'`);
                        return false;
                    }
                }
                
                // Si la publication n'a pas de réseaux, la garder quand même (ancienne publication)
                if (pub.networks.length === 0) {
                    console.warn(`[getPublicationHistory] ⚠️ Publication ${pub.id} gardée mais SANS réseaux (ancienne publication?)`);
                }
                
                return true;
            });
            
        } catch (error) {
            console.error('Erreur lors de la récupération de l\'historique:', error);
            throw error;
        }
    }
}

module.exports = new PublicationService();

