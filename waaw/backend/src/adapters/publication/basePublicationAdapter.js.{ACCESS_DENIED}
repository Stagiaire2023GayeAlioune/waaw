/**
 * Adapter de base pour la publication sur les réseaux sociaux
 * Tous les adapters de publication doivent étendre cette classe
 */
class BasePublicationAdapter {
    constructor(networkName) {
        this.networkName = networkName;
    }
    
    /**
     * Publie un contenu sur le réseau social
     * @param {Object} content - Contenu à publier { text, images: [], videos: [], accessToken }
     * @param {Object} options - Options supplémentaires (pageId pour Facebook, etc.)
     * @returns {Promise<Object>} - { success: boolean, postId: string, url?: string, error?: string }
     */
    async publish(content, options = {}) {
        throw new Error('publish() must be implemented by subclass');
    }
    
    /**
     * Supprime une publication
     * @param {string} postId - ID de la publication
     * @param {string} accessToken - Token d'accès
     * @returns {Promise<boolean>} - true si succès
     */
    async delete(postId, accessToken) {
        throw new Error('delete() must be implemented by subclass');
    }
    
    /**
     * Récupère les métriques d'une publication
     * @param {string} postId - ID de la publication
     * @param {string} accessToken - Token d'accès
     * @returns {Promise<Object>} - { likes: number, views: number, comments: number, shares?: number }
     */
    async getAnalytics(postId, accessToken) {
        throw new Error('getAnalytics() must be implemented by subclass');
    }
    
    /**
     * Vérifie si une publication existe encore sur le réseau social
     * Utilisé pour la synchronisation des suppressions
     * @param {string} postId - ID de la publication
     * @param {string} accessToken - Token d'accès
     * @returns {Promise<boolean>} - true si la publication existe encore, false sinon
     */
    async exists(postId, accessToken) {
        // Par défaut, on essaie d'utiliser getAnalytics pour vérifier l'existence
        // Si getAnalytics échoue avec 404, la publication n'existe plus
        try {
            await this.getAnalytics(postId, accessToken);
            return true;
        } catch (error) {
            // Si erreur 404, la publication n'existe plus
            if (error.response?.status === 404) {
                return false;
            }
            // Pour les autres erreurs, on assume que la publication existe encore
            // (pour éviter de marquer comme supprimée en cas d'erreur réseau)
            return true;
        }
    }
    
    /**
     * Modifie une publication existante (si le réseau le permet)
     * @param {string} postId - ID de la publication
     * @param {Object} newContent - Nouveau contenu { text, title?, images?: [], videos?: [] }
     * @param {string} accessToken - Token d'accès
     * @returns {Promise<Object>} - { success: boolean, error?: string }
     */
    async modify(postId, newContent, accessToken) {
        // Par défaut, la modification n'est pas supportée
        return {
            success: false,
            error: 'La modification n\'est pas disponible pour ce réseau'
        };
    }
    
    /**
     * Valide le contenu avant publication selon les contraintes du réseau
     * @param {Object} content - Contenu à valider
     * @returns {Object} - { valid: boolean, errors: [], warnings: [] }
     */
    validateContent(content) {
        throw new Error('validateContent() must be implemented by subclass');
    }
    
    /**
     * Construit le texte final en ajoutant le titre au début si disponible
     * Méthode utilitaire pour tous les adapters
     * @param {string} text - Texte principal
     * @param {string} title - Titre optionnel
     * @returns {string} - Texte final avec titre si disponible
     */
    buildTextWithTitle(text = '', title = '') {
        let finalText = text || '';
        if (title && title.trim() !== '') {
            // Ajouter le titre au début du texte
            finalText = `${title}\n\n${finalText}`.trim();
        }
        return finalText;
    }
    
    /**
     * Vérifie si le réseau permet de combiner vidéo + images dans un même post
     * À surcharger dans les sous-classes si nécessaire
     * @returns {boolean} - true si la combinaison est possible
     */
    canCombineVideoAndImages() {
        // Par défaut, on assume que c'est possible
        // Les réseaux qui ne le permettent pas doivent surcharger cette méthode
        return true;
    }
    
    /**
     * Publie du contenu en plusieurs posts si nécessaire selon les règles du réseau
     * Méthode utilitaire pour gérer vidéo + images quand la combinaison n'est pas possible
     * @param {Object} content - { text, title, images: [], videos: [], accessToken }
     * @param {Object} options - Options spécifiques au réseau
     * @returns {Promise<Object>} - Résultat de la publication (peut contenir plusieurs postIds)
     */
    async publishWithMultiplePostsIfNeeded(content, options = {}) {
        const { text, title, images = [], videos = [] } = content;
        const finalText = this.buildTextWithTitle(text, title);
        
        // Si pas de vidéo + images, publier normalement
        if (videos.length === 0 || images.length === 0) {
            return await this.publish(content, options);
        }
        
        // Si le réseau permet la combinaison, publier normalement
        if (this.canCombineVideoAndImages()) {
            return await this.publish(content, options);
        }
        
        // Sinon, publier en posts séparés
        console.log(`${this.networkName}: Publication en posts séparés (vidéo + images non combinables)`);
        return await this.publishVideoAndImagesSeparately(finalText, videos, images, content, options);
    }
    
