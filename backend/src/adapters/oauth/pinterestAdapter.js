const BaseOAuthAdapter = require('./baseAdapter');
const axios = require('axios');

/**
 * Adapter OAuth pour Pinterest
 * Documentation: https://developers.pinterest.com/docs/getting-started/authentication/
 */
class PinterestAdapter extends BaseOAuthAdapter {
    constructor(config) {
        super('pinterest', config);
        const useSandbox = process.env.PINTEREST_USE_SANDBOX === 'true' || process.env.PINTEREST_USE_SANDBOX === '1';
        const base = useSandbox ? 'https://api-sandbox.pinterest.com/v5' : 'https://api.pinterest.com/v5';
        this.authUrl = 'https://www.pinterest.com/oauth';
        this.tokenUrl = `${base}/oauth/token`;
        this.apiBaseUrl = base;
    }
    
    getAuthorizationUrl(state) {
        const params = new URLSearchParams({
            response_type: 'code',
            redirect_uri: this.redirectUri,
            client_id: this.clientId,
            scope: this.scopes.join(','),
            state: state
        });
        
        return `${this.authUrl}?${params.toString()}`;
    }
    
    async exchangeCodeForToken(code) {
        try {
            const data = {
                grant_type: 'authorization_code',
                code: code,
                redirect_uri: this.redirectUri
            };
            
            const auth = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
            
            const response = await axios.post(this.tokenUrl, new URLSearchParams(data), {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Authorization': `Basic ${auth}`
                }
            });
            
            if (response.data.error) {
                throw new Error(response.data.error_description || response.data.error || 'Failed to exchange code for token');
            }
            
            return {
                access_token: response.data.access_token,
                refresh_token: response.data.refresh_token,
                expires_in: response.data.expires_in || 3600,
                token_type: response.data.token_type || 'bearer'
            };
        } catch (error) {
            console.error('Pinterest token exchange error:', error.response?.data || error.message);
            throw new Error(`Failed to exchange Pinterest code: ${error.message}`);
        }
    }
    
    async refreshAccessToken(refreshToken) {
        try {
            const data = {
                grant_type: 'refresh_token',
                refresh_token: refreshToken
            };
            
            const auth = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
            
            const response = await axios.post(this.tokenUrl, new URLSearchParams(data), {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Authorization': `Basic ${auth}`
                }
            });
            
            if (response.data.error) {
                throw new Error(response.data.error_description || response.data.error || 'Failed to refresh token');
            }
            
            return {
                access_token: response.data.access_token,
                refresh_token: response.data.refresh_token || refreshToken,
                expires_in: response.data.expires_in || 3600,
                token_type: response.data.token_type || 'bearer'
            };
        } catch (error) {
            console.error('Pinterest token refresh error:', error.response?.data || error.message);
            throw new Error(`Failed to refresh Pinterest token: ${error.message}`);
        }
    }
    
    async revokeToken(token) {
        try {
            const response = await axios.post(`${this.apiBaseUrl}/oauth/token`, null, {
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
            console.error('Pinterest token revoke error:', error.response?.data || error.message);
            return false;
        }
    }
    
    async validateToken(token) {
        try {
            const response = await axios.get(`${this.apiBaseUrl}/user_account`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            
            return response.data && response.data.id ? true : false;
        } catch (error) {
            return false;
        }
    }

    /**
     * Récupère les infos du compte utilisateur (pour stockage après OAuth)
     * API: GET https://api.pinterest.com/v5/user_account
     */
    async getUserInfo(token) {
        try {
            const response = await axios.get(`${this.apiBaseUrl}/user_account`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            const data = response.data;
            if (!data || !data.id) {
                throw new Error('Réponse user_account invalide');
            }
            return {
                social_user_id: data.id,
                social_username: data.username || data.id,
                social_email: data.email || null,
                name: data.username || 'Pinterest'
            };
        } catch (error) {
            console.error('Pinterest getUserInfo error:', error.response?.data || error.message);
            throw new Error(`Impossible de récupérer le compte Pinterest: ${error.message}`);
        }
    }

    /**
     * Liste les boards de l'utilisateur (pour la sélection lors de la publication)
     * API v5: GET /boards (pagination bookmark).
     * En mode Sandbox, on tente d'abord l'API production pour afficher les vrais boards.
     */
    async getBoards(accessToken) {
        const useSandbox = process.env.PINTEREST_USE_SANDBOX === 'true' || process.env.PINTEREST_USE_SANDBOX === '1';
        const productionBase = 'https://api.pinterest.com/v5';
        const basesToTry = useSandbox ? [productionBase, this.apiBaseUrl] : [this.apiBaseUrl];

        for (const baseUrl of basesToTry) {
            const boards = await this._fetchBoardsFromBase(accessToken, baseUrl);
            if (boards.length > 0) {
                if (baseUrl === productionBase && useSandbox) {
                    console.log('[Pinterest] getBoards: récupérés depuis l’API production (', boards.length, 'boards)');
                }
                return boards;
            }
        }
        return [];
    }

    async _fetchBoardsFromBase(accessToken, baseUrl) {
        const headers = { 'Authorization': `Bearer ${accessToken}` };
        const parseItems = (data) => {
            if (!data) return [];
            if (Array.isArray(data)) return data;
            const items = data.items || data.data || data.boards || [];
            return Array.isArray(items) ? items : [];
        };
        const getBookmark = (data) => (data && data.bookmark) || null;
        const toBoard = (b) => ({
            id: (b.id || b.board_id || b.boardId || '').toString(),
            name: (b.name || b.title || b.id || b.board_id || '').toString(),
            description: b.description || ''
        });

        const url = `${baseUrl}/boards`;
        const allItems = [];
        let bookmark = null;

        try {
            do {
                const params = { page_size: 100 };
                if (bookmark) params.bookmark = bookmark;
                const response = await axios.get(url, { params, headers });
                const items = parseItems(response.data);
                bookmark = getBookmark(response.data);
                allItems.push(...items);
                if (items.length === 0 && allItems.length === 0) {
                    const keys = typeof response.data === 'object' ? Object.keys(response.data || {}).join(',') : '';
                    console.log('[Pinterest] getBoards:', url, '→ 0 items. keys:', keys);
                }
            } while (bookmark);

            return allItems.map(toBoard);
        } catch (err) {
            const status = err.response?.status;
            if (status === 401 || status === 403) {
                console.log('[Pinterest] getBoards:', url, '→', status, '(token non valide pour cette API, on continue)');
                return [];
            }
            console.warn('[Pinterest] getBoards error:', url, status, err.response?.data?.message || err.message);
            if (status !== 404 && status !== 400) {
                const body = err.response?.data;
                const msg = body?.message || body?.error_description || body?.error || err.message;
                throw new Error(msg || 'Impossible de récupérer les boards Pinterest.');
            }
            return [];
        }
    }
}

module.exports = PinterestAdapter;

