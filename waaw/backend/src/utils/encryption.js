const CryptoJS = require('crypto-js');
require('dotenv').config();

const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

/**
 * Chiffre un token ou une donnée sensible
 * @param {string} text - Texte à chiffrer
 * @returns {string} - Texte chiffré (base64)
 */
function encrypt(text) {
    if (!text) {
        return null;
    }
    
    try {
        const encrypted = CryptoJS.AES.encrypt(text, ENCRYPTION_KEY).toString();
        return encrypted;
    } catch (error) {
        console.error('Encryption error:', error);
        throw new Error('Failed to encrypt data');
    }
}

/**
 * Déchiffre un token ou une donnée sensible
 * @param {string} encryptedText - Texte chiffré
 * @returns {string} - Texte déchiffré
 */
function decrypt(encryptedText) {
    if (!encryptedText) {
        return null;
    }
    
    try {
        const bytes = CryptoJS.AES.decrypt(encryptedText, ENCRYPTION_KEY);
        const decrypted = bytes.toString(CryptoJS.enc.Utf8);
        
        if (!decrypted) {
            throw new Error('Failed to decrypt: invalid encrypted data');
        }
        
        return decrypted;
    } catch (error) {
        console.error('Decryption error:', error);
        throw new Error('Failed to decrypt data');
    }
}

module.exports = {
    encrypt,
    decrypt
};

