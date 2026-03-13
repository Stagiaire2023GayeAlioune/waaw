const BaseOAuthAdapter = require('./baseAdapter');
const axios = require('axios');

/**
 * Adapter OAuth pour Tumblr
 * Documentation: https://www.tumblr.com/docs/en/api/v2
 * Tumblr utilise OAuth 2.0
 */
class TumblrAdapter extends BaseOAuthAdapter {
    constructor(config) {
        super('tumblr', config);
        this.authUrl = 'https://www.tumblr.com/oauth2/authorize';
        this.tokenUrl = 'https://api.tumblr.com/v2/oauth2/token';
        this.apiBaseUrl = 'https://api.tumblr.com/v2';
    }

    getAuthorizationUrl(state) {
        const params = new URLSearchParams({
            client_id: this.clientId,
            response_type: 'code',
            state: state,
            redirect_uri: this.redirectUri,
            scope: (this.scopes && this.scopes.length) ? this.scopes.join(' ') : ''
        });
        return `${this.authUrl}?${params.toString()}`;
    }

    async exchangeCodeForToken(code) {
        try {
            const data = {
                grant_type: 'authorization_code',
                code: code,
                redirect_uri: this.redirectUri,
                client_id: this.clientId,
                client_secret: this.clientSecret || ''
            };
            const response = await axios.post(this.tokenUrl, new URLSearchParams(data), {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });
            if (response.data.error) {
                throw new Error(response.data.error_description || response.data.error || 'Échec échange code Tumblr');
            }
            return {
                access_token: response.data.access_token,
                refresh_token: response.data.refresh_token || null,
                expires_in: response.data.expires_in || 3600,
                token_type: response.data.token_type || 'bearer'
            };
        } catch (error) {
            const body = error.response?.data;
            console.error('Tumblr token exchange error:', body || error.message);
            throw new Error(`Échec échange code Tumblr: ${body?.error_description || body?.error || error.message}`);
        }
    }

    async refreshAccessToken(refreshToken) {
        try {
            const data = {
                grant_type: 'refresh_token',
                refresh_token: refreshToken,
                client_id: this.clientId,
                client_secret: this.clientSecret
            };
            const response = await axios.post(this.tokenUrl, new URLSearchParams(data), {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });
            if (response.data.error) {
                throw new Error(response.data.error_description || response.data.error || 'Échec refresh Tumblr');
            }
            return {
                access_token: response.data.access_token,
                refresh_token: response.data.refresh_token || refreshToken,
                expires_in: response.data.expires_in || 3600,
                token_type: response.data.token_type || 'bearer'
            };
        } catch (error) {
            console.error('Tumblr token refresh error:', error.response?.data || error.message);
            throw new Error(`Échec refresh token Tumblr: ${error.message}`);
        }
    }

    async revokeToken(token) {
        try {
            const revokeUrl = 'https://api.tumblr.com/v2/oauth2/revoke';
            await axios.post(revokeUrl, new URLSearchParams({ token }), {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });
            return true;
        } catch (error) {
            console.error('Tumblr token revoke error:', error.response?.data || error.message);
            return false;
        }
    }

    async validateToken(token) {
        try {
            const response = await axios.get(`${this.apiBaseUrl}/user/info`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            return response.data?.meta?.status === 200 && response.data?.response?.user;
        } catch (error) {
            return false;
        }
    }

    async getUserInfo(accessToken) {
        const response = await axios.get(`${this.apiBaseUrl}/user/info`, {
            headers: { 'Authorization': `Bearer ${accessToken}` }
        });
        const data = response.data?.response;
        if (!data || !data.user) {
            throw new Error('Impossible de récupérer les infos Tumblr.');
        }
        const user = data.user;
        const blogs = user.blogs || [];
        const primaryBlog = blogs.find(b => b.primary) || blogs[0];
        return {
            social_user_id: user.name || user.uuid || '',
            social_username: user.name || user.uuid,
            social_email: null,
            tumblr_blogs: blogs.map(b => ({ name: b.name, url: b.url })),
            tumblr_primary_blog: primaryBlog ? primaryBlog.name : null
        };
    }
}

module.exports = TumblrAdapter;
