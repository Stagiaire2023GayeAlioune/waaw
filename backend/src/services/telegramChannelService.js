const { query } = require('../config/database');

/**
 * Service de gestion des canaux Telegram
 * Les canaux sont enregistrés automatiquement via le webhook (my_chat_member)
 * quand un utilisateur ajoute le bot à un canal en tant qu'admin.
 */
class TelegramChannelService {
    /**
     * Récupère les canaux pour un utilisateur (liés par social_user_id = telegram user id)
     * @param {number} userId - ID utilisateur WAAW
     * @returns {Promise<Array>} - [{ id, name, title, type }]
     */
    async getChannelsForUser(userId) {
        try {
            const result = await query(
                `SELECT tc.chat_id as id, tc.chat_title as title, tc.chat_username as username, tc.chat_type as type
                 FROM telegram_channels tc
                 INNER JOIN user_social_connections usc ON usc.id = tc.connection_id
                 WHERE usc.user_id = @userId AND usc.is_active = 1
                 ORDER BY tc.chat_title`,
                { userId }
            );
            const rows = result.recordset || [];
            return rows.map(r => ({
                id: String(r.id),
                name: r.username ? `@${r.username}` : r.title || String(r.id),
                title: r.title || r.username || String(r.id),
                type: r.type || 'channel'
            }));
        } catch (err) {
            console.error('TelegramChannelService getChannelsForUser:', err);
            return [];
        }
    }

    /**
     * Ajoute ou met à jour un canal pour une connexion
     * @param {number} connectionId - ID de user_social_connections
     * @param {Object} chat - { id, title?, username?, type? }
     */
    async addChannel(connectionId, chat) {
        const chatId = chat.id;
        const chatTitle = (chat.title || chat.username || `Channel ${chatId}`).substring(0, 255);
        const chatUsername = (chat.username || '').substring(0, 255);
        const chatType = (chat.type || 'channel').substring(0, 50);

        try {
            await query(
                `IF NOT EXISTS (SELECT 1 FROM telegram_channels WHERE connection_id = @connectionId AND chat_id = @chatId)
                 INSERT INTO telegram_channels (connection_id, chat_id, chat_title, chat_username, chat_type, added_at)
                 VALUES (@connectionId, @chatId, @chatTitle, @chatUsername, @chatType, GETDATE())
                 ELSE
                 UPDATE telegram_channels SET chat_title = @chatTitle, chat_username = @chatUsername, chat_type = @chatType
                 WHERE connection_id = @connectionId AND chat_id = @chatId`,
                { connectionId, chatId, chatTitle, chatUsername, chatType }
            );
        } catch (err) {
            console.error('TelegramChannelService addChannel:', err);
        }
    }

    /**
     * Supprime un canal (quand le bot est retiré du canal)
     */
    async removeChannel(connectionId, chatId) {
        try {
            await query(
                `DELETE FROM telegram_channels WHERE connection_id = @connectionId AND chat_id = @chatId`,
                { connectionId, chatId }
            );
        } catch (err) {
            console.error('TelegramChannelService removeChannel:', err);
        }
    }

    /**
     * Trouve la connexion (user_social_connections) par social_user_id (telegram user id)
     */
    async getConnectionByTelegramUserId(telegramUserId) {
        try {
            const result = await query(
                `SELECT usc.id, usc.user_id
                 FROM user_social_connections usc
                 INNER JOIN social_networks sn ON sn.id = usc.social_network_id
                 WHERE sn.name = 'telegram' AND usc.social_user_id = @telegramUserId AND usc.is_active = 1`,
                { telegramUserId: String(telegramUserId) }
            );
            return result.recordset?.[0] || null;
        } catch (err) {
            console.error('TelegramChannelService getConnectionByTelegramUserId:', err);
            return null;
        }
    }
}

module.exports = new TelegramChannelService();
