const express = require('express');
const router = express.Router();
const whatsappWebRoutes = require('./whatsappWeb');
const oauthManager = require('../services/oauthManager');
const adapterFactory = require('../adapters/oauth/adapterFactory');
const oauthStateManager = require('../services/oauthStateManager');
const publicationAdapterFactory = require('../adapters/publication/publicationAdapterFactory');
const { query } = require('../config/database');
const { getApiUrl, getFrontendUrl } = require('../config/urls');
const auditLogService = require('../services/auditLogService');
const telegramChannelService = require('../services/telegramChannelService');
const { networksConfig } = require('../config/networks');
const crypto = require('crypto');
const axios = require('axios');

/**
 * GET /api/oauth/bluesky/metadata
 * Document de métadonnées OAuth du client (AT Protocol).
 * Requis pour BLUESKY_OAUTH=1 : l'URL de ce document est utilisée comme client_id.
 * Doit être accessible publiquement (API_URL en HTTPS pour le tunnel).
 */
router.get('/bluesky/metadata', (req, res) => {
    const baseUrl = (process.env.API_URL || (req.get('host') ? `${req.protocol || 'https'}://${req.get('host')}` : getApiUrl())).replace(/\/+$/, '');
    const clientId = `${baseUrl}/api/oauth/bluesky/metadata`;
    const redirectUri = `${baseUrl}/api/oauth/callback/bluesky`;
    const metadata = {
        client_id: clientId,
        redirect_uris: [redirectUri],
        scope: 'atproto transition:generic',
        client_name: process.env.BLUESKY_CLIENT_NAME || 'Interface Reseaux Sociaux',
        response_types: ['code'],
        grant_types: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_method: 'none',
        dpop_bound_access_tokens: true
    };
    res.set('Content-Type', 'application/json');
    res.send(JSON.stringify(metadata, null, 2));
});

// WhatsApp Web : connect, connect-with-phone, status, confirm, contacts, disconnect
router.use('/whatsapp-web', whatsappWebRoutes);

/** Noms d'affichage canoniques (évite "Mou", "Ciel bleu" etc. en base) */
const DISPLAY_NAME_OVERRIDES = { slack: 'Slack', bluesky: 'Bluesky' };
function normalizeDisplayName(network) {
    const override = DISPLAY_NAME_OVERRIDES[network.name?.toLowerCase()];
    return { ...network, display_name: override ?? network.display_name };
}

/**
 * GET /api/oauth/networks
 * Récupère la liste de tous les réseaux sociaux disponibles
 */
router.get('/networks', async (req, res) => {
    try {
        const result = await query(
            'SELECT id, name, display_name, is_active FROM social_networks WHERE is_active = 1 ORDER BY display_name'
        );
        
        // Si aucun réseau n'est trouvé, initialiser avec les réseaux par défaut
        let networks = result.recordset || [];
        
        if (networks.length === 0) {
            console.log('Aucun reseau trouve dans la base. Initialisation des reseaux par defaut...');
            // Initialiser les réseaux sociaux si la table est vide
            await initializeSocialNetworks();
            // Réessayer la requête
            const retryResult = await query(
                'SELECT id, name, display_name, is_active FROM social_networks WHERE is_active = 1 ORDER BY display_name'
            );
            networks = retryResult.recordset || [];
        }
        
        // Une seule carte WhatsApp (choix Web ou Facebook dans le modal)
        // Exclure whatsapp_web s'il existe encore en base (migration en cours)
        const displayNetworks = networks.filter(n => n.name !== 'whatsapp_web');
        res.json({
            success: true,
            networks: displayNetworks.map(normalizeDisplayName)
        });
    } catch (error) {
        console.error('❌ Error fetching networks:', error);
        res.status(500).json({
            success: false,
            error: error.message || 'Erreur lors de la récupération des réseaux sociaux'
        });
    }
});

/**
 * Initialise les réseaux sociaux dans la base de données
 */
async function initializeSocialNetworks() {
    const networks = [
        { name: 'facebook', display_name: 'Facebook' },
        { name: 'instagram', display_name: 'Instagram' },
        { name: 'youtube', display_name: 'YouTube' },
        { name: 'whatsapp', display_name: 'WhatsApp' },
        { name: 'tiktok', display_name: 'TikTok' },
        { name: 'telegram', display_name: 'Telegram' },
        { name: 'linkedin', display_name: 'LinkedIn' },
        { name: 'pinterest', display_name: 'Pinterest' },
        { name: 'snapchat', display_name: 'Snapchat' },
        { name: 'tumblr', display_name: 'Tumblr' },
        { name: 'slack', display_name: 'Slack' },
        { name: 'google', display_name: 'Google' },
        { name: 'bluesky', display_name: 'Bluesky' }
    ];
    
    for (const network of networks) {
        try {
            await query(
                `IF NOT EXISTS (SELECT 1 FROM social_networks WHERE name = @name)
                 INSERT INTO social_networks (name, display_name, is_active, created_at)
                 VALUES (@name, @displayName, 1, GETDATE())`,
                {
                    name: network.name,
                    displayName: network.display_name
                }
            );
        } catch (err) {
            console.error(`Error initializing network ${network.name}:`, err);
        }
    }
}

/** Session WAAW requise : chaque utilisateur voit uniquement ses propres connexions (UserId/Act depuis waaw). */
function requireWaawUser(req, res, next) {
    if (req.waawUserId != null && req.waawUserId > 0) return next();
    return res.status(401).json({
        success: false,
        error: 'Session WAAW requise. Passez par waaw (lien "Mes réseaux sociaux") avec UserId et Act.'
    });
}

/**
 * GET /api/oauth/connected
 * Récupère la liste des réseaux connectés pour l'utilisateur actuel (session = X-User-Id depuis waaw).
 */
router.get('/connected', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        
        const connectedNetworks = await oauthManager.getConnectedNetworks(userId);
        
        // Formater la réponse pour correspondre à l'interface (social_user_id, slack_default_channel_id)
        const formattedNetworks = connectedNetworks.map(network => normalizeDisplayName({
            id: network.id,
            name: network.name,
            display_name: network.display_name,
            is_active: network.is_active,
            connected_at: network.connected_at,
            social_user_id: network.social_user_id || null,
            social_username: network.social_username || null,
            slack_default_channel_id: network.slack_default_channel_id || null,
            login_provider: network.login_provider || null
        }));
        
        res.json({
            success: true,
            networks: formattedNetworks
        });
    } catch (error) {
        console.error('Error fetching connected networks:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * POST /api/oauth/snapchat/refresh-profile-id
 * Tente de récupérer le Public Profile ID Snapchat via l'API my_profile (GET businessapi.snapchat.com/v1/public_profiles/my_profile).
 * Utile lorsque l'app a été allowlistée après la connexion ou si l'ID n'avait pas été enregistré.
 */
router.post('/snapchat/refresh-profile-id', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const tokenData = await oauthManager.getToken(userId, 'snapchat');
        if (!tokenData || !tokenData.access_token) {
            return res.status(401).json({
                success: false,
                error: 'Snapchat n\'est pas connecté. Connectez d\'abord votre compte Snapchat.'
            });
        }
        const config = getOAuthConfig('snapchat');
        const adapter = adapterFactory.getAdapter('snapchat', config);
        const userInfo = await adapter.getUserInfo(tokenData.access_token);
        if (userInfo && userInfo.social_user_id) {
            await oauthManager.saveToken(userId, 'snapchat', {
                ...tokenData,
                social_user_id: userInfo.social_user_id,
                social_username: userInfo.social_username || tokenData.social_username,
                social_email: userInfo.social_email || tokenData.social_email
            });
            return res.json({
                success: true,
                profileId: userInfo.social_user_id
            });
        }
        return res.status(404).json({
            success: false,
            error: 'Impossible de récupérer le Public Profile ID. Vérifiez que votre app Snapchat est allowlistée (Create Media / Post Story) et que le compte a un Public Profile.'
        });
    } catch (error) {
        console.error('Snapchat refresh profile ID error:', error.message);
        const status = error.response?.status;
        const msg = error.response?.data?.display_message || error.response?.data?.debug_message || error.message;
        return res.status(status && status >= 400 ? status : 500).json({
            success: false,
            error: msg || 'Erreur lors de la récupération du Public Profile ID.'
        });
    }
});

/**
 * GET /api/oauth/tiktok/creator-info
 * Récupère les infos créateur TikTok (pseudonyme, options de confidentialité, interactions) pour la page de publication.
 * Conformité: https://developers.tiktok.com/doc/content-sharing-guidelines
 */
router.get('/tiktok/creator-info', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const tokenData = await oauthManager.getToken(userId, 'tiktok');
        if (!tokenData || !tokenData.access_token) {
            return res.status(401).json({
                success: false,
                error: 'TikTok n\'est pas connecté. Veuillez d\'abord connecter votre compte TikTok.'
            });
        }
        const adapter = publicationAdapterFactory.getAdapter('tiktok');
        const data = await adapter.getCreatorInfo(tokenData.access_token);
        res.json({
            success: true,
            data: {
                creator_nickname: data.creator_nickname,
                creator_username: data.creator_username,
                creator_avatar_url: data.creator_avatar_url,
                privacy_level_options: data.privacy_level_options || [],
                comment_disabled: !!data.comment_disabled,
                duet_disabled: data.duet_disabled === true,
                stitch_disabled: data.stitch_disabled === true,
                max_video_post_duration_sec: data.max_video_post_duration_sec,
                posting_disabled: !!(data.posting_disabled ?? data.disable_post)
            }
        });
    } catch (error) {
        console.error('Error fetching TikTok creator info:', error);
        res.status(error.response?.status === 401 ? 401 : 500).json({
            success: false,
            error: error.message || 'Impossible de récupérer les infos créateur TikTok.'
        });
    }
});

/**
 * GET /api/oauth/connect/:networkName
 * Génère l'URL d'autorisation OAuth pour un réseau social
 */
