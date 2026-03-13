const fs = require('fs');
const path = require('path');
const { getNetworkConfig, getNetworksWithPublication } = require('../../config/networks');

/**
 * Factory pour obtenir l'adapter de publication approprié selon le réseau
 * Utilise le chargement dynamique pour faciliter l'ajout de nouveaux réseaux
 */
class PublicationAdapterFactory {
    constructor() {
        this.adapters = new Map();
        this.loadAdapters();
    }
    
    /**
     * Charge dynamiquement tous les adapters de publication disponibles
     * Basé sur la configuration dans config/networks.js
     */
    loadAdapters() {
        const networksWithPublication = getNetworksWithPublication();
        const adaptersDir = __dirname;
        
        networksWithPublication.forEach(network => {
            try {
                const adapterFileName = `${network.publicationAdapter}.js`;
                const adapterPath = path.join(adaptersDir, adapterFileName);

                if (fs.existsSync(adapterPath)) {
                    const AdapterClass = require(adapterPath);
                    const adapter = new AdapterClass();
                    this.adapters.set(network.name.toLowerCase(), adapter);
                    console.log(`[OK] Publication adapter charge: ${network.name}`);
                } else {
                    console.warn(`⚠ Adapter de publication non trouvé: ${adapterPath}`);
                }
            } catch (error) {
                console.error(`✗ Erreur lors du chargement de l'adapter ${network.name}:`, error.message);
            }
        });
    }
    
    /**
     * Récupère l'adapter pour un réseau donné
     * @param {string} networkName - Nom du réseau (facebook, instagram, etc.)
     * @returns {BasePublicationAdapter} - Adapter de publication
     */
    getAdapter(networkName) {
        const key = networkName.toLowerCase();
        let adapter = this.adapters.get(key);
        if (!adapter) {
            const networkConfig = getNetworkConfig(networkName);
            if (networkConfig && networkConfig.publicationAdapter) {
                try {
                    const adapterFileName = `${networkConfig.publicationAdapter}.js`;
                    const adapterPath = path.join(__dirname, adapterFileName);
                    if (fs.existsSync(adapterPath)) {
                        const AdapterClass = require(adapterPath);
                        adapter = new AdapterClass();
                        this.adapters.set(key, adapter);
                        console.log(`[OK] Publication adapter charge (a la demande): ${networkName}`);
                    }
                } catch (err) {
                    console.error(`✗ Chargement à la demande de ${networkName} échoué:`, err.message);
                }
            }
            if (!adapter) {
                if (networkConfig && !networkConfig.publicationAdapter) {
                    throw new Error(`Le réseau ${networkName} n'a pas d'adapter de publication implémenté`);
                }
                throw new Error(`Adapter de publication non trouvé pour le réseau: ${networkName}`);
            }
        }
        return adapter;
    }
    
    /**
     * Vérifie si un adapter existe pour un réseau
     * @param {string} networkName - Nom du réseau
     * @returns {boolean} - true si l'adapter existe
     */
    hasAdapter(networkName) {
        return this.adapters.has(networkName.toLowerCase());
    }
    
    /**
     * Liste tous les réseaux avec publication supportée
     * @returns {Array<string>} - Liste des noms de réseaux
     */
    getSupportedNetworks() {
        return Array.from(this.adapters.keys());
    }
}

module.exports = new PublicationAdapterFactory();

