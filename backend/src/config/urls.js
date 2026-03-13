/**
 * URLs de l'API, du backend et du frontend.
 * En production : pas de fallback localhost — utilisation des vraies URLs (www.waaw.cloud).
 * En développement : fallback localhost:3001 pour le backend.
 *
 * Déploiement derrière IIS (proxy vers 127.0.0.1:3001) : définir obligatoirement
 * API_URL et FRONTEND_URL dans .env, car req.protocol/req.host
 * valent http et 127.0.0.1:3001 quand la requête arrive au Node.
 */
const isProduction = process.env.NODE_ENV === 'production';

const PRODUCTION_API = 'https://www.waaw.cloud';
const PRODUCTION_FRONTEND = 'https://www.waaw.cloud/reseaux';
const DEV_BACKEND = 'http://localhost:3001';

function noTrailingSlash(url) {
    return url ? String(url).replace(/\/+$/, '') : '';
}

/** URL publique de l'API (pour callbacks OAuth, liens, etc.) */
function getApiUrl() {
    const env = noTrailingSlash(process.env.API_URL);
    if (env) return env;
    return isProduction ? PRODUCTION_API : DEV_BACKEND;
}

/** URL du backend (upload, webhooks, etc.) */
function getBackendUrl() {
    const env = noTrailingSlash(process.env.BACKEND_URL || process.env.API_URL);
    if (env) return env;
    return isProduction ? PRODUCTION_API : DEV_BACKEND;
}

/** URL du frontend (redirections OAuth, CORS) */
function getFrontendUrl() {
    const env = noTrailingSlash(process.env.FRONTEND_URL);
    if (env) return env;
    return isProduction ? PRODUCTION_FRONTEND : 'http://localhost:3001';
}

module.exports = {
    getApiUrl,
    getBackendUrl,
    getFrontendUrl,
    PRODUCTION_API,
    PRODUCTION_FRONTEND,
    DEV_BACKEND
};
