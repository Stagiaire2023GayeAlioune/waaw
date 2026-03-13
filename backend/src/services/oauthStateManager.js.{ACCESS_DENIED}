const { connect } = require('../config/redis');
const crypto = require('crypto');

/**
 * Service de gestion du state OAuth pour la sécurité CSRF
 * Utilise Redis pour stocker les states temporairement
 */
class OAuthStateManager {
    constructor() {
        this.stateExpiration = 10 * 60; // 10 minutes en secondes
    }
    
    /**
     * Génère et stocke un state OAuth
     * @param {string} networkName - Nom du réseau social
     * @param {number} userId - ID de l'utilisateur
     * @param {string} codeVerifier - Code verifier pour PKCE (OAuth 2.0) ou Request Token Secret (OAuth 1.0a)
     * @param {string} requestTokenSecret - Request Token Secret pour OAuth 1.0a (optionnel, peut être dans codeVerifier)
     * @param {number} act - Act (boutique) pour réinjecter UserId/Act dans l'URL après callback (éviter perte session)
     * @returns {Promise<string>} - State généré
     */
    async generateState(networkName, userId, codeVerifier = null, requestTokenSecret = null, act = null) {
        try {
            const state = crypto.randomBytes(32).toString('hex');
            const key = `oauth:state:${state}`;
            const value = JSON.stringify({
                networkName: networkName,
                userId: userId,
                act: act != null ? act : undefined,
                createdAt: new Date().toISOString(),
                codeVerifier: codeVerifier, // Pour PKCE (Twitter/X OAuth 2.0) ou Request Token Secret (OAuth 1.0a)
                requestTokenSecret: requestTokenSecret || codeVerifier // Pour OAuth 1.0a
            });
            
            const redisClient = await connect();
            await redisClient.setEx(key, this.stateExpiration, value);
            
            return state;
        } catch (error) {
            console.error('Error generating OAuth state:', error);
            // En cas d'erreur Redis, générer quand même un state (moins sécurisé mais fonctionnel)
            return crypto.randomBytes(32).toString('hex');
        }
    }
    
    /**
     * Récupère les données d'un state sans le supprimer (pour lire returnTo dans le callback GET Telegram)
     * @param {string} state - State à lire
     * @returns {Promise<Object|null>} - Données du state ou null
     */
    async getStateData(state) {
        try {
            const key = `oauth:state:${state}`;
            const redisClient = await connect();
            const value = await redisClient.get(key);
            return value ? JSON.parse(value) : null;
        } catch (error) {
            console.error('Error getting OAuth state data:', error);
            return null;
        }
    }

    /**
     * Valide et récupère les informations d'un state OAuth
     * @param {string} state - State à valider
     * @returns {Promise<Object|null>} - Informations du state ou null si invalide
     */
    async validateState(state) {
        try {
            const key = `oauth:state:${state}`;
            const redisClient = await connect();
            const value = await redisClient.get(key);
            
            if (!value) {
                return null;
            }
            
            // Supprimer le state après validation (one-time use)
            await redisClient.del(key);
            
            return JSON.parse(value);
        } catch (error) {
            console.error('Error validating OAuth state:', error);
            // En cas d'erreur Redis, retourner null (sécurité)
            return null;
        }
    }
    
    /**
     * Met à jour un state existant avec de nouvelles données
     * @param {string} state - State à mettre à jour
     * @param {Object} updates - Données à ajouter/mettre à jour
     * @returns {Promise<boolean>} - True si mis à jour avec succès
     */
    async updateState(state, updates) {
        try {
            const key = `oauth:state:${state}`;
            const redisClient = await connect();
            const existingValue = await redisClient.get(key);
            
            if (!existingValue) {
                return false;
            }
            
            const stateData = JSON.parse(existingValue);
            const updatedData = { ...stateData, ...updates };
            
            // Récupérer le TTL restant
            const ttl = await redisClient.ttl(key);
            if (ttl > 0) {
                await redisClient.setEx(key, ttl, JSON.stringify(updatedData));
            } else {
                await redisClient.setEx(key, this.stateExpiration, JSON.stringify(updatedData));
            }
            
            return true;
        } catch (error) {
            console.error('Error updating OAuth state:', error);
            return false;
        }
    }
    
