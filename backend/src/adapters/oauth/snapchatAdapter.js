const BaseOAuthAdapter = require('./baseAdapter');
const axios = require('axios');

/**
 * Adapter OAuth pour Snapchat (Marketing API / Public Profile API)
 * Documentation:
 * - Get Started: https://developers.snap.com/api/marketing-api/Public-Profile-API/GetStarted
 * - OAuth: scope snapchat-profile-api (authorize + access_token)
 * - User (Ads API): https://docs.snap.com/api/marketing-api/Ads-API/user (GET /v1/me)
 */
class SnapchatAdapter extends BaseOAuthAdapter {
    constructor(config) {
        super('snapchat', config);
        this.authUrl = 'https://accounts.snapchat.com/login/oauth2/authorize';
        this.tokenUrl = 'https://accounts.snapchat.com/login/oauth2/access_token';
        this.adsApiBaseUrl = 'https://adsapi.snapchat.com/v1';
        this.businessApiBaseUrl = 'https://businessapi.snapchat.com';
    }

    getAuthorizationUrl(state) {
        const redirectUri = (this.redirectUri || '').replace(/\/+$/, '');
        const params = new URLSearchParams({
            response_type: 'code',
            client_id: this.clientId,
            redirect_uri: redirectUri,
            scope: (this.scopes && this.scopes.length) ? this.scopes.join(' ') : 'snapchat-profile-api',
            state: state
        });
        return `${this.authUrl}?${params.toString()}`;
    }

    async exchangeCodeForToken(code) {
        try {
            const redirectUri = (this.redirectUri || '').replace(/\/+$/, '');
            const data = new URLSearchParams({
                grant_type: 'authorization_code',
                code: code,
                redirect_uri: redirectUri,
                client_id: this.clientId,
                client_secret: this.clientSecret
            });

            const response = await axios.post(this.tokenUrl, data, {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });

            if (response.data.error) {
                throw new Error(response.data.error_description || response.data.error || 'Échec de l\'échange du code');
            }

            return {
                access_token: response.data.access_token,
                refresh_token: response.data.refresh_token,
                expires_in: response.data.expires_in ?? 3600,
                token_type: response.data.token_type || 'Bearer',
                scope: response.data.scope
            };
        } catch (error) {
            const errData = error.response?.data;
            console.error('Snapchat token exchange error:', errData || error.message);
            throw new Error(errData?.error_description || errData?.error || error.message);
        }
    }

    async refreshAccessToken(refreshToken) {
        try {
            const data = new URLSearchParams({
                grant_type: 'refresh_token',
                refresh_token: refreshToken,
                client_id: this.clientId,
                client_secret: this.clientSecret
            });

            const response = await axios.post(this.tokenUrl, data, {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });

            if (response.data.error) {
                throw new Error(response.data.error_description || response.data.error || 'Échec du refresh');
            }

            return {
                access_token: response.data.access_token,
                refresh_token: response.data.refresh_token ?? refreshToken,
                expires_in: response.data.expires_in ?? 3600,
                token_type: response.data.token_type || 'Bearer',
                scope: response.data.scope
            };
        } catch (error) {
            const errData = error.response?.data;
            console.error('Snapchat token refresh error:', errData || error.message);
            throw new Error(errData?.error_description || errData?.error || error.message);
        }
    }

    async revokeToken() {
        // Snapchat ne fournit pas d'endpoint de révocation direct ; la déconnexion est gérée côté client.
        return true;
    }

    async validateToken(token) {
        try {
            const response = await axios.get(`${this.adsApiBaseUrl}/me`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            return !!(response.data?.me?.id);
        } catch {
            return false;
        }
    }

    /**
     * Récupère le Public Profile de l'utilisateur via l'endpoint "my_profile" (Public Profile API).
     * Doc: GET businessapi.snapchat.com/v1/public_profiles/my_profile avec token snapchat-profile-api.
     * Si succès, social_user_id = Public Profile ID (UUID) → pré-remplit / utilise automatiquement à la publication.
     */
    async getUserInfo(token) {
        try {
            const response = await axios.get(
                `${this.businessApiBaseUrl}/v1/public_profiles/my_profile`,
                {
                    headers: { Authorization: `Bearer ${token}` },
                    timeout: 10000
                }
            );
            const profile = response.data?.public_profile;
            if (profile && profile.id) {
                return {
                    social_user_id: profile.id,
                    social_username: profile.snap_user_name || profile.display_name || `profile_${profile.id}`,
                    social_email: profile.email || null,
                    name: profile.display_name || profile.snap_user_name || 'Snapchat User'
                };
            }
        } catch (error) {
            // App non allowlistée, ou utilisateur sans Public Profile → fallback (l'utilisateur saisira le Profile ID à la publication)
            const status = error.response?.status;
            const errMsg = error.response?.data?.display_message || error.response?.data?.debug_message || error.message;
            if (status !== 403 && status !== 404) {
                console.warn('Snapchat getUserInfo (my_profile):', errMsg || status);
            }
        }
        return {
            social_user_id: null,
            social_username: 'Snapchat User',
            social_email: null,
            name: 'Snapchat User'
        };
    }
}

module.exports = SnapchatAdapter;
