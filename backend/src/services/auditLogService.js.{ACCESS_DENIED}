const { query } = require('../config/database');

/**
 * Service de logs d'audit
 * Conforme au cahier des charges Section 8.2
 * Enregistre toutes les actions importantes pour traçabilité
 */
class AuditLogService {
    /**
     * Enregistre une action dans les logs d'audit
     * @param {number} userId - ID de l'utilisateur
     * @param {string} action - Type d'action (oauth_connect, publish, delete, etc.)
     * @param {string} resourceType - Type de ressource (network, publication, etc.)
     * @param {number} resourceId - ID de la ressource
     * @param {Object} details - Détails supplémentaires
     */
    async logAction(userId, action, resourceType = null, resourceId = null, details = {}) {
        try {
            // Vérifier que resourceType est une chaîne valide
            const validResourceType = resourceType && typeof resourceType === 'string' ? resourceType : null;
            
            // Déterminer quel champ utiliser selon le type de ressource
            let targetUserId = null;
            let targetPublicationId = null;
            
            if (resourceId) {
                if (validResourceType === 'publication') {
                    // Si c'est une publication, utiliser target_publication_id
                    targetPublicationId = resourceId;
                } else if (validResourceType === 'user' || validResourceType === 'network') {
                    // Si c'est un utilisateur ou un réseau, on peut mettre dans target_user_id
                    // Mais pour les réseaux, on ne met rien dans target_user_id
                    if (validResourceType === 'user') {
                        targetUserId = resourceId;
                    }
                }
                // Pour les autres types, on ne met rien dans les champs target
            }
            
            // Utiliser la structure de la table admin_actions
            await query(
                `INSERT INTO admin_actions 
                 (admin_user_id, action_type, target_user_id, target_publication_id, details, created_at)
                 VALUES (@adminUserId, @actionType, @targetUserId, @targetPublicationId, @details, GETDATE())`,
                {
                    adminUserId: userId,
                    actionType: action,
                    targetUserId: targetUserId,
                    targetPublicationId: targetPublicationId,
                    details: JSON.stringify({
                        resourceType: validResourceType,
                        resourceId: resourceId,
                        ...details
                    })
                }
            );
        } catch (error) {
            // Ne pas faire échouer l'action principale si le log échoue
            console.error('Erreur lors de l\'enregistrement du log d\'audit:', error);
        }
    }
    
    /**
     * Récupère les logs d'audit
     * @param {Object} filters - Filtres (userId, action, date, etc.)
     * @returns {Promise<Array>} - Liste des logs
     */
    async getAuditLogs(filters = {}) {
        try {
            let sqlQuery = `
                SELECT 
                    aa.id,
                    aa.admin_user_id as user_id,
                    u.email as user_email,
                    aa.action_type,
                    aa.target_user_id,
                    aa.target_publication_id,
                    aa.details,
                    aa.created_at
                FROM admin_actions aa
                LEFT JOIN users u ON aa.admin_user_id = u.id
                WHERE 1=1
            `;
            
            const params = {};
            
            if (filters.userId) {
                sqlQuery += ' AND aa.admin_user_id = @userId';
                params.userId = filters.userId;
            }
            
            if (filters.actionType) {
                sqlQuery += ' AND aa.action_type = @actionType';
                params.actionType = filters.actionType;
            }
            
            if (filters.resourceType) {
                // resourceType est stocké dans details, on doit parser JSON
                sqlQuery += ' AND JSON_VALUE(aa.details, \'$.resourceType\') = @resourceType';
                params.resourceType = filters.resourceType;
            }
            
            if (filters.startDate) {
                sqlQuery += ' AND aa.created_at >= @startDate';
                params.startDate = filters.startDate;
            }
            
            if (filters.endDate) {
                sqlQuery += ' AND aa.created_at <= @endDate';
                params.endDate = filters.endDate;
            }
            
            sqlQuery += ' ORDER BY aa.created_at DESC';
            
            if (filters.limit) {
                sqlQuery += ` OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`;
                params.offset = filters.offset || 0;
                params.limit = filters.limit;
            }
            
            const result = await query(sqlQuery, params);
            
            return result.recordset.map(row => {
                const details = row.details ? JSON.parse(row.details) : {};
                return {
                    id: row.id,
                    userId: row.user_id,
                    userEmail: row.user_email,
                    actionType: row.action_type,
                    targetUserId: row.target_user_id,
                    targetPublicationId: row.target_publication_id,
                    resourceType: details.resourceType || null,
                    resourceId: details.resourceId || null,
                    details: details,
                    createdAt: row.created_at
                };
            });
            
        } catch (error) {
            console.error('Erreur lors de la récupération des logs:', error);
            throw error;
        }
    }
}

module.exports = new AuditLogService();