router.get('/connect/:networkName', async (req, res) => {
        const { networkName } = req.params;
    // Éviter que le navigateur (surtout Chrome) mette en cache la réponse : l'authUrl contient la redirect_uri.
    // Un cache renverrait une ancienne authUrl avec une mauvaise redirect_uri → "Invalid redirect_uri" dans Chrome uniquement.
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    console.log(`[Backend] GET /oauth/connect/${networkName} recu`);
    console.log(`🔵 [Backend] Query:`, req.query);
    try {
        if (req.waawUserId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise. Passez par waaw (lien "Mes réseaux sociaux") avec UserId et Act.' });
        }
        const userId = req.waawUserId;
        
        // Facebook : toujours utiliser le flux Facebook (Pages), jamais Instagram via Facebook
        // Ignorer tout paramètre provider pour éviter que /connect/facebook soit confondu avec Instagram
        const isFacebookConnect = networkName && String(networkName).toLowerCase() === 'facebook';
        if (isFacebookConnect) {
            console.log('[Backend] Connexion Facebook (Pages) - flux dédié, pas Instagram');
        }
        
        // Instagram : deux choix (Option 2) — Se connecter avec Instagram ou avec Facebook
        // Ne jamais entrer ici si networkName === 'facebook'
        const instagramProvider = !isFacebookConnect && req.query.provider && String(req.query.provider).toLowerCase() === 'facebook';
        if (networkName.toLowerCase() === 'instagram' && instagramProvider) {
            // redirect_uri doit être EXACTEMENT celle enregistrée dans Meta (Facebook Login ET Instagram Business login)
            const baseUrl = (process.env.INSTAGRAM_OAUTH_REDIRECT_BASE_URL || getApiUrl() || '').replace(/\/+$/, '');
            const redirectUri = `${baseUrl}/api/oauth/callback/instagram`;
            const facebookConfig = getOAuthConfig('facebook');
            if (!facebookConfig || !facebookConfig.clientId || !facebookConfig.clientSecret) {
            return res.status(400).json({
                success: false,
                    error: 'Configuration Facebook manquante pour la connexion Instagram via Facebook. Ajoutez FACEBOOK_CLIENT_ID et FACEBOOK_CLIENT_SECRET dans .env'
                });
            }
            const configForInstagram = {
                ...facebookConfig,
                redirectUri,
                scopes: ['instagram_basic', 'instagram_content_publish', 'pages_show_list', 'pages_read_engagement', 'business_management']
                // display=page + extras=IG_API_ONBOARDING provoquent une redirection vers instagram.com qui valide
                // le redirect_uri et génère "URI de redirection non valide" si l'URI n'est pas dans la config
                // Business login. Désactivé : flux standard Facebook (sans passage par instagram.com).
            };
            const fbAdapter = adapterFactory.getAdapter('facebook', configForInstagram);
            const state = await oauthStateManager.generateState('instagram', userId, null, null, req.waawAct ?? undefined);
            await oauthStateManager.updateState(state, { provider: 'facebook' });
            const authUrl = fbAdapter.getAuthorizationUrl(state);
            console.log('Instagram (Facebook Login): redirect_uri =', redirectUri);
            console.log('Instagram (Facebook Login): redirection vers Facebook OAuth pour permettre la suppression de posts');
            return res.json({
                success: true,
                authUrl: authUrl
            });
        }
        
        // Récupérer la configuration OAuth
        let config = getOAuthConfig(networkName);
        if (!config) {
            return res.status(400).json({
                success: false,
                error: `Configuration OAuth introuvable pour ${networkName}`
            });
        }

        // Facebook : forcer redirect_uri et scopes dédiés (Pages uniquement), jamais ceux d'Instagram via Facebook
        if (isFacebookConnect) {
            const fbBaseUrl = (getApiUrl() || '').replace(/\/+$/, '');
            config = {
                ...config,
                redirectUri: `${fbBaseUrl}/api/oauth/callback/facebook`,
                scopes: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'public_profile']
            };
            console.log('[Backend] Facebook: redirect_uri forcée =', config.redirectUri);
        }

        // Instagram (connexion directe) : OBLIGATOIREMENT Instagram App ID (pas Facebook). Scopes selon Meta.
        if (networkName.toLowerCase() === 'instagram' && !(req.query.provider && String(req.query.provider).toLowerCase() === 'facebook')) {
            const igClientId = process.env.INSTAGRAM_CLIENT_ID;
            const igClientSecret = process.env.INSTAGRAM_CLIENT_SECRET;
            if (!igClientId || !igClientSecret) {
                return res.status(400).json({
                    success: false,
                    error: 'Configuration Instagram directe manquante. Définissez INSTAGRAM_CLIENT_ID et INSTAGRAM_CLIENT_SECRET (ID d\'app Instagram, pas Facebook) dans .env'
                });
            }
            const instagramBase = (process.env.INSTAGRAM_OAUTH_REDIRECT_BASE_URL || getApiUrl() || '').replace(/\/+$/, '');
            config = {
                ...config,
                clientId: igClientId,
                clientSecret: igClientSecret,
                redirectUri: `${instagramBase}/api/oauth/callback/instagram`
            };
            console.log(`📷 Instagram OAuth (direct): client_id=${igClientId}, scopes=${config.scopes.join(',')}, redirect_uri=${config.redirectUri}`);
        }

        // Snapchat : redirect_uri doit être l'URL du callback API (pas le frontend /reseaux).
        // Sinon Snapchat renvoie "Échec du chargement des données d'autorisation". Dans Snap Business Manager, saisir exactement cette URL.
        if (networkName.toLowerCase() === 'snapchat') {
            const apiBase = (getApiUrl() || '').replace(/\/+$/, '');
            config = { ...config, redirectUri: `${apiBase}/api/oauth/callback/snapchat` };
            console.log(`👻 Snapchat OAuth: redirect_uri = ${config.redirectUri}`);
            console.log(`👻 Snap Business Manager (business.snapchat.com) > Détails entreprise > Redirect URI = cette URL exacte`);
        }

        // TikTok : vérifier que les identifiants sont renseignés
        if (networkName.toLowerCase() === 'tiktok' && (!config.clientId || !config.clientSecret)) {
            return res.status(400).json({
                success: false,
                error: 'Configuration TikTok manquante. Renseignez TIKTOK_CLIENT_KEY et TIKTOK_CLIENT_SECRET dans backend/.env puis redémarrez le serveur.'
            });
        }

        // Bluesky : uniquement OAuth (redirection). Pas de formulaire App Password.
        if (networkName.toLowerCase() === 'bluesky') {
            const baseUrl = process.env.API_URL ? process.env.API_URL.replace(/\/+$/, '') : getApiUrl();
            const hasHttps = baseUrl && baseUrl.toLowerCase().startsWith('https://');
            if (!config.useOAuth || !config.clientMetadataUrl || !hasHttps) {
                return res.status(400).json({
                    success: false,
                    error: 'Bluesky utilise uniquement la connexion OAuth (en un clic). Dans backend/.env, définissez API_URL avec votre URL HTTPS (ex. tunnel Cloudflare) et BLUESKY_OAUTH=1, puis redémarrez le backend.'
                });
            }
        }
        
        // Créer l'adapter et générer l'URL d'autorisation
        let adapter;
        try {
            adapter = adapterFactory.getAdapter(networkName, config);
        } catch (adapterError) {
            const msg = adapterError.message || '';
            if (msg.includes('not implemented') || msg.includes('n\'a pas d\'adapter OAuth')) {
                const hint = networkName.toLowerCase() === 'tiktok'
                    ? ' Redémarrez le serveur backend (npm run dev) après avoir activé TikTok et renseigné TIKTOK_CLIENT_KEY et TIKTOK_CLIENT_SECRET dans backend/.env'
                    : '';
                return res.status(501).json({
                    success: false,
                    error: `Connexion ${networkName} non disponible pour le moment. L'authentification OAuth n'est pas encore implémentée pour ce réseau.${hint}`
                });
            }
            throw adapterError;
        }
        
        // Pour Twitter/X, getAuthorizationUrl peut retourner un objet avec url et codeVerifier
        let authUrlResult = await adapter.getAuthorizationUrl();
        let authUrl, codeVerifier = null;
        
        if (typeof authUrlResult === 'string') {
            authUrl = authUrlResult;
        } else if (authUrlResult && authUrlResult.url) {
            authUrl = authUrlResult.url;
            codeVerifier = authUrlResult.codeVerifier;
        } else {
            authUrl = authUrlResult;
        }
        
        // Générer un state sécurisé pour CSRF protection (avec codeVerifier pour PKCE si nécessaire). act pour réinjecter session après callback.
        const state = await oauthStateManager.generateState(networkName, userId, codeVerifier, null, req.waawAct ?? undefined);
        
        // Ajouter le state à l'URL d'autorisation
        const urlObj = new URL(authUrl);
        urlObj.searchParams.set('state', state);
        authUrl = urlObj.toString();
        
        // Log Instagram : si "Annuler" envoie vers instagram.com/accounts/manage_access/, c'est que redirect_uri
        // ne correspond pas exactement à une URI enregistrée dans Meta → ajoutez EXACTEMENT l'URL ci-dessous.
        if (networkName.toLowerCase() === 'instagram') {
            const redirectUri = config.redirectUri;
            console.log(`📷 Instagram OAuth: redirect_uri utilisee = ${redirectUri}`);
            console.log(`📷 Meta > Paramètres de l'app > Instagram > Configuration (Instagram Login) > URI de redirection OAuth valides : ajoutez EXACTEMENT cette URL (même protocole, domaine www ou non, pas de slash final). Sinon "Annuler" envoie vers instagram.com/accounts/manage_access/ au lieu de notre app.`);
        }
        
        // Log Telegram : rappeler la configuration du bot et du domaine
        if (networkName.toLowerCase() === 'telegram') {
            console.log(`📱 Telegram: Connectez-vous via le Login Widget. Ajoutez le bot à vos canaux en tant qu'admin pour publier.`);
            console.log(`📱 Configurez le webhook: POST https://api.telegram.org/bot<TOKEN>/setWebhook avec url=<API_URL>/api/telegram/webhook`);
        }

        // Log TikTok : redirect_uri doit être EXACTEMENT celle enregistrée dans TikTok for Developers (Login Kit > Web)
        if (networkName.toLowerCase() === 'tiktok') {
            const redirectUri = config.redirectUri;
            if (!process.env.TIKTOK_REDIRECT_BASE_URL && process.env.NODE_ENV === 'production') {
                console.warn('🎵 TikTok: TIKTOK_REDIRECT_BASE_URL non défini en production. Definissez-le (ex. https://waaw.cloud) pour que redirect_uri corresponde à TikTok for Developers.');
            }
            console.log(`🎵 TikTok OAuth: redirect_uri utilisee = ${redirectUri}`);
            console.log(`🎵 Cette URL doit être enregistrée EXACTEMENT dans TikTok for Developers > Login Kit > URI de redirection (Web)`);
        }

        // Slack : si la requête vient d'un navigateur (URL d'installation directe), renvoyer 302 vers slack.com
        // pour satisfaire « L'URL de redirection doit renvoyer un code 302 vers une URL slack.com »
        const wantsJson = req.get('Accept') && req.get('Accept').includes('application/json');
        if (networkName.toLowerCase() === 'slack' && !wantsJson) {
            return res.redirect(302, authUrl);
        }
        
        res.json({
            success: true,
            authUrl: authUrl
        });
    } catch (error) {
        console.error(`Error generating OAuth URL for ${req.params.networkName}:`, error);
        res.status(500).json({
            success: false,
            error: error.message || 'Erreur lors de la génération de l\'URL d\'autorisation'
        });
    }
});

