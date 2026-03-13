const BaseOAuthAdapter = require('./baseAdapter');
const axios = require('axios');

/**
 * Adapter OAuth pour Instagram
 * Business Login for Instagram - Documentation Meta :
 * https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login
 *
 * - Authorization : https://www.instagram.com/oauth/authorize
 * - Token exchange : POST https://api.instagram.com/oauth/access_token
 * - Long-lived : GET https://graph.instagram.com/access_token (grant_type=ig_exchange_token)
 * - Refresh : GET https://graph.instagram.com/refresh_access_token (grant_type=ig_refresh_token)
 */
class InstagramAdapter extends BaseOAuthAdapter {
    constructor(config) {
        super('instagram', config);
        // Business Login : Meta recommande www.instagram.com/oauth/authorize
        this.authUrl = 'https://www.instagram.com/oauth/authorize';
        this.tokenUrl = 'https://api.instagram.com/oauth/access_token';
        this.apiBaseUrl = 'https://graph.instagram.com';
        this.graphApiBaseUrl = 'https://graph.facebook.com/v18.0';
    }

    getAuthorizationUrl(state) {
        const params = new URLSearchParams({
            client_id: this.clientId,
            redirect_uri: this.redirectUri,
            response_type: 'code',
            scope: this.scopes.join(','),
            state: state || ''
        });
        // enable_fb_login=false : masquer "Se connecter avec Facebook" (connexion directe uniquement) — Meta Business Login
        if (process.env.INSTAGRAM_OAUTH_ENABLE_FB_LOGIN !== 'true') {
            params.set('enable_fb_login', 'false');
        }
        // force_reauth=true : forcer la reconnexion même si l'utilisateur est déjà connecté à Instagram
        if (process.env.INSTAGRAM_OAUTH_FORCE_REAUTH === 'true') {
            params.set('force_reauth', 'true');
        }
        console.log(`📷 [InstagramAdapter] authUrl=${this.authUrl}, client_id=${this.clientId?.substring(0, 10)}..., scopes=${this.scopes.join(',')}`);
        return `${this.authUrl}?${params.toString()}`;
    }
    
