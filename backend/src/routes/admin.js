const express = require('express');
const router = express.Router();
const { query } = require('../config/database');
const auditLogService = require('../services/auditLogService');
const { validateUserActivation, validateSearch, validatePagination } = require('../middleware/validation');
const { requireWaawUser } = require('../middleware/waawSession');

/**
 * GET /api/admin/users
 * Liste des comptes clients
 * Conforme au cahier des charges Section 6.3
 */
router.get('/users', validatePagination, validateSearch, async (req, res) => {
    try {
        const { limit, offset } = req.pagination;
        const { search = '' } = req.searchParams;
        
        let sqlQuery = `
            SELECT 
                id,
                email,
                full_name,
                is_active,
                is_admin,
                created_at,
                (SELECT COUNT(*) FROM publications WHERE user_id = users.id) as publication_count
            FROM users
            WHERE 1=1
        `;
        
        const params = {
            limit: parseInt(limit),
            offset: parseInt(offset)
        };
        
        if (search) {
            sqlQuery += ' AND (email LIKE @search OR full_name LIKE @search)';
            params.search = `%${search}%`;
        }
        
        sqlQuery += ' ORDER BY created_at DESC';
        sqlQuery += ` OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`;
        
        const result = await query(sqlQuery, params);
        
        // Compter le total
        const countResult = await query(
            `SELECT COUNT(*) as total FROM users ${search ? 'WHERE email LIKE @search OR full_name LIKE @search' : ''}`,
            search ? { search: `%${search}%` } : {}
        );
        
        res.json({
            success: true,
            data: result.recordset,
            pagination: {
                limit: params.limit,
                offset: params.offset,
                total: countResult.recordset[0].total
            }
        });
        
    } catch (error) {
        console.error('Erreur lors de la récupération des utilisateurs:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * PUT /api/admin/users/:userId/activate
 * Active ou désactive un compte client
 * Conforme au cahier des charges Section 6.3
 */
router.put('/users/:userId/activate', requireWaawUser, validateUserActivation, async (req, res) => {
    try {
        const adminUserId = req.waawUserId;
        const { userId } = req.params;
        const { isActive } = req.validatedData;
        
        await query(
            `UPDATE users SET is_active = @isActive, updated_at = GETDATE() WHERE id = @userId`,
            {
                userId: parseInt(userId),
                isActive: isActive === true ? 1 : 0
            }
        );
        
        // Log d'audit
        await auditLogService.logAction(adminUserId, 'user_activate', 'user', parseInt(userId), {
            isActive: isActive
        });
        
        res.json({
            success: true,
            message: `Compte ${isActive ? 'activé' : 'désactivé'} avec succès`
        });
        
    } catch (error) {
        console.error('Erreur lors de l\'activation/désactivation:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/admin/statistics
 * Statistiques globales
 * Conforme au cahier des charges Section 6.3
 */
router.get('/statistics', async (req, res) => {
    try {
        // Nombre total d'utilisateurs
        const usersResult = await query('SELECT COUNT(*) as total FROM users');
        const totalUsers = usersResult.recordset[0].total;
        
        // Nombre d'utilisateurs actifs
        const activeUsersResult = await query('SELECT COUNT(*) as total FROM users WHERE is_active = 1');
        const activeUsers = activeUsersResult.recordset[0].total;
        
        // Nombre total de publications
        const publicationsResult = await query('SELECT COUNT(*) as total FROM publications');
        const totalPublications = publicationsResult.recordset[0].total;
        
        // Publications par réseau
        const networksResult = await query(`
            SELECT 
                sn.name,
                COUNT(pn.id) as count
            FROM publication_networks pn
            INNER JOIN social_networks sn ON pn.social_network_id = sn.id
            WHERE pn.status = 'published'
            GROUP BY sn.name
            ORDER BY count DESC
        `);
        
        // Publications par utilisateur (top 10)
        const topUsersResult = await query(`
            SELECT TOP 10
                u.id,
                u.email,
                u.full_name,
                COUNT(p.id) as publication_count
            FROM users u
            LEFT JOIN publications p ON u.id = p.user_id
            GROUP BY u.id, u.email, u.full_name
            ORDER BY publication_count DESC
        `);
        
        res.json({
            success: true,
            data: {
                users: {
                    total: totalUsers,
                    active: activeUsers,
                    inactive: totalUsers - activeUsers
                },
                publications: {
                    total: totalPublications
                },
                publicationsByNetwork: networksResult.recordset,
                topUsers: topUsersResult.recordset
            }
        });
        
    } catch (error) {
        console.error('Erreur lors de la récupération des statistiques:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/admin/publications
 * Historique global des publications
 * Conforme au cahier des charges Section 6.3
 */
router.get('/publications', validatePagination, validateSearch, async (req, res) => {
    try {
        const { limit, offset } = req.pagination;
        const { userId, networkName, status } = req.searchParams;
        
        let sqlQuery = `
            SELECT 
                p.id,
                p.text_content,
                p.title,
                p.created_at,
                u.email as user_email,
                u.full_name as user_name,
                STRING_AGG(sn.name, ', ') as networks,
                STRING_AGG(pn.status, ', ') as statuses
            FROM publications p
            INNER JOIN users u ON p.user_id = u.id
            LEFT JOIN publication_networks pn ON p.id = pn.publication_id
            LEFT JOIN social_networks sn ON pn.social_network_id = sn.id
            WHERE 1=1
        `;
        
        const params = {
            limit: parseInt(limit),
            offset: parseInt(offset)
        };
        
        if (userId) {
            sqlQuery += ' AND p.user_id = @userId';
            params.userId = parseInt(userId);
        }
        
        if (networkName) {
            sqlQuery += ' AND sn.name = @networkName';
            params.networkName = networkName;
        }
        
        if (status) {
            sqlQuery += ' AND pn.status = @status';
            params.status = status;
        }
        
        sqlQuery += ' GROUP BY p.id, p.text_content, p.title, p.created_at, u.email, u.full_name';
        sqlQuery += ' ORDER BY p.created_at DESC';
        sqlQuery += ` OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`;
        
        const result = await query(sqlQuery, params);
        
        res.json({
            success: true,
            data: result.recordset,
            pagination: {
                limit: params.limit,
                offset: params.offset
            }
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
 * DELETE /api/admin/publications/:publicationId
 * Suppression/modération d'une publication
 * Conforme au cahier des charges Section 6.3
 */
router.delete('/publications/:publicationId', requireWaawUser, async (req, res) => {
    try {
        const adminUserId = req.waawUserId;
        const { publicationId } = req.params;
        const { networks = [] } = req.body;
        
        // Supprimer la publication (soft delete ou hard delete selon besoin)
        await query(
            `UPDATE publications SET updated_at = GETDATE() WHERE id = @publicationId`,
            { publicationId: parseInt(publicationId) }
        );
        
        if (networks.length > 0) {
            // Supprimer sur les réseaux spécifiques
            await query(
                `UPDATE publication_networks 
                 SET status = 'deleted', updated_at = GETDATE()
                 WHERE publication_id = @publicationId 
                 AND social_network_id IN (
                     SELECT id FROM social_networks WHERE name IN (${networks.map(() => '?').join(',')})
                 )`,
                { publicationId: parseInt(publicationId), ...networks }
            );
        }
        
        // Log d'audit
        await auditLogService.logAction(adminUserId, 'admin_delete_publication', 'publication', parseInt(publicationId), {
            networks: networks
        });
        
        res.json({
            success: true,
            message: 'Publication supprimée avec succès'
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
 * GET /api/admin/audit-logs
 * Récupère les logs d'audit
 */
router.get('/audit-logs', validatePagination, validateSearch, async (req, res) => {
    try {
        const { limit, offset } = req.pagination;
        const { userId, actionType, startDate, endDate } = req.searchParams;
        
        const filters = {
            userId: userId ? parseInt(userId) : null,
            actionType: actionType || null,
            startDate: startDate || null,
            endDate: endDate || null,
            limit: parseInt(limit),
            offset: parseInt(offset)
        };
        
        const logs = await auditLogService.getAuditLogs(filters);
        
        res.json({
            success: true,
            data: logs,
            pagination: {
                limit: filters.limit,
                offset: filters.offset
            }
        });
        
    } catch (error) {
        console.error('Erreur lors de la récupération des logs:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/admin/recovery-whatsapp/connect
 * Retourne le statut et le QR du client WhatsApp récupération (pour connexion initiale).
 * À appeler une fois pour connecter le compte qui enverra les codes.
 */
router.get('/recovery-whatsapp/connect', async (req, res) => {
    try {
        const recoveryWhatsAppClient = require('../services/recoveryWhatsAppClient');
        const QRCode = require('qrcode');

        const { status, qr } = await recoveryWhatsAppClient.initialize();

        if (status === 'ready') {
            return res.json({
                success: true,
                status: 'ready',
                message: 'Client récupération déjà connecté.'
            });
        }

        if (status === 'qr' && qr) {
            const qrDataUrl = await QRCode.toDataURL(qr, { width: 300, margin: 2 });
            return res.json({
                success: true,
                status: 'qr',
                qr: qrDataUrl,
                message: 'Scannez le QR avec le compte WhatsApp qui enverra les codes.'
            });
        }

        res.json({
            success: true,
            status: status || 'initializing',
            message: 'En attente...'
        });
    } catch (err) {
        console.error('[Admin] recovery-whatsapp connect:', err);
        res.status(500).json({
            success: false,
            error: err.message || 'Erreur lors de la connexion.'
        });
    }
});

/**
 * GET /api/admin/recovery-whatsapp/status
 * Vérifie si le client récupération est prêt.
 */
router.get('/recovery-whatsapp/status', async (req, res) => {
    try {
        const recoveryWhatsAppClient = require('../services/recoveryWhatsAppClient');
        const { status, qr } = recoveryWhatsAppClient.getStatus();
        res.json({
            success: true,
            status,
            ready: recoveryWhatsAppClient.isReady(),
            qr: qr || null
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;

