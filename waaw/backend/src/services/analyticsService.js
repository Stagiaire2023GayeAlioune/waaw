const { query } = require('../config/database');
const publicationAdapterFactory = require('../adapters/publication/publicationAdapterFactory');
const oauthManager = require('./oauthManager');

/**
 * Indique si une erreur renvoyée par un adapter signifie "post supprimé ou introuvable sur le réseau"
 */
function isPostNotFoundError(error) {
    if (!error) return false;
    const status = error.response?.status;
    if (status === 404 || status === 410) return true;
    const msg = (error.message || error.response?.data?.message || error.response?.data?.error || '').toLowerCase();
    return /not found|deleted|supprimé|exist|n'existe pas|410|404/.test(msg);
}

/**
 * Service d'analytics pour récupérer les métriques des publications
 */
class AnalyticsService {
    /**
     * Récupère les métriques d'une publication pour tous les réseaux
     * @param {number} userId - ID de l'utilisateur
     * @param {number} publicationId - ID de la publication
     * @returns {Promise<Object>} - Métriques par réseau
     */
    async getPublicationAnalytics(userId, publicationId) {
        const results = {};
        
        try {
            // Récupérer tous les réseaux où cette publication a été publiée
            // IMPORTANT: On récupère publication_network_id (ID de publication_networks) pour l'utiliser dans publication_analytics
            // IMPORTANT: On récupère TOUS les réseaux publiés, même ceux qui n'ont pas encore de stats
            const postResult = await query(
                `SELECT 
                    pn.id as publication_network_id,
                    sn.name as network_name,
                    pn.social_post_id,
                    pn.social_post_url,
                    sn.id as network_id
                 FROM publication_networks pn
                 INNER JOIN social_networks sn ON pn.social_network_id = sn.id
                 WHERE pn.publication_id = @publicationId AND pn.status = 'published'
                 ORDER BY sn.name`,
                {
                    publicationId: publicationId
                }
            );
            
            console.log(`[getPublicationAnalytics] Publication ${publicationId}: ${postResult.recordset.length} post(s) reseau trouve(s)`);
            
            // Traiter chaque ligne publication_networks (une ligne = un post ; plusieurs lignes = plusieurs posts sur le même réseau, ex. Instagram)
            for (const row of postResult.recordset) {
                const networkName = row.network_name;
                let analytics;
                try {
                    const adapter = publicationAdapterFactory.getAdapter(networkName);
                    if (!adapter.getAnalytics || typeof adapter.getAnalytics !== 'function') {
                        analytics = { error: 'Analytics non supportées par ce réseau' };
                    } else {
                        const tokenData = await oauthManager.getToken(userId, networkName);
                        if (!tokenData) {
                            analytics = { error: 'Réseau non connecté' };
                        } else if (!row.social_post_id) {
                            analytics = { error: 'Post ID non disponible' };
                        } else {
                            let analyticsOptions = {};
                            if (networkName.toLowerCase() === 'tumblr' && row.social_post_url && row.social_post_url.includes('tumblr.com')) {
                                try {
                                    const u = new URL(row.social_post_url);
                                    analyticsOptions.tumblr_blog = u.hostname;
                                } catch (_) {
                                    const m = String(row.social_post_url).match(/([a-zA-Z0-9-]+\.tumblr\.com)/);
                                    if (m) analyticsOptions.tumblr_blog = m[1];
                                }
                            }
                            const data = (networkName.toLowerCase() === 'tumblr' && analyticsOptions.tumblr_blog)
                                ? await adapter.getAnalytics(row.social_post_id, tokenData.access_token, analyticsOptions)
                                : await adapter.getAnalytics(row.social_post_id, tokenData.access_token);
                            await this.saveAnalytics(row.publication_network_id, data);
                            analytics = data;
                        }
                    }
                } catch (error) {
                    console.error(`[getPublicationAnalytics] Erreur pour ${networkName} (post ${row.social_post_id}):`, error);
                    if (isPostNotFoundError(error)) {
                        await this.markPublicationNetworkDeleted(row.publication_network_id);
                        continue;
                    }
                    analytics = { error: error.message || 'Erreur lors de la récupération des statistiques' };
                }
                // Plusieurs posts sur le même réseau : retourner un tableau pour ce réseau (chaque post = une entrée dans "Par réseau")
                if (!results[networkName]) {
                    results[networkName] = analytics;
                } else {
                    if (!Array.isArray(results[networkName])) {
                        results[networkName] = [results[networkName]];
                    }
                    results[networkName].push(analytics);
                }
            }
            
            console.log(`[getPublicationAnalytics] Publication ${publicationId}: ${Object.keys(results).length} réseau(x) / ${postResult.recordset.length} post(s) traité(s)`);
            return results;
            
        } catch (error) {
            console.error('[getPublicationAnalytics] Erreur lors de la recuperation des analytics:', error);
            throw error;
        }
    }
    