    /**
     * Supprime un state expiré ou utilisé
     * @param {string} state - State à supprimer
     */
    async deleteState(state) {
        try {
            const key = `oauth:state:${state}`;
            const redisClient = await connect();
            await redisClient.del(key);
        } catch (error) {
            console.error('Error deleting OAuth state:', error);
        }
    }
    
    /**
     * Stocke le Request Token Secret pour OAuth 1.0a (utilisé avec oauth_token comme clé)
     * @param {string} oauthToken - OAuth Token (Request Token)
     * @param {string} oauthTokenSecret - Request Token Secret
     * @param {string} networkName - Nom du réseau social
     * @param {number} userId - ID de l'utilisateur
     * @returns {Promise<boolean>} - True si stocké avec succès
     */
    async storeOAuth1RequestToken(oauthToken, oauthTokenSecret, networkName, userId, act = null) {
        try {
            const key = `oauth1:request_token:${oauthToken}`;
            const value = JSON.stringify({
                oauth_token_secret: oauthTokenSecret,
                networkName: networkName,
                userId: userId,
                act: act != null ? act : undefined,
                createdAt: new Date().toISOString()
            });
            
            const redisClient = await connect();
            await redisClient.setEx(key, this.stateExpiration, value);
            
            return true;
        } catch (error) {
            console.error('Error storing OAuth 1.0a request token:', error);
            return false;
        }
    }
    
    /**
     * Récupère le Request Token Secret pour OAuth 1.0a
     * @param {string} oauthToken - OAuth Token (Request Token)
     * @returns {Promise<Object|null>} - { oauth_token_secret, networkName, userId } ou null
     */
    async getOAuth1RequestToken(oauthToken) {
        try {
            const key = `oauth1:request_token:${oauthToken}`;
            const redisClient = await connect();
            const value = await redisClient.get(key);
            
            if (!value) {
                return null;
            }
            
            // Supprimer après récupération (one-time use)
            await redisClient.del(key);
            
            return JSON.parse(value);
        } catch (error) {
            console.error('Error getting OAuth 1.0a request token:', error);
            return null;
        }
    }
    
    /**
     * Stocke temporairement les données utilisateur Telegram après authentification via Login Widget
     * @param {string} state - State OAuth
     * @param {Object} userData - Données utilisateur Telegram
     * @returns {Promise<boolean>} - True si stocké avec succès
     */
    async storeTelegramUserData(state, userData) {
        try {
            const key = `telegram:user_data:${state}`;
            const value = JSON.stringify(userData);
            
            const redisClient = await connect();
            await redisClient.setEx(key, this.stateExpiration, value);
            
            return true;
        } catch (error) {
            console.error('Error storing Telegram user data:', error);
            return false;
        }
    }
    
    /**
     * Récupère les données utilisateur Telegram stockées temporairement
     * @param {string} state - State OAuth
     * @returns {Promise<Object|null>} - Données utilisateur ou null
     */
    async getTelegramUserData(state) {
        try {
            const key = `telegram:user_data:${state}`;
            const redisClient = await connect();
            const value = await redisClient.get(key);
            
            if (!value) {
                return null;
            }
            
            return JSON.parse(value);
        } catch (error) {
            console.error('Error getting Telegram user data:', error);
            return null;
        }
    }
    
    /**
     * Supprime les données utilisateur Telegram après utilisation
     * @param {string} state - State OAuth
     */
    async deleteTelegramUserData(state) {
        try {
            const key = `telegram:user_data:${state}`;
            const redisClient = await connect();
            await redisClient.del(key);
        } catch (error) {
            console.error('Error deleting Telegram user data:', error);
        }
    }
}

module.exports = new OAuthStateManager();