/**
 * Ajoute UserId et Act à l'URL de redirection pour que le frontend rétablisse la session WAAW
 * après un redirect OAuth (évite "Session WAAW requise" au 2e réseau).
 */
function appendWaawSessionParams(url, stateData) {
    if (!stateData || stateData.userId == null) return url;
    const sep = url.includes('?') ? '&' : '?';
    let u = url + sep + `UserId=${encodeURIComponent(stateData.userId)}`;
    if (stateData.act != null && stateData.act !== '') u += `&Act=${encodeURIComponent(stateData.act)}`;
    return u;
}

/**
 * Helpers pour redirections OAuth
 */
function getFrontendRedirectUrl(req, stateData) {
    if (stateData && stateData.returnTo) return stateData.returnTo;
    const referer = req.get('referer');
    if (referer) {
        try {
            const u = new URL(referer);
            return u.origin;
        } catch (e) { /* ignore */ }
    }
    return getFrontendUrl();
}

/** URL du frontend pour les redirections après OAuth. En production : toujours notre app (FRONTEND_URL). En dev/tunnel : même origine ou API_URL. */
function getFrontendUrlForOAuthCallback(req) {
    // Production : toujours rediriger vers l'app réseaux (FRONTEND_URL), jamais vers une autre URL
    if (process.env.NODE_ENV === 'production') {
        return getFrontendUrl();
    }
    const host = req.get('x-forwarded-host') || req.get('host') || '';
    const proto = (host && host.includes('trycloudflare.com')) ? 'https' : (req.get('x-forwarded-proto') || req.protocol || 'http');
    if (host && (host.includes('trycloudflare.com') || host.includes('ngrok'))) {
        return `${proto}://${host}`;
    }
    const apiUrlClean = process.env.API_URL ? process.env.API_URL.replace(/\/+$/, '') : '';
    const apiUrlIsTunnel = apiUrlClean && (apiUrlClean.includes('trycloudflare.com') || apiUrlClean.includes('ngrok'));
    const reqHost = (req.get('host') || '').toLowerCase();
    if ((reqHost.includes('localhost') || reqHost.includes('127.0.0.1')) && apiUrlIsTunnel) {
        return apiUrlClean;
    }
    if (apiUrlIsTunnel) {
        return apiUrlClean;
    }
    return getFrontendUrl();
}

/**
 * GET /api/oauth/callback/:networkName
 * Callback OAuth après autorisation par l'utilisateur.
 * Règle : toutes les redirections vont vers notre app (frontendUrl/oauth/error ou /oauth/success), jamais vers le réseau social.
 */
