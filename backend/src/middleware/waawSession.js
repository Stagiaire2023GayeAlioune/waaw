/**
 * Middleware session WAAW : extrait idAUt et idAct des en-têtes (équivalent Session["idAUt"] / Session["idAct"] côté WaaW).
 * En-têtes X-User-Id / X-Act-Id envoyés par le frontend après /api/auth/waaw-entry (utilisateur connecté depuis waaw).
 * req.waawUserId = idAUt, req.waawAct = idAct. Pas de fallback : les routes protégées utilisent requireWaawUser.
 */

function parseHeader(value) {
    if (value == null || value === '') return null;
    const n = parseInt(value, 10);
    return Number.isNaN(n) ? null : n;
}

/**
 * Attache req.waawUserId et req.waawAct uniquement depuis les en-têtes X-User-Id et X-Act-Id
 * (envoyés par le frontend après passage par waaw : /reseaux?UserId=...&Act=...).
 * Aucun fallback session/cookie : en production seules les vraies données waaw sont utilisées.
 */
function waawSession(req, res, next) {
    const rawUserId = req.headers['x-user-id'];
    const rawAct = req.headers['x-act-id'];
    req.waawUserId = parseHeader(rawUserId) ?? null;
    req.waawAct = parseHeader(rawAct) ?? null;
    next();
}

/**
 * Middleware optionnel : renvoie 401 si la session WAAW (X-User-Id) est absente.
 * À utiliser sur les routes qui doivent être strictement par utilisateur (reseaux connectés, publications, etc.).
 */
function requireWaawUser(req, res, next) {
    if (req.waawUserId != null && req.waawUserId > 0) {
        return next();
    }
    return res.status(401).json({
        success: false,
        error: 'Session expirée ou invalide, reconnectez-vous.',
        code: 'WAAW_SESSION_REQUIRED'
    });
}

module.exports = { waawSession, requireWaawUser, parseHeader };