    /**
     * Sauvegarde les métriques dans la base de données
     * @param {number} publicationNetworkId - ID de publication_networks (pas publication_id ni social_network_id)
     * @param {Object} analytics - Métriques à sauvegarder
     */
    async saveAnalytics(publicationNetworkId, analytics) {
        try {
            // Vérifier si des analytics existent déjà
            const existingResult = await query(
                `SELECT id FROM publication_analytics
                 WHERE publication_network_id = @publicationNetworkId`,
                {
                    publicationNetworkId: publicationNetworkId
                }
            );
            
            if (existingResult.recordset.length > 0) {
                // Mettre à jour
                await query(
                    `UPDATE publication_analytics
                     SET likes_count = @likes,
                         comments_count = @comments,
                         views_count = @views,
                         shares_count = @shares,
                         fetched_at = GETDATE(),
                         updated_at = GETDATE()
                     WHERE publication_network_id = @publicationNetworkId`,
                    {
                        publicationNetworkId: publicationNetworkId,
                        likes: analytics.likes || 0,
                        comments: analytics.comments || 0,
                        views: analytics.views || 0,
                        shares: analytics.shares || 0
                    }
                );
            } else {
                // Insérer
                await query(
                    `INSERT INTO publication_analytics
                     (publication_network_id, likes_count, comments_count, views_count, shares_count, fetched_at, created_at, updated_at)
                     VALUES (@publicationNetworkId, @likes, @comments, @views, @shares, GETDATE(), GETDATE(), GETDATE())`,
                    {
                        publicationNetworkId: publicationNetworkId,
                        likes: analytics.likes || 0,
                        comments: analytics.comments || 0,
                        views: analytics.views || 0,
                        shares: analytics.shares || 0
                    }
                );
            }
            
        } catch (error) {
            console.error('Erreur lors de la sauvegarde des analytics:', error);
            // Ne pas faire échouer la récupération des analytics
        }
    }

    /**
     * Marque un post (ligne publication_networks) comme supprimé.
     * Utilisé quand le post a été supprimé sur le réseau ou n'existe plus (404).
     * Le post n'apparaîtra plus dans l'historique ni dans les statistiques.
     * @param {number} publicationNetworkId - ID de publication_networks
     */
    async markPublicationNetworkDeleted(publicationNetworkId) {
        try {
            await query(
                `UPDATE publication_networks
                 SET status = 'deleted', deleted_at = GETDATE(), updated_at = GETDATE()
                 WHERE id = @publicationNetworkId`,
                { publicationNetworkId }
            );
            console.log(`[AnalyticsService] Post marqué supprimé (publication_network_id=${publicationNetworkId})`);
        } catch (err) {
            console.error('[AnalyticsService] Erreur marquage supprimé:', err);
        }
    }
    
    /**
     * Récupère les analytics sauvegardés depuis la base de données
     */
    async getSavedAnalytics(publicationId) {
        try {
            // Récupérer TOUS les réseaux publiés pour cette publication
            // Même ceux qui n'ont pas encore de stats sauvegardées
            const allNetworksResult = await query(
                `SELECT 
                    sn.name as network_name,
                    pn.id as publication_network_id
                 FROM publication_networks pn
                 INNER JOIN social_networks sn ON pn.social_network_id = sn.id
                 WHERE pn.publication_id = @publicationId AND pn.status = 'published'
                 ORDER BY sn.name`,
                {
                    publicationId: publicationId
                }
            );
            
            // Récupérer les stats sauvegardées (une ligne par publication_network_id, uniquement posts encore publiés)
            const statsResult = await query(
                `SELECT 
                    pn.id as publication_network_id,
                    sn.name as network_name,
                    pa.likes_count,
                    pa.comments_count,
                    pa.views_count,
                    pa.shares_count,
                    pa.impressions,
                    pa.clicks,
                    pa.engagement_rate,
                    pa.fetched_at,
                    pa.updated_at
                 FROM publication_analytics pa
                 INNER JOIN publication_networks pn ON pa.publication_network_id = pn.id
                 INNER JOIN social_networks sn ON pn.social_network_id = sn.id
                 WHERE pn.publication_id = @publicationId AND pn.status = 'published'`,
                {
                    publicationId: publicationId
                }
            );
            
            const statsByPnId = {};
            for (const row of statsResult.recordset) {
                statsByPnId[row.publication_network_id] = {
                    likes: row.likes_count,
                    comments: row.comments_count,
                    views: row.views_count,
                    shares: row.shares_count,
                    reach: row.impressions,
                    clicks: row.clicks,
                    engagement_rate: row.engagement_rate,
                    lastUpdated: row.updated_at,
                    fetchedAt: row.fetched_at
                };
            }
            
            // Construire le résultat : un élément par post (ordre allNetworksResult), tableaux par réseau si plusieurs posts
            const analytics = {};
            for (const row of allNetworksResult.recordset) {
                const networkName = row.network_name;
                const stats = statsByPnId[row.publication_network_id] || { error: 'Statistiques non encore récupérées' };
                if (!analytics[networkName]) {
                    analytics[networkName] = stats;
                } else {
                    if (!Array.isArray(analytics[networkName])) {
                        analytics[networkName] = [analytics[networkName]];
                    }
                    analytics[networkName].push(stats);
                }
            }
            
            console.log(`[getSavedAnalytics] Publication ${publicationId}: ${Object.keys(analytics).length} réseau(x) trouvé(s) (${Object.keys(statsByPnId).length} avec stats)`);
            
            return analytics;
            
        } catch (error) {
            console.error('Erreur lors de la recuperation des analytics sauvegardes:', error);
            throw error;
        }
    }
}

module.exports = new AnalyticsService();

