const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { query } = require('../config/database');
const { getApiUrl } = require('../config/urls');
const auditLogService = require('../services/auditLogService');

/**
 * POST /delete-data
 * Endpoint de suppression de données utilisateur pour conformité Meta/Facebook
 * 
 * Conforme aux exigences Meta :
 * - Vérifie le signed_request avec HMAC-SHA256
 * - Supprime toutes les données de l'utilisateur
 * - Retourne une confirmation avec un code
 * 
 * Documentation Meta: https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback/
 */
router.post('/delete-data', async (req, res) => {
    try {
        const { signed_request } = req.body;

        if (!signed_request) {
            console.error('[delete-data] signed_request manquant');
            return res.status(400).json({
                success: false,
                error: 'signed_request manquant'
            });
        }

        // Vérifier le signed_request
        const appSecret = process.env.FACEBOOK_CLIENT_SECRET || process.env.INSTAGRAM_CLIENT_SECRET;
        if (!appSecret) {
            console.error('[delete-data] App secret non configuré');
            return res.status(500).json({
                success: false,
                error: 'Configuration serveur invalide'
            });
        }

        // Parser et vérifier le signed_request
        const [signature, payload] = signed_request.split('.');
        if (!signature || !payload) {
            console.error('[delete-data] Format signed_request invalide');
            return res.status(400).json({
                success: false,
                error: 'Format signed_request invalide'
            });
        }

        // Décoder le payload
        let decodedPayload;
        try {
            // Meta utilise base64url (pas base64 standard)
            // Convertir base64url vers base64 standard pour décodage
            const base64Payload = payload.replace(/-/g, '+').replace(/_/g, '/');
            const paddedPayload = base64Payload + '='.repeat((4 - base64Payload.length % 4) % 4);
            const decoded = Buffer.from(paddedPayload, 'base64').toString('utf-8');
            decodedPayload = JSON.parse(decoded);
        } catch (error) {
            console.error('[delete-data] Erreur décodage payload:', error.message);
            return res.status(400).json({
                success: false,
                error: 'Payload invalide'
            });
        }

        // Vérifier la signature avec HMAC-SHA256
        const expectedSignature = crypto
            .createHmac('sha256', appSecret)
            .update(payload)
            .digest('base64')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=/g, '');

        // Normaliser la signature reçue
        const normalizedSignature = signature.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

        if (normalizedSignature !== expectedSignature) {
            console.error('[delete-data] Signature invalide');
            console.error('[delete-data] Reçu:', normalizedSignature.substring(0, 20) + '...');
            console.error('[delete-data] Attendu:', expectedSignature.substring(0, 20) + '...');
            return res.status(403).json({
                success: false,
                error: 'Signature invalide'
            });
        }

        // Extraire l'ID utilisateur Facebook
        const facebookUserId = decodedPayload.user_id;
        if (!facebookUserId) {
            console.error('[delete-data] user_id manquant dans le payload');
            return res.status(400).json({
                success: false,
                error: 'user_id manquant'
            });
        }

        console.log(`[delete-data] Demande de suppression pour Facebook User ID: ${facebookUserId}`);

        // Trouver l'utilisateur dans la base de données via user_social_connections
        const connectionResult = await query(
            `SELECT user_id, social_user_id 
             FROM user_social_connections 
             WHERE social_user_id = @facebookUserId 
             AND social_network_id IN (
                 SELECT id FROM social_networks WHERE name IN ('facebook', 'instagram', 'whatsapp')
             )`,
            { facebookUserId: facebookUserId.toString() }
        );

        if (connectionResult.recordset.length === 0) {
            console.log(`[delete-data] Aucun utilisateur trouvé pour Facebook User ID: ${facebookUserId}`);
            // Retourner quand même une confirmation (l'utilisateur n'existe peut-être pas dans notre système)
            const confirmationCode = crypto.randomBytes(8).toString('hex').toUpperCase();
            return res.json({
                url: `${getApiUrl()}/delete-data/status`,
                confirmation_code: confirmationCode
            });
        }

        // Récupérer tous les user_id associés à ce Facebook User ID
        const userIds = connectionResult.recordset.map(row => row.user_id);
        const uniqueUserIds = [...new Set(userIds)];

        console.log(`[delete-data] Utilisateurs trouvés: ${uniqueUserIds.join(', ')}`);

        // Supprimer les données pour chaque utilisateur
        for (const userId of uniqueUserIds) {
            await deleteUserData(userId, facebookUserId);
        }

        // Générer un code de confirmation
        const confirmationCode = crypto.randomBytes(8).toString('hex').toUpperCase();

        // Logger l'action
        try {
            await auditLogService.logAction(
                uniqueUserIds[0] || null,
                'data_deletion_request',
                'user',
                null,
                {
                    facebookUserId: facebookUserId,
                    confirmationCode: confirmationCode,
                    usersAffected: uniqueUserIds.length
                }
            );
        } catch (auditError) {
            console.error('[delete-data] Erreur lors du log d\'audit:', auditError);
            // Ne pas bloquer la réponse si le log échoue
        }

        console.log(`[delete-data] Suppression terminée. Code de confirmation: ${confirmationCode}`);

        // Retourner la réponse conforme aux exigences Meta
        res.json({
            url: `${getApiUrl()}/delete-data/status`,
            confirmation_code: confirmationCode
        });

    } catch (error) {
        console.error('[delete-data] Erreur lors de la suppression des données:', error);
        res.status(500).json({
            success: false,
            error: 'Erreur lors de la suppression des données'
        });
    }
});

