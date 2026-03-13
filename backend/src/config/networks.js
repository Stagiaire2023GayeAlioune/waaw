/**
 * Configuration centralisée des réseaux sociaux
 * Pour ajouter un nouveau réseau, ajoutez-le ici avec ses propriétés
 * 
 * Cette configuration est utilisée par :
 * - Les factories d'adapters (OAuth et Publication)
 * - Le service de contraintes
 * - Les routes OAuth
 * - Le frontend pour l'affichage
 */

const networksConfig = {
    // Réseaux avec publication complète (OAuth + Publication)
    facebook: {
        name: 'facebook',
        displayName: 'Facebook',
        oauthAdapter: 'facebookAdapter',
        publicationAdapter: 'facebookPublicationAdapter',
        enabled: true,
        requiresPage: true, // Nécessite une page Facebook
        icon: 'Facebook.png'
    },
    instagram: {
        name: 'instagram',
        displayName: 'Instagram',
        oauthAdapter: 'instagramAdapter',
        publicationAdapter: 'instagramPublicationAdapter',
        enabled: true,
        requiresBusinessAccount: true, // Nécessite un compte Business
        requiresPage: true, // Nécessite une page Facebook liée
        icon: 'Instagram.png'
    },
    youtube: {
        name: 'youtube',
        displayName: 'YouTube',
        oauthAdapter: 'youtubeAdapter',
        publicationAdapter: 'youtubePublicationAdapter',
        enabled: true,
        requiresChannel: true,
        icon: 'Youtube.png'
    },
    whatsapp: {
        name: 'whatsapp',
        displayName: 'WhatsApp',
        oauthAdapter: 'whatsappAdapter',
        publicationAdapter: 'whatsappPublicationAdapter',
        enabled: true,
        requiresBusinessAccount: true,
        icon: 'Whatsap.png'
    },
    whatsapp_web: {
        name: 'whatsapp_web',
        displayName: 'WhatsApp Web',
        oauthAdapter: null,
        publicationAdapter: 'whatsappWebPublicationAdapter',
        enabled: true,
        icon: 'Whatsap.png'
    },
    google: {
        name: 'google',
        displayName: 'Google Business',
        oauthAdapter: 'googleAdapter',
        publicationAdapter: 'googlePublicationAdapter',
        enabled: true,
        icon: 'Google Business.png'
    },
    
    // Réseaux avec publication complète
    telegram: {
        name: 'telegram',
        displayName: 'Telegram',
        oauthAdapter: 'telegramAdapter',
        publicationAdapter: 'telegramPublicationAdapter',
        enabled: true,
        requiresChannel: true,
        icon: 'Telegram.png'
    },
    linkedin: {
        name: 'linkedin',
        displayName: 'LinkedIn',
        oauthAdapter: 'linkedinAdapter',
        publicationAdapter: 'linkedinPublicationAdapter',
        enabled: true,
        icon: 'Linkedin.png'
    },
    tiktok: {
        name: 'tiktok',
        displayName: 'TikTok',
        oauthAdapter: 'tiktokAdapter',
        publicationAdapter: 'tiktokPublicationAdapter',
        enabled: true,
        icon: 'Tiktok.png'
    },
    pinterest: {
        name: 'pinterest',
        displayName: 'Pinterest',
        oauthAdapter: 'pinterestAdapter',
        publicationAdapter: 'pinterestPublicationAdapter',
        enabled: true,
        icon: 'Printerest.png'
    },
    snapchat: {
        name: 'snapchat',
        displayName: 'Snapchat',
        oauthAdapter: 'snapchatAdapter',
        publicationAdapter: 'snapchatPublicationAdapter',
        enabled: true,
        icon: 'Snapchat.png'
    },
    tumblr: {
        name: 'tumblr',
        displayName: 'Tumblr',
        oauthAdapter: 'tumblrAdapter',
        publicationAdapter: 'tumblrPublicationAdapter',
        enabled: true,
        icon: 'TumbIr.png'
    },
    slack: {
        name: 'slack',
        displayName: 'Slack',
        oauthAdapter: 'slackAdapter',
        publicationAdapter: 'slackPublicationAdapter',
        enabled: true,
        icon: 'Slack.png'
    },
    bluesky: {
        name: 'bluesky',
        displayName: 'Bluesky',
        oauthAdapter: 'blueskyAdapter',
        publicationAdapter: 'blueskyPublicationAdapter',
        enabled: true,
        icon: 'BLUESKY.png'
    }
};

/**
 * Récupère la configuration d'un réseau
 * @param {string} networkName - Nom du réseau
 * @returns {Object|null} - Configuration du réseau ou null
 */
function getNetworkConfig(networkName) {
    return networksConfig[networkName.toLowerCase()] || null;
}

/**
 * Récupère tous les réseaux activés
 * @returns {Array<Object>} - Liste des réseaux activés
 */
function getEnabledNetworks() {
    return Object.values(networksConfig).filter(network => network.enabled);
}

/**
 * Récupère tous les réseaux avec publication complète
 * @returns {Array<Object>} - Liste des réseaux avec publication
 */
function getNetworksWithPublication() {
    return Object.values(networksConfig).filter(
        network => network.enabled && network.publicationAdapter !== null
    );
}

/**
 * Récupère tous les réseaux avec OAuth uniquement
 * @returns {Array<Object>} - Liste des réseaux avec OAuth
 */
function getNetworksWithOAuth() {
    return Object.values(networksConfig).filter(
        network => network.enabled && network.oauthAdapter !== null
    );
}

/**
 * Vérifie si un réseau est activé
 * @param {string} networkName - Nom du réseau
 * @returns {boolean} - true si activé
 */
function isNetworkEnabled(networkName) {
    const config = getNetworkConfig(networkName);
    return config ? config.enabled : false;
}

/**
 * Active ou désactive un réseau
 * @param {string} networkName - Nom du réseau
 * @param {boolean} enabled - État à définir
 */
function setNetworkEnabled(networkName, enabled) {
    const config = getNetworkConfig(networkName);
    if (config) {
        config.enabled = enabled;
    }
}

module.exports = {
    networksConfig,
    getNetworkConfig,
    getEnabledNetworks,
    getNetworksWithPublication,
    getNetworksWithOAuth,
    isNetworkEnabled,
    setNetworkEnabled
};