router.get('/callback/:networkName', async (req, res) => {
    try {
        const { networkName } = req.params;

        // Toujours rediriger vers notre app (reseaux), jamais vers le fournisseur
        const frontendUrl = getFrontendUrlForOAuthCallback(req);
        
        const { code, state, error, error_description } = req.query;
        
        // Erreur OAuth : le fournisseur a redirigé vers notre callback avec error=...
        if (error) {
            console.error(`OAuth error for ${networkName}:`, error, error_description);
            console.error(`[DEBUG] URL de callback attendue: ${getOAuthConfig(networkName)?.redirectUri}`);
            
            let stateDataErr = null;
            try {
                if (state) stateDataErr = await oauthStateManager.getStateData(state);
            } catch (_) { /* ignorer */ }
            const appendSession = (url) => (stateDataErr ? appendWaawSessionParams(url, stateDataErr) : url);

            // Annulation par l'utilisateur (bouton "Annuler" sur Instagram / fournisseur) → retour direct à la page de connexion des réseaux
            if (error === 'access_denied') {
                const connectUrl = `${frontendUrl}/oauth/connect`;
                return res.redirect(appendSession(connectUrl));
            }

            // Autres erreurs → page d'erreur avec message
            let errorMessage = 'Une erreur est survenue lors de la connexion';
            if (error === 'invalid_grant') {
                errorMessage = 'Le code d\'autorisation a expiré. Veuillez réessayer';
            } else if (error === 'invalid_client') {
                errorMessage = 'Erreur de configuration. Veuillez contacter le support';
            } else if (error === 'auth_data_load_failed' || (error_description && String(error_description).toLowerCase().includes('authorization'))) {
                errorMessage = 'auth_data_load_failed';
            } else if (networkName.toLowerCase() === 'tiktok' && (error_description || '').toLowerCase().includes('redirect_uri')) {
                errorMessage = 'Connexion TikTok impossible. Dans TikTok for Developers > Login Kit > URI de redirection (Web), ajoutez exactement l\'URL indiquée dans les logs du backend (redirect_uri utilisée).';
            } else if (error_description) {
                errorMessage = error_description;
            }
            const errorUrl = `${frontendUrl}/oauth/error?error=${encodeURIComponent(errorMessage)}`;
            return res.redirect(appendSession(errorUrl));
        }
        
        // Vérifier que le code est présent
        if (!code) {
            return res.redirect(`${frontendUrl}/oauth/error?error=${encodeURIComponent('Code d\'autorisation manquant')}`);
        }
        
        // Valider le state pour CSRF protection
        if (!state) {
            return res.redirect(`${frontendUrl}/oauth/error?error=${encodeURIComponent('Paramètre de sécurité manquant')}`);
        }
        
        const stateData = await oauthStateManager.validateState(state);
        if (!stateData) {
            return res.redirect(`${frontendUrl}/oauth/error?error=${encodeURIComponent('Session expirée. Veuillez réessayer')}`);
        }
        
        const userId = stateData.userId;
        const expectedNetwork = stateData.networkName;
        
        // Vérifier que expectedNetwork est une chaîne valide
        if (!expectedNetwork || typeof expectedNetwork !== 'string') {
            console.error('Invalid networkName in stateData:', stateData);
            return res.redirect(appendWaawSessionParams(`${frontendUrl}/oauth/error?error=${encodeURIComponent('Données de session invalides. Veuillez réessayer')}`, stateData));
        }
        
        // Comparer les noms de réseau (insensible à la casse)
        // Exception : Instagram via Facebook Login → callback arrive sur /callback/facebook alors que expectedNetwork = instagram
        const isInstagramViaFacebook = expectedNetwork.toLowerCase() === 'instagram' && networkName.toLowerCase() === 'facebook' && stateData.provider === 'facebook';
        if (!isInstagramViaFacebook && String(expectedNetwork).toLowerCase() !== String(networkName).toLowerCase()) {
            return res.redirect(appendWaawSessionParams(`${frontendUrl}/oauth/error?error=${encodeURIComponent('Incohérence de réseau détectée')}`, stateData));
        }
        
        // Instagram connecté via Facebook Login : échanger le code Facebook et récupérer l'Instagram Business Account
        // Si le callback arrive sur /callback/facebook (Meta peut rediriger là), utiliser cette URL pour l'échange du code
        if ((networkName.toLowerCase() === 'instagram' || networkName.toLowerCase() === 'facebook') && stateData.provider === 'facebook' && expectedNetwork.toLowerCase() === 'instagram') {
            const baseUrl = getApiUrl();
            const redirectUri = `${baseUrl}/api/oauth/callback/${networkName}`;
            const facebookConfig = getOAuthConfig('facebook');
            if (!facebookConfig || !facebookConfig.clientId || !facebookConfig.clientSecret) {
                return res.redirect(appendWaawSessionParams(`${frontendUrl}/oauth/error?error=${encodeURIComponent('Configuration Facebook introuvable')}`, stateData));
            }
            const configForCallback = { ...facebookConfig, redirectUri };
            const fbAdapter = adapterFactory.getAdapter('facebook', configForCallback);
            let tokenData;
            try {
                tokenData = await fbAdapter.exchangeCodeForToken(code);
            } catch (exchangeErr) {
                console.error('Instagram (Facebook Login): échange code échoué', exchangeErr.response?.data || exchangeErr.message);
                return res.redirect(appendWaawSessionParams(`${frontendUrl}/oauth/error?error=${encodeURIComponent('Échec de la connexion Facebook. Réessayez.')}`, stateData));
            }
            // Échanger le token court (1h) en token long (60 j) pour obtenir des Page tokens stables
            try {
                const longLived = await fbAdapter.refreshAccessToken(tokenData.access_token);
                tokenData.access_token = longLived.access_token;
                tokenData.expires_in = longLived.expires_in || 5184000;
            } catch (exchangeErr) {
                console.warn('Instagram (Facebook Login): échange long-lived échoué, utilisation du token court:', exchangeErr.message);
            }
            const apiBase = 'https://graph.facebook.com/v18.0';
            const igApiVersion = process.env.INSTAGRAM_API_VERSION || 'v18.0';
            const graphInstagramBase = `https://graph.instagram.com/${igApiVersion}`;
            const accessToken = tokenData.access_token;
            let instagramBusinessAccountId = null;
            let pageAccessToken = null;
            let pages = [];
            try {
                // Demander instagram_business_account{username} pour récupérer le username en une requête
                // IMPORTANT: Pour publier sur Instagram via Facebook, il faut le Page Access Token, pas le User token
                const pagesRes = await axios.get(`${apiBase}/me/accounts`, {
                    params: {
                        access_token: accessToken,
                        fields: 'id,name,access_token,instagram_business_account{id,username}'
                    }
                });
                pages = pagesRes.data.data || [];
                console.log(`Instagram (via Facebook): ${pages.length} page(s) trouvée(s)`);
                for (const page of pages) {
                    const igAccount = page.instagram_business_account;
                    if (igAccount && igAccount.id) {
                        instagramBusinessAccountId = igAccount.id;
                        pageAccessToken = page.access_token || accessToken;
                        // Username peut être déjà dans la réponse
                        if (igAccount.username) {
                            tokenData.social_username = igAccount.username;
                            console.log(`Instagram (via Facebook): username depuis /me/accounts @${igAccount.username}`);
                        }
                        break;
                    }
                    if (!igAccount || !igAccount.id) {
                        console.log(`Instagram (via Facebook): Page "${page.name}" (${page.id}) sans compte Instagram Business lié`);
                    }
                }
            } catch (pagesErr) {
                console.error('Instagram (Facebook Login): récupération des pages échouée', pagesErr.response?.data || pagesErr.message);
            }
            if (!instagramBusinessAccountId) {
                const errMsg = pages && pages.length > 0
                    ? 'Aucune de vos pages Facebook n\'a de compte Instagram Business lié. Liez votre compte Instagram professionnel à une page Facebook : facebook.com/pages → Paramètres → Instagram.'
                    : 'Aucune page Facebook trouvée. Créez une page (facebook.com/pages/create), liez-y votre compte Instagram professionnel, puis reconnectez.';
                return res.redirect(appendWaawSessionParams(`${frontendUrl}/oauth/error?error=${encodeURIComponent(errMsg)}`, stateData));
            }
            // CRITIQUE: Sauvegarder le Page Access Token (requis pour publier sur Instagram), pas le User token
            if (pageAccessToken) {
                tokenData.access_token = pageAccessToken;
                // Les Page tokens n'expirent pas (Meta) : éviter que le tokenRefreshService tente un refresh inutile
                tokenData.expires_in = 5184000 * 365; // ~10 ans
                console.log('Instagram (via Facebook): Page Access Token sauvegardé pour la publication');
            }
            tokenData.social_user_id = instagramBusinessAccountId;
            tokenData.login_provider = 'facebook';
            // Si username pas encore récupéré, essayer graph.instagram.com
            if (!tokenData.social_username && pageAccessToken) {
                try {
                    const igRes = await axios.get(`${graphInstagramBase}/${instagramBusinessAccountId}`, {
                        params: { access_token: pageAccessToken, fields: 'username' }
                    });
                    if (igRes.data && igRes.data.username) {
                        tokenData.social_username = igRes.data.username;
                        console.log(`Instagram (via Facebook): username depuis graph.instagram.com @${igRes.data.username}`);
                    }
                } catch (igErr) {
                    console.warn('Instagram (via Facebook): username non récupéré', igErr.response?.data?.error?.message || igErr.message);
                }
            }
            let userResult = await query(`SELECT id FROM users WHERE id = @userId`, { userId: userId });
            if (userResult.recordset.length === 0) {
                await query(
                    `INSERT INTO users (email, password_hash, full_name, is_admin) VALUES (@email, @passwordHash, @fullName, 0); SELECT SCOPE_IDENTITY() AS id;`,
                    { email: `test${userId}@waaw.com`, passwordHash: 'hashedpassword', fullName: 'Test User' }
                );
            }
            await oauthManager.saveToken(userId, 'instagram', tokenData);
            try {
                await auditLogService.logAction(userId, 'oauth_connect', 'network', null, { network: 'instagram', provider: 'facebook', social_user_id: instagramBusinessAccountId });
            } catch (auditError) {
                console.warn('Error logging OAuth connection:', auditError);
            }
            return res.redirect(appendWaawSessionParams(`${frontendUrl}/oauth/success?network=instagram`, stateData));
        }
        
        // Récupérer la configuration OAuth
        let config = getOAuthConfig(networkName);
        if (!config) {
            return res.redirect(appendWaawSessionParams(`${frontendUrl}/oauth/error?error=${encodeURIComponent('Configuration OAuth introuvable')}`, stateData));
        }

        // Instagram (connexion directe) : mêmes identifiants et redirect_uri que l'autorisation (obligatoire pour l'échange du code)
        if (networkName.toLowerCase() === 'instagram' && !stateData.provider) {
            const igClientId = process.env.INSTAGRAM_CLIENT_ID;
            const igClientSecret = process.env.INSTAGRAM_CLIENT_SECRET;
            const instagramBase = (process.env.INSTAGRAM_OAUTH_REDIRECT_BASE_URL || getApiUrl() || '').replace(/\/+$/, '');
            config = {
                ...config,
                clientId: igClientId || config.clientId,
                clientSecret: igClientSecret || config.clientSecret,
                redirectUri: `${instagramBase}/api/oauth/callback/instagram`
            };
        }
        // Snapchat : même redirect_uri que celle envoyée à l'autorisation (URL API, pas frontend)
        if (networkName.toLowerCase() === 'snapchat') {
            const apiBase = (getApiUrl() || '').replace(/\/+$/, '');
            config = { ...config, redirectUri: `${apiBase}/api/oauth/callback/snapchat` };
        }
        
        // Créer l'adapter et échanger le code contre un token
        const adapter = adapterFactory.getAdapter(networkName, config);
        
        // Récupérer le codeVerifier depuis le state si disponible (pour PKCE - Twitter/X)
        const codeVerifier = stateData.codeVerifier || null;
        
        // Passer le codeVerifier à exchangeCodeForToken si nécessaire
        let tokenData = await adapter.exchangeCodeForToken(code, codeVerifier);
        
        // Pour Instagram, essayer de convertir le short-lived token (1h) en long-lived token (60 jours)
        // Note: Avec la nouvelle API Instagram Login, le token peut déjà être long-lived
        if (networkName.toLowerCase() === 'instagram' && adapter.exchangeShortLivedForLongLived) {
            try {
                console.log('Instagram: Tentative de conversion du token en long-lived token (60 jours)...');
                const longLivedTokenData = await adapter.exchangeShortLivedForLongLived(tokenData.access_token);
                // Remplacer le token par le long-lived token (ou le token original si déjà long-lived)
                tokenData.access_token = longLivedTokenData.access_token;
                tokenData.expires_in = longLivedTokenData.expires_in || 5184000; // 60 jours
                tokenData.token_type = longLivedTokenData.token_type || 'bearer';
                console.log('Instagram: Token configure (expire dans 60 jours)');
            } catch (exchangeError) {
                // Si l'échange échoue, le token est peut-être déjà long-lived ou incompatible
                // Continuer avec le token original - il sera rafraîchi automatiquement si nécessaire
                console.warn('Instagram: Échec de la conversion en long-lived token, utilisation du token tel quel:', exchangeError.message);
                // Le token sera utilisé tel quel et rafraîchi automatiquement si nécessaire
            }
        }
        
        // Récupérer les informations utilisateur (Bluesky OAuth : déjà dans tokenData via getSession dans l'adapter)
        let userInfo = null;
        if (networkName.toLowerCase() === 'bluesky' && tokenData.social_user_id) {
            userInfo = {
                social_user_id: tokenData.social_user_id,
                social_username: tokenData.social_username,
                social_email: tokenData.social_email
            };
        }
        if (!userInfo) {
        try {
            userInfo = await adapter.getUserInfo(tokenData.access_token, tokenData.dpop_key_pair);
        } catch (userInfoError) {
            console.error(`❌ Erreur lors de la récupération des infos utilisateur pour ${networkName}:`, userInfoError.message);
            console.error(`Détails:`, userInfoError.response?.data || userInfoError.stack);
            
            // Pour Instagram, c'est critique - on ne peut pas publier sans Instagram Business Account ID
            if (networkName.toLowerCase() === 'instagram') {
                return res.redirect(appendWaawSessionParams(`${frontendUrl}/oauth/error?error=${encodeURIComponent('Impossible de récupérer le compte Instagram Business. Assurez-vous que votre compte Instagram est un compte Business ou Creator.')}`, stateData));
            }
            
            // Pour WhatsApp, on continue mais on affichera un avertissement
            if (networkName.toLowerCase() === 'whatsapp') {
                console.warn(`⚠️ WhatsApp: Impossible de récupérer le Phone Number ID automatiquement. L'utilisateur devra peut-être le saisir manuellement lors de la publication.`);
            }
            
            // Pour les autres réseaux, on continue
            console.warn(`⚠️ Continuation sans les infos utilisateur pour ${networkName}`);
        }
        }
        
        // Fusionner les infos utilisateur dans tokenData
        if (userInfo) {
            tokenData.social_user_id = userInfo.social_user_id;
            tokenData.social_username = userInfo.social_username;
            tokenData.social_email = userInfo.social_email;
            
            // Pour Instagram avec la nouvelle API (Instagram Login), plus besoin de Page Access Token
            if (networkName.toLowerCase() === 'instagram') {
                // Vérifier que social_user_id (Instagram Business Account ID) est présent
                    if (!userInfo.social_user_id) {
                        return res.redirect(appendWaawSessionParams(`${frontendUrl}/oauth/error?error=${encodeURIComponent('Instagram Business Account ID non trouvé. Assurez-vous que votre compte Instagram est un compte Business ou Creator.')}`, stateData));
                    }
                
                console.log(`✅ Instagram: Instagram Business Account ID (${userInfo.social_user_id}) stocké avec succès`);
                console.log(`✅ Instagram: Utilisation de la nouvelle API avec Instagram Login (pas besoin de Page Facebook)`);
            }
            
            // Pour WhatsApp, stocker le Phone Number ID si disponible
                    if (networkName.toLowerCase() === 'whatsapp') {
                        if (userInfo.phone_number_id) {
                tokenData.phone_number_id = userInfo.phone_number_id;
                            // Stocker aussi dans social_user_id au format "user_id|phone_number_id" pour faciliter la récupération
                            tokenData.social_user_id = `${userInfo.social_user_id}|${userInfo.phone_number_id}`;
                            console.log(`✅ WhatsApp: Phone Number ID récupéré depuis getUserInfo: ${userInfo.phone_number_id}`);
                        } else {
                            // Stocker quand même le social_user_id même si phone_number_id n'est pas disponible
                            // Il sera récupéré dynamiquement lors de la publication
                            console.warn(`⚠️ WhatsApp: Phone Number ID non disponible dans userInfo. Il sera récupéré dynamiquement lors de la publication.`);
                            console.warn(`⚠️ Si la récupération dynamique échoue, veuillez reconnecter avec les scopes: whatsapp_business_management, whatsapp_business_messaging`);
                        }
                    }
        } else {
            // Si userInfo est null, vérifier les cas critiques
            if (networkName.toLowerCase() === 'instagram') {
                return res.redirect(appendWaawSessionParams(`${frontendUrl}/oauth/error?error=${encodeURIComponent('Impossible de récupérer les informations Instagram. Assurez-vous que votre compte Instagram est un compte Business ou Creator et qu\'il est lié à une page Facebook.')}`, stateData));
            }
        }
        
        // Vérifier si l'utilisateur existe, sinon créer un utilisateur de test
        let userResult = await query(`SELECT id FROM users WHERE id = @userId`, { userId: userId });
        if (userResult.recordset.length === 0) {
            // Créer un utilisateur de test si nécessaire
            const insertUserResult = await query(
                `INSERT INTO users (email, password_hash, full_name, is_admin)
                 VALUES (@email, @passwordHash, @fullName, 0);
                 SELECT SCOPE_IDENTITY() AS id;`,
                {
                    email: `test${userId}@waaw.com`,
                    passwordHash: 'hashedpassword',
                    fullName: 'Test User'
                }
            );
            const newUserId = insertUserResult.recordset[0].id;
            console.log(`Created test user with ID: ${newUserId}`);
        }
        
        // Instagram connexion directe (sans Facebook) : forcer login_provider = 'instagram' pour utiliser graph.instagram.com à la publication
        if (networkName.toLowerCase() === 'instagram' && !stateData.provider) {
            tokenData.login_provider = 'instagram';
        }
        
        // Sauvegarder le token
        await oauthManager.saveToken(userId, networkName, tokenData);
        
        // Logger l'action
        try {
            await auditLogService.logAction(
                userId, 
                'oauth_connect', 
                'network', 
                null, 
                {
                    network: networkName,
                    social_user_id: userInfo?.social_user_id
                }
            );
        } catch (auditError) {
            console.warn('Error logging OAuth connection:', auditError);
        }
        
        // Rediriger vers la page de succès avec UserId/Act pour rétablir la session (évite "Session WAAW requise" au 2e réseau)
        res.redirect(appendWaawSessionParams(`${frontendUrl}/oauth/success?network=${encodeURIComponent(networkName)}`, stateData));
        
    } catch (error) {
        console.error(`Error in OAuth callback for ${req.params.networkName}:`, error);
        const errorMessage = error.message || 'Une erreur est survenue lors de la connexion';
        const frontendUrlCatch = getFrontendUrlForOAuthCallback(req);
        const errorUrl = `${frontendUrlCatch}/oauth/error?error=${encodeURIComponent(errorMessage)}`;
        let stateDataCatch = null;
        try {
            if (req.query && req.query.state) stateDataCatch = await oauthStateManager.getStateData(req.query.state);
        } catch (_) { /* ignorer */ }
        res.redirect(stateDataCatch ? appendWaawSessionParams(errorUrl, stateDataCatch) : errorUrl);
    }
});

