const BaseOAuthAdapter = require('./baseAdapter');
const axios = require('axios');
const crypto = require('crypto');
const { createDpopProof, generateDpopKeyPair } = require('../../utils/dpop');

/** Décode le payload d'un JWT (sans vérification) pour en extraire sub (DID) et optionnellement handle. */
function decodeJwtPayload(accessToken) {
    try {
        const parts = String(accessToken).split('.');
        if (parts.length !== 3) return null;
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
        return payload;
    } catch {
        return null;
    }
}

/**
 * Adapter OAuth pour Bluesky (AT Protocol)
 * - Mode App Password : createSession(identifier, appPassword) → formulaire identifiant + mot de passe app
 * - Mode OAuth (si config.useOAuth) : redirect vers Bluesky, autorisation, callback avec code → échange PKCE + DPoP
 * Doc: https://docs.bsky.app/docs/api/com-atproto-server-create-session
 * OAuth: https://docs.bsky.app/docs/advanced-guides/oauth-client
 * DPoP: RFC 9449 (token_endpoint et accès aux ressources quand dpop_bound_access_tokens)
 */
const DEFAULT_PDS = 'https://bsky.social';
// atproto = requis par Bluesky OAuth ; transition:generic = mêmes permissions qu'un App Password
const OAUTH_SCOPE = 'atproto transition:generic';

function pkceCodeVerifier() {
    return crypto.randomBytes(32).toString('base64url');
}

function pkceCodeChallenge(verifier) {
    return crypto.createHash('sha256').update(verifier).digest('base64url');
}

class BlueskyAdapter extends BaseOAuthAdapter {
    constructor(config) {
        super('bluesky', config);
        this.pdsUrl = config.pdsUrl || DEFAULT_PDS;
        this.apiBaseUrl = this.pdsUrl;
        this.useOAuth = !!config.useOAuth;
        this.clientMetadataUrl = config.clientMetadataUrl || null;
        this.redirectUri = config.redirectUri || null;
        this.issuer = config.issuer || this.pdsUrl;
        this._authServerMetadata = null;
    }

    async _getAuthServerMetadata() {
        if (this._authServerMetadata) return this._authServerMetadata;
        try {
            const url = `${this.issuer.replace(/\/$/, '')}/.well-known/oauth-authorization-server`;
            const res = await axios.get(url, { timeout: 10000 });
            this._authServerMetadata = res.data;
            return this._authServerMetadata;
        } catch (e) {
            throw new Error('Bluesky OAuth: impossible de récupérer la configuration du serveur d\'autorisation (/.well-known/oauth-authorization-server). Vérifiez BLUESKY_ISSUER ou utilisez le mode App Password.');
        }
    }

    /**
     * Si useOAuth : retourne { url, codeVerifier } pour le flux OAuth (PKCE).
     * Sinon : retourne null (le backend affichera le formulaire App Password).
     */
    getAuthorizationUrl(state) {
        if (!this.useOAuth || !this.clientMetadataUrl || !this.redirectUri) {
            return null;
        }
        const codeVerifier = pkceCodeVerifier();
        const codeChallenge = pkceCodeChallenge(codeVerifier);
        const params = new URLSearchParams({
            client_id: this.clientMetadataUrl,
            redirect_uri: this.redirectUri,
            response_type: 'code',
            scope: OAUTH_SCOPE,
            code_challenge: codeChallenge,
            code_challenge_method: 'S256'
        });
        const authUrl = `${this.issuer.replace(/\/$/, '')}/oauth/authorize?${params.toString()}`;
        return { url: authUrl, codeVerifier };
    }

    /**
     * Crée une session avec identifiant + App Password (mode formulaire).
     */
    async createSession(identifier, appPassword) {
        const url = `${this.pdsUrl}/xrpc/com.atproto.server.createSession`;
        const id = String(identifier).trim().replace(/^@/, '');
        const pw = String(appPassword).trim();
        const response = await axios.post(url, {
            identifier: id,
            password: pw
        }, {
            headers: { 'Content-Type': 'application/json' }
        });
        const data = response.data;
        if (!data.accessJwt || !data.refreshJwt) {
            throw new Error('Réponse createSession invalide (tokens manquants)');
        }
        return {
            access_token: data.accessJwt,
            refresh_token: data.refreshJwt,
            expires_in: 3600,
            token_type: 'bearer',
            did: data.did,
            handle: data.handle,
            email: data.email || null
        };
    }

