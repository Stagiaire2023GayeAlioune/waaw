const BaseOAuthAdapter = require('./baseAdapter');
const axios = require('axios');

/**
 * Adapter OAuth pour LinkedIn
 * Documentation: https://learn.microsoft.com/en-us/linkedin/shared/authentication/authentication
 */
class LinkedInAdapter extends BaseOAuthAdapter {
    constructor(config) {
        super('linkedin', config);
        this.authUrl = 'https://www.linkedin.com/oauth/v2/authorization';
        this.tokenUrl = 'https://www.linkedin.com/oauth/v2/accessToken';
        this.apiBaseUrl = 'https://api.linkedin.com/v2';
    }
    
    getAuthorizationUrl(state) {
        const params = new URLSearchParams({
            response_type: 'code',
            client_id: this.clientId,
            redirect_uri: this.redirectUri,
            state: state,
            scope: this.scopes.join(' ')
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
                client_secret: this.clientSecret
            };
            
            const response = await axios.post(this.tokenUrl, new URLSearchParams(data), {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded'
                }
            });
            
            if (response.data.error) {
                throw new Error(response.data.error_description || response.data.error || 'Failed to exchange code for token');
            }
            
            return {
                access_token: response.data.access_token,
                refresh_token: response.data.refresh_token || null, // LinkedIn peut ne pas retourner de refresh_token
                expires_in: response.data.expires_in || 3600,
                token_type: response.data.token_type || 'Bearer'
            };
        } catch (error) {
            console.error('LinkedIn token exchange error:', error.response?.data || error.message);
            throw new Error(`Failed to exchange LinkedIn code: ${error.message}`);
        }
    }
    
    async refreshAccessToken(refreshToken) {
        try {
            if (!refreshToken) {
                throw new Error('No refresh token available for LinkedIn');
            }
            
            const data = {
                grant_type: 'refresh_token',
                refresh_token: refreshToken,
                client_id: this.clientId,
                client_secret: this.clientSecret
            };
            
            const response = await axios.post(this.tokenUrl, new URLSearchParams(data), {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded'
                }
            });
            
            if (response.data.error) {
                throw new Error(response.data.error_description || response.data.error || 'Failed to refresh token');
            }
            
            return {
                access_token: response.data.access_token,
                refresh_token: response.data.refresh_token || refreshToken,
                expires_in: response.data.expires_in || 3600,
                token_type: response.data.token_type || 'Bearer'
            };
        } catch (error) {
            console.error('LinkedIn token refresh error:', error.response?.data || error.message);
            throw new Error(`Failed to refresh LinkedIn token: ${error.message}`);
        }
    }
    
    async revokeToken(token) {
        try {
            // LinkedIn utilise un endpoint de révocation
            const response = await axios.post('https://www.linkedin.com/oauth/v2/revoke', null, {
                params: {
                    token: token
                }
            });
            
            return response.status === 200;
        } catch (error) {
            console.error('LinkedIn token revoke error:', error.response?.data || error.message);
            return false;
        }
    }
    
    async validateToken(token) {
        try {
            // Vérifier le token en récupérant les infos du profil
            const response = await axios.get(`${this.apiBaseUrl}/userinfo`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            
            return response.data && response.data.sub ? true : false;
        } catch (error) {
            return false;
        }
    }

    /**
     * Récupère les infos utilisateur (OpenID Connect userinfo).
     * @param {string} token - Token d'accès
     * @returns {Promise<Object>} - { social_user_id, social_username, social_email, name }
     */
    async getUserInfo(token) {
        try {
            const response = await axios.get(`${this.apiBaseUrl}/userinfo`, {
                headers: { 'Authorization': `Bearer ${token}` },
                timeout: 10000
            });
            const d = response.data || {};
            const name = d.name || [d.given_name, d.family_name].filter(Boolean).join(' ') || 'LinkedIn';
            return {
                social_user_id: d.sub || null,
                social_username: d.name || d.given_name || 'LinkedIn',
                social_email: d.email || null,
                name: name
            };
        } catch (error) {
            console.error('LinkedIn getUserInfo error:', error.response?.data || error.message);
            throw new Error(`Impossible de récupérer le profil LinkedIn: ${error.message}`);
        }
    }
}

module.exports = LinkedInAdapter;

