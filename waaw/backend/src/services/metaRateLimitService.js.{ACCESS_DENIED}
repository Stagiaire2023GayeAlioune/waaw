/**
 * Service de gestion des rate limits Meta (Facebook, Instagram, WhatsApp)
 * Parse et utilise les headers X-App-Usage et X-Business-Use-Case-Usage
 * Documentation: https://developers.facebook.com/docs/graph-api/overview/rate-limiting
 */

class MetaRateLimitService {
    constructor() {
        // Cache des taux d'utilisation par utilisateur et réseau
        this.usageCache = new Map(); // userId -> { network -> { usage, timestamp } }
        this.cacheTimeout = 60000; // 1 minute de cache
    }

    /**
     * Parse les headers de rate limit Meta depuis une réponse axios
     * @param {Object} response - Réponse axios
     * @returns {Object} - { appUsage, businessUsage, callCount, totalCpuTime, totalTime }
     */
    parseRateLimitHeaders(response) {
        const headers = response?.headers || {};
        const result = {
            appUsage: null,
            businessUsage: null,
            callCount: 0,
            totalCpuTime: 0,
            totalTime: 0,
            usagePercentage: 0
        };

        // Parser X-App-Usage (format JSON string)
        if (headers['x-app-usage']) {
            try {
                result.appUsage = typeof headers['x-app-usage'] === 'string' 
                    ? JSON.parse(headers['x-app-usage'])
                    : headers['x-app-usage'];
                
                // call_count est le pourcentage d'utilisation (0-100)
                result.callCount = result.appUsage.call_count || 0;
                result.totalCpuTime = result.appUsage.total_cputime || 0;
                result.totalTime = result.appUsage.total_time || 0;
                result.usagePercentage = result.callCount;
            } catch (e) {
                console.warn('Erreur parsing X-App-Usage:', e.message);
            }
        }

        // Parser X-Business-Use-Case-Usage (format JSON string)
        if (headers['x-business-use-case-usage']) {
            try {
                result.businessUsage = typeof headers['x-business-use-case-usage'] === 'string'
                    ? JSON.parse(headers['x-business-use-case-usage'])
                    : headers['x-business-use-case-usage'];
            } catch (e) {
                console.warn('Erreur parsing X-Business-Use-Case-Usage:', e.message);
            }
        }

        return result;
    }

    /**
     * Calcule le délai recommandé selon l'utilisation actuelle
     * @param {number} usagePercentage - Pourcentage d'utilisation (0-100)
     * @param {number} baseDelay - Délai de base (ms)
     * @returns {number} - Délai ajusté (ms)
     */
    calculateAdjustedDelay(usagePercentage, baseDelay) {
        if (!usagePercentage || usagePercentage < 50) {
            // Utilisation < 50% : délai normal
            return baseDelay;
        } else if (usagePercentage < 70) {
            // Utilisation 50-70% : augmenter de 20%
            return Math.floor(baseDelay * 1.2);
        } else if (usagePercentage < 85) {
            // Utilisation 70-85% : augmenter de 50%
            return Math.floor(baseDelay * 1.5);
        } else if (usagePercentage < 95) {
            // Utilisation 85-95% : augmenter de 100% (doubler)
            return baseDelay * 2;
        } else {
            // Utilisation > 95% : augmenter de 200% (tripler) + alerte
            console.warn(`⚠️ Rate limit Meta critique: ${usagePercentage}% d'utilisation`);
            return baseDelay * 3;
        }
    }

    /**
     * Met à jour le cache d'utilisation pour un utilisateur/réseau
     * @param {number} userId - ID utilisateur
     * @param {string} networkName - Nom du réseau
     * @param {Object} rateLimitInfo - Informations de rate limit parsées
     */
    updateUsageCache(userId, networkName, rateLimitInfo) {
        const key = `${userId}-${networkName}`;
        this.usageCache.set(key, {
            usage: rateLimitInfo.usagePercentage,
            timestamp: Date.now(),
            callCount: rateLimitInfo.callCount,
            totalCpuTime: rateLimitInfo.totalCpuTime,
            totalTime: rateLimitInfo.totalTime
        });
    }

    /**
     * Récupère l'utilisation actuelle depuis le cache
     * @param {number} userId - ID utilisateur
     * @param {string} networkName - Nom du réseau
     * @returns {number|null} - Pourcentage d'utilisation ou null si non disponible
     */
    getCachedUsage(userId, networkName) {
        const key = `${userId}-${networkName}`;
        const cached = this.usageCache.get(key);
        
        if (!cached) {
            return null;
        }

        // Vérifier si le cache est encore valide
        if (Date.now() - cached.timestamp > this.cacheTimeout) {
            this.usageCache.delete(key);
            return null;
        }

        return cached.usage;
    }

    /**
     * Détermine si on doit ralentir les requêtes
     * @param {number} usagePercentage - Pourcentage d'utilisation
     * @returns {boolean} - true si on doit ralentir
     */
    shouldThrottle(usagePercentage) {
        return usagePercentage >= 80;
    }

    /**
     * Détermine si on doit arrêter temporairement les requêtes
     * @param {number} usagePercentage - Pourcentage d'utilisation
     * @returns {boolean} - true si on doit arrêter
     */
    shouldStop(usagePercentage) {
        return usagePercentage >= 95;
    }

    /**
     * Calcule le délai de retry recommandé selon l'utilisation
     * @param {number} usagePercentage - Pourcentage d'utilisation
     * @returns {number} - Délai en secondes
     */
    getRetryAfter(usagePercentage) {
        if (usagePercentage >= 95) {
            return 300; // 5 minutes si critique
        } else if (usagePercentage >= 85) {
            return 120; // 2 minutes si élevé
        } else if (usagePercentage >= 70) {
            return 60; // 1 minute si modéré
        }
        return 30; // 30 secondes par défaut
    }
}

module.exports = new MetaRateLimitService();
