const oauthManager = require('./oauthManager');
const { query } = require('../config/database');

/**
 * Service de refresh automatique des tokens expirés
 * S'exécute périodiquement pour rafraîchir les tokens avant expiration
 */
class TokenRefreshService {
    constructor() {
        this.isRunning = false;
        this.intervalId = null;
        this.refreshInterval = 60 * 60 * 1000; // 1 heure par défaut
    }
    
    /**
     * Démarre le service de refresh automatique
     * @param {number} intervalMs - Intervalle en millisecondes (défaut: 1 heure)
     */
    start(intervalMs = null) {
        if (this.isRunning) {
            console.log('Token refresh service is already running');
            return;
        }
        
        if (intervalMs) {
            this.refreshInterval = intervalMs;
        }
        
        this.isRunning = true;
        console.log(`Token refresh service started (interval: ${this.refreshInterval / 1000 / 60} minutes)`);
        
        // Exécuter immédiatement une première fois
        this.refreshExpiredTokens();
        
        // Puis exécuter périodiquement
        this.intervalId = setInterval(() => {
            this.refreshExpiredTokens();
        }, this.refreshInterval);
    }
    
    /**
     * Arrête le service de refresh automatique
     */
    stop() {
        if (!this.isRunning) {
            return;
        }
        
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }
        
        this.isRunning = false;
        console.log('Token refresh service stopped');
    }
    
    /**
     * Rafraîchit tous les tokens expirés ou sur le point d'expirer
     */
    async refreshExpiredTokens() {
        try {
            console.log('Starting token refresh cycle...');
            
            // Récupérer tous les tokens expirés ou expirant dans les 5 prochaines minutes
            // Inclut :
            // - Réseaux avec refresh_token (TikTok, Snapchat, Google, etc.)
            // - Réseaux sans refresh_token qui utilisent access_token pour refresh : Instagram, Facebook, WhatsApp
            const sql = `
                SELECT 
                    usc.id,
                    usc.user_id,
                    usc.social_network_id,
                    usc.access_token_encrypted,
                    usc.refresh_token_encrypted,
                    usc.token_expires_at,
                    sn.name AS network_name
                FROM user_social_connections usc
                INNER JOIN social_networks sn ON usc.social_network_id = sn.id
                WHERE usc.is_active = 1
                AND usc.access_token_encrypted IS NOT NULL
                AND (
                    usc.refresh_token_encrypted IS NOT NULL
                    OR sn.name IN ('instagram', 'facebook')
                    OR (sn.name = N'whatsapp' AND (usc.login_provider IS NULL OR usc.login_provider != N'whatsapp_web'))
                )
                AND (
                    usc.token_expires_at IS NULL 
                    OR usc.token_expires_at <= DATEADD(MINUTE, 5, GETDATE())
                )
            `;
            
            const result = await query(sql);
            const connections = result.recordset;
            
            console.log(`Found ${connections.length} tokens to refresh`);
            
            for (const connection of connections) {
                try {
                    console.log(`[DEBUG] Token refresh: ${connection.network_name} (user ${connection.user_id}, connection ${connection.id})`);
                    await this.refreshTokenForConnection(connection);
                    console.log(`[DEBUG] Token refresh OK: ${connection.network_name} (user ${connection.user_id})`);
                } catch (error) {
                    // L'erreur est déjà gérée dans refreshTokenForConnection
                    // Si c'est un token révoqué, la connexion est désactivée automatiquement
                    // On continue avec les autres tokens
                    const isTokenRevoked = error.message?.includes('invalid_grant') || 
                                          error.message?.includes('expired') || 
                                          error.message?.includes('revoked');
                    
                    if (!isTokenRevoked) {
                        console.error(`Error refreshing token for ${connection.network_name} (user ${connection.user_id}):`, error.message);
                    }
                }
            }
            
            console.log('Token refresh cycle completed');
        } catch (error) {
            console.error('Error in token refresh cycle:', error);
        }
    }
    
    /**
     * Rafraîchit le token pour une connexion spécifique
     * @param {Object} connection - Connexion avec token à rafraîchir
     */
    async refreshTokenForConnection(connection) {
        const networkName = connection.network_name;
        
        try {
            // Réutiliser oauthManager.refreshToken pour centraliser la logique (ex: Instagram EAA → config Facebook)
            const config = oauthManager.getOAuthConfig(networkName);
            if (!config || !config.clientId || !config.clientSecret) {
                return false;
            }
            
            await oauthManager.refreshToken(connection.user_id, networkName);
            
            return true;
        } catch (error) {
            // Vérifier si l'erreur est due à un token révoqué/expiré
            const errorMessage = error.message || '';
            const errorString = JSON.stringify(error).toLowerCase();
            
            // Détecter les erreurs de token révoqué/expiré
            // Vérifier si l'erreur a été marquée comme token révoqué par l'adapter
            const isTokenRevoked = 
                error.isTokenRevoked === true ||
                errorMessage.toLowerCase().includes('invalid_grant') || 
                errorMessage.toLowerCase().includes('expired') || 
                errorMessage.toLowerCase().includes('revoked') ||
                errorMessage.toLowerCase().includes('invalid oauth access token') ||
                errorMessage.toLowerCase().includes('token invalide') ||
                errorString.includes('invalid_grant') ||
                (error.originalError?.error === 'invalid_grant') ||
                (error.originalError?.error_description?.toLowerCase().includes('expired')) ||
                (error.originalError?.error_description?.toLowerCase().includes('revoked')) ||
                (error.response?.data?.error === 'invalid_grant') ||
                (error.response?.data?.error?.code === 190) ||
                (error.response?.data?.error_description?.toLowerCase().includes('expired')) ||
                (error.response?.data?.error_description?.toLowerCase().includes('revoked')) ||
                (error.response?.data?.error_description?.toLowerCase().includes('invalid oauth'));
            
            if (isTokenRevoked) {
                // Token révoqué ou expiré - désactiver la connexion
                console.warn(`Token revoked/expired for ${networkName} (user ${connection.user_id}). Disabling connection.`);
                
                try {
                    const { query } = require('../config/database');
                    await query(
                        `UPDATE user_social_connections 
                         SET is_active = 0, updated_at = GETDATE()
                         WHERE id = @connectionId`,
                        { connectionId: connection.id }
                    );
                    console.log(`Connection ${connection.id} disabled successfully`);
                } catch (dbError) {
                    console.error(`Error disabling connection ${connection.id}:`, dbError);
                }
                
                // Ne pas propager l'erreur, c'est normal si l'utilisateur a révoqué l'accès
                return false;
            }
            
            // Autre erreur - logger mais ne pas désactiver
            console.error(`Error refreshing token for connection ${connection.id}:`, error.message);
            throw error;
        }
    }
}

module.exports = new TokenRefreshService();

