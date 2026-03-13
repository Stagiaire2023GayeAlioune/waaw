const BaseOAuthAdapter = require('./baseAdapter');
const crypto = require('crypto');
const axios = require('axios');

/**
 * Adapter OAuth pour Telegram
 * Documentation: https://core.telegram.org/bots/api
 * Login Widget: https://core.telegram.org/widgets/login
 *
 * Telegram n'utilise pas OAuth classique. Connexion via:
 * 1) Telegram Login Widget sur le site → vérification du hash HMAC-SHA256
 * 2) Les canaux sont récupérés automatiquement via webhook (my_chat_member) quand le bot est ajouté
 */
class TelegramAdapter extends BaseOAuthAdapter {
    constructor(config) {
        super('telegram', config);
        this.botToken = config.botToken || process.env.TELEGRAM_BOT_TOKEN;
        this.apiBaseUrl = `https://api.telegram.org/bot${this.botToken || 'TOKEN'}`;
    }

    /**
     * Retourne l'URL de la page frontend affichant le Login Widget (pas de redirect OAuth classique)
     */
    getAuthorizationUrl(state) {
        const frontendUrl = (process.env.FRONTEND_URL || 'https://www.waaw.cloud').replace(/\/+$/, '');
        const basePath = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
        const botUsername = (process.env.TELEGRAM_BOT_USERNAME || '').replace('@', '');
        let url = `${frontendUrl}${basePath}/oauth/connect/telegram?state=${encodeURIComponent(state || '')}`;
        if (botUsername) url += `&bot=${encodeURIComponent(botUsername)}`;
        return url;
    }

    /**
     * Vérifie les données du Login Widget Telegram et retourne les infos utilisateur
     * @param {Object} authData - { id, first_name, last_name?, username?, photo_url?, auth_date, hash }
     * @returns {Object} - { access_token, user_id, ... } pour compatibilité saveToken
     */
    verifyTelegramAuth(authData) {
        if (!authData || !authData.hash || !authData.id) {
            throw new Error('Données d\'authentification Telegram invalides');
        }
        if (!this.botToken) {
            throw new Error('TELEGRAM_BOT_TOKEN manquant');
        }

        const dataCheckString = Object.keys(authData)
            .filter(k => k !== 'hash')
            .sort()
            .map(k => `${k}=${authData[k]}`)
            .join('\n');

        const secretKey = crypto.createHash('sha256').update(this.botToken).digest();
        const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

        if (computedHash !== authData.hash) {
            throw new Error('Vérification Telegram échouée: hash invalide');
        }

        const authDate = parseInt(authData.auth_date, 10);
        const maxAge = 86400; // 24h
        if (Date.now() / 1000 - authDate > maxAge) {
            throw new Error('Session Telegram expirée. Réessayez.');
        }

        const username = authData.username || `user_${authData.id}`;
        const fullName = [authData.first_name, authData.last_name].filter(Boolean).join(' ').trim() || username;

        return {
            access_token: 'telegram_connected',
            access_token_encrypted: 'telegram_connected',
            social_user_id: String(authData.id),
            social_username: username,
            social_email: null,
            name: fullName
        };
    }

    async exchangeCodeForToken(code) {
        throw new Error('Telegram utilise verifyTelegramAuth, pas exchangeCodeForToken');
    }

    async refreshAccessToken(refreshToken) {
        return { access_token: 'telegram_connected' };
    }

    async revokeToken(token) {
        return true;
    }

    async validateToken(token) {
        return true;
    }

    async getUserInfo(token) {
        return {
            social_user_id: token?.social_user_id || null,
            social_username: token?.social_username || 'Telegram',
            social_email: null,
            name: token?.social_username || 'Telegram'
        };
    }

    /**
     * Liste les canaux depuis le service (stockés via webhook my_chat_member)
     * L'adapter délègue au service telegramChannelService
     */
    async getChannels(accessToken, channelService, userId) {
        if (!channelService || !userId) {
            return [];
        }
        return channelService.getChannelsForUser(userId);
    }
}

module.exports = TelegramAdapter;
