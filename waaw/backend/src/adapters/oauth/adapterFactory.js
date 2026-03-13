const fs = require('fs');
const path = require('path');
const { getNetworkConfig, getNetworksWithOAuth } = require('../../config/networks');

/**
 * Factory pour créer les adapters OAuth selon le réseau social
 * Utilise le chargement dynamique pour faciliter l'ajout de nouveaux réseaux
 */
class AdapterFactory {
    constructor() {
        this.adapters = new Map();
        this.adapterClasses = new Map();
        this.loadAdapterClasses();
    }
    
    /**
     * Charge dynamiquement toutes les classes d'adapters OAuth disponibles
     * Basé sur la configuration dans config/networks.js
     */
    loadAdapterClasses() {
        const networksWithOAuth = getNetworksWithOAuth();
        const adaptersDir = __dirname;
        
        networksWithOAuth.forEach(network => {
            try {
                // Construire le nom du fichier adapter
                // Ex: facebookAdapter.js
                const adapterFileName = `${network.oauthAdapter}.js`;
                const adapterPath = path.join(adaptersDir, adapterFileName);
                
                // Vérifier si le fichier existe
                if (fs.existsSync(adapterPath)) {
                    const AdapterClass = require(adapterPath);
                    this.adapterClasses.set(network.name.toLowerCase(), AdapterClass);
                } else {
                    console.warn(`⚠ Adapter OAuth non trouvé: ${adapterPath}`);
                }
            } catch (error) {
                console.error(`✗ Erreur lors du chargement de l'adapter OAuth ${network.name}:`, error.message);
            }
        });
    }
    
    /**
     * Crée ou récupère un adapter pour un réseau social
     * @param {string} networkName - Nom du réseau social
     * @param {Object} config - Configuration OAuth (clientId, clientSecret, redirectUri, scopes)
     * @returns {BaseOAuthAdapter} - Adapter OAuth
     */
    getAdapter(networkName, config) {
        const normalizedName = networkName.toLowerCase();
        
        // Inclure redirectUri dans la clé : Facebook et Instagram via Facebook utilisent le même
        // adapter (FacebookAdapter) et clientId, mais des redirectUri différentes. Sans cela,
        // le cache renverrait l'adapter Instagram (callback/instagram) pour une connexion Facebook.
        const redirectUri = (config && config.redirectUri) || '';
        const clientOrToken = (config && (config.clientId || config.botToken)) || '';
        const cacheKey = `${normalizedName}_${clientOrToken}_${redirectUri}`;
        if (this.adapters.has(cacheKey)) {
            return this.adapters.get(cacheKey);
        }
        
        // Récupérer la classe d'adapter
        const AdapterClass = this.adapterClasses.get(normalizedName);
        
        if (!AdapterClass) {
            const networkConfig = getNetworkConfig(networkName);
            if (networkConfig && !networkConfig.oauthAdapter) {
                throw new Error(`Le réseau ${networkName} n'a pas d'adapter OAuth implémenté`);
            }
            throw new Error(`OAuth adapter not implemented for ${networkName}`);
        }
        
        // Créer une nouvelle instance de l'adapter
        const adapter = new AdapterClass(config);
        
        // Mettre en cache
        this.adapters.set(cacheKey, adapter);
        
        return adapter;
    }
    
    /**
     * Liste tous les réseaux sociaux supportés
     * @returns {Array<string>} - Liste des noms de réseaux
     */
    getSupportedNetworks() {
        return Array.from(this.adapterClasses.keys());
    }
}

module.exports = new AdapterFactory();

