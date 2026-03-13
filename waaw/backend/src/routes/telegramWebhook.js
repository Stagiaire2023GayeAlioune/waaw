const express = require('express');
const router = express.Router();
const telegramChannelService = require('../services/telegramChannelService');

/**
 * POST /api/telegram/webhook
 * Webhook Telegram pour recevoir les mises à jour (my_chat_member)
 * Quand un utilisateur ajoute le bot à un canal en tant qu'admin, on enregistre le canal automatiquement.
 *
 * Configurer le webhook : POST https://api.telegram.org/bot<TOKEN>/setWebhook
 * Body: { "url": "https://votre-domaine.com/api/telegram/webhook" }
 */
router.post('/webhook', express.json(), async (req, res) => {
    res.status(200).send(); // Répondre immédiatement pour éviter les timeouts Telegram

    const update = req.body;
    if (!update) return;

    try {
        if (update.my_chat_member) {
            const { chat, new_chat_member, old_chat_member, from } = update.my_chat_member;
            const botId = req.app.locals.telegramBotId;
            const isBot = (m) => m && (m.user?.is_bot || m.user?.id === botId);

            if (!chat || !from) return;

            const status = new_chat_member?.status;
            const oldStatus = old_chat_member?.status;
            const isNowAdmin = status === 'administrator' || status === 'creator';
            const wasAdmin = oldStatus === 'administrator' || oldStatus === 'creator';

            if (isNowAdmin && !wasAdmin) {
                const connection = await telegramChannelService.getConnectionByTelegramUserId(from.id);
                if (connection) {
                    await telegramChannelService.addChannel(connection.id, {
                        id: chat.id,
                        title: chat.title || chat.username || `Chat ${chat.id}`,
                        username: chat.username || '',
                        type: chat.type || 'channel'
                    });
                    console.log(`[Telegram] Canal ajouté: ${chat.title || chat.id} pour user ${connection.user_id}`);
                }
            } else if (wasAdmin && !isNowAdmin) {
                const connection = await telegramChannelService.getConnectionByTelegramUserId(from.id);
                if (connection) {
                    await telegramChannelService.removeChannel(connection.id, chat.id);
                    console.log(`[Telegram] Canal retiré: ${chat.id}`);
                }
            }
        }
    } catch (err) {
        console.error('[Telegram] Webhook error:', err);
    }
});

module.exports = router;