    /**
     * Publie vidéo et images dans des posts séparés
     * À implémenter dans les sous-classes qui ne permettent pas la combinaison
     * @param {string} text - Texte principal (peut déjà contenir le titre)
     * @param {Array} videos - Liste des vidéos
     * @param {Array} images - Liste des images
     * @param {Object} content - Contenu complet (avec text et title séparés)
     * @param {Object} options - Options spécifiques
     * @returns {Promise<Object>} - Résultat avec plusieurs postIds
     */
    async publishVideoAndImagesSeparately(text, videos, images, content, options) {
        // Implémentation par défaut : publier la vidéo puis les images
        const results = {
            success: true,
            posts: [],
            message: `Publication en ${videos.length + 1} post(s) séparé(s)`
        };
        
        // Publier la vidéo principale avec le titre et le texte
        try {
            const videoContent = { 
                ...content, 
                // Le texte passé en paramètre contient déjà le titre
                text: text,
                images: [], 
                videos: videos 
            };
            const videoResult = await this.publish(videoContent, options);
            results.posts.push({
                type: 'video',
                ...videoResult
            });
            console.log(`${this.networkName}: Vidéo publiée avec titre et texte (ID: ${videoResult.postId})`);
        } catch (error) {
            console.error(`${this.networkName}: Erreur publication vidéo:`, error.message);
            results.posts.push({
                type: 'video',
                success: false,
                error: error.message
            });
        }
        
        // Publier les images dans un post séparé avec le titre et le texte original
        try {
            // Garder le titre et le texte original, avec un préfixe indiquant que ce sont des images supplémentaires
            const imagesPrefix = images.length > 1 
                ? `📸 ${images.length} images supplémentaires\n\n` 
                : '📸 Image supplémentaire\n\n';
            // Construire le texte final avec titre + préfixe + texte original
            const imagesTextWithTitle = this.buildTextWithTitle(
                imagesPrefix + (content.text || ''), 
                content.title || ''
            );
            const imagesContent = { 
                ...content, 
                text: imagesTextWithTitle,
                // Le titre sera inclus dans le texte via buildTextWithTitle
                images: images, 
                videos: [] 
            };
            const imagesResult = await this.publish(imagesContent, options);
            results.posts.push({
                type: 'images',
                ...imagesResult
            });
            console.log(`${this.networkName}: ${images.length} image(s) publiée(s) avec titre et texte (ID: ${imagesResult.postId})`);
        } catch (error) {
            console.error(`${this.networkName}: Erreur publication images:`, error.message);
            results.posts.push({
                type: 'images',
                success: false,
                error: error.message
            });
        }
        
        // Si au moins un post a réussi, considérer comme succès
        const hasSuccess = results.posts.some(p => p.success);
        if (!hasSuccess) {
            results.success = false;
            results.error = 'Aucun post n\'a pu être publié';
        }
        
        return results;
    }
    
    /**
     * Publie plusieurs vidéos en posts séparés
     * Utilisé quand un réseau limite à 1 vidéo par post
     * @param {string} text - Texte avec titre déjà inclus
     * @param {Array} videos - Liste des vidéos
     * @param {Array} images - Liste des images (sera publiée dans un post séparé si nécessaire)
     * @param {Object} content - Contenu complet
     * @param {Object} options - Options spécifiques
     * @returns {Promise<Object>} - Résultat avec plusieurs postIds
     */
    async publishMultipleVideos(text, videos, images, content, options) {
        const results = {
            success: true,
            posts: [],
            message: `Publication en ${videos.length} post(s) vidéo + ${images.length > 0 ? '1 post images' : '0 post images'}`
        };
        
        // Publier chaque vidéo dans un post séparé
        for (let i = 0; i < videos.length; i++) {
            const video = videos[i];
            try {
                // Ajouter un préfixe pour les vidéos suivantes
                let videoText = text;
                if (videos.length > 1 && i > 0) {
                    const videoPrefix = `🎥 Vidéo ${i + 1}/${videos.length}\n\n`;
                    videoText = videoPrefix + text;
                }
                
                const videoContent = {
                    ...content,
                    text: videoText,
                    images: [], // Pas d'images avec les vidéos individuelles
                    videos: [video] // Une seule vidéo par post
                };
                
                const videoResult = await this.publish(videoContent, options);
                results.posts.push({
                    type: 'video',
                    index: i + 1,
                    total: videos.length,
                    ...videoResult
                });
                console.log(`${this.networkName}: Vidéo ${i + 1}/${videos.length} publiée (ID: ${videoResult.postId})`);
            } catch (error) {
                console.error(`${this.networkName}: Erreur publication vidéo ${i + 1}:`, error.message);
                results.posts.push({
                    type: 'video',
                    index: i + 1,
                    total: videos.length,
                    success: false,
                    error: error.message
                });
            }
        }
        
        // Si on a des images, les publier dans un post séparé
        if (images && images.length > 0) {
            try {
                const imagesPrefix = images.length > 1 
                    ? `📸 ${images.length} images supplémentaires\n\n` 
                    : '📸 Image supplémentaire\n\n';
                const imagesTextWithTitle = this.buildTextWithTitle(
                    imagesPrefix + (content.text || ''),
                    content.title || ''
                );
                const imagesContent = {
                    ...content,
                    text: imagesTextWithTitle,
                    images: images,
                    videos: []
                };
                const imagesResult = await this.publish(imagesContent, options);
                results.posts.push({
                    type: 'images',
                    ...imagesResult
                });
                console.log(`${this.networkName}: ${images.length} image(s) publiée(s) (ID: ${imagesResult.postId})`);
            } catch (error) {
                console.error(`${this.networkName}: Erreur publication images:`, error.message);
                results.posts.push({
                    type: 'images',
                    success: false,
                    error: error.message
                });
            }
        }
        
        // Si au moins un post a réussi, considérer comme succès
        const hasSuccess = results.posts.some(p => p.success);
        if (!hasSuccess) {
            results.success = false;
            results.error = 'Aucun post n\'a pu être publié';
        }
        
        return results;
    }
}

module.exports = BasePublicationAdapter;

