const { query } = require('../config/database');
const { getApiUrl, getFrontendUrl } = require('../config/urls');
const { encrypt, decrypt } = require('../utils/encryption');

/**
 * Service de gestion OAuth pour tous les réseaux sociaux
 */
class OAuthManager {
    /**
     * Récupère le token d'un utilisateur pour un réseau social
     * @param {number} userId - ID de l'utilisateur
     * @param {string} networkName - Nom du réseau social (ex: 'facebook')
     * @returns {Object|null} - Token déchiffré ou null
     */
    async getToken(userId, networkName) {
        try {
            const sql = `
                SELECT 
                    usc.access_token_encrypted,
                    usc.refresh_token_encrypted,
                    usc.token_expires_at,
                    usc.is_active,
                    usc.social_user_id,
                    usc.oauth1_access_token_encrypted,
                    usc.oauth1_access_token_secret_encrypted,
                    usc.login_provider
                FROM user_social_connections usc
                INNER JOIN social_networks sn ON usc.social_network_id = sn.id
                WHERE usc.user_id = @userId 
                AND sn.name = @networkName
                AND usc.is_active = 1
            `;
            
            const result = await query(sql, {
                userId: userId,
                networkName: networkName
            });
            
            if (result.recordset.length === 0) {
                return null;
            }
            
            const connection = result.recordset[0];
            
            // WhatsApp Web n'utilise pas de token OAuth - la session est gérée par whatsapp-web.js
            // Ne jamais tenter de rafraîchir le token pour whatsapp_web
            const isWhatsAppWeb = networkName.toLowerCase() === 'whatsapp' && connection.login_provider === 'whatsapp_web';
            if (isWhatsAppWeb) {
                // Pas de refresh - continuer avec le token (placeholder) pour l'adapter whatsapp_web
            } else if (connection.token_expires_at && new Date(connection.token_expires_at) < new Date()) {
                // Token expiré, essayer de le rafraîchir
                return await this.refreshToken(userId, networkName);
            }
            
            // Récupérer les tokens OAuth 1.0a si disponibles (pour Twitter)
            let oauth1AccessToken = null;
            let oauth1AccessTokenSecret = null;
            
            if (connection.oauth1_access_token_encrypted) {
                try {
                    oauth1AccessToken = decrypt(connection.oauth1_access_token_encrypted);
                } catch (error) {
                    console.warn(`Error decrypting OAuth 1.0a access token for ${networkName}:`, error);
                }
            }
            
            if (connection.oauth1_access_token_secret_encrypted) {
                try {
                    oauth1AccessTokenSecret = decrypt(connection.oauth1_access_token_secret_encrypted);
                } catch (error) {
                    console.warn(`Error decrypting OAuth 1.0a access token secret for ${networkName}:`, error);
                }
            }
            
            let decryptedAccessToken = null;
            try {
                decryptedAccessToken = decrypt(connection.access_token_encrypted);
            } catch (decryptError) {
                console.error(`Erreur lors du déchiffrement du token pour ${networkName}:`, decryptError);
                throw new Error(`Impossible de déchiffrer le token d'accès pour ${networkName}. Veuillez reconnecter votre compte.`);
            }
            
            let dpopKeyPair = null;
            if (networkName.toLowerCase() === 'bluesky') {
                try {
                    const dpopResult = await query(
                        `SELECT usc.dpop_key_pair_encrypted FROM user_social_connections usc
                         INNER JOIN social_networks sn ON usc.social_network_id = sn.id
                         WHERE usc.user_id = @userId AND sn.name = @networkName AND usc.is_active = 1`,
                        { userId: userId, networkName: networkName }
                    );
                    if (dpopResult.recordset.length > 0 && dpopResult.recordset[0].dpop_key_pair_encrypted) {
                        dpopKeyPair = JSON.parse(decrypt(dpopResult.recordset[0].dpop_key_pair_encrypted));
                    }
                } catch (e) {
                    const errNum = e.number ?? e.originalError?.number ?? e.info?.number;
                    if (errNum !== 207) console.warn(`DPoP key pair for ${networkName}:`, e.message);
                }
            }

            return {
                access_token: decryptedAccessToken,
                refresh_token: connection.refresh_token_encrypted ? decrypt(connection.refresh_token_encrypted) : null,
                expires_at: connection.token_expires_at,
                is_active: connection.is_active,
                social_user_id: connection.social_user_id, // Pour Instagram, c'est l'Instagram Business Account ID
                oauth1_access_token: oauth1AccessToken, // Pour Twitter OAuth 1.0a
                oauth1_access_token_secret: oauth1AccessTokenSecret, // Pour Twitter OAuth 1.0a
                login_provider: connection.login_provider || null, // Pour Instagram: 'instagram' | 'facebook'
                dpop_key_pair: dpopKeyPair // Pour Bluesky OAuth (tokens DPoP-bound)
            };
        } catch (error) {
            console.error(`Error getting token for ${networkName}:`, error);
            throw error;
        }
    }
    
