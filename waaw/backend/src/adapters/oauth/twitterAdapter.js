const BaseOAuthAdapter = require('./baseAdapter');
const axios = require('axios');
const crypto = require('crypto');

/**
 * Adapter OAuth pour Twitter/X
 * Twitter utilise OAuth 1.0a (plus complexe que OAuth 2.0)
 * Documentation: https://developer.twitter.com/en/docs/authentication/oauth-1-0a
 * 
 * Note: Twitter a migré vers OAuth 2.0 pour certaines APIs, mais l'API de publication
 * utilise encore OAuth 1.0a. Nous implémentons OAuth 2.0 si disponible, sinon OAuth 1.0a.
 */
class TwitterAdapter extends BaseOAuthAdapter {
    constructor(config) {
        super('twitter', config);
        // Twitter OAuth 2.0 (pour les nouvelles APIs)
        this.authUrl = 'https://twitter.com/i/oauth2/authorize';
        this.tokenUrl = 'https://api.twitter.com/2/oauth2/token';
        this.apiBaseUrl = 'https://api.twitter.com/2';
        // Pour OAuth 1.0a (si nécessaire)
        this.requestTokenUrl = 'https://api.twitter.com/oauth/request_token';
        this.accessTokenUrl = 'https://api.twitter.com/oauth/access_token';
        const ck = process.env.TWITTER_CONSUMER_KEY;
        const cs = process.env.TWITTER_CONSUMER_SECRET;
        const hasConsumerKey = typeof ck === 'string' && ck.trim() !== '';
        const hasConsumerSecret = typeof cs === 'string' && cs.trim() !== '';

        this.consumerKey = hasConsumerKey ? ck.trim() : this.clientId;
        this.consumerSecret = hasConsumerSecret ? cs.trim() : this.clientSecret;

        if (hasConsumerKey && hasConsumerSecret) {
            console.log('✓ Twitter OAuth 1.0a: Utilisation de TWITTER_CONSUMER_KEY et TWITTER_CONSUMER_SECRET depuis .env');
        } else {
            console.warn('⚠️  Twitter OAuth 1.0a: TWITTER_CONSUMER_KEY ou TWITTER_CONSUMER_SECRET non défini(s)');
            console.warn('⚠️  Utilisation de TWITTER_CLIENT_ID/TWITTER_CLIENT_SECRET (OAuth 2.0) - cela peut ne pas fonctionner');
            console.warn('⚠️  Pour OAuth 1.0a, vous devez définir TWITTER_CONSUMER_KEY et TWITTER_CONSUMER_SECRET dans backend/.env');
            console.warn('⚠️  Vérifiez que le fichier .env est dans le dossier backend/ et redémarrez le serveur');
        }
    }
    
    getAuthorizationUrl(state = null) {
        // Générer un code_verifier et code_challenge pour PKCE (sécurité)
        const verifier = crypto.randomBytes(32).toString('base64url');
        const codeChallenge = crypto
            .createHash('sha256')
            .update(verifier)
            .digest('base64url');
        
        // Stocker le code_verifier dans l'instance (sera récupéré dans exchangeCodeForToken)
        this.codeVerifier = verifier;
        
        const params = new URLSearchParams({
            response_type: 'code',
            client_id: this.clientId,
            redirect_uri: this.redirectUri,
            scope: this.scopes.join(' '),
            code_challenge: codeChallenge,
            code_challenge_method: 'S256'
        });
        
        // Ajouter le state si fourni (sinon il sera ajouté dans la route)
        if (state) {
            params.set('state', state);
        }
        
        // Retourner un objet avec l'URL et le codeVerifier pour PKCE
        return {
            url: `${this.authUrl}?${params.toString()}`,
            codeVerifier: verifier // Retourner le code_verifier pour le stocker dans le state
        };
    }
    