    /**
     * Échange le code OAuth contre un token (mode OAuth avec PKCE).
     */
    async exchangeCodeForToken(code, codeVerifier) {
        if (this.useOAuth && codeVerifier) {
            return this._exchangeOAuthCode(code, codeVerifier);
        }
        throw new Error('Bluesky: utilisez OAuth (redirection) ou createSession (formulaire App Password).');
    }

    async _exchangeOAuthCode(code, codeVerifier) {
        let tokenEndpoint = `${this.issuer.replace(/\/$/, '')}/oauth/token`;
        try {
            const meta = await this._getAuthServerMetadata();
            if (meta && meta.token_endpoint) tokenEndpoint = meta.token_endpoint;
        } catch (_) { /* use default */ }

        const body = new URLSearchParams({
            grant_type: 'authorization_code',
            code: code,
            redirect_uri: this.redirectUri,
            client_id: this.clientMetadataUrl,
            code_verifier: codeVerifier
        });

        const dpopKeyPair = generateDpopKeyPair();
        let dpopNonce = null;
        const makeTokenRequest = () => {
            const { proof } = createDpopProof('POST', tokenEndpoint, dpopNonce || undefined, dpopKeyPair);
            return axios.post(tokenEndpoint, body.toString(), {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'DPoP': proof
                },
                timeout: 15000,
                validateStatus: (status) => status === 200 || status === 401 || status === 400
            });
        };

        let response = await makeTokenRequest();

        const needsNonce = response.headers['dpop-nonce'] && (
            response.status === 401 ||
            (response.status === 400 && response.data?.error === 'use_dpop_nonce')
        );
        if (needsNonce) {
            dpopNonce = response.headers['dpop-nonce'];
            response = await makeTokenRequest();
        }

        if (response.status !== 200) {
            const errMsg = response.data?.error_description || response.data?.error || 'Token non reçu';
            throw new Error(errMsg);
        }

        const data = response.data;
        if (!data.access_token) {
            throw new Error(data.error_description || data.error || 'Token non reçu');
        }

        // Les tokens OAuth Bluesky sont "for PDS access only" : getSession sur bsky.social les refuse.
        // On extrait did (et handle si présent) du JWT access_token.
        const payload = decodeJwtPayload(data.access_token);
        const did = payload && payload.sub ? payload.sub : null;
        const handle = (payload && (payload.handle || payload.preferred_username)) || did;

        return {
            access_token: data.access_token,
            refresh_token: data.refresh_token || null,
            expires_in: data.expires_in || 3600,
            token_type: data.token_type || 'bearer',
            social_user_id: did,
            social_username: handle || did,
            social_email: (payload && payload.email) || null,
            dpop_key_pair: dpopKeyPair
        };
    }

    async refreshAccessToken(refreshToken) {
        const url = `${this.pdsUrl}/xrpc/com.atproto.server.refreshSession`;
        const response = await axios.post(url, {}, {
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${refreshToken}`
            }
        });
        const data = response.data;
        if (!data.accessJwt) throw new Error('Refresh session invalide');
        return {
            access_token: data.accessJwt,
            refresh_token: data.refreshJwt || refreshToken,
            expires_in: 3600,
            token_type: 'bearer'
        };
    }

    async revokeToken(token) {
        return true;
    }

    async validateToken(token) {
        try {
            const session = await this.getSession(token);
            return !!(session && session.did);
        } catch {
            return false;
        }
    }

    async getSession(accessToken, dpopKeyPair) {
        const url = `${this.pdsUrl}/xrpc/com.atproto.server.getSession`;
        const headers = {};
        if (this.useOAuth && accessToken && dpopKeyPair) {
            const { proof } = createDpopProof('GET', url, undefined, dpopKeyPair);
            headers.DPoP = proof;
            headers.Authorization = `DPoP ${accessToken}`;
        } else {
            headers.Authorization = `Bearer ${accessToken}`;
        }
        const response = await axios.get(url, { headers });
        return response.data;
    }

    async getUserInfo(accessToken, dpopKeyPair) {
        const session = await this.getSession(accessToken, dpopKeyPair);
        if (!session || !session.did) throw new Error('Session Bluesky invalide');
        return {
            social_user_id: session.did,
            social_username: session.handle || session.did,
            social_email: session.email || null
        };
    }
}

module.exports = BlueskyAdapter;
