const BaseOAuthAdapter = require('./baseAdapter');
const axios = require('axios');

/**
 * Adapter OAuth pour WhatsApp Business
 * WhatsApp Business utilise l'API Meta (Facebook) avec des endpoints spécifiques
 * Documentation: https://developers.facebook.com/docs/whatsapp/cloud-api/get-started
 */
class WhatsAppAdapter extends BaseOAuthAdapter {
    constructor(config) {
        super('whatsapp', config);
        // WhatsApp Business utilise l'API Meta
        this.authUrl = 'https://www.facebook.com/v18.0/dialog/oauth';
        this.tokenUrl = 'https://graph.facebook.com/v18.0/oauth/access_token';
        this.apiBaseUrl = 'https://graph.facebook.com/v18.0';
    }
    
    getAuthorizationUrl(state) {
        const params = new URLSearchParams({
            client_id: this.clientId,
            redirect_uri: this.redirectUri,
            state: state,
            scope: this.scopes.join(','),
            response_type: 'code'
        });
        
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
            console.error('WhatsApp token exchange error:', error.response?.data || error.message);
            throw new Error(`Failed to exchange WhatsApp code: ${error.message}`);
        }
    }
    
    async refreshAccessToken(refreshToken) {
        try {
            // WhatsApp utilise le même système que Facebook pour le refresh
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
            console.error('WhatsApp token refresh error:', error.response?.data || error.message);
            throw new Error(`Failed to refresh WhatsApp token: ${error.message}`);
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
                console.log('WhatsApp token is already invalid or revoked (this is normal)');
                return true;
            }
            
            // Autres erreurs : logger mais ne pas bloquer
            console.warn('WhatsApp token revoke warning:', errorData || error.message);
            // Considérer comme succès car le token sera désactivé dans notre base de toute façon
            return true;
        }
    }
    
    async validateToken(token) {
        try {
            // Pour WhatsApp, on peut vérifier via l'endpoint des comptes WhatsApp Business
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
            // WhatsApp Business utilise l'API Meta, similaire à Facebook
            // Essayer de récupérer le maximum d'informations disponibles
            const fields = 'id,name,email,first_name,last_name';
            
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
            
            // Pour WhatsApp Business, récupérer le Phone Number ID via la chaîne officielle Meta :
            // me/businesses → {business_id}/owned_whatsapp_business_accounts → {waba_id}/phone_numbers
            let phoneNumberId = null;
            try {
                const businessResponse = await axios.get(`${this.apiBaseUrl}/me/businesses`, {
                    params: { access_token: token }
                });
                
                if (businessResponse.data.data && businessResponse.data.data.length > 0) {
                    for (const business of businessResponse.data.data) {
                        try {
                            const wabaResponse = await axios.get(`${this.apiBaseUrl}/${business.id}/owned_whatsapp_business_accounts`, {
                                params: { access_token: token }
                            });
                            if (!wabaResponse.data.data || wabaResponse.data.data.length === 0) continue;
                            
                            for (const waba of wabaResponse.data.data) {
                                try {
                                    const phoneResponse = await axios.get(`${this.apiBaseUrl}/${waba.id}/phone_numbers`, {
                                        params: { access_token: token }
                                    });
                                    if (phoneResponse.data.data && phoneResponse.data.data.length > 0) {
                                        phoneNumberId = phoneResponse.data.data[0].id;
                                        console.log(`WhatsApp: Phone Number ID trouvé via WABA: ${phoneNumberId}`);
                                        break;
                                    }
                                } catch (e) {
                                    // ignore, try next WABA
                                }
                            }
                            if (phoneNumberId) break;
                        } catch (e) {
                            // ignore, try next business
                        }
                    }
                }
                
                // Fallback: /me/phone_numbers (certains tokens le supportent)
                if (!phoneNumberId) {
                    const phoneResponse = await axios.get(`${this.apiBaseUrl}/me/phone_numbers`, {
                        params: { access_token: token }
                    });
                    if (phoneResponse.data.data && phoneResponse.data.data.length > 0) {
                        phoneNumberId = phoneResponse.data.data[0].id;
                        console.log(`WhatsApp: Phone Number ID trouvé via /me/phone_numbers: ${phoneNumberId}`);
                    }
                }
            } catch (err) {
                console.warn('WhatsApp: Récupération Phone Number ID:', err.response?.data?.error?.message || err.message);
            }
            
            return {
                social_user_id: data.id,
                social_username: username || data.name || 'WhatsApp User',
                social_email: data.email || null,
                name: fullName || data.name || 'WhatsApp User',
                // Stocker le Phone Number ID pour l'utiliser lors de la publication
                phone_number_id: phoneNumberId
            };
        } catch (error) {
            console.error('WhatsApp getUserInfo error:', error.response?.data || error.message);
            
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
                    console.error('WhatsApp getUserInfo fallback error:', fallbackError.response?.data || fallbackError.message);
                }
            }
            
            throw new Error(`Failed to get WhatsApp user info: ${error.message}`);
        }
    }
}

module.exports = WhatsAppAdapter;

