const BaseOAuthAdapter = require('./baseAdapter');
const axios = require('axios');

/**
 * Adapter OAuth pour TikTok (Login Kit)
 * Documentation: https://developers.tiktok.com/doc/login-kit-overview
 * Token management: https://developers.tiktok.com/doc/oauth-user-access-token-management
 * User info: https://developers.tiktok.com/doc/tiktok-api-v2-get-user-info
 */
class TikTokAdapter extends BaseOAuthAdapter {
    constructor(config) {
        super('tiktok', config);
        // TikTok exige que redirect_uri corresponde EXACTEMENT à l'URI enregistrée (Login Kit > Redirect URI), sans slash final
        this.redirectUri = (this.redirectUri || '').replace(/\/+$/, '');
        this.authUrl = 'https://www.tiktok.com/v2/auth/authorize/';
        this.tokenUrl = 'https://open.tiktokapis.com/v2/oauth/token/';
        this.revokeUrl = 'https://open.tiktokapis.com/v2/oauth/revoke/';
        this.apiBaseUrl = 'https://open.tiktokapis.com/v2';
    }

    getAuthorizationUrl(state) {
        const params = new URLSearchParams({
            client_key: this.clientId,
            redirect_uri: this.redirectUri,
            response_type: 'code',
            scope: this.scopes.join(','),
            state: state || ''
        });
        return `${this.authUrl}?${params.toString()}`;
    }

    async exchangeCodeForToken(code, _codeVerifier = null) {
        try {
            const data = new URLSearchParams({
                client_key: this.clientId,
                client_secret: this.clientSecret,
                code: code,
                grant_type: 'authorization_code',
                redirect_uri: this.redirectUri
            });

            const response = await axios.post(this.tokenUrl, data.toString(), {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });

            if (response.data.error) {
                throw new Error(response.data.error_description || response.data.error || 'Échec de l\'échange du code');
            }

            const tokenData = {
                access_token: response.data.access_token,
                refresh_token: response.data.refresh_token,
                expires_in: response.data.expires_in ?? 86400,
                token_type: response.data.token_type || 'Bearer',
                scope: response.data.scope
            };
            if (response.data.open_id) {
                tokenData.open_id = response.data.open_id;
            }
            return tokenData;
        } catch (error) {
            const errData = error.response?.data;
            console.error('TikTok token exchange error:', errData || error.message);
            throw new Error(errData?.error_description || errData?.error || error.message);
        }
    }

    async refreshAccessToken(refreshToken) {
        try {
            const data = new URLSearchParams({
                client_key: this.clientId,
                client_secret: this.clientSecret,
                grant_type: 'refresh_token',
                refresh_token: refreshToken
            });

            const response = await axios.post(this.tokenUrl, data.toString(), {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });

            if (response.data.error) {
                throw new Error(response.data.error_description || response.data.error || 'Échec du refresh');
            }

            return {
                access_token: response.data.access_token,
                refresh_token: response.data.refresh_token ?? refreshToken,
                expires_in: response.data.expires_in ?? 86400,
                token_type: response.data.token_type || 'Bearer',
                open_id: response.data.open_id
            };
        } catch (error) {
            const errData = error.response?.data;
            console.error('TikTok token refresh error:', errData || error.message);
            throw new Error(errData?.error_description || errData?.error || error.message);
        }
    }

    async revokeToken(token) {
        try {
            const data = new URLSearchParams({
                client_key: this.clientId,
                client_secret: this.clientSecret,
                token: token
            });
            const response = await axios.post(this.revokeUrl, data.toString(), {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });
            return response.status === 200;
        } catch (error) {
            console.error('TikTok token revoke error:', error.response?.data || error.message);
            return false;
        }
    }

    async validateToken(token) {
        try {
            const response = await axios.get(`${this.apiBaseUrl}/user/info/`, {
                params: { fields: 'open_id' },
                headers: { Authorization: `Bearer ${token}` }
            });
            return !!(response.data?.data?.user);
        } catch {
            return false;
        }
    }

    async getUserInfo(token) {
        try {
            // Champs couverts par user.info.basic uniquement (pas username = user.info.profile, non demandé en prod)
            const response = await axios.get(`${this.apiBaseUrl}/user/info/`, {
                params: {
                    fields: 'open_id,union_id,avatar_url,display_name'
                },
                headers: { Authorization: `Bearer ${token}` }
            });

            const user = response.data?.data?.user;
            if (!user) {
                return {
                    social_user_id: null,
                    social_username: 'TikTok User',
                    social_email: null,
                    name: 'TikTok User'
                };
            }

            return {
                social_user_id: user.open_id || user.union_id,
                social_username: user.username || user.display_name || `user_${user.open_id}`,
                social_email: null,
                name: user.display_name || user.username || 'TikTok User'
            };
        } catch (error) {
            console.error('TikTok getUserInfo error:', error.response?.data || error.message);
            return {
                social_user_id: null,
                social_username: 'TikTok User',
                social_email: null,
                name: 'TikTok User'
            };
        }
    }
}

module.exports = TikTokAdapter;