/**
 * POST /api/oauth/disconnect/:networkName
 * Déconnecte un utilisateur d'un réseau social
 */
router.post('/disconnect/:networkName', async (req, res) => {
        const { networkName } = req.params;
    console.log(`\n🔌 [Backend] POST /oauth/disconnect/${networkName} reçu`);
    try {
        const userId = req.waawUserId;
        if (userId == null) return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        
        // WhatsApp : détruire la session Puppeteer si connecté via Web (QR)
        if (networkName && networkName.toLowerCase() === 'whatsapp') {
            try {
                const whatsappWebSessionManager = require('../services/whatsappWebSessionManager');
                await whatsappWebSessionManager.disconnectUser(userId);
            } catch (e) {
                console.warn('[OAuth] WhatsApp disconnectUser:', e.message);
            }
        }
        // Déconnecter via oauthManager (révoque le token et désactive la connexion)
        await oauthManager.disconnect(userId, networkName);
        
        // Logger l'action
        try {
            await auditLogService.logAction(
                userId, 
                'oauth_disconnect', 
                'network', 
                null, 
                {
                    network: networkName
                }
            );
        } catch (auditError) {
            console.warn('Error logging OAuth disconnection:', auditError);
        }
        
        res.json({
            success: true,
            message: `Déconnexion de ${networkName} réussie`
        });
    } catch (error) {
        console.error(`Error disconnecting from ${req.params.networkName}:`, error);
        
        // Messages d'erreur clairs pour l'utilisateur
        let errorMessage = 'Une erreur est survenue lors de la déconnexion';
        if (error.message.includes('not found')) {
            errorMessage = 'Ce réseau social n\'est pas connecté';
        }
        
        res.status(500).json({
            success: false,
            error: errorMessage,
            details: process.env.NODE_ENV === 'development' ? error.message : undefined
        });
    }
});

/**
 * GET /api/oauth/facebook/pages
 * Récupère les pages Facebook de l'utilisateur (nécessaire pour la publication). Session WAAW requise.
 */
router.get('/facebook/pages', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        
        // Récupérer le token Facebook
        const token = await oauthManager.getToken(userId, 'facebook');
        if (!token || !token.access_token) {
            return res.status(401).json({
                success: false,
                error: 'Facebook n\'est pas connecté. Veuillez d\'abord connecter votre compte Facebook.',
                diagnostic: {
                    userId: userId,
                    hasToken: false
                }
            });
        }
        
        // Récupérer la configuration OAuth
        const config = getOAuthConfig('facebook');
        const adapter = adapterFactory.getAdapter('facebook', config);
        
        // Récupérer les pages Facebook
        const pages = await adapter.getPages(token.access_token);
        
        if (pages.length === 0) {
            return res.json({
                success: false,
                error: 'Aucune page Facebook trouvée',
                diagnostic: {
                    userId: userId,
                    hasToken: true,
                    tokenLength: token.access_token ? token.access_token.length : 0,
                    pagesCount: 0,
                    instructions: [
                        '1. Créez une page Facebook sur facebook.com/pages/create',
                        '2. Assurez-vous d\'être administrateur de la page',
                        '3. Reconnectez votre compte Facebook pour obtenir les permissions pages_show_list et pages_manage_posts'
                    ]
                }
            });
        }
        
        res.json({
            success: true,
            pages: pages.map(page => ({
                id: page.id,
                name: page.name,
                category: page.category,
                access_token: page.access_token ? '***' + page.access_token.slice(-4) : null // Masquer le token complet
            })),
            diagnostic: {
                userId: userId,
                hasToken: true,
                pagesCount: pages.length
            }
        });
    } catch (error) {
        console.error('Error fetching Facebook pages:', error);
        const errorDetails = error.response?.data?.error || {};
        res.status(500).json({
            success: false,
            error: error.message || 'Erreur lors de la récupération des pages Facebook',
            diagnostic: {
                facebookError: errorDetails.message || null,
                facebookErrorCode: errorDetails.code || null,
                facebookErrorType: errorDetails.type || null,
                suggestion: errorDetails.code === 200 || errorDetails.type === 'OAuthException' 
                    ? 'Vérifiez que le scope "pages_show_list" est inclus dans les permissions OAuth. Reconnectez votre compte Facebook.'
                    : null
            }
        });
    }
});

/**
 * Fonction helper pour récupérer la configuration OAuth
 * @param {string} networkName - Nom du réseau social
 * @returns {Object|null} - Configuration OAuth ou null
 */