    /**
     * Met à jour le social_user_id d'une connexion (ex: sauvegarder le Phone Number ID WhatsApp après récupération auto)
     * @param {number} userId - ID de l'utilisateur
     * @param {string} networkName - Nom du réseau
     * @param {string} newSocialUserId - Nouvelle valeur (ex: "meta_user_id|phone_number_id" pour WhatsApp)
     */
    async updateConnectionSocialUserId(userId, networkName, newSocialUserId) {
        try {
            const networkResult = await query(
                'SELECT id FROM social_networks WHERE name = @networkName',
                { networkName: networkName }
            );
            if (networkResult.recordset.length === 0) return;
            const networkId = networkResult.recordset[0].id;
            await query(
                `UPDATE user_social_connections 
                 SET social_user_id = @socialUserId, updated_at = GETDATE() 
                 WHERE user_id = @userId AND social_network_id = @networkId`,
                { userId: userId, networkId: networkId, socialUserId: newSocialUserId }
            );
        } catch (err) {
            console.warn('updateConnectionSocialUserId:', err.message);
        }
    }
    
    /**
     * Sauvegarde ou met à jour un token pour un utilisateur et un réseau
     * @param {number} userId - ID de l'utilisateur
     * @param {string} networkName - Nom du réseau social
     * @param {Object} tokenData - Données du token (access_token, refresh_token, expires_in)
     * @returns {boolean} - Succès ou échec
     */
    async saveToken(userId, networkName, tokenData) {
        try {
            // Récupérer l'ID du réseau social
            const networkResult = await query(
                'SELECT id FROM social_networks WHERE name = @networkName',
                { networkName: networkName }
            );
            
            if (networkResult.recordset.length === 0) {
                throw new Error(`Social network ${networkName} not found`);
            }
            
            const networkId = networkResult.recordset[0].id;
            
            // Calculer la date d'expiration
            let expiresAt = null;
            if (tokenData.expires_in) {
                expiresAt = new Date();
                expiresAt.setSeconds(expiresAt.getSeconds() + tokenData.expires_in);
            } else if (tokenData.expires_at) {
                expiresAt = new Date(tokenData.expires_at);
            }
            
            // Vérifier si une connexion existe déjà
            const existingResult = await query(
                `SELECT id FROM user_social_connections 
                 WHERE user_id = @userId AND social_network_id = @networkId`,
                { userId: userId, networkId: networkId }
            );
            
            const encryptedToken = encrypt(tokenData.access_token);
            const encryptedRefreshToken = tokenData.refresh_token ? encrypt(tokenData.refresh_token) : null;
            
            // Pour Twitter OAuth 1.0a, stocker les tokens OAuth 1.0a séparément
            const encryptedOAuth1Token = tokenData.oauth1_access_token ? encrypt(tokenData.oauth1_access_token) : null;
            const encryptedOAuth1TokenSecret = tokenData.oauth1_access_token_secret ? encrypt(tokenData.oauth1_access_token_secret) : null;
            // Pour Bluesky OAuth (tokens DPoP-bound), stocker la paire de clés DPoP chiffrée
            const encryptedDpopKeyPair = tokenData.dpop_key_pair ? encrypt(JSON.stringify(tokenData.dpop_key_pair)) : null;
            
            // Récupérer les informations utilisateur si disponibles
            const socialUserId = tokenData.social_user_id || null;
            const socialUsername = tokenData.social_username || null;
            const socialEmail = tokenData.social_email || null;
            const loginProvider = tokenData.login_provider || null; // 'instagram' | 'facebook' pour Instagram
            
            // Pour WhatsApp, stocker le Phone Number ID dans social_user_id si disponible
            // Format: "user_id|phone_number_id" pour WhatsApp (éviter duplication si déjà au format userId|phoneId)
            let finalSocialUserId = socialUserId;
            if (networkName.toLowerCase() === 'whatsapp') {
                // Vérifier si phone_number_id est présent dans tokenData
                if (tokenData.phone_number_id) {
                    const userIdPart = (socialUserId || '').split('|')[0] || socialUserId || '';
                    finalSocialUserId = userIdPart ? `${userIdPart}|${tokenData.phone_number_id}` : String(tokenData.phone_number_id);
                    console.log(`WhatsApp: Phone Number ID stocké dans social_user_id: ${tokenData.phone_number_id}`);
                } else {
                    // Si pas de phone_number_id, stocker seulement le user_id
                    // L'utilisateur devra peut-être le saisir manuellement ou reconnecter
                    console.warn(`WhatsApp: Phone Number ID non disponible lors de la connexion. L'utilisateur devra peut-être le saisir manuellement.`);
                }
            }
            
            if (existingResult.recordset.length > 0) {
                // Mise à jour
                // Construire la requête dynamiquement pour inclure les colonnes OAuth 1.0a si elles existent
                const updateFields = [
                    'access_token_encrypted = @token',
                    'refresh_token_encrypted = @refreshToken',
                    'token_expires_at = @expiresAt',
                    'social_user_id = @socialUserId',
                    'social_username = @socialUsername',
                    'social_email = @socialEmail',
                    'is_active = 1',
                    'last_refreshed_at = GETDATE()',
                    'updated_at = GETDATE()'
                ];
                const updateParams = {
                    token: encryptedToken,
                    refreshToken: encryptedRefreshToken,
                    expiresAt: expiresAt,
                    socialUserId: finalSocialUserId,
                    socialUsername: socialUsername,
                    socialEmail: socialEmail,
                    userId: userId,
                    networkId: networkId
                };
                if (loginProvider != null) {
                    updateFields.push('login_provider = @loginProvider');
                    updateParams.loginProvider = loginProvider;
                }
                
                // Ajouter les champs OAuth 1.0a si présents
                if (encryptedOAuth1Token) {
                    updateFields.push('oauth1_access_token_encrypted = @oauth1Token');
                    updateParams.oauth1Token = encryptedOAuth1Token;
                    console.log(`[DEBUG] Mise à jour oauth1_access_token_encrypted pour ${networkName} (userId ${userId})`);
                }
                if (encryptedOAuth1TokenSecret) {
                    updateFields.push('oauth1_access_token_secret_encrypted = @oauth1TokenSecret');
                    updateParams.oauth1TokenSecret = encryptedOAuth1TokenSecret;
                    console.log(`[DEBUG] Mise à jour oauth1_access_token_secret_encrypted pour ${networkName} (userId ${userId})`);
                }
                
                await query(
                    `UPDATE user_social_connections 
                     SET ${updateFields.join(', ')}
                     WHERE user_id = @userId AND social_network_id = @networkId`,
                    updateParams
                );
                if (encryptedDpopKeyPair) {
                    try {
                        await query(
                            `UPDATE user_social_connections SET dpop_key_pair_encrypted = @dpopKeyPair
                             WHERE user_id = @userId AND social_network_id = @networkId`,
                            { dpopKeyPair: encryptedDpopKeyPair, userId: userId, networkId: networkId }
                        );
                    } catch (e) {
                        if (e.number === 207) console.warn('Colonne dpop_key_pair_encrypted absente: exécutez backend/scripts/add_dpop_key_pair_column.sql pour activer la publication Bluesky.');
                        else throw e;
                    }
                }
            } else {
                // Insertion
                const insertFields = [
                    'user_id', 'social_network_id', 'access_token_encrypted', 'refresh_token_encrypted',
                    'token_expires_at', 'social_user_id', 'social_username', 'social_email',
                    'is_active', 'connected_at', 'created_at', 'updated_at'
                ];
                const insertValues = [
                    '@userId', '@networkId', '@token', '@refreshToken',
                    '@expiresAt', '@socialUserId', '@socialUsername', '@socialEmail',
                    '1', 'GETDATE()', 'GETDATE()', 'GETDATE()'
                ];
                const insertParams = {
                    userId: userId,
                    networkId: networkId,
                    token: encryptedToken,
                    refreshToken: encryptedRefreshToken,
                    expiresAt: expiresAt,
                    socialUserId: finalSocialUserId,
                    socialUsername: socialUsername,
                    socialEmail: socialEmail
                };
                if (loginProvider != null) {
                    insertFields.push('login_provider');
                    insertValues.push('@loginProvider');
                    insertParams.loginProvider = loginProvider;
                }
                
                // Ajouter les champs OAuth 1.0a si présents
                if (encryptedOAuth1Token) {
                    insertFields.push('oauth1_access_token_encrypted');
                    insertValues.push('@oauth1Token');
                    insertParams.oauth1Token = encryptedOAuth1Token;
                    console.log(`[DEBUG] Insertion oauth1_access_token_encrypted pour ${networkName} (userId ${userId})`);
                }
                if (encryptedOAuth1TokenSecret) {
                    insertFields.push('oauth1_access_token_secret_encrypted');
                    insertValues.push('@oauth1TokenSecret');
                    insertParams.oauth1TokenSecret = encryptedOAuth1TokenSecret;
                    console.log(`[DEBUG] Insertion oauth1_access_token_secret_encrypted pour ${networkName} (userId ${userId})`);
                }
                
                await query(
                    `INSERT INTO user_social_connections 
                     (${insertFields.join(', ')})
                     VALUES (${insertValues.join(', ')})`,
                    insertParams
                );
                if (encryptedDpopKeyPair) {
                    try {
                        await query(
                            `UPDATE user_social_connections SET dpop_key_pair_encrypted = @dpopKeyPair
                             WHERE user_id = @userId AND social_network_id = @networkId`,
                            { dpopKeyPair: encryptedDpopKeyPair, userId: userId, networkId: networkId }
                        );
                    } catch (e) {
                        const errNum = e.number ?? e.originalError?.number ?? e.info?.number;
                        if (errNum === 207) console.warn('Colonne dpop_key_pair_encrypted absente: exécutez backend/scripts/add_dpop_key_pair_column.sql pour activer la publication Bluesky.');
                        else throw e;
                    }
                }
            }
            
            return true;
        } catch (error) {
            console.error(`Error saving token for ${networkName}:`, error);
            throw error;
        }
    }
    