    async exchangeCodeForToken(code) {
        try {
            if (!this.clientId || !this.clientSecret) {
                throw new Error(`Instagram OAuth credentials missing: clientId=${!!this.clientId}, clientSecret=${!!this.clientSecret}`);
            }
            // Meta peut ajouter #_ à la fin du redirect_uri ; le code ne doit pas le contenir
            const cleanCode = typeof code === 'string' ? code.replace(/#_.*$/, '').trim() : code;

            const formData = new URLSearchParams({
                client_id: this.clientId,
                client_secret: this.clientSecret,
                grant_type: 'authorization_code',
                redirect_uri: this.redirectUri,
                code: cleanCode
            });

            const response = await axios.post(this.tokenUrl, formData.toString(), {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });

            if (response.data.error) {
                throw new Error(response.data.error.message || 'Failed to exchange code for token');
            }

            // Meta peut retourner { data: [{ access_token, user_id, permissions }] } ou { access_token, user_id }
            let tokenData = response.data;
            if (Array.isArray(response.data?.data) && response.data.data[0]) {
                tokenData = response.data.data[0];
            }

            return {
                access_token: tokenData.access_token,
                expires_in: tokenData.expires_in || 3600,
                token_type: tokenData.token_type || 'bearer',
                user_id: tokenData.user_id
            };
        } catch (error) {
            console.error('Instagram token exchange error:', error.response?.data || error.message);
            throw new Error(`Failed to exchange Instagram code: ${error.message}`);
        }
    }
    
    async refreshAccessToken(refreshToken) {
        // Token Facebook (EAA...) = connecté via Facebook Login → utiliser fb_exchange_token
        // Token Instagram (IGAA...) = connecté via Instagram Login → utiliser graph.instagram.com/refresh_access_token
        const isFacebookToken = refreshToken && String(refreshToken).trim().startsWith('EAA');
        if (isFacebookToken) {
            console.log('Instagram: Token Facebook (EAA) détecté, utilisation de fb_exchange_token');
            return await this.refreshFacebookToken(refreshToken);
        }

        try {
            // Instagram Login : endpoint sur graph.instagram.com (PAS graph.facebook.com)
            // https://developers.facebook.com/docs/instagram-platform/reference/refresh_access_token
            const response = await axios.get(`${this.apiBaseUrl}/refresh_access_token`, {
                params: {
                    grant_type: 'ig_refresh_token',
                    access_token: refreshToken
                }
            });
            
            if (response.data.error) {
                if (response.data.error.code === 190 || response.data.error.message?.includes('Invalid OAuth access token')) {
                    console.log('Instagram: Token invalide pour refresh, tentative d\'échange short-lived → long-lived');
                    return await this.exchangeShortLivedForLongLived(refreshToken);
                }
                throw new Error(response.data.error.message || 'Failed to refresh token');
            }
            
            return {
                access_token: response.data.access_token,
                expires_in: response.data.expires_in || 5184000, // 60 jours par défaut
                token_type: response.data.token_type || 'bearer'
            };
        } catch (error) {
            console.error('Instagram token refresh error:', error.response?.data || error.message);
            
            // Erreur 100 "refresh_access_token does not exist" = token Facebook utilisé avec endpoint Instagram
            const errCode = error.response?.data?.error?.code;
            const errMsg = (error.response?.data?.error?.message || '').toLowerCase();
            if (errCode === 100 && errMsg.includes('refresh_access_token')) {
                console.log('Instagram: Endpoint ig_refresh_token non applicable, tentative fb_exchange_token (token Facebook)');
                return await this.refreshFacebookToken(refreshToken);
            }
            
            if (errCode === 190) {
                console.log('Instagram: Tentative d\'échange short-lived → long-lived après échec du refresh');
                try {
                    return await this.exchangeShortLivedForLongLived(refreshToken);
                } catch (exchangeError) {
                    throw new Error(`Token Instagram invalide ou expiré. Veuillez reconnecter votre compte Instagram. Erreur: ${exchangeError.message}`);
                }
            }
            
            throw new Error(`Failed to refresh Instagram token: ${error.message}`);
        }
    }

    /**
     * Rafraîchir un token Facebook (EAA) - pour Instagram connecté via Facebook Login
     * Utilise fb_exchange_token sur graph.facebook.com
     */
    async refreshFacebookToken(accessToken) {
        const tokenUrl = 'https://graph.facebook.com/v18.0/oauth/access_token';
        const response = await axios.get(tokenUrl, {
            params: {
                grant_type: 'fb_exchange_token',
                client_id: this.clientId,
                client_secret: this.clientSecret,
                fb_exchange_token: accessToken
            }
        });
        if (response.data.error) {
            throw new Error(response.data.error.message || 'Failed to refresh Facebook token');
        }
        return {
            access_token: response.data.access_token,
            expires_in: response.data.expires_in || 5184000, // 60 jours
            token_type: response.data.token_type || 'bearer'
        };
    }
    
    /**
     * Échange un short-lived token (1h) pour un long-lived token (60 jours)
     * Note: Avec la nouvelle API Instagram Login, le token retourné peut déjà être long-lived
     * Si l'échange échoue, on considère que le token est déjà long-lived
     */
    async exchangeShortLivedForLongLived(shortLivedToken) {
        try {
            // Utiliser graph.instagram.com pour l'échange (pas graph.facebook.com)
            // Documentation: https://developers.facebook.com/docs/instagram-platform/reference/access_token
            const response = await axios.get(`${this.apiBaseUrl}/access_token`, {
                params: {
                    grant_type: 'ig_exchange_token',
                    client_secret: this.clientSecret,
                    access_token: shortLivedToken
                }
            });
            
            if (response.data.error) {
                // Si l'erreur est "Invalid OAuth access token", le token est peut-être déjà long-lived
                // ou le format n'est pas compatible avec l'échange
                if (response.data.error.code === 190 || 
                    response.data.error.message?.includes('Cannot parse access token') ||
                    response.data.error.message?.includes('Invalid OAuth access token')) {
                    console.log('Instagram: Le token semble déjà être long-lived ou incompatible avec l\'échange. Utilisation du token tel quel.');
                    // Retourner le token original avec une expiration de 60 jours (assumé)
                    return {
                        access_token: shortLivedToken,
                        expires_in: 5184000, // 60 jours
                        token_type: 'bearer'
                    };
                }
                throw new Error(response.data.error.message || 'Failed to exchange token');
            }
            
            return {
                access_token: response.data.access_token,
                expires_in: response.data.expires_in || 5184000, // 60 jours par défaut
                token_type: response.data.token_type || 'bearer'
            };
        } catch (error) {
            // Si l'erreur est "Invalid OAuth access token" (code 190), le token est peut-être déjà long-lived
            if (error.response?.data?.error?.code === 190 || 
                error.response?.data?.error?.message?.includes('Cannot parse access token') ||
                error.response?.data?.error?.message?.includes('Invalid OAuth access token')) {
                console.log('Instagram: Le token semble déjà être long-lived. Utilisation du token tel quel.');
                // Retourner le token original avec une expiration de 60 jours (assumé)
                return {
                    access_token: shortLivedToken,
                    expires_in: 5184000, // 60 jours
                    token_type: 'bearer'
                };
            }
            
            console.error('Instagram token exchange error:', error.response?.data || error.message);
            throw error;
        }
    }
    
    async revokeToken(token) {
        try {
            // Instagram via Facebook utilise l'endpoint Facebook pour révoquer
            const response = await axios.delete(`${this.apiBaseUrl}/me/permissions`, {
                params: {
                    access_token: token
                }
            });
            
            return response.data.success === true;
        } catch (error) {
            // Gérer les erreurs OAuthException (code 190) comme succès
            if (error.response?.data?.error?.code === 190) {
                console.warn('Token already revoked or invalid');
                return true;
            }
            console.error('Instagram token revoke error:', error.response?.data || error.message);
            // Même en cas d'erreur, on considère que la déconnexion est réussie
            return true;
        }
    }
    
    async validateToken(token) {
        try {
            const apiVersion = process.env.INSTAGRAM_API_VERSION || 'v18.0';
            const response = await axios.get(`${this.apiBaseUrl}/${apiVersion}/me`, {
                params: {
                    access_token: token,
                    fields: 'id,user_id'
                }
            });
            
            return response.data && response.data.id ? true : false;
        } catch (error) {
            return false;
        }
    }
    
    async getUserInfo(token) {
        try {
            // Meta Business Login : GET graph.instagram.com/me avec user_id (Instagram professional account ID)
            // https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/get-started
            const apiVersion = process.env.INSTAGRAM_API_VERSION || 'v18.0';
            const response = await axios.get(`${this.apiBaseUrl}/${apiVersion}/me`, {
                params: {
                    access_token: token,
                    fields: 'id,user_id,username,account_type'
                }
            });
            
            const data = response.data;
            
            // Vérifier que c'est un compte Business ou Creator
            // account_type peut être 'BUSINESS' ou 'MEDIA_CREATOR' (Creator)
            if (data.account_type && data.account_type !== 'BUSINESS' && data.account_type !== 'MEDIA_CREATOR') {
                throw new Error('Votre compte Instagram doit être un compte Business ou Creator pour utiliser l\'API. Veuillez convertir votre compte en compte professionnel dans les paramètres Instagram.');
            }
            
            // L'ID retourné par /me avec le champ 'user_id' est l'Instagram Business Account ID
            // C'est cet ID qu'on utilise pour publier
            const instagramBusinessAccountId = data.user_id || data.id;
            
            if (!instagramBusinessAccountId) {
                throw new Error('Impossible de récupérer l\'Instagram Business Account ID. Vérifiez que votre compte est bien un compte Business ou Creator.');
            }
            
            // Ne pas appeler graph.facebook.com/me/permissions avec un token Instagram (Instagram Login) :
            // ce token est valide pour graph.instagram.com uniquement, l'appel renverrait 400.
            
            return {
                social_user_id: instagramBusinessAccountId, // Instagram Business Account ID
                social_username: data.username,
                social_email: null, // Instagram ne fournit pas l'email via API
                account_type: data.account_type,
                // Plus besoin de page_access_token - on utilise directement le token Instagram
            };
            
        } catch (error) {
            console.error('Instagram getUserInfo error:', error.response?.data || error.message);
            
            // Si l'erreur indique que ce n'est pas un compte Business
            if (error.response?.data?.error?.message?.includes('business') || 
                error.response?.data?.error?.message?.includes('Business') ||
                error.response?.data?.error?.message?.includes('professional')) {
                throw new Error('Votre compte Instagram doit être un compte Business ou Creator. Veuillez convertir votre compte en compte professionnel dans les paramètres Instagram.');
            }
            
            throw new Error(`Failed to get Instagram user info: ${error.message}`);
        }
    }
}

module.exports = InstagramAdapter;