function getOAuthConfig(networkName) {
    const baseUrl = getApiUrl();
    // Base URL pour redirect_uri Google/YouTube uniquement (ex. https://waaw.cloud sans www). Les autres réseaux gardent baseUrl (ex. www.waaw.cloud).
    const googleBase = (process.env.GOOGLE_OAUTH_BASE_URL || baseUrl).replace(/\/+$/, '');
    // TikTok : URI = TIKTOK_REDIRECT_BASE_URL (ex. https://waaw.cloud). À enregistrer dans TikTok for Developers > Login Kit > URI de redirection.
    const tiktokBaseUrl = (process.env.TIKTOK_REDIRECT_BASE_URL || baseUrl).replace(/\/+$/, '');
    const redirectUri = `${baseUrl}/api/oauth/callback/${networkName}`;

    const configs = {
               facebook: {
                   clientId: process.env.FACEBOOK_CLIENT_ID || 'YOUR_FACEBOOK_APP_ID',
                   clientSecret: process.env.FACEBOOK_CLIENT_SECRET || 'YOUR_FACEBOOK_APP_SECRET',
                   redirectUri: redirectUri,
                   // pages_manage_posts est nécessaire pour publier sur les pages Facebook
                   // En mode développement, cette permission est disponible si l'utilisateur est testeur de l'app
                   scopes: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'public_profile']
               },
        instagram: {
            // Connexion directe Instagram Login : OBLIGATOIREMENT l'Instagram App ID (pas le Facebook App ID).
            // Sinon "Invalid platform app" car www.instagram.com/oauth/authorize attend l'app Instagram.
            clientId: process.env.INSTAGRAM_CLIENT_ID || process.env.FACEBOOK_CLIENT_ID || 'YOUR_INSTAGRAM_APP_ID',
            clientSecret: process.env.INSTAGRAM_CLIENT_SECRET || process.env.FACEBOOK_CLIENT_SECRET || 'YOUR_INSTAGRAM_APP_SECRET',
            redirectUri: redirectUri,
            // Scopes selon Meta Business Login : instagram_business_basic (requis) + instagram_business_content_publish (publication)
            // Anciens noms instagram_basic/instagram_content_publish dépréciés janv. 2025
            scopes: ['instagram_business_basic', 'instagram_business_content_publish']
        },
        whatsapp: {
            clientId: process.env.WHATSAPP_CLIENT_ID || process.env.FACEBOOK_CLIENT_ID || 'YOUR_WHATSAPP_APP_ID',
            clientSecret: process.env.WHATSAPP_CLIENT_SECRET || process.env.FACEBOOK_CLIENT_SECRET || 'YOUR_WHATSAPP_APP_SECRET',
            redirectUri: redirectUri,
            // business_management requis pour récupérer le Phone Number ID automatiquement (owned_whatsapp_business_accounts)
            scopes: ['whatsapp_business_management', 'whatsapp_business_messaging', 'business_management', 'public_profile']
        },
        youtube: {
            clientId: process.env.YOUTUBE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || 'YOUR_YOUTUBE_CLIENT_ID',
            clientSecret: process.env.YOUTUBE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET || 'YOUR_YOUTUBE_CLIENT_SECRET',
            redirectUri: `${googleBase}/api/oauth/callback/youtube`,
            scopes: ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube', 'https://www.googleapis.com/auth/userinfo.profile', 'https://www.googleapis.com/auth/userinfo.email']
        },
        google: {
            clientId: process.env.GOOGLE_CLIENT_ID || 'YOUR_GOOGLE_CLIENT_ID',
            clientSecret: process.env.GOOGLE_CLIENT_SECRET || 'YOUR_GOOGLE_CLIENT_SECRET',
            redirectUri: `${googleBase}/api/oauth/callback/google`,
            // Scopes pour Google Business Profile API (anciennement Google My Business)
            // Documentation: https://developers.google.com/my-business/content/basic-setup
            scopes: [
                'https://www.googleapis.com/auth/plus.business.manage', // Gestion complète Business Profile (requis)
                'https://www.googleapis.com/auth/business.manage',      // Gestion des listings Business (requis)
                'https://www.googleapis.com/auth/userinfo.profile',     // Informations utilisateur
                'https://www.googleapis.com/auth/userinfo.email'        // Email utilisateur
            ]
        },
        telegram: {
            clientId: process.env.TELEGRAM_BOT_USERNAME || 'telegram_bot',
            clientSecret: null,
            botToken: process.env.TELEGRAM_BOT_TOKEN || null,
            redirectUri: redirectUri,
            scopes: []
        },
        tiktok: {
            clientId: process.env.TIKTOK_CLIENT_KEY || process.env.TIKTOK_CLIENT_ID || '',
            clientSecret: process.env.TIKTOK_CLIENT_SECRET || '',
            redirectUri: `${tiktokBaseUrl}/api/oauth/callback/tiktok`, // pas de slash final après tiktok
            // Ne demander que les scopes activés dans l'app TikTok (Kit de connexion = user.info.basic).
            // Ajouter video.upload si "API de publication de contenu" est ajoutée dans TikTok for Developers.
            scopes: (process.env.TIKTOK_SCOPES || 'user.info.basic').split(',').map(s => s.trim()).filter(Boolean)
        },
        linkedin: {
            clientId: process.env.LINKEDIN_CLIENT_ID || 'YOUR_LINKEDIN_CLIENT_ID',
            clientSecret: process.env.LINKEDIN_CLIENT_SECRET || 'YOUR_LINKEDIN_CLIENT_SECRET',
            redirectUri: redirectUri,
            // openid, profile, email = auth ; w_member_social = publier/supprimer (produit "Partager sur LinkedIn")
            // r_member_postAnalytics nécessite un produit LinkedIn spécifique ; si ajouté plus tard, mettre dans LINKEDIN_SCOPES
            scopes: (process.env.LINKEDIN_SCOPES || 'openid,profile,email,w_member_social').split(',').map(s => s.trim()).filter(Boolean)
        },
        pinterest: {
            clientId: process.env.PINTEREST_CLIENT_ID || 'YOUR_PINTEREST_CLIENT_ID',
            clientSecret: process.env.PINTEREST_CLIENT_SECRET || 'YOUR_PINTEREST_CLIENT_SECRET',
            redirectUri: redirectUri,
            scopes: ['user_accounts:read', 'boards:read', 'boards:write', 'pins:read', 'pins:write']
        },
        snapchat: {
            clientId: process.env.SNAPCHAT_CLIENT_ID || 'YOUR_SNAPCHAT_CLIENT_ID',
            clientSecret: process.env.SNAPCHAT_CLIENT_SECRET || 'YOUR_SNAPCHAT_CLIENT_SECRET',
            redirectUri: redirectUri,
            scopes: ['snapchat-profile-api']
        },
        tumblr: {
            clientId: process.env.TUMBLR_CLIENT_ID || 'YOUR_TUMBLR_CLIENT_ID',
            clientSecret: process.env.TUMBLR_CLIENT_SECRET || 'YOUR_TUMBLR_CLIENT_SECRET',
            redirectUri: redirectUri,
            scopes: ['basic', 'write', 'offline_access']
        },
        slack: {
            clientId: process.env.SLACK_CLIENT_ID || null,
            clientSecret: process.env.SLACK_CLIENT_SECRET || null,
            redirectUri: redirectUri,
            scopes: ['chat:write', 'channels:read', 'groups:read', 'files:write', 'users:read']
        },
        bluesky: {
            clientId: process.env.BLUESKY_CLIENT_ID || 'YOUR_BLUESKY_CLIENT_ID',
            clientSecret: process.env.BLUESKY_CLIENT_SECRET || 'YOUR_BLUESKY_CLIENT_SECRET',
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
 * GET /api/oauth/connect-oauth1/:networkName
 * Démarre le flux OAuth 1.0a pour Twitter (nécessaire pour l'upload de médias)
 * Étape 1: Obtenir un Request Token
 */
router.get('/connect-oauth1/:networkName', async (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    try {
        const { networkName } = req.params;
        
        // OAuth 1.0a était utilisé par Twitter/X, remplacé par Telegram. Route conservée pour compatibilité.
        if (networkName.toLowerCase() !== 'twitter' && networkName.toLowerCase() !== 'x') {
            return res.status(400).json({
                success: false,
                error: `OAuth 1.0a n'est supporté que pour Twitter/X (remplacé par Telegram)`
            });
        }
        
        if (req.waawUserId == null) {
            return res.status(401).json({ success: false, error: 'Session WAAW requise. Passez par waaw (lien "Mes réseaux sociaux") avec UserId et Act.' });
        }
        const userId = req.waawUserId;
        
        const config = getOAuthConfig(networkName);
        if (!config) {
            return res.status(400).json({
                success: false,
                error: `Configuration OAuth introuvable pour ${networkName}`
            });
        }
        
        const adapter = adapterFactory.getAdapter(networkName, config);
        
        // Vérifier si l'adapter a la méthode getRequestToken
        if (typeof adapter.getRequestToken !== 'function') {
            return res.status(400).json({
                success: false,
                error: `L'adapter ${networkName} ne supporte pas OAuth 1.0a`
            });
        }
        
        // URL de callback pour OAuth 1.0a
        const baseUrl = getApiUrl();
        const callbackUrl = `${baseUrl}/api/oauth/callback-oauth1/${networkName}`;
        
        // Obtenir le Request Token
        const requestTokenData = await adapter.getRequestToken(callbackUrl);
        
        // Stocker le Request Token Secret dans Redis avec oauth_token comme clé
        // (Twitter OAuth 1.0a ne renvoie pas le state dans le callback)
        await oauthStateManager.storeOAuth1RequestToken(
            requestTokenData.oauth_token,
            requestTokenData.oauth_token_secret,
            networkName,
                            userId,
                            req.waawAct ?? undefined
        );
        
        // Générer l'URL d'autorisation (sans state, Twitter ne le renvoie pas)
        const authUrl = adapter.getOAuth1AuthorizationUrl(requestTokenData.oauth_token);
        
        res.json({
            success: true,
            authUrl: authUrl,
            oauth_token: requestTokenData.oauth_token
        });
        
    } catch (error) {
        console.error(`Error starting OAuth 1.0a flow for ${req.params.networkName}:`, error);
        res.status(500).json({
            success: false,
            error: error.message || 'Erreur lors du démarrage du flux OAuth 1.0a'
        });
    }
});

/**
 * GET /api/oauth/callback-oauth1/:networkName
 * Callback OAuth 1.0a pour Twitter
 * Étape 2: Échanger le Request Token contre un Access Token
 */
router.get('/callback-oauth1/:networkName', async (req, res) => {
    const frontendUrl = getFrontendUrlForOAuthCallback(req);
    try {
        const { networkName } = req.params;
        const { oauth_token, oauth_verifier, denied } = req.query;
        
        // Vérifier si l'utilisateur a refusé l'autorisation (Twitter envoie souvent oauth_token même en cas de refus)
        if (denied) {
            const errorUrl = `${frontendUrl}/oauth/error?error=${encodeURIComponent('Autorisation refusée')}`;
            let waawSessionDenied = null;
            if (oauth_token) {
                try {
                    const requestTokenData = await oauthStateManager.getOAuth1RequestToken(oauth_token);
                    if (requestTokenData) waawSessionDenied = { userId: requestTokenData.userId, act: requestTokenData.act };
                } catch (_) { /* ignorer */ }
            }
            return res.redirect(waawSessionDenied ? appendWaawSessionParams(errorUrl, waawSessionDenied) : errorUrl);
        }
        
        // Vérifier les paramètres requis
        if (!oauth_token || !oauth_verifier) {
            return res.redirect(`${frontendUrl}/oauth/error?error=${encodeURIComponent('Paramètres OAuth 1.0a manquants')}`);
        }
        
        // Récupérer le Request Token Secret depuis Redis (utilisant oauth_token comme clé)
        // Twitter OAuth 1.0a ne renvoie pas le state, donc on utilise oauth_token pour retrouver les infos
        const requestTokenData = await oauthStateManager.getOAuth1RequestToken(oauth_token);
        if (!requestTokenData) {
            return res.redirect(`${frontendUrl}/oauth/error?error=${encodeURIComponent('Session expirée ou invalide. Veuillez réessayer')}`);
        }
        
        const userId = requestTokenData.userId;
        const expectedNetwork = requestTokenData.networkName;
        const oauthTokenSecret = requestTokenData.oauth_token_secret;
        
        const waawSession = { userId: requestTokenData.userId, act: requestTokenData.act };
        if (String(expectedNetwork).toLowerCase() !== String(networkName).toLowerCase()) {
            return res.redirect(appendWaawSessionParams(`${frontendUrl}/oauth/error?error=${encodeURIComponent('Incohérence de réseau détectée')}`, waawSession));
        }
        
        const config = getOAuthConfig(networkName);
        if (!config) {
            return res.redirect(appendWaawSessionParams(`${frontendUrl}/oauth/error?error=${encodeURIComponent('Configuration OAuth introuvable')}`, waawSession));
        }
        
        const adapter = adapterFactory.getAdapter(networkName, config);
        
        // Échanger le Request Token contre un Access Token
        const accessTokenData = await adapter.exchangeRequestTokenForAccessToken(
            oauth_token,
            oauthTokenSecret,
            oauth_verifier
        );
        
        // Récupérer les tokens OAuth 2.0 existants (si disponibles)
        const existingTokenData = await oauthManager.getToken(userId, networkName);
        
        // Préparer les données de token à sauvegarder
        const tokenData = {
            // Conserver les tokens OAuth 2.0 si disponibles
            access_token: existingTokenData?.access_token || null,
            refresh_token: existingTokenData?.refresh_token || null,
            expires_in: existingTokenData?.expires_at ? Math.floor((new Date(existingTokenData.expires_at) - new Date()) / 1000) : null,
            // Ajouter les tokens OAuth 1.0a
            oauth1_access_token: accessTokenData.oauth_token,
            oauth1_access_token_secret: accessTokenData.oauth_token_secret,
            social_user_id: accessTokenData.user_id || existingTokenData?.social_user_id,
            social_username: accessTokenData.screen_name || existingTokenData?.social_username
        };
        
        // Log pour debug
        console.log(`[DEBUG] Sauvegarde tokens OAuth 1.0a pour userId ${userId}:`);
        console.log(`[DEBUG] - oauth1_access_token: ${tokenData.oauth1_access_token ? tokenData.oauth1_access_token.substring(0, 10) + '...' : 'NULL'}`);
        console.log(`[DEBUG] - oauth1_access_token_secret: ${tokenData.oauth1_access_token_secret ? 'DÉFINI' : 'NULL'}`);
        
        // Sauvegarder les tokens (OAuth 2.0 + OAuth 1.0a)
        await oauthManager.saveToken(userId, networkName, tokenData);
        
        console.log(`✓ Tokens OAuth 1.0a sauvegardés pour userId ${userId}`);
        
        // Logger l'action
        try {
            await auditLogService.logAction(
                userId,
                'oauth_connect_oauth1',
                'network',
                null,
                {
                    network: networkName,
                    social_user_id: accessTokenData.user_id
                }
            );
        } catch (auditError) {
            console.warn('Error logging OAuth 1.0a connection:', auditError);
        }
        
        // Rediriger vers la page de succès avec UserId/Act pour rétablir la session
        res.redirect(appendWaawSessionParams(`${frontendUrl}/oauth/success?network=${encodeURIComponent(networkName)}&oauth1=true`, waawSession));
        
    } catch (error) {
        console.error(`Error in OAuth 1.0a callback for ${req.params.networkName}:`, error);
        const errorMessage = error.message || 'Une erreur est survenue lors de la connexion OAuth 1.0a';
        const frontendUrlCatch = getFrontendUrlForOAuthCallback(req);
        const errorUrl = `${frontendUrlCatch}/oauth/error?error=${encodeURIComponent(errorMessage)}`;
        let waawSessionCatch = null;
        try {
            if (req.query && req.query.oauth_token) {
                const requestTokenData = await oauthStateManager.getOAuth1RequestToken(req.query.oauth_token);
                if (requestTokenData) waawSessionCatch = { userId: requestTokenData.userId, act: requestTokenData.act };
            }
        } catch (_) { /* ignorer */ }
        res.redirect(waawSessionCatch ? appendWaawSessionParams(errorUrl, waawSessionCatch) : errorUrl);
    }
});

/**
 * GET /api/oauth/slack/channels
 * Liste les canaux Slack accessibles pour la publication (conversations.list)
 */
router.get('/slack/channels', async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        const tokenData = await oauthManager.getToken(userId, 'slack');
        if (!tokenData || !tokenData.access_token) {
            return res.status(401).json({
                success: false,
                error: 'Slack non connecté. Connectez votre workspace Slack dans l\'onglet Connexions.'
            });
        }
        const config = getOAuthConfig('slack');
        if (!config || !config.clientId || !config.clientSecret) {
            return res.status(500).json({
                success: false,
                error: 'Configuration Slack manquante (SLACK_CLIENT_ID, SLACK_CLIENT_SECRET)'
            });
        }
        const baseUrl = getApiUrl();
        const redirectUri = `${baseUrl}/api/oauth/callback/slack`;
        const slackAdapter = adapterFactory.getAdapter('slack', { ...config, redirectUri });
        const channels = await slackAdapter.getChannels(tokenData.access_token);
        return res.json({
            success: true,
            channels: channels || [],
            message: (channels && channels.length) ? `${channels.length} canal(aux) trouvé(s)` : 'Aucun canal trouvé. Invitez le bot dans vos canaux (/invite @NomDuBot).'
        });
    } catch (error) {
        const errMsg = error.message || error.response?.data?.error || 'Erreur lors de la récupération des canaux Slack';
        console.error('Error fetching Slack channels:', errMsg);
        res.status(500).json({
            success: false,
            error: errMsg
        });
    }
});

/**
 * POST /api/oauth/telegram/verify
 * Vérifie les données du Telegram Login Widget et enregistre la connexion
 */
router.post('/telegram/verify', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const { authData, state } = req.body || {};
        if (!authData || !authData.hash || !authData.id) {
            return res.status(400).json({ success: false, error: 'Données d\'authentification Telegram invalides.' });
        }
        if (!state) {
            return res.status(400).json({ success: false, error: 'State manquant. Réessayez la connexion.' });
        }
        const stateData = await oauthStateManager.validateState(state);
        if (!stateData || stateData.networkName !== 'telegram' || stateData.userId !== userId) {
            return res.status(400).json({ success: false, error: 'Session expirée ou invalide. Réessayez.' });
        }
        const config = getOAuthConfig('telegram');
        if (!config || !config.botToken) {
            return res.status(500).json({ success: false, error: 'Configuration Telegram manquante (TELEGRAM_BOT_TOKEN).' });
        }
        const telegramAdapter = adapterFactory.getAdapter('telegram', { ...config, botToken: config.botToken });
        const verified = telegramAdapter.verifyTelegramAuth(authData);
        await oauthManager.saveToken(userId, 'telegram', {
            access_token: verified.access_token || 'telegram_connected',
            refresh_token: null,
            expires_in: null,
            social_user_id: verified.social_user_id,
            social_username: verified.social_username,
            social_email: verified.social_email,
            name: verified.name
        });
        const baseRedirectUrl = `${getFrontendUrl().replace(/\/+$/, '')}/oauth/connect?telegram=connected`;
        const redirectUrl = appendWaawSessionParams(baseRedirectUrl, stateData);
        return res.json({
            success: true,
            message: 'Telegram connecté. Ajoutez le bot à vos canaux en tant qu\'admin pour publier.',
            redirectUrl
        });
    } catch (error) {
        console.error('Telegram verify error:', error);
        res.status(500).json({
            success: false,
            error: error.message || 'Échec de la vérification Telegram.'
        });
    }
});

