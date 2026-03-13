const BaseOAuthAdapter = require('./baseAdapter');
const axios = require('axios');

/**
 * Adapter OAuth pour Facebook
 * Documentation: https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow
 */
class FacebookAdapter extends BaseOAuthAdapter {
    constructor(config) {
        super('facebook', config);
        // Utiliser la même version que l'adaptateur de publication
        const apiVersion = process.env.FACEBOOK_API_VERSION || 'v21.0';
        this.authUrl = `https://www.facebook.com/${apiVersion}/dialog/oauth`;
        this.tokenUrl = `https://graph.facebook.com/${apiVersion}/oauth/access_token`;
        this.apiBaseUrl = `https://graph.facebook.com/${apiVersion}`;
    }
    
    getAuthorizationUrl(state) {
        const params = new URLSearchParams({
            client_id: this.clientId,
            redirect_uri: this.redirectUri,
            state: state,
            scope: this.scopes.join(','),
            response_type: 'code'
        });
        // Facebook Login for Business (Instagram via Facebook) : display=page + extras pour afficher
        // la sélection des comptes Instagram liés aux Pages, pas seulement les Pages
        if (this.config.display) {
            params.set('display', this.config.display);
        }
        if (this.config.extras) {
            params.set('extras', typeof this.config.extras === 'string' ? this.config.extras : JSON.stringify(this.config.extras));
        }
        
        return `${this.authUrl}?${params.toString()}`;
    }
    
    async exchangeCodeForToken(code) {
        try {
            const params = {
                client_id: this.clientId,
                client_secret: this.clientSecret,
                redirect_uri: this.redirectUri,
                code: code
            };
            
            const response = await axios.get(this.tokenUrl, { params });
            
            if (response.data.error) {
                throw new Error(response.data.error.message || 'Failed to exchange code for token');
            }
            
            return {
                access_token: response.data.access_token,
                expires_in: response.data.expires_in || 3600,
                token_type: response.data.token_type || 'bearer'
            };
        } catch (error) {
            console.error('Facebook token exchange error:', error.response?.data || error.message);
            throw new Error(`Failed to exchange Facebook code: ${error.message}`);
        }
    }
    
    async refreshAccessToken(refreshToken) {
        // Facebook utilise des tokens de longue durée (60 jours)
        // Le refresh se fait via l'endpoint de prolongation
        try {
            const params = {
                grant_type: 'fb_exchange_token',
                client_id: this.clientId,
                client_secret: this.clientSecret,
                fb_exchange_token: refreshToken
            };
            
            const response = await axios.get(this.tokenUrl, { params });
            
            if (response.data.error) {
                throw new Error(response.data.error.message || 'Failed to refresh token');
            }
            
            return {
                access_token: response.data.access_token,
                expires_in: response.data.expires_in || 5184000, // 60 jours
                token_type: response.data.token_type || 'bearer'
            };
        } catch (error) {
            const err = error.response?.data?.error || {};
            console.error('[DEBUG] Facebook token refresh error:', {
                code: err.code,
                type: err.type,
                message: err.message,
                error_subcode: err.error_subcode,
                www_authenticate: error.response?.headers?.['www-authenticate']?.substring(0, 120)
            });
            throw new Error(`Failed to refresh Facebook token: ${error.message}`);
        }
    }
    
    async revokeToken(token) {
        try {
            const response = await axios.delete(`${this.apiBaseUrl}/me/permissions`, {
                params: {
                    access_token: token
                }
            });
            
            return response.data.success === true;
        } catch (error) {
            // Gérer les cas où le token est déjà invalide ou révoqué
            const errorData = error.response?.data?.error;
            
            // Code 190 = OAuthException (token invalide, expiré, ou déjà révoqué)
            // error_subcode 458 = L'utilisateur n'a pas autorisé l'application (token déjà révoqué)
            if (errorData && errorData.code === 190) {
                // Token déjà invalide/révoqué, considérer comme succès
                console.log('Facebook token is already invalid or revoked (this is normal)');
                return true;
            }
            
            // Autres erreurs : logger mais ne pas bloquer
            console.warn('Facebook token revoke warning:', errorData || error.message);
            // Considérer comme succès car le token sera désactivé dans notre base de toute façon
            return true;
        }
    }
    
    async validateToken(token) {
        try {
            const response = await axios.get(`${this.apiBaseUrl}/me`, {
                params: {
                    access_token: token,
                    fields: 'id,name'
                }
            });
            
            return response.data && response.data.id ? true : false;
        } catch (error) {
            return false;
        }
    }
    
    async getUserInfo(token) {
        try {
            // Essayer de récupérer le maximum d'informations disponibles
            // Note: email nécessite le scope 'email' et peut ne pas être disponible en mode développement
            const fields = 'id,name,email,first_name,last_name,picture';
            
            const response = await axios.get(`${this.apiBaseUrl}/me`, {
                params: {
                    access_token: token,
                    fields: fields
                }
            });
            
            const data = response.data;
            
            // Construire le nom complet si first_name et last_name sont disponibles
            let fullName = data.name;
            if (!fullName && data.first_name && data.last_name) {
                fullName = `${data.first_name} ${data.last_name}`;
            } else if (!fullName && data.first_name) {
                fullName = data.first_name;
            }
            
            // Construire le username (peut être le nom ou l'email)
            let username = fullName || data.name;
            if (data.email) {
                username = data.email.split('@')[0]; // Utiliser la partie avant @ de l'email
            }
            
            return {
                social_user_id: data.id,
                social_username: username || data.name || 'Facebook User',
                social_email: data.email || null,
                name: fullName || data.name || 'Facebook User'
            };
        } catch (error) {
            console.error('Facebook getUserInfo error:', error.response?.data || error.message);
            
            // Si l'erreur est due à un champ non autorisé (comme email), essayer sans
            if (error.response?.data?.error?.code === 100) {
                try {
                    const fallbackResponse = await axios.get(`${this.apiBaseUrl}/me`, {
                        params: {
                            access_token: token,
                            fields: 'id,name'
                        }
                    });
                    
                    return {
                        social_user_id: fallbackResponse.data.id,
                        social_username: fallbackResponse.data.name,
                        social_email: null, // Email non disponible sans scope
                        name: fallbackResponse.data.name
                    };
                } catch (fallbackError) {
                    console.error('Facebook getUserInfo fallback error:', fallbackError.response?.data || fallbackError.message);
                }
            }
            
            throw new Error(`Failed to get Facebook user info: ${error.message}`);
        }
    }
    
    /**
     * Récupère les pages Facebook de l'utilisateur (nécessaire pour la publication)
     * @param {string} token - Token d'accès
     * @returns {Promise<Array>} - Liste des pages avec leurs access tokens
     */
    async getPages(token) {
        try {
            const response = await axios.get(`${this.apiBaseUrl}/me/accounts`, {
                params: {
                    access_token: token,
                    fields: 'id,name,access_token'
                }
            });
            
            return response.data.data || [];
        } catch (error) {
            console.error('Facebook getPages error:', error.response?.data || error.message);
            return [];
        }
    }
}

module.exports = FacebookAdapter;

