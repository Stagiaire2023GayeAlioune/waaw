/**
 * Classe de base pour tous les adapters OAuth
 * Chaque réseau social aura son propre adapter qui étend cette classe
 */
class BaseOAuthAdapter {
    constructor(networkName, config) {
        this.networkName = networkName;
        this.config = config;
        this.clientId = config.clientId;
        this.clientSecret = config.clientSecret;
        this.redirectUri = config.redirectUri;
        this.scopes = config.scopes || [];
    }
    
    /**
     * Génère l'URL d'autorisation OAuth
     * @param {string} state - État pour la sécurité (CSRF)
     * @returns {string} - URL d'autorisation
     */
    getAuthorizationUrl(state) {
        throw new Error('getAuthorizationUrl must be implemented by subclass');
    }
    
    /**
     * Échange le code d'autorisation contre un token
     * @param {string} code - Code d'autorisation
     * @returns {Promise<Object>} - Token et informations associées
     */
    async exchangeCodeForToken(code) {
        throw new Error('exchangeCodeForToken must be implemented by subclass');
    }
    
    /**
     * Rafraîchit un token expiré
     * @param {string} refreshToken - Refresh token
     * @returns {Promise<Object>} - Nouveau token
     */
    async refreshAccessToken(refreshToken) {
        throw new Error('refreshAccessToken must be implemented by subclass');
    }
    
    /**
     * Révoke un token (déconnexion)
     * @param {string} token - Token à révoquer
     * @returns {Promise<boolean>} - Succès ou échec
     */
    async revokeToken(token) {
        throw new Error('revokeToken must be implemented by subclass');
    }
    
    /**
     * Vérifie si un token est valide
     * @param {string} token - Token à vérifier
     * @returns {Promise<boolean>} - Valide ou non
     */
    async validateToken(token) {
        throw new Error('validateToken must be implemented by subclass');
    }
    
    /**
     * Récupère les informations utilisateur depuis le réseau social
     * @param {string} token - Token d'accès
     * @returns {Promise<Object>} - Informations utilisateur (social_user_id, social_username, social_email, name)
     */
    async getUserInfo(token) {
        throw new Error('getUserInfo must be implemented by subclass');
    }
}

module.exports = BaseOAuthAdapter;