/**
 * GET /api/oauth/telegram/channels
 * Liste les canaux Telegram (enregistrés via webhook my_chat_member ou ajout manuel)
 */
router.get('/telegram/channels', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const tokenData = await oauthManager.getToken(userId, 'telegram');
        if (!tokenData) {
            return res.status(401).json({
                success: false,
                error: 'Telegram non connecté. Connectez votre compte dans l\'onglet Connexions.'
            });
        }
        const channels = await telegramChannelService.getChannelsForUser(userId);
        const botUsername = (process.env.TELEGRAM_BOT_USERNAME || '').replace('@', '');
        return res.json({
            success: true,
            channels: channels || [],
            botUsername: botUsername || null,
            message: (channels && channels.length) ? `${channels.length} canal(aux) trouvé(s)` : 'Aucun canal. Ajoutez le bot à vos canaux en tant qu\'admin, puis rafraîchissez.'
        });
    } catch (error) {
        const errMsg = error.message || 'Erreur lors de la récupération des canaux Telegram';
        console.error('Error fetching Telegram channels:', errMsg);
        res.status(500).json({ success: false, error: errMsg });
    }
});

/**
 * POST /api/oauth/telegram/channels/add
 * Ajoute un canal manuellement (fallback si le webhook n'a pas détecté le canal).
 * channelId peut être @username ou l'ID numérique (-100xxxxxxxxxx).
 * Le bot doit déjà être admin du canal.
 */