    /**
     * Rafraîchit un token expiré
     * @param {number} userId - ID de l'utilisateur
     * @param {string} networkName - Nom du réseau social
     * @returns {Object|null} - Nouveau token ou null
     */
    async refreshToken(userId, networkName) {
        try {
            // Récupérer le refresh token et login_provider (pour Instagram Facebook vs Instagram Login)
            const connectionResult = await query(
                `SELECT usc.refresh_token_encrypted, usc.access_token_encrypted, usc.login_provider, sn.name as network_name
                 FROM user_social_connections usc
                 INNER JOIN social_networks sn ON usc.social_network_id = sn.id
                 WHERE usc.user_id = @userId AND sn.name = @networkName AND usc.is_active = 1`,
                { userId: userId, networkName: networkName }
            );
            
            if (connectionResult.recordset.length === 0) {
                console.log(`No connection found for ${networkName} - user ${userId}`);
                return null;
            }
            
            const connection = connectionResult.recordset[0];
            const loginProvider = connection.login_provider || null;
            
            // WhatsApp Web n'utilise pas de token OAuth - la session est gérée par whatsapp-web.js
            // Ne jamais appeler l'API Facebook pour rafraîchir
            if (networkName.toLowerCase() === 'whatsapp' && loginProvider === 'whatsapp_web') {
                const accessToken = decrypt(connection.access_token_encrypted);
                return {
                    access_token: accessToken,
                    refresh_token: null,
                    expires_at: null,
                    is_active: true
                };
            }
            
            // Instagram connecté via Facebook (Page Access Token) : fb_exchange_token NE FONCTIONNE PAS
            // Les Page tokens ne peuvent pas être rafraîchis - l'utilisateur doit reconnecter
            if (networkName.toLowerCase() === 'instagram' && loginProvider === 'facebook') {
                const accessToken = decrypt(connection.access_token_encrypted);
                if (accessToken && String(accessToken).trim().startsWith('EAA')) {
                    console.log('Instagram: Token Page (Facebook Login) détecté - le rafraîchissement automatique est impossible');
                    throw new Error(
                        'Le token Instagram (connexion via Facebook) a expiré ou a été révoqué. ' +
                        'Les tokens de Page ne peuvent pas être rafraîchis automatiquement. ' +
                        'Veuillez vous déconnecter puis reconnecter votre compte Instagram dans l\'onglet « Connexions ».'
                    );
                }
            }
            
            // Pour Instagram avec la nouvelle API, il n'y a pas de refresh_token séparé
            // On utilise le long-lived access_token lui-même pour le rafraîchir
            // Pour les autres réseaux, on utilise refresh_token s'il existe, sinon access_token
            let refreshToken;
            if (networkName.toLowerCase() === 'instagram') {
                // Instagram : utiliser l'access_token lui-même (long-lived token)
                refreshToken = decrypt(connection.access_token_encrypted);
                console.log(`Instagram: Utilisation de l'access_token pour le rafraîchissement (pas de refresh_token séparé)`);
            } else {
                // Autres réseaux : utiliser refresh_token s'il existe, sinon access_token
                refreshToken = connection.refresh_token_encrypted 
                    ? decrypt(connection.refresh_token_encrypted) 
                    : decrypt(connection.access_token_encrypted);
            }
            
            if (!refreshToken) {
                console.log(`No refresh token available for ${networkName} - user ${userId}`);
                return null;
            }
            
            const adapterFactory = require('../adapters/oauth/adapterFactory');
            let config = this.getOAuthConfig(networkName);
            if (!config) {
                throw new Error(`OAuth configuration not found for ${networkName}`);
            }

            // Instagram connecté via Facebook Login (token EAA) : utiliser l'adapter Facebook avec config Facebook
            // Le token a été émis par l'app Facebook, il faut FACEBOOK_CLIENT_ID/SECRET pour fb_exchange_token
            let adapterNetwork = networkName;
            const tokenPrefix = refreshToken.trim().substring(0, 4);
            if (networkName.toLowerCase() === 'instagram' && refreshToken.trim().startsWith('EAA')) {
                const fbConfig = this.getOAuthConfig('facebook');
                if (fbConfig && fbConfig.clientId && fbConfig.clientSecret) {
                    console.log(`[DEBUG] Instagram refresh: token type=EAA (Facebook), config=Facebook (client_id=${(fbConfig.clientId || '').substring(0, 10)}...), adapter=facebook`);
                    config = fbConfig;
                    adapterNetwork = 'facebook';
                } else {
                    console.warn(`[DEBUG] Instagram refresh: token EAA mais config Facebook manquante (clientId=${!!fbConfig?.clientId}, clientSecret=${!!fbConfig?.clientSecret})`);
                }
            } else if (networkName.toLowerCase() === 'instagram') {
                console.log(`[DEBUG] Instagram refresh: token type=${tokenPrefix}... (Instagram Login), config=Instagram (client_id=${(config.clientId || '').substring(0, 10)}...), adapter=instagram`);
            }

            const adapter = adapterFactory.getAdapter(adapterNetwork, config);
            const newTokenData = await adapter.refreshAccessToken(refreshToken);
            
            // Sauvegarder le nouveau token
            await this.saveToken(userId, networkName, newTokenData);
            
            console.log(`Token refreshed successfully for ${networkName} - user ${userId}`);
            
            // Retourner le nouveau token
            return {
                access_token: newTokenData.access_token,
                refresh_token: newTokenData.refresh_token || refreshToken,
                expires_at: newTokenData.expires_at,
                is_active: true
            };
        } catch (error) {
            const apiError = error.response?.data?.error;
            const debugInfo = apiError ? {
                code: apiError.code,
                type: apiError.type,
                message: apiError.message,
                error_subcode: apiError.error_subcode
            } : { message: error.message };
            console.error(`[DEBUG] Error refreshing token for ${networkName}:`, JSON.stringify(debugInfo));
            console.error(`Error refreshing token for ${networkName}:`, error.message);
            throw error;
        }
    }
    
