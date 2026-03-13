const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { query } = require('../config/database');

const REQUIRE_WAAW_TOKEN = process.env.REQUIRE_WAAW_ENTRY_TOKEN === '1' || process.env.REQUIRE_WAAW_ENTRY_TOKEN === 'true';
const WAAW_ENTRY_SECRET = process.env.WAAW_ENTRY_SECRET || '';

/** Origines autorisées pour waaw-entry (Referer/Origin). Vide = pas de vérification. */
const WAAW_ALLOWED_ORIGINS = (process.env.WAAW_ALLOWED_ORIGINS || 'https://waaw.cloud,https://www.waaw.cloud')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);

/**
 * Vérifie que la requête provient d'une origine autorisée (WaaW).
 * Utilise Origin ou Referer (origine du document). Contournable par un attaquant déterminé mais bloque lien direct hors WaaW.
 */
function isAllowedOrigin(req) {
    if (WAAW_ALLOWED_ORIGINS.length === 0) return true;
    const origin = (req.headers.origin || '').trim().toLowerCase();
    const referer = (req.headers.referer || '').trim().toLowerCase();
    for (const allowed of WAAW_ALLOWED_ORIGINS) {
        if (origin && origin === allowed) return true;
        if (referer && referer.startsWith(allowed)) return true;
    }
    return false;
}

function base64UrlEncode(buf) {
    return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str) {
    let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    return Buffer.from(b64, 'base64');
}

/** Vérifie le token d'entrée WaaW (payload.base64url + '.' + hmac.base64url). Retourne { userId, act } si valide, null sinon. */
function verifyWaawEntryToken(token) {
    if (!token || typeof token !== 'string' || !WAAW_ENTRY_SECRET) return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sigB64] = parts;
    try {
        const payloadJson = base64UrlDecode(payloadB64).toString('utf8');
        const payload = JSON.parse(payloadJson);
        if (payload.exp == null || Date.now() > payload.exp) return null;
        const expectedSig = crypto.createHmac('sha256', WAAW_ENTRY_SECRET).update(payloadB64).digest();
        const expectedB64 = base64UrlEncode(expectedSig);
        if (expectedB64 !== sigB64) return null;
        const userId = payload.userId != null ? parseInt(payload.userId, 10) : null;
        const act = payload.act != null ? parseInt(payload.act, 10) : null;
        if (Number.isNaN(userId) || Number.isNaN(act)) return null;
        return { userId, act };
    } catch (e) {
        return null;
    }
}

/**
 * POST /api/auth/waaw-entry
 * Entrée depuis WAAW. Si REQUIRE_WAAW_ENTRY_TOKEN=1 et WAAW_ENTRY_SECRET définis : exige un token signé (lien généré par WaaW uniquement).
 * Sinon : UserId + Act (comportement actuel).
 */
router.post('/waaw-entry', async (req, res) => {
    try {
        if (!isAllowedOrigin(req)) {
            return res.status(403).json({
                success: false,
                error: 'Accès refusé. Ouvrez l\'application depuis WaaW (lien « Mes réseaux sociaux »). Lien direct non autorisé.',
                code: 'ORIGIN_NOT_ALLOWED'
            });
        }

        const tokenParam = req.body?.token ?? req.query?.token;
        let userIdNum;
        let actNum;

        if (REQUIRE_WAAW_TOKEN && WAAW_ENTRY_SECRET) {
            const tokenData = verifyWaawEntryToken(tokenParam);
            if (!tokenData) {
                return res.status(403).json({
                    success: false,
                    error: 'Accès refusé. Ouvrez l\'application depuis WaaW (bouton Mes réseaux sociaux). Lien direct non autorisé.',
                    code: 'WAAW_TOKEN_REQUIRED'
                });
            }
            userIdNum = tokenData.userId;
            actNum = tokenData.act;
        } else {
            const userId = req.body?.UserId ?? req.body?.userId ?? req.query?.UserId ?? req.query?.userId;
            const act = req.body?.Act ?? req.body?.act ?? req.query?.Act ?? req.query?.act;
            if (userId == null || userId === '' || act == null || act === '') {
                return res.status(400).json({
                    success: false,
                    error: 'userId et act sont requis'
                });
            }
            userIdNum = parseInt(userId, 10);
            actNum = parseInt(act, 10);
            if (Number.isNaN(userIdNum) || Number.isNaN(actNum)) {
                return res.status(400).json({
                    success: false,
                    error: 'userId et act doivent être des nombres valides'
                });
            }
        }

        // Vérifier que l'utilisateur existe (vue users sur All_User)
        const userResult = await query(
            'SELECT id FROM users WHERE id = @userId',
            { userId: userIdNum }
        );
        if (!userResult.recordset || userResult.recordset.length === 0) {
            return res.status(403).json({
                success: false,
                error: 'Utilisateur non trouvé'
            });
        }

        // Vérifier que la boutique (activité) appartient à l'utilisateur
        let activiteResult;
        try {
            activiteResult = await query(
                'SELECT idAct FROM Activite_Part WHERE idAUt = @userId AND idAct = @act',
                { userId: userIdNum, act: actNum }
            );
        } catch (e) {
            // Si la table n'existe pas encore (déploiement partiel), accepter quand même
            if (e.message && (e.message.includes('Invalid object name') || e.message.includes('Activite_Part'))) {
                return res.json({
                    success: true,
                    userId: userIdNum,
                    act: actNum,
                    warning: 'Activite_Part non vérifiée (table absente)'
                });
            }
            throw e;
        }

        if (!activiteResult.recordset || activiteResult.recordset.length === 0) {
            return res.status(403).json({
                success: false,
                error: 'Boutique non trouvée ou n\'appartient pas à cet utilisateur'
            });
        }

        res.json({
            success: true,
            userId: userIdNum,
            act: actNum
        });
    } catch (error) {
        console.error('Erreur waaw-entry:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/auth/session
 * Renvoie la session courante (remplie par le middleware waawSession depuis X-User-Id / X-Act-Id).
 * Utile pour que le frontend vérifie si une session est déjà valide.
 */
router.get('/session', async (req, res) => {
    const userId = req.waawUserId;
    const act = req.waawAct;
    if (userId == null || userId === '') {
        return res.json({ success: true, userId: null, act: null });
    }
    const userIdNum = typeof userId === 'number' ? userId : parseInt(userId, 10);
    if (Number.isNaN(userIdNum)) {
        return res.json({ success: true, userId: null, act: null });
    }
    res.json({
        success: true,
        userId: userIdNum,
        act: act != null ? (typeof act === 'number' ? act : parseInt(act, 10)) : null
    });
});

module.exports = router;