router.post('/telegram/channels/add', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const tokenData = await oauthManager.getToken(userId, 'telegram');
        if (!tokenData) {
            return res.status(401).json({ success: false, error: 'Telegram non connecté.' });
        }
        const botToken = process.env.TELEGRAM_BOT_TOKEN;
        if (!botToken) {
            return res.status(500).json({ success: false, error: 'Configuration Telegram manquante (TELEGRAM_BOT_TOKEN).' });
        }
        const channelId = (req.body?.channelId || req.body?.channel || '').trim();
        if (!channelId) {
            return res.status(400).json({ success: false, error: 'Indiquez le canal (@username ou ID numérique, ex: -1001234567890).' });
        }
        const apiBase = `https://api.telegram.org/bot${botToken}`;
        const chatId = channelId.startsWith('@') ? channelId : (channelId.match(/^-?\d+$/) ? parseInt(channelId, 10) : channelId);
        const getChatRes = await axios.get(`${apiBase}/getChat`, { params: { chat_id: chatId }, timeout: 10000 });
        const chat = getChatRes.data?.result;
        if (!chat || !chat.id) {
            return res.status(400).json({ success: false, error: 'Canal introuvable. Vérifiez que le bot est bien admin du canal.' });
        }
        let botId = req.app.locals.telegramBotId;
        if (!botId) {
            const meRes = await axios.get(`${apiBase}/getMe`, { timeout: 5000 });
            if (meRes.data?.ok && meRes.data?.result?.id) botId = meRes.data.result.id;
        }
        if (!botId) {
            return res.status(500).json({ success: false, error: 'Impossible de récupérer l\'ID du bot Telegram.' });
        }
        const getMemberRes = await axios.get(`${apiBase}/getChatMember`, { params: { chat_id: chat.id, user_id: botId }, timeout: 10000 });
        const member = getMemberRes.data?.result;
        const isAdmin = member && (member.status === 'administrator' || member.status === 'creator');
        if (!isAdmin) {
            return res.status(400).json({ success: false, error: 'Le bot doit être administrateur du canal (avec droit de publier). Ajoutez-le via Paramètres du canal → Administrateurs.' });
        }
        const connectionResult = await query(
            `SELECT usc.id FROM user_social_connections usc
             INNER JOIN social_networks sn ON sn.id = usc.social_network_id
             WHERE sn.name = 'telegram' AND usc.user_id = @userId AND usc.is_active = 1`,
            { userId }
        );
        const connection = connectionResult.recordset?.[0];
        if (!connection) {
            return res.status(500).json({ success: false, error: 'Connexion Telegram introuvable.' });
        }
        await telegramChannelService.addChannel(connection.id, {
            id: String(chat.id),
            title: chat.title || chat.username || `Channel ${chat.id}`,
            username: chat.username || '',
            type: chat.type || 'channel'
        });
        const channels = await telegramChannelService.getChannelsForUser(userId);
        return res.json({
            success: true,
            channels: channels || [],
            addedChannelId: String(chat.id),
            message: `Canal "${chat.title || chat.username || chat.id}" ajouté.`
        });
    } catch (error) {
        const msg = error.response?.data?.description || error.message || 'Erreur lors de l\'ajout du canal.';
        const is404 = error.response?.data?.error_code === 400;
        const errMsg = is404 ? 'Canal introuvable ou bot non admin. Ajoutez le bot au canal en tant qu\'administrateur.' : msg;
        console.error('Error adding Telegram channel:', errMsg);
        return res.status(400).json({ success: false, error: errMsg });
    }
});

/**
 * GET /api/oauth/tumblr/blogs
 * Liste les blogs Tumblr de l'utilisateur connecté (pour la publication). Session WAAW requise.
 */
router.get('/tumblr/blogs', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const tokenData = await oauthManager.getToken(userId, 'tumblr');
        if (!tokenData || !tokenData.access_token) {
            return res.status(401).json({
                success: false,
                error: 'Tumblr non connecté. Connectez votre compte dans l\'onglet Connexions.'
            });
        }
        const config = getOAuthConfig('tumblr');
        if (!config || !config.clientId || !config.clientSecret) {
            return res.status(500).json({
                success: false,
                error: 'Configuration Tumblr manquante (TUMBLR_CLIENT_ID, TUMBLR_CLIENT_SECRET)'
            });
        }
        const baseUrl = getApiUrl();
        const redirectUri = `${baseUrl}/api/oauth/callback/tumblr`;
        const tumblrAdapter = adapterFactory.getAdapter('tumblr', { ...config, redirectUri });
        const userInfo = await tumblrAdapter.getUserInfo(tokenData.access_token);
        const blogs = userInfo.tumblr_blogs || [];
        const toIdentifier = (b) => {
            const fromUrl = (b.url || '').replace(/^https?:\/\//, '').replace(/\/$/, '').trim();
            const shortName = (b.name || '').replace(/\.tumblr\.com$/i, '').trim();
            // URL type https://www.tumblr.com/blog/view/waaw-interface-1 → nom court waaw-interface-1.tumblr.com
            const blogViewMatch = fromUrl && fromUrl.match(/^(?:www\.)?tumblr\.com\/blog\/view\/([^/?#]+)/i);
            if (blogViewMatch) return `${blogViewMatch[1]}.tumblr.com`;
            if (fromUrl && fromUrl.includes('.tumblr.com') && !fromUrl.startsWith('www.tumblr.com/')) return fromUrl;
            const name = shortName || fromUrl;
            return name ? `${name.replace(/\.tumblr\.com$/i, '')}.tumblr.com` : fromUrl || '';
        };
        return res.json({
            success: true,
            blogs: blogs.map(b => ({ name: b.name, url: b.url, identifier: toIdentifier(b) })),
            primaryBlog: userInfo.tumblr_primary_blog || (blogs[0] && blogs[0].name) || null
        });
    } catch (error) {
        const errMsg = error.message || (error.response && error.response.data && error.response.data.meta && error.response.data.meta.msg) || 'Erreur lors de la récupération des blogs Tumblr';
        console.error('Error fetching Tumblr blogs:', errMsg);
        res.status(500).json({
            success: false,
            error: errMsg
        });
    }
});

/**
 * GET /api/oauth/pinterest/boards
 * Liste les boards Pinterest de l'utilisateur (pour la publication)
 */
router.get('/pinterest/boards', async (req, res) => {
    try {
        const userId = req.waawUserId;
        if (userId == null) return res.status(401).json({ success: false, error: 'Session WAAW requise.' });
        const tokenData = await oauthManager.getToken(userId, 'pinterest');
        if (!tokenData || !tokenData.access_token) {
            return res.status(401).json({
                success: false,
                error: 'Pinterest non connecté. Connectez votre compte dans l\'onglet Connexions.'
            });
        }
        const config = getOAuthConfig('pinterest');
        if (!config || !config.clientId || !config.clientSecret) {
            return res.status(500).json({
                success: false,
                error: 'Configuration Pinterest manquante (PINTEREST_CLIENT_ID, PINTEREST_CLIENT_SECRET)'
            });
        }
        const baseUrl = getApiUrl();
        const redirectUri = `${baseUrl}/api/oauth/callback/pinterest`;
        const pinterestAdapter = adapterFactory.getAdapter('pinterest', { ...config, redirectUri });
        const boards = await pinterestAdapter.getBoards(tokenData.access_token);
        const useSandbox = process.env.PINTEREST_USE_SANDBOX === 'true' || process.env.PINTEREST_USE_SANDBOX === '1';
        const hint = (boards || []).length === 0 && useSandbox
            ? 'En mode Sandbox (app Trial), créez un board sur pinterest.com puis reconnectez dans Connexions.'
            : null;
        return res.json({
            success: true,
            boards: boards || [],
            ...(hint && { hint })
        });
    } catch (error) {
        console.error('Error fetching Pinterest boards:', error);
        res.status(500).json({
            success: false,
            error: error.response?.data?.message || error.message || 'Erreur lors de la récupération des boards Pinterest.'
        });
    }
});

/**
 * PATCH /api/oauth/slack/default-channel
 * Enregistre le canal Slack par défaut (choisi lors de la connexion)
 */
router.patch('/slack/default-channel', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const { channelId } = req.body || {};
        if (!channelId || typeof channelId !== 'string' || !channelId.trim()) {
            return res.status(400).json({
                success: false,
                error: 'channelId requis'
            });
        }
        await oauthManager.updateSlackDefaultChannel(userId, channelId.trim());
        return res.json({
            success: true,
            message: 'Canal par défaut enregistré.'
        });
    } catch (error) {
        console.error('Error saving Slack default channel:', error);
        return res.status(500).json({
            success: false,
            error: error.message || 'Erreur lors de l\'enregistrement du canal.'
        });
    }
});

module.exports = router;