    /**
     * Enregistre le canal Slack par défaut (choisi lors de la connexion)
     * @param {number} userId - ID de l'utilisateur
     * @param {string} channelId - ID du canal Slack (ex: C123456)
     */
    async updateSlackDefaultChannel(userId, channelId) {
        try {
            const networkResult = await query(
                'SELECT id FROM social_networks WHERE name = @networkName',
                { networkName: 'slack' }
            );
            if (networkResult.recordset.length === 0) return;
            const networkId = networkResult.recordset[0].id;
            await query(
                `UPDATE user_social_connections 
                 SET slack_default_channel_id = @channelId, updated_at = GETDATE() 
                 WHERE user_id = @userId AND social_network_id = @networkId`,
                { userId, networkId, channelId: channelId || null }
            );
        } catch (err) {
            console.warn('updateSlackDefaultChannel:', err.message);
            throw err;
        }
    }

    /**
     * Récupère la configuration OAuth pour un réseau
     * @private
     */
    getOAuthConfig(networkName) {
        const baseUrl = getApiUrl();
        const redirectUri = `${baseUrl}/api/oauth/callback/${networkName}`;
        const googleBase = (process.env.GOOGLE_OAUTH_BASE_URL || baseUrl).replace(/\/+$/, '');
        const tiktokBaseUrl = (process.env.TIKTOK_REDIRECT_BASE_URL || baseUrl).replace(/\/+$/, '');

        const configs = {
            facebook: {
                clientId: process.env.FACEBOOK_CLIENT_ID,
                clientSecret: process.env.FACEBOOK_CLIENT_SECRET,
                redirectUri: redirectUri,
                scopes: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'public_profile']
            },
            instagram: {
                // Connexion directe : Instagram App ID requis (sinon "Invalid platform app")
                clientId: process.env.INSTAGRAM_CLIENT_ID || process.env.FACEBOOK_CLIENT_ID,
                clientSecret: process.env.INSTAGRAM_CLIENT_SECRET || process.env.FACEBOOK_CLIENT_SECRET,
                redirectUri: redirectUri,
                scopes: ['instagram_business_basic', 'instagram_business_content_publish']
            },
            whatsapp: {
                clientId: process.env.WHATSAPP_CLIENT_ID || process.env.FACEBOOK_CLIENT_ID,
                clientSecret: process.env.WHATSAPP_CLIENT_SECRET || process.env.FACEBOOK_CLIENT_SECRET,
                redirectUri: redirectUri,
                scopes: ['whatsapp_business_management', 'whatsapp_business_messaging', 'public_profile']
            },
            youtube: {
                clientId: process.env.YOUTUBE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID,
                clientSecret: process.env.YOUTUBE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET,
                redirectUri: `${googleBase}/api/oauth/callback/youtube`,
                scopes: [
                    'https://www.googleapis.com/auth/youtube.upload',
                    'https://www.googleapis.com/auth/youtube',
                    'https://www.googleapis.com/auth/userinfo.profile',
                    'https://www.googleapis.com/auth/userinfo.email'
                ]
            },
            google: {
                clientId: process.env.GOOGLE_CLIENT_ID,
                clientSecret: process.env.GOOGLE_CLIENT_SECRET,
                redirectUri: `${googleBase}/api/oauth/callback/google`,
                scopes: [
                    'https://www.googleapis.com/auth/plus.business.manage',
                    'https://www.googleapis.com/auth/business.manage',
                    'https://www.googleapis.com/auth/userinfo.profile',
                    'https://www.googleapis.com/auth/userinfo.email'
                ]
            },
            telegram: {
                clientId: process.env.TELEGRAM_BOT_USERNAME || 'telegram_bot',
                clientSecret: null,
                botToken: process.env.TELEGRAM_BOT_TOKEN,
                redirectUri: redirectUri,
                scopes: []
            },
            tiktok: {
                clientId: process.env.TIKTOK_CLIENT_KEY || process.env.TIKTOK_CLIENT_ID || '',
                clientSecret: process.env.TIKTOK_CLIENT_SECRET || '',
                redirectUri: `${tiktokBaseUrl}/api/oauth/callback/tiktok`,
                scopes: (process.env.TIKTOK_SCOPES || 'user.info.basic').split(',').map(s => s.trim()).filter(Boolean)
            },
            linkedin: {
                clientId: process.env.LINKEDIN_CLIENT_ID,
                clientSecret: process.env.LINKEDIN_CLIENT_SECRET,
                redirectUri: redirectUri,
                scopes: (process.env.LINKEDIN_SCOPES || 'openid,profile,email,w_member_social').split(',').map(s => s.trim()).filter(Boolean)
            },
            pinterest: {
                clientId: process.env.PINTEREST_CLIENT_ID,
                clientSecret: process.env.PINTEREST_CLIENT_SECRET,
                redirectUri: redirectUri,
                scopes: ['user_accounts:read', 'boards:read', 'boards:write', 'pins:read', 'pins:write']
            },
            snapchat: {
                clientId: process.env.SNAPCHAT_CLIENT_ID,
                clientSecret: process.env.SNAPCHAT_CLIENT_SECRET,
                redirectUri: redirectUri,
                scopes: ['snapchat-profile-api']
            },
            tumblr: {
                clientId: process.env.TUMBLR_CLIENT_ID,
                clientSecret: process.env.TUMBLR_CLIENT_SECRET,
                redirectUri: redirectUri,
                scopes: ['basic', 'write', 'offline_access']
            },
            slack: {
                clientId: process.env.SLACK_CLIENT_ID,
                clientSecret: process.env.SLACK_CLIENT_SECRET,
                redirectUri: redirectUri,
                scopes: ['chat:write', 'channels:read', 'groups:read', 'files:write', 'users:read']
            },
            bluesky: {
                clientId: process.env.BLUESKY_CLIENT_ID,
                clientSecret: process.env.BLUESKY_CLIENT_SECRET,
                redirectUri: redirectUri,
                scopes: ['com.atproto.repo.write'],
                useOAuth: process.env.BLUESKY_OAUTH === '1',
                clientMetadataUrl: (baseUrl.replace(/\/+$/, '') + '/api/oauth/bluesky/metadata'),
                issuer: process.env.BLUESKY_ISSUER || 'https://bsky.social',
                pdsUrl: process.env.BLUESKY_PDS_URL || 'https://bsky.social'
            }
        };

