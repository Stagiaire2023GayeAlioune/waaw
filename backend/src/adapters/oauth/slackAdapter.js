const BaseOAuthAdapter = require('./baseAdapter');
const axios = require('axios');

/**
 * Adapter OAuth pour Slack (OAuth v2)
 * Documentation: https://api.slack.com/authentication/oauth-v2
 * - Authorize: https://slack.com/oauth/v2/authorize
 * - Token: POST https://slack.com/api/oauth.v2.access
 */
class SlackAdapter extends BaseOAuthAdapter {
    constructor(config) {
        super('slack', config);
        this.authUrl = 'https://slack.com/oauth/v2/authorize';
        this.tokenUrl = 'https://slack.com/api/oauth.v2.access';
        this.apiBaseUrl = 'https://slack.com/api';
    }

    getAuthorizationUrl(state) {
        const scope = Array.isArray(this.scopes) ? this.scopes.join(',') : (this.scopes || 'chat:write,channels:read').toString();
        const params = new URLSearchParams({
            client_id: this.clientId,
            scope,
            redirect_uri: this.redirectUri,
            state: state || ''
        });
        return `${this.authUrl}?${params.toString()}`;
    }

    async exchangeCodeForToken(code) {
        try {
            const response = await axios.post(
                this.tokenUrl,
                new URLSearchParams({
                    code,
                    client_id: this.clientId,
                    client_secret: this.clientSecret,
                    redirect_uri: this.redirectUri
                }),
                {
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
                }
            );

            const data = response.data;
            if (!data.ok) {
                const slackError = data.error || 'Slack OAuth exchange failed';
                if (slackError === 'team_not_authorized') {
                    throw new Error(
                        'team_not_authorized: Votre workspace Slack n\'a pas autorisé cette application. ' +
                        'Allez sur api.slack.com > votre app > Distribution > "Allow list" et ajoutez votre workspace, puis réessayez.'
                    );
                }
                throw new Error(slackError);
            }

            // OAuth v2 : access_token est le jeton BOT (xoxb-) quand des Bot Token Scopes sont demandés.
            // Pour conversations.list, il faut utiliser ce jeton avec channels:read et groups:read en "Scopes du jeton du bot".
            const botToken = data.access_token;
            return {
                access_token: botToken,
                token_type: data.token_type || 'Bearer',
                team_id: data.team?.id || null,
                team_name: data.team?.name || null,
                bot_user_id: data.bot_user_id || null,
                app_id: data.app_id || null
            };
        } catch (error) {
            const errMsg = error.response?.data?.error || error.message;
            console.error('Slack token exchange error:', errMsg);
            throw new Error(`Échec de l\'échange du code Slack: ${errMsg}`);
        }
    }

    async refreshAccessToken(refreshToken) {
        // Les tokens Slack OAuth v2 ne expirent pas par défaut (sauf si token rotation activée)
        throw new Error('Slack ne nécessite pas de refresh token pour cette configuration');
    }

    async revokeToken(token) {
        try {
            const response = await axios.post(
                `${this.apiBaseUrl}/auth.revoke`,
                null,
                {
                    params: { token },
                    headers: { 'Authorization': `Bearer ${token}` }
                }
            );
            return response.data?.ok === true;
        } catch (error) {
            console.error('Slack token revoke error:', error.response?.data || error.message);
            return false;
        }
    }

    async validateToken(token) {
        try {
            const response = await axios.get(`${this.apiBaseUrl}/auth.test`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            return response.data?.ok === true;
        } catch {
            return false;
        }
    }

    async getUserInfo(token) {
        try {
            const response = await axios.get(`${this.apiBaseUrl}/auth.test`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = response.data;
            if (!data.ok) {
                throw new Error(data.error || 'auth.test failed');
            }
            return {
                social_user_id: data.team_id || data.user_id || 'slack',
                social_username: data.team || data.user || 'Slack Workspace',
                social_email: null,
                name: data.team || data.user || 'Slack'
            };
        } catch (error) {
            console.error('Slack getUserInfo error:', error.response?.data || error.message);
            return {
                social_user_id: null,
                social_username: 'Slack',
                social_email: null,
                name: 'Slack'
            };
        }
    }

    _mapChannel(ch) {
        return {
            id: ch.id,
            name: ch.name || ch.id,
            title: ch.name ? `#${ch.name}` : (ch.user || ch.id),
            type: ch.is_channel ? 'channel' : (ch.is_mpim ? 'mpim' : 'im'),
            is_private: ch.is_private || false
        };
    }

    /**
     * Liste les canaux et conversations accessibles (pour la publication).
     * 1) conversations.list : tous les canaux publics + privés (selon scopes).
     * 2) Si vide, fallback users.conversations : canaux dont le bot est membre (utile si l'app dans un autre workspace ne liste pas tout).
     * Scopes requis: channels:read, groups:read
     */
    async getChannels(accessToken) {
        const channels = [];
        const seen = new Set();
        const add = (ch) => {
            if (ch && ch.id && !seen.has(ch.id)) {
                seen.add(ch.id);
                channels.push(this._mapChannel(ch));
            }
        };

        try {
            const types = 'public_channel,private_channel';
            let cursor = null;
            do {
                const params = { types, limit: 200, exclude_archived: true };
                if (cursor) params.cursor = cursor;
                const response = await axios.get(`${this.apiBaseUrl}/conversations.list`, {
                    params,
                    headers: { 'Authorization': `Bearer ${accessToken}` }
                });
                if (!response.data.ok) {
                    throw new Error(response.data.error || 'conversations.list failed');
                }
                const list = response.data.channels || [];
                list.forEach(add);
                cursor = response.data.response_metadata?.next_cursor || null;
            } while (cursor);

            if (channels.length === 0) {
                let userCursor = null;
                do {
                    const userParams = { types: 'public_channel,private_channel', limit: 200 };
                    if (userCursor) userParams.cursor = userCursor;
                    const uRes = await axios.get(`${this.apiBaseUrl}/users.conversations`, {
                        params: userParams,
                        headers: { 'Authorization': `Bearer ${accessToken}` }
                    });
                    if (!uRes.data.ok) break;
                    const uList = uRes.data.channels || [];
                    uList.forEach(add);
                    userCursor = uRes.data.response_metadata?.next_cursor || null;
                } while (userCursor);
            }

            return channels;
        } catch (error) {
            const slackError = error.response?.data?.error || error.message;
            const slackErrorMsg = error.response?.data?.error_message || '';
            console.error('Slack getChannels error:', slackError, slackErrorMsg);
            if (slackError === 'missing_scope') {
                throw new Error(
                    'MISSING_SCOPE: Ajoutez "channels:read" et "groups:read" aux Scopes du jeton du bot (OAuth & Permissions), puis déconnectez et reconnectez Slack.'
                );
            }
            if (slackError === 'invalid_auth' || slackError === 'account_inactive') {
                throw new Error(
                    `Slack (${slackError}): Le jeton de cet espace de travail n'est plus valide. Déconnectez Slack puis reconnectez-vous en choisissant cet espace de travail.`
                );
            }
            throw new Error(slackError + (slackErrorMsg ? ` — ${slackErrorMsg}` : '') || 'Impossible de récupérer la liste des canaux Slack');
        }
    }
}

module.exports = SlackAdapter;