    async exchangeCodeForToken(code, codeVerifier = null) {
        try {
            // Utiliser le code_verifier fourni ou celui stocké dans l'instance
            const verifier = codeVerifier || this.codeVerifier;
            
            if (!verifier) {
                throw new Error('code_verifier manquant pour PKCE. Veuillez reconnecter votre compte Twitter/X.');
            }
            
            // Twitter OAuth 2.0 avec PKCE
            const data = {
                code: code,
                grant_type: 'authorization_code',
                client_id: this.clientId,
                redirect_uri: this.redirectUri,
                code_verifier: verifier
            };
            
            const auth = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
            
            const response = await axios.post(this.tokenUrl, new URLSearchParams(data), {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Authorization': `Basic ${auth}`
                }
            });
            
            if (response.data.error) {
                throw new Error(response.data.error_description || 'Failed to exchange code for token');
            }
            
            return {
                access_token: response.data.access_token,
                refresh_token: response.data.refresh_token,
                expires_in: response.data.expires_in || 7200,
                token_type: response.data.token_type || 'bearer'
            };
        } catch (error) {
            console.error('Twitter token exchange error:', error.response?.data || error.message);
            throw new Error(`Failed to exchange Twitter code: ${error.message}`);
        }
    }
    
    async refreshAccessToken(refreshToken) {
        try {
            const data = {
                refresh_token: refreshToken,
                grant_type: 'refresh_token',
                client_id: this.clientId
            };
            
            const auth = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
            
            const response = await axios.post(this.tokenUrl, new URLSearchParams(data), {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Authorization': `Basic ${auth}`
                }
            });
            
            if (response.data.error) {
                throw new Error(response.data.error_description || 'Failed to refresh token');
            }
            
            return {
                access_token: response.data.access_token,
                refresh_token: response.data.refresh_token || refreshToken,
                expires_in: response.data.expires_in || 7200,
                token_type: response.data.token_type || 'bearer'
            };
        } catch (error) {
            console.error('Twitter token refresh error:', error.response?.data || error.message);
            throw new Error(`Failed to refresh Twitter token: ${error.message}`);
        }
    }
    
    async revokeToken(token) {
        try {
            const response = await axios.post('https://api.twitter.com/2/oauth2/revoke', null, {
                params: {
                    token: token,
                    token_type_hint: 'access_token'
                },
                headers: {
                    'Authorization': `Basic ${Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64')}`
                }
            });
            
            return response.status === 200;
        } catch (error) {
            console.error('Twitter token revoke error:', error.response?.data || error.message);
            return false;
        }
    }
    
    async validateToken(token) {
        try {
            const response = await axios.get(`${this.apiBaseUrl}/users/me`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            
            return response.data && response.data.data ? true : false;
        } catch (error) {
            return false;
        }
    }
    
    async getUserInfo(token) {
        try {
            const response = await axios.get(`${this.apiBaseUrl}/users/me`, {
                params: {
                    'user.fields': 'id,name,username,description,profile_image_url'
                },
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            
            const data = response.data.data;
            
            return {
                social_user_id: data.id,
                social_username: data.username || data.name,
                social_email: null, // Twitter ne fournit pas l'email par défaut
                name: data.name || data.username || 'Twitter User'
            };
        } catch (error) {
            console.error('Twitter getUserInfo error:', error.response?.data || error.message);
            throw new Error(`Failed to get Twitter user info: ${error.message}`);
        }
    }
    
    /**
     * OAuth 1.0a - Génère une signature OAuth 1.0a
     * @param {string} method - Méthode HTTP
     * @param {string} url - URL complète
     * @param {Object} params - Paramètres
     * @param {string} tokenSecret - Token Secret (optionnel pour Request Token)
     * @returns {string} - Signature OAuth 1.0a
     */
    generateOAuth1Signature(method, url, params, tokenSecret = '') {
        const allParams = {
            ...params,
            oauth_consumer_key: this.consumerKey,
            oauth_nonce: crypto.randomBytes(32).toString('hex'),
            oauth_signature_method: 'HMAC-SHA1',
            oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
            oauth_version: '1.0'
        };
        
        if (params.oauth_token) {
            allParams.oauth_token = params.oauth_token;
        }
        
        const sortedParams = Object.keys(allParams)
            .sort()
            .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(allParams[key])}`)
            .join('&');
        
        const baseString = `${method.toUpperCase()}&${encodeURIComponent(url)}&${encodeURIComponent(sortedParams)}`;
        const signingKey = `${encodeURIComponent(this.consumerSecret)}&${encodeURIComponent(tokenSecret)}`;
        
        const signature = crypto
            .createHmac('sha1', signingKey)
            .update(baseString)
            .digest('base64');
        
        allParams.oauth_signature = signature;
        
        const oauthParams = Object.keys(allParams)
            .filter(key => key.startsWith('oauth_'))
            .sort()
            .map(key => `${encodeURIComponent(key)}="${encodeURIComponent(allParams[key])}"`)
            .join(', ');
        
        return `OAuth ${oauthParams}`;
    }
    
    /**
     * OAuth 1.0a - Obtient un Request Token
     * @param {string} callbackUrl - URL de callback
     * @returns {Promise<Object>} - { oauth_token, oauth_token_secret, oauth_callback_confirmed }
     */
    async getRequestToken(callbackUrl) {
        try {
            // Vérifier que les credentials OAuth 1.0a sont définis
            if (!this.consumerKey || !this.consumerSecret) {
                throw new Error('Twitter OAuth 1.0a credentials manquants. Veuillez définir TWITTER_CONSUMER_KEY et TWITTER_CONSUMER_SECRET dans backend/.env');
            }
            
            // Vérifier que ce ne sont pas les credentials OAuth 2.0
            if (this.consumerKey === this.clientId && this.consumerSecret === this.clientSecret) {
                console.warn('⚠️  Twitter OAuth 1.0a: Utilisation des credentials OAuth 2.0. Cela ne fonctionnera pas.');
                console.warn('⚠️  Veuillez définir TWITTER_CONSUMER_KEY et TWITTER_CONSUMER_SECRET dans backend/.env');
                console.warn('⚠️  Les credentials OAuth 1.0a sont différents des credentials OAuth 2.0');
                throw new Error('Twitter OAuth 1.0a nécessite des credentials spécifiques (TWITTER_CONSUMER_KEY/SECRET), pas les credentials OAuth 2.0');
            }
            
            const url = this.requestTokenUrl;
            const params = {
                oauth_callback: callbackUrl
            };
            
            const authHeader = this.generateOAuth1Signature('POST', url, params);
            
            const response = await axios.post(url, null, {
                headers: {
                    'Authorization': authHeader
                }
            });
            
            // Parser la réponse (format: oauth_token=xxx&oauth_token_secret=yyy&oauth_callback_confirmed=true)
            const parsed = {};
            response.data.split('&').forEach(pair => {
                const [key, value] = pair.split('=');
                parsed[decodeURIComponent(key)] = decodeURIComponent(value);
            });
            
            return {
                oauth_token: parsed.oauth_token,
                oauth_token_secret: parsed.oauth_token_secret,
                oauth_callback_confirmed: parsed.oauth_callback_confirmed === 'true'
            };
        } catch (error) {
            console.error('Twitter OAuth 1.0a request token error:', error.response?.data || error.message);
            throw new Error(`Failed to get Twitter OAuth 1.0a request token: ${error.message}`);
        }
    }
    
    /**
     * OAuth 1.0a - Génère l'URL d'autorisation
     * @param {string} oauthToken - Request Token
     * @returns {string} - URL d'autorisation
     */
    getOAuth1AuthorizationUrl(oauthToken) {
        return `https://api.twitter.com/oauth/authorize?oauth_token=${oauthToken}`;
    }
    
    /**
     * OAuth 1.0a - Échange le Request Token contre un Access Token
     * @param {string} oauthToken - Request Token
     * @param {string} oauthTokenSecret - Request Token Secret
     * @param {string} oauthVerifier - Verifier obtenu après autorisation
     * @returns {Promise<Object>} - { oauth_token, oauth_token_secret, user_id, screen_name }
     */
    async exchangeRequestTokenForAccessToken(oauthToken, oauthTokenSecret, oauthVerifier) {
        try {
            const url = this.accessTokenUrl;
            const params = {
                oauth_token: oauthToken,
                oauth_verifier: oauthVerifier
            };
            
            const authHeader = this.generateOAuth1Signature('POST', url, params, oauthTokenSecret);
            
            const response = await axios.post(url, null, {
                headers: {
                    'Authorization': authHeader
                }
            });
            
            // Parser la réponse
            const parsed = {};
            response.data.split('&').forEach(pair => {
                const [key, value] = pair.split('=');
                parsed[decodeURIComponent(key)] = decodeURIComponent(value);
            });
            
            return {
                oauth_token: parsed.oauth_token,
                oauth_token_secret: parsed.oauth_token_secret,
                user_id: parsed.user_id,
                screen_name: parsed.screen_name
            };
        } catch (error) {
            console.error('Twitter OAuth 1.0a access token error:', error.response?.data || error.message);
            throw new Error(`Failed to exchange Twitter OAuth 1.0a request token: ${error.message}`);
        }
    }
}

module.exports = TwitterAdapter;