        return configs[networkName.toLowerCase()];
    }
    
    /**
     * Déconnecte un utilisateur d'un réseau social
     * @param {number} userId - ID de l'utilisateur
     * @param {string} networkName - Nom du réseau social
     * @returns {boolean} - Succès ou échec
     */
    async disconnect(userId, networkName) {
        try {
            const networkResult = await query(
                'SELECT id FROM social_networks WHERE name = @networkName',
                { networkName: networkName }
            );
            
            if (networkResult.recordset.length === 0) {
                throw new Error(`Social network ${networkName} not found`);
            }
            
            const networkId = networkResult.recordset[0].id;
            
            await query(
                `UPDATE user_social_connections 
                 SET is_active = 0, updated_at = GETDATE()
                 WHERE user_id = @userId AND social_network_id = @networkId`,
                { userId: userId, networkId: networkId }
            );
            
            return true;
        } catch (error) {
            console.error(`Error disconnecting ${networkName}:`, error);
            throw error;
        }
    }
    
    /**
     * Récupère tous les réseaux connectés pour un utilisateur
     * @param {number} userId - ID de l'utilisateur
     * @returns {Array} - Liste des réseaux connectés
     */
    async getConnectedNetworks(userId) {
        try {
            const sql = `
                SELECT 
                    sn.id,
                    sn.name,
                    sn.display_name,
                    usc.is_active,
                    usc.created_at as connected_at,
                    usc.social_user_id,
                    usc.social_username,
                    usc.slack_default_channel_id,
                    usc.login_provider
                FROM user_social_connections usc
                INNER JOIN social_networks sn ON usc.social_network_id = sn.id
                WHERE usc.user_id = @userId
                AND usc.is_active = 1
                ORDER BY sn.display_name
            `;
            
            const result = await query(sql, { userId: userId });
            return result.recordset;
        } catch (error) {
            console.error('Error getting connected networks:', error);
            throw error;
        }
    }
}

module.exports = new OAuthManager();

