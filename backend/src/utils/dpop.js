const crypto = require('crypto');

function b64url(buf) {
    if (typeof buf === 'string') buf = Buffer.from(buf, 'utf8');
    return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Génère une paire de clés EC P-256 pour DPoP (réutilisable pour un même token DPoP-bound).
 */
function generateDpopKeyPair() {
    return crypto.generateKeyPairSync('ec', {
        namedCurve: 'P-256',
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });
}

/**
 * Génère une preuve DPoP (RFC 9449) pour une requête HTTP.
 * Utilisée par Bluesky OAuth (tokens DPoP-bound) et les appels AT Protocol.
 * Pour les appels avec un access token (ressource), fournir accessToken pour inclure le claim "ath".
 * @param {string} htm - Méthode HTTP (GET, POST, etc.)
 * @param {string} htu - URL complète de la ressource
 * @param {string} [nonce] - Nonce renvoyé par le serveur (DPoP-Nonce)
 * @param {object} [keyPair] - Paire { publicKey, privateKey } PEM pour réutilisation (token bound à cette clé)
 * @param {string} [accessToken] - Token d'accès JWT ; si fourni, le payload inclut "ath" (hash du token)
 * @returns {{ proof: string, keyPair?: object }} - JWT DPoP à envoyer dans l'en-tête DPoP ; keyPair si généré (pour réutilisation)
 */
function createDpopProof(htm, htu, nonce, keyPair, accessToken) {
    const keys = keyPair || generateDpopKeyPair();
    const publicKey = crypto.createPublicKey(keys.publicKey);
    const privateKey = crypto.createPrivateKey(keys.privateKey);
    let jwk;
    try {
        jwk = publicKey.export({ format: 'jwk' });
    } catch (_) {
        jwk = pemToJwk(keys.publicKey);
    }
    const jwkPub = { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y };
    const jti = crypto.randomBytes(16).toString('base64url');
    const iat = Math.floor(Date.now() / 1000);
    const header = { typ: 'dpop+jwt', alg: 'ES256', jwk: jwkPub };
    const payload = { htm, htu, jti, iat };
    if (nonce) payload.nonce = nonce;
    if (accessToken) {
        payload.ath = b64url(crypto.createHash('sha256').update(String(accessToken)).digest());
    }
    const headerB64 = b64url(JSON.stringify(header));
    const payloadB64 = b64url(JSON.stringify(payload));
    const signingInput = `${headerB64}.${payloadB64}`;
    const sig = crypto.sign('sha256', signingInput, { key: privateKey, dsaEncoding: 'ieee-p1363' });
    const proof = `${signingInput}.${b64url(sig)}`;
    const result = { proof };
    if (!keyPair) result.keyPair = keys;
    return result;
}

function pemToJwk(pem) {
    const keyObject = crypto.createPublicKey(pem);
    try {
        return keyObject.export({ format: 'jwk' });
    } catch (_) { /* Node < 15.12 */ }
    const der = crypto.createPublicKey(pem).export({ type: 'spki', format: 'der' });
    const asn = parseSpkiEc(der);
    return {
        kty: 'EC',
        crv: 'P-256',
        x: asn.x.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
        y: asn.y.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    };
}

function parseSpkiEc(buffer) {
    let offset = 0;
    if (buffer[offset++] !== 0x30) throw new Error('Invalid SPKI');
    offset += buffer[offset] >= 0x80 ? buffer[offset] - 0x80 + 1 : 1;
    if (buffer[offset++] !== 0x30) throw new Error('Invalid SPKI algo');
    offset += buffer[offset] >= 0x80 ? buffer[offset] - 0x80 + 1 : 1;
    offset += 7;
    if (buffer[offset++] !== 0x03) throw new Error('Invalid SPKI bitstring');
    let bitStringLen = buffer[offset++];
    if (bitStringLen === 0x81) bitStringLen = buffer[offset++];
    if (buffer[offset++] !== 0x00) offset--;
    const keyBytes = buffer.subarray(offset, offset + 65);
    const x = keyBytes.subarray(1, 33);
    const y = keyBytes.subarray(33, 65);
    return { x, y };
}

module.exports = { createDpopProof, generateDpopKeyPair };