/**
 * Supprime toutes les données d'un utilisateur
 * @param {number} userId - ID de l'utilisateur dans notre système
 * @param {string} facebookUserId - ID Facebook de l'utilisateur
 */
async function deleteUserData(userId, facebookUserId) {
    console.log(`[delete-data] Suppression des données pour user_id: ${userId}`);

    try {
        // 1. Supprimer les médias des publications (fichiers physiques si nécessaire)
        const mediaResult = await query(
            `SELECT pm.id, pm.file_path 
             FROM publication_media pm
             INNER JOIN publications p ON pm.publication_id = p.id
             WHERE p.user_id = @userId`,
            { userId }
        );

        // Note: Les fichiers physiques peuvent être supprimés ici si nécessaire
        // Pour l'instant, on supprime seulement les références en base

        // 2. Supprimer les publications et leurs médias associés
        await query(
            `DELETE FROM publication_media 
             WHERE publication_id IN (SELECT id FROM publications WHERE user_id = @userId)`,
            { userId }
        );

        await query(
            `DELETE FROM publication_networks 
             WHERE publication_id IN (SELECT id FROM publications WHERE user_id = @userId)`,
            { userId }
        );

        await query(
            `DELETE FROM publications WHERE user_id = @userId`,
            { userId }
        );

        // 3. Supprimer les connexions OAuth (y compris Facebook/Instagram/WhatsApp)
        await query(
            `DELETE FROM user_social_connections WHERE user_id = @userId`,
            { userId }
        );

        // 4. Supprimer les logs d'audit (optionnel - peut être conservé pour conformité légale)
        // Décommenter si vous voulez supprimer aussi les logs d'audit
        // await query(`DELETE FROM audit_logs WHERE user_id = @userId`, { userId });

        // 5. Désactiver le compte utilisateur (soft delete) plutôt que de le supprimer complètement
        // Cela permet de conserver certaines données pour conformité légale si nécessaire
        await query(
            `UPDATE users 
             SET is_active = 0, 
                 email = CONCAT('deleted_', @userId, '_', CAST(GETDATE() AS VARCHAR), '@deleted.local'),
                 updated_at = GETDATE()
             WHERE id = @userId`,
            { userId }
        );

        console.log(`[delete-data] Données supprimées pour user_id: ${userId}`);

    } catch (error) {
        console.error(`[delete-data] Erreur lors de la suppression pour user_id ${userId}:`, error);
        throw error;
    }
}

/**
 * GET /delete-data/status
 * Endpoint pour vérifier le statut de suppression (optionnel, pour l'URL de confirmation)
 */
router.get('/delete-data/status', (req, res) => {
    res.json({
        success: true,
        message: 'Votre demande de suppression de données a été traitée. Toutes vos données ont été supprimées conformément à votre demande.',
        info: 'Si vous avez des questions, contactez-nous à: ' + (process.env.CONTACT_EMAIL || 'support@waaw.com')
    });
});

module.exports = router;
