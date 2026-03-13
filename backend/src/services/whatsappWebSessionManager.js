/**
 * Gestionnaire de sessions WhatsApp Web (whatsapp-web.js)
 * Une session par utilisateur (waawUserId), stockée via LocalAuth
 * Documentation: https://wwebjs.dev/
 */
const path = require('path');
const fs = require('fs');

let Client;
let LocalAuth;

try {
    const wwebjs = require('whatsapp-web.js');
    Client = wwebjs.Client;
    LocalAuth = wwebjs.LocalAuth;
} catch (e) {
    console.warn('[WhatsApp Web] whatsapp-web.js non installé. Exécutez: npm install whatsapp-web.js');
}

const clients = new Map(); // userId -> { client, status, qr }
const dataPath = path.join(process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads'), '.wwebjs_auth');

function ensureDataPath() {
    if (!fs.existsSync(dataPath)) {
        fs.mkdirSync(dataPath, { recursive: true });
    }
}

/**
 * Sanitize clientId pour LocalAuth (alphanumeric, underscore, hyphen)
 */
function sanitizeClientId(userId) {
    return String(userId).replace(/[^a-zA-Z0-9_-]/g, '_');
}

/**
 * Récupère ou crée un client WhatsApp Web pour un utilisateur
 * @param {number} userId - waawUserId
 * @returns {Promise<{client: Client, status: string, qr?: string}>}
 */
async function getOrCreateClient(userId, options = {}) {
    if (!Client || !LocalAuth) {
        throw new Error('whatsapp-web.js non installé. Exécutez: npm install whatsapp-web.js');
    }
    ensureDataPath();

    const clientId = sanitizeClientId(userId);
    const { pairingMode, phoneNumber } = options;
    const usePhonePairing = pairingMode === 'phone' && phoneNumber && /^\d{10,15}$/.test(String(phoneNumber).replace(/\D/g, ''));

    const existing = clients.get(userId);
    if (existing && existing.client && !usePhonePairing) {
        return existing;
    }
    if (usePhonePairing && existing?.client) {
        await disconnectUser(userId);
    }

    const clientOpts = {
        authStrategy: new LocalAuth({ clientId, dataPath }),
        puppeteer: {
            headless: true,
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--disable-accelerated-2d-canvas',
                '--disable-gpu'
            ]
        }
    };
    if (usePhonePairing) {
        clientOpts.pairWithPhoneNumber = {
            phoneNumber: String(phoneNumber).replace(/\D/g, ''),
            showNotification: true,
            intervalMs: 180000
        };
    }

    return new Promise((resolve, reject) => {
        const client = new Client(clientOpts);
        const state = { client, status: 'initializing', qr: null, pairingCode: null };
        clients.set(userId, state);
        let resolved = false;

        const doResolve = () => {
            if (!resolved) {
                resolved = true;
                resolve(state);
            }
        };

        client.on('qr', (qr) => {
            state.status = 'qr';
            state.qr = qr;
            doResolve();
        });

        // Liaison par numéro (sans QR) - pour mobile ou quand le scan est impossible
        client.on('code', (code) => {
            state.status = 'pairing';
            state.pairingCode = code;
            console.log(`[WhatsApp Web] Code de liaison pour utilisateur ${userId}: ${code}`);
            doResolve();
        });

        client.on('ready', () => {
            state.status = 'ready';
            state.qr = null;
            state.pairingCode = null;
            console.log(`[WhatsApp Web] Utilisateur ${userId} connecté`);
            doResolve();
        });

        client.on('authenticated', () => {
            state.status = 'authenticated';
        });

        client.on('auth_failure', (msg) => {
            state.status = 'auth_failure';
            clients.delete(userId);
            console.error(`[WhatsApp Web] Auth échec utilisateur ${userId}:`, msg);
            if (!resolved) {
                resolved = true;
                reject(new Error(msg || 'Échec authentification WhatsApp Web'));
            }
        });

        client.on('disconnected', (reason) => {
            state.status = 'disconnected';
            clients.delete(userId);
            console.log(`[WhatsApp Web] Utilisateur ${userId} déconnecté:`, reason);
        });

        client.initialize().catch((err) => {
            clients.delete(userId);
            if (!resolved) {
                resolved = true;
                reject(err);
            }
        });
    });
}

/**
 * Récupère le client s'il est prêt
 */
function getClientIfReady(userId) {
    const state = clients.get(userId);
    if (state && state.status === 'ready' && state.client) {
        return state.client;
    }
    return null;
}

/**
 * Vérifie si l'utilisateur a une session WhatsApp Web (fichier LocalAuth)
 */
function hasStoredSession(userId) {
    const clientId = sanitizeClientId(userId);
    const sessionPath = path.join(dataPath, `session-${clientId}`);
    return fs.existsSync(sessionPath);
}

/**
 * Déconnecte et supprime la session d'un utilisateur.
 * Appelle logout() pour déconnecter aussi depuis WhatsApp (téléphone) - l'utilisateur devra rescanner le QR.
 */
async function disconnectUser(userId) {
    const state = clients.get(userId);
    if (state && state.client) {
        try {
            if (state.status === 'ready') {
                await state.client.logout();
                console.log(`[WhatsApp Web] Utilisateur ${userId} déconnecté de WhatsApp (logout)`);
            }
        } catch (e) {
            console.warn('[WhatsApp Web] Logout:', e.message);
        }
        try {
            await state.client.destroy();
        } catch (e) {
            console.warn('[WhatsApp Web] Erreur destroy client:', e.message);
        }
        clients.delete(userId);
    }
    const clientId = sanitizeClientId(userId);
    const sessionPath = path.join(dataPath, `session-${clientId}`);
    if (fs.existsSync(sessionPath)) {
        try {
            fs.rmSync(sessionPath, { recursive: true });
        } catch (e) {
            console.warn('[WhatsApp Web] Erreur suppression session:', e.message);
        }
    }
}

module.exports = {
    getOrCreateClient,
    getClientIfReady,
    hasStoredSession,
    disconnectUser,
    clients
};
