/**
 * Gestionnaire de sessions Baileys pour la publication de statuts WhatsApp.
 * Une session par utilisateur (waawUserId) - chaque utilisateur publie sur son propre numéro.
 * Utilisé UNIQUEMENT pour les statuts (status@broadcast). Les messages restent sur whatsapp-web.js.
 * Documentation: https://github.com/WhiskeySockets/Baileys
 */
const path = require('path');
const fs = require('fs');
const QRCode = require('qrcode');

const clients = new Map(); // userId -> { sock, status, qr, saveCreds }
const dataPath = path.join(process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads'), '.baileys_status_auth');

function ensureDataPath() {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }
}

function sanitizeClientId(userId) {
    return String(userId).replace(/[^a-zA-Z0-9_-]/g, '_');
}

/**
 * Récupère ou crée une session Baileys pour un utilisateur (statuts uniquement)
 * @param {number} userId - waawUserId
 * @returns {Promise<{ sock, status: string, qr?: string }>}
 */
async function getOrCreateClient(userId, options = {}) {
    const { forceNew = false } = options;
    ensureDataPath();
    const clientId = sanitizeClientId(userId);
    const existing = clients.get(userId);
    if (existing && existing.sock && existing.status === 'ready' && !forceNew) {
        return existing;
    }
    // Si bloqué en 'connecting' sans QR depuis trop longtemps, repartir de zéro
    if (existing && (existing.status === 'qr' || existing.status === 'connecting') && !forceNew) {
        const stuck = existing.status === 'connecting' && !existing.qr && (existing._createdAt && (Date.now() - existing._createdAt) > 45000);
        if (stuck) {
            console.log('[Baileys Status] Client bloqué en connecting > 45s, recréation pour userId:', userId);
            try { existing.sock?.end(); } catch (_) {}
            clients.delete(userId);
        } else {
            return existing;
        }
    }

    const authFolder = path.join(dataPath, `session-${clientId}`);
    if (!fs.existsSync(authFolder)) {
        fs.mkdirSync(authFolder, { recursive: true });
    }

    const { makeWASocket, useMultiFileAuthState } = await import('@whiskeysockets/baileys');
    const pino = (await import('pino')).default;

    const { state, saveCreds } = await useMultiFileAuthState(authFolder);
    const sock = makeWASocket({
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false
    });

    const stateObj = { sock, status: 'connecting', qr: null, saveCreds, _createdAt: Date.now() };
    clients.set(userId, stateObj);

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, qr } = update;
        if (qr) {
            stateObj.status = 'qr';
            stateObj.qr = qr;
            console.log('[Baileys Status] QR émis pour userId:', userId);
        }
        if (connection === 'open') {
            stateObj.status = 'ready';
            stateObj.qr = null;
            console.log(`[Baileys Status] Utilisateur ${userId} connecté pour statuts`);
        }
        if (connection === 'close') {
            stateObj.status = 'disconnected';
            clients.delete(userId);
        }
    });

    // Retourner immédiatement : le frontend récupère le QR via polling /status
    // (évite les timeouts proxy/Cloudflare et laisse Baileys émettre le QR en arrière-plan)
    return stateObj;
}

/**
 * Récupère le socket s'il est prêt
 */
function getSockIfReady(userId) {
    const state = clients.get(userId);
    if (state && state.status === 'ready' && state.sock) {
        return state.sock;
    }
    return null;
}

/**
 * Vérifie si l'utilisateur a une session Baileys stockée
 */
function hasStoredSession(userId) {
    const clientId = sanitizeClientId(userId);
    const authFolder = path.join(dataPath, `session-${clientId}`);
    if (!fs.existsSync(authFolder)) return false;
    const credsPath = path.join(authFolder, 'creds.json');
    return fs.existsSync(credsPath);
}

/**
 * Déconnecte et supprime la session d'un utilisateur
 */
async function disconnectUser(userId) {
    const state = clients.get(userId);
    if (state && state.sock) {
        try {
            await state.sock.logout();
        } catch (e) {
            console.warn('[Baileys Status] Logout:', e.message);
        }
        try {
            state.sock.end(undefined);
        } catch (e) {
            console.warn('[Baileys Status] End:', e.message);
        }
        clients.delete(userId);
    }
    const clientId = sanitizeClientId(userId);
    const authFolder = path.join(dataPath, `session-${clientId}`);
    if (fs.existsSync(authFolder)) {
        try {
            fs.rmSync(authFolder, { recursive: true });
        } catch (e) {
            console.warn('[Baileys Status] Suppression session:', e.message);
        }
    }
}

module.exports = {
    getOrCreateClient,
    getSockIfReady,
    hasStoredSession,
    disconnectUser,
    clients
};
