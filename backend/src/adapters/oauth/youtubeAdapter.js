const BaseOAuthAdapter = require('./baseAdapter');
const axios = require('axios');

/**
 * Adapter OAuth pour YouTube
 * YouTube utilise l'API Google OAuth 2.0
 * Documentation: https://developers.google.com/youtube/v3/guides/auth/server-side-web-apps
 */
class YouTubeAdapter extends BaseOAuthAdapter {
    constructor(config) {
        super('youtube', config);
        this.authUrl = 'https://accounts.google.com/o/oauth2/v2/auth';
        this.tokenUrl = 'https://oauth2.googleapis.com/token';
        this.apiBaseUrl = 'https://www.googleapis.com/youtube/v3';
    }
    
    getAuthorizationUrl(state) {
        const params = new URLSearchParams({
            client_id: this.clientId,
            redirect_uri: this.redirectUri,
            response_type: 'code',
            scope: this.scopes.join(' '),
            state: state,
            access_type: 'offline', // Pour obtenir un refresh token
            prompt: 'consent' // Force la demande de consentement pour obtenir le refresh token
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
            console.error('YouTube token exchange error:', error.response?.data || error.message);
            throw new Error(`Failed to exchange YouTube code: ${error.message}`);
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
                // Note: Google ne renvoie pas toujours un nouveau refresh_token
                // On garde l'ancien si pas de nouveau
                refresh_token: response.data.refresh_token || refreshToken
            };
        } catch (error) {
            console.error('YouTube token refresh error:', error.response?.data || error.message);
            throw new Error(`Failed to refresh YouTube token: ${error.message}`);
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
            // Certains tokens Google/YouTube ne sont pas révocables (notamment les refresh tokens)
            // Ce n'est pas une erreur critique, on considère que la déconnexion est réussie
            if (error.response?.data?.error === 'invalid_token' && 
                error.response?.data?.error_description?.includes('not revocable')) {
                console.log('YouTube token is not revocable (this is normal for some token types)');
                return true; // Considérer comme réussi car le token sera désactivé dans notre base
            }
            console.error('YouTube token revoke error:', error.response?.data || error.message);
            return false;
        }
    }
    
    async validateToken(token) {
        try {
            const response = await axios.get(`${this.apiBaseUrl}/channels`, {
                params: {
                    part: 'snippet',
                    mine: true
                },
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            
            return response.data && response.data.items ? true : false;
        } catch (error) {
            return false;
        }
    }
    
    async getUserInfo(token) {
        try {
            // Essayer d'abord de récupérer les infos Google (plus fiable)
            let userInfo = null;
            try {
                const userResponse = await axios.get('https://www.googleapis.com/oauth2/v2/userinfo', {
                    headers: {
                        'Authorization': `Bearer ${token}`
                    }
                });
                userInfo = userResponse.data;
            } catch (userError) {
                console.warn('Could not retrieve Google user info:', userError.response?.data?.error || userError.message);
            }
            
            // Ensuite, essayer de récupérer les infos du canal YouTube
            let channel = null;
            try {
                const channelResponse = await axios.get(`${this.apiBaseUrl}/channels`, {
                    params: {
                        part: 'snippet,contentDetails',
                        mine: true
                    },
                    headers: {
                        'Authorization': `Bearer ${token}`
                    }
                });
                
                if (channelResponse.data.items && channelResponse.data.items.length > 0) {
                    channel = channelResponse.data.items[0];
                }
            } catch (channelError) {
                console.warn('Could not retrieve YouTube channel info:', channelError.response?.data?.error || channelError.message);
            }
            
            // Prioriser les infos Google si disponibles, sinon utiliser les infos du canal
            if (userInfo && userInfo.id) {
                return {
                    social_user_id: channel?.id || userInfo.id,
                    social_username: channel?.snippet?.title || userInfo.email?.split('@')[0] || userInfo.name || 'YouTube User',
                    social_email: userInfo.email || null,
                    name: userInfo.name || channel?.snippet?.title || 'YouTube User'
                };
            } else if (channel && channel.id) {
                return {
                    social_user_id: channel.id,
                    social_username: channel.snippet?.title || channel.snippet?.customUrl || 'YouTube User',
                    social_email: null, // YouTube ne fournit pas l'email via cette API
                    name: channel.snippet?.title || 'YouTube User'
                };
            } else {
                // Dernier recours : valeurs par défaut
                console.warn('Could not retrieve any user info for YouTube, using defaults');
                return {
                    social_user_id: null,
                    social_username: 'YouTube User',
                    social_email: null,
                    name: 'YouTube User'
                };
            }
        } catch (error) {
            console.error('YouTube getUserInfo error:', error.response?.data || error.message);
            // Ne pas faire échouer la connexion si on ne peut pas récupérer les infos
            return {
                social_user_id: null,
                social_username: 'YouTube User',
                social_email: null,
                name: 'YouTube User'
            };
        }
    }
}

module.exports = YouTubeAdapter;

