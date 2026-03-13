const BaseOAuthAdapter = require('./baseAdapter');
const axios = require('axios');

/**
 * Adapter OAuth pour Google (services autres que YouTube)
 * Documentation: https://developers.google.com/identity/protocols/oauth2
 * Google utilise OAuth 2.0 standard
 */
class GoogleAdapter extends BaseOAuthAdapter {
    constructor(config) {
        super('google', config);
        this.authUrl = 'https://accounts.google.com/o/oauth2/v2/auth';
        this.tokenUrl = 'https://oauth2.googleapis.com/token';
        this.apiBaseUrl = 'https://www.googleapis.com';
    }
    
    getAuthorizationUrl(state) {
        const params = new URLSearchParams({
            client_id: this.clientId,
            redirect_uri: this.redirectUri,
            response_type: 'code',
            scope: this.scopes.join(' '),
            state: state,
            access_type: 'offline', // Pour obtenir un refresh token
            prompt: 'consent' // Force la demande de consentement
        });
        
        return `${this.authUrl}?${params.toString()}`;
    }
    
    async exchangeCodeForToken(code) {
        try {
            const data = {
                client_id: this.clientId,
                client_secret: this.clientSecret,
                code: code,
                grant_type: 'authorization_code',
                redirect_uri: this.redirectUri
            };
            
            const response = await axios.post(this.tokenUrl, data, {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded'
                }
            });
            
            if (response.data.error) {
                throw new Error(response.data.error_description || 'Failed to exchange code for token');
            }
            
            return {
                access_token: response.data.access_token,
                refresh_token: response.data.refresh_token,
                expires_in: response.data.expires_in || 3600,
                token_type: response.data.token_type || 'Bearer'
            };
        } catch (error) {
            console.error('Google token exchange error:', error.response?.data || error.message);
            throw new Error(`Failed to exchange Google code: ${error.message}`);
        }
    }
    
    async refreshAccessToken(refreshToken) {
        try {
            const data = {
                client_id: this.clientId,
                client_secret: this.clientSecret,
                refresh_token: refreshToken,
                grant_type: 'refresh_token'
            };
            
            const response = await axios.post(this.tokenUrl, data, {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded'
                }
            });
            
            if (response.data.error) {
                throw new Error(response.data.error_description || 'Failed to refresh token');
            }
            
            return {
                access_token: response.data.access_token,
                expires_in: response.data.expires_in || 3600,
                token_type: response.data.token_type || 'Bearer',
                // Google ne renvoie pas toujours un nouveau refresh_token
                refresh_token: response.data.refresh_token || refreshToken
            };
        } catch (error) {
            console.error('Google token refresh error:', error.response?.data || error.message);
            
            // Préserver les informations d'erreur pour une meilleure gestion
            const errorData = error.response?.data || {};
            const errorInfo = {
                message: error.message,
                error: errorData.error,
                error_description: errorData.error_description,
                statusCode: error.response?.status
            };
            
            // Créer une erreur avec plus d'informations
            const enhancedError = new Error(`Failed to refresh Google token: ${error.message}`);
            enhancedError.originalError = errorInfo;
            enhancedError.isTokenRevoked = errorData.error === 'invalid_grant' || 
                                          errorData.error_description?.toLowerCase().includes('expired') ||
                                          errorData.error_description?.toLowerCase().includes('revoked');
            
            throw enhancedError;
        }
    }
    
    async revokeToken(token) {
        try {
            const response = await axios.post('https://oauth2.googleapis.com/revoke', null, {
                params: {
                    token: token
                }
            });
            
            return response.status === 200;
        } catch (error) {
            console.error('Google token revoke error:', error.response?.data || error.message);
            return false;
        }
    }
    
    async validateToken(token) {
        try {
            const response = await axios.get(`${this.apiBaseUrl}/oauth2/v2/userinfo`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            
            return response.data && response.data.id ? true : false;
        } catch (error) {
            return false;
        }
    }
    
    async getUserInfo(token) {
        try {
            const response = await axios.get(`${this.apiBaseUrl}/oauth2/v2/userinfo`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            
            return {
                social_user_id: response.data.id,
                social_username: response.data.email?.split('@')[0] || response.data.name,
                social_email: response.data.email,
                name: response.data.name
            };
        } catch (error) {
            console.error('Google getUserInfo error:', error.response?.data || error.message);
            throw new Error(`Failed to get Google user info: ${error.message}`);
        }
    }
}

module.exports = GoogleAdapter;

