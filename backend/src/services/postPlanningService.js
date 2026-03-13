const constraintsService = require('./constraintsService');
const publicationAdapterFactory = require('../adapters/publication/publicationAdapterFactory');

/**
 * Service de planification des posts pour publication multi-posts
 * Répartit intelligemment le contenu en plusieurs posts selon les contraintes de chaque réseau
 */
class PostPlanningService {
    /**
     * Planifie les posts à créer pour chaque réseau
     * @param {Object} content - { text, title, images: [], videos: [], audios: [], documents: [] }
     * @param {Array<string>} networkNames - Réseaux sélectionnés
     * @returns {Object} - Plan de publication par réseau
     * 
     * Format de retour :
     * {
     *   networkName: [
     *     { text, title, images: [indices], videos: [indices], audios: [indices], documents: [indices], mediaIndices: {...} },
     *     ...
     *   ],
     *   ...
     * }
     */
    planPosts(content, networkNames) {
        const plan = {};
        
        for (const networkName of networkNames) {
            const constraints = constraintsService.getNetworkConstraints(networkName);
            if (!constraints) {
                console.warn(`[PostPlanning] Contraintes non trouvées pour ${networkName}, skip`);
                plan[networkName] = [];
                continue;
            }
            
            const posts = [];
            const images = content.images || [];
            let videos = content.videos || [];
            const audios = content.audios || [];
            const documents = content.documents || [];
            
            // Log pour diagnostic
            console.log(`[PostPlanning] ${networkName}: ${videos.length} vidéo(s), ${images.length} image(s), ${audios.length} audio(s), ${documents.length} document(s)`);

            // Cas 1 : Images sans vidéos (audios/documents gérés en Cas 4 pour certains réseaux)
            if (images.length > 0 && videos.length === 0) {
                const maxImagesPerPost = (networkName === 'instagram')
                    ? Math.min(constraints.images?.max || 3, 3)
                    : (constraints.images?.max || Infinity);
                if (maxImagesPerPost === 0) {
                    // Images interdites pour ce réseau
                    console.warn(`[PostPlanning] ${networkName}: Images non supportées, aucun post créé`);
                    plan[networkName] = [];
                    continue;
                }
                
                const imagePosts = Math.ceil(images.length / maxImagesPerPost);
                for (let i = 0; i < imagePosts; i++) {
                    const startIdx = i * maxImagesPerPost;
                    const endIdx = Math.min(startIdx + maxImagesPerPost, images.length);
                    const imageIndices = this.range(startIdx, endIdx);
                    
                    posts.push({
                        text: content.text || '',
                        title: content.title || '',
                        images: images.slice(startIdx, endIdx),
                        videos: [],
                        audios: [],
                        documents: [],
                        mediaIndices: {
                            images: imageIndices,
                            videos: [],
                            audios: [],
                            documents: []
                        }
                    });
                }
            }
            
            // Cas 2 : Vidéos sans images (audios/documents gérés en Cas 4)
            // Pinterest : la couverture est générée automatiquement depuis la vidéo (ffmpeg)
            else if (videos.length > 0 && images.length === 0) {
                const maxVideosPerPost = constraints.videos?.max || 1;
                if (maxVideosPerPost === 0) {
                    // Vidéos interdites pour ce réseau
                    console.warn(`[PostPlanning] ${networkName}: Vidéos non supportées, aucun post créé`);
                    plan[networkName] = [];
                    continue;
                }
                
                // Créer un post par vidéo (ou groupe de vidéos selon maxVideosPerPost)
                for (let i = 0; i < videos.length; i += maxVideosPerPost) {
                    const endIdx = Math.min(i + maxVideosPerPost, videos.length);
                    const videoIndices = this.range(i, endIdx);
                    
                    posts.push({
                        text: content.text || '',
                        title: content.title || '',
                        images: [],
                        videos: videos.slice(i, endIdx),
                        audios: [],
                        documents: [],
                        mediaIndices: {
                            images: [],
                            videos: videoIndices,
                            audios: [],
                            documents: []
                        }
                    });
                }
            }
            
            // Cas 3 : Images + Vidéos (selon réseau)
            else if (images.length > 0 && videos.length > 0) {
                // Pinterest : images à part (1 pin image par image), vidéos à part (1 pin vidéo par vidéo, couverture auto)
                if (networkName === 'pinterest') {
                    for (let i = 0; i < images.length; i++) {
                        posts.push({
                            text: content.text || '',
                            title: content.title || '',
                            images: [images[i]],
                            videos: [],
                            audios: [],
                            documents: [],
                            mediaIndices: {
                                images: [i],
                                videos: [],
                                audios: [],
                                documents: []
                            }
                        });
                    }
                    for (let i = 0; i < videos.length; i++) {
                        posts.push({
                            text: content.text || '',
                            title: content.title || '',
                            images: [],
                            videos: [videos[i]],
                            audios: [],
                            documents: [],
                            mediaIndices: {
                                images: [],
                                videos: [i],
                                audios: [],
                                documents: []
                            }
                        });
                    }
                }
                // Tumblr : Pas de combinaison → posts séparés (1 image ou 1 vidéo par post)
                else if (networkName === 'tumblr') {
                    // Posts images
                    const maxImages = constraints.images?.max || 4;
                    if (maxImages > 0) {
                        for (let i = 0; i < images.length; i += maxImages) {
                            const endIdx = Math.min(i + maxImages, images.length);
                            const imageIndices = this.range(i, endIdx);
                            
                            posts.push({
                                text: content.text || '',
                                title: content.title || '',
                                images: images.slice(i, endIdx),
                                videos: [],
                                audios: [],
                                documents: [],
                                mediaIndices: {
                                    images: imageIndices,
                                    videos: [],
                                    audios: [],
                                    documents: []
                                }
                            });
                        }
                    }
                    
                    // Posts vidéos
                    const maxVideos = constraints.videos?.max || 1;
                    if (maxVideos > 0) {
                        for (let i = 0; i < videos.length; i += maxVideos) {
                            const endIdx = Math.min(i + maxVideos, videos.length);
                            const videoIndices = this.range(i, endIdx);
                            
                            posts.push({
                                text: content.text || '',
                                title: content.title || '',
                                images: [],
                                videos: videos.slice(i, endIdx),
                                audios: [],
                                documents: [],
                                mediaIndices: {
                                    images: [],
                                    videos: videoIndices,
                                    audios: [],
                                    documents: []
                                }
                            });
                        }
                    }
                }
                // Autres réseaux : Vérifier si combinaison possible
                else {
                    // Instagram : posts séparés uniquement — max 3 images par post, 1 vidéo par post (pas de mix)
                    const instagramNoCombine = (networkName === 'instagram');
                    let canCombine = false;
                    if (!instagramNoCombine) {
                        try {
                            const adapter = publicationAdapterFactory.getAdapter(networkName);
                            canCombine = adapter.canCombineVideoAndImages();
                        } catch (e) {
                            console.warn(`[PostPlanning] Impossible de vérifier canCombineVideoAndImages pour ${networkName}:`, e.message);
                        }
                    }
                    
                    if (canCombine) {
                        // Le réseau peut combiner vidéo + images : une image ne doit être utilisée qu'une seule fois
                        // Exemple : Instagram carrousel mixte (1 vidéo + plusieurs images)
                        const maxImages = constraints.images?.max || Infinity;
                        const maxVideos = constraints.videos?.max || 1;
                        const requiresVideo = constraints.videos?.required === true;
                        let imageOffset = 0; // Indice de la prochaine image non encore utilisée
                        
                        // Pour chaque vidéo, créer un post avec la vidéo + images non encore utilisées
                        for (let v = 0; v < videos.length; v += maxVideos) {
                            const videoEndIdx = Math.min(v + maxVideos, videos.length);
                            const videoSlice = videos.slice(v, videoEndIdx);
                            const videoIndices = this.range(v, videoEndIdx);
                            
                            let imagesToAdd = [];
                            let imageIndices = [];
                            if (networkName === 'youtube') {
                                // YouTube: 1 image par vidéo comme thumbnail (réutilisation cyclique si moins d'images que de vidéos)
                                if (images.length > 0) {
                                    const imageIndex = v % images.length;
                                    imagesToAdd = [images[imageIndex]];
                                    imageIndices = [imageIndex];
                                }
                            } else {
                                // Instagram et autres: utiliser uniquement les images pas encore utilisées (une image = un seul post)
                                const maxImagesForThisPost = Math.max(0, maxImages - videoSlice.length);
                                const take = Math.min(maxImagesForThisPost, images.length - imageOffset);
                                if (take > 0) {
                                    imagesToAdd = images.slice(imageOffset, imageOffset + take);
                                    imageIndices = this.range(imageOffset, imageOffset + take);
                                    imageOffset += take;
                                }
                            }
                            
                            posts.push({
                                text: content.text || '',
                                title: content.title || '',
                                images: imagesToAdd,
                                videos: videoSlice,
                                audios: [],
                                documents: [],
                                mediaIndices: {
                                    images: imageIndices,
                                    videos: videoIndices,
                                    audios: [],
                                    documents: []
                                }
                            });
                        }
                        
                        // Images restantes (non associées à une vidéo) : posts images seuls
                        if (imageOffset < images.length && !requiresVideo) {
                            const remainingImages = images.slice(imageOffset);
                            const maxImagesPerPost = constraints.images?.max || Infinity;
                            for (let i = 0; i < remainingImages.length; i += maxImagesPerPost) {
                                const endIdx = Math.min(i + maxImagesPerPost, remainingImages.length);
                                posts.push({
                                    text: content.text || '',
                                    title: content.title || '',
                                    images: remainingImages.slice(i, endIdx),
                                    videos: [],
                                    audios: [],
                                    documents: [],
                                    mediaIndices: {
                                        images: this.range(imageOffset + i, imageOffset + endIdx),
                                        videos: [],
                                        audios: [],
                                        documents: []
                                    }
                                });
                            }
                        }
                    } else {
                        // Le réseau ne peut pas combiner : posts séparés (images max 3/post pour Instagram, 1 vidéo/post)
                        const maxImagesPerPost = (networkName === 'instagram')
                            ? Math.min(constraints.images?.max || 3, 3)
                            : (constraints.images?.max || Infinity);
                        const maxVideos = constraints.videos?.max || 1;
                        const requiresVideo = constraints.videos?.required === true;
                        const requiresImage = constraints.images?.min && constraints.images.min > 0;
                        
                        // Posts avec images (max 3 par post pour Instagram)
                        if (maxImagesPerPost > 0 && !requiresVideo) {
                            for (let i = 0; i < images.length; i += maxImagesPerPost) {
                                const endIdx = Math.min(i + maxImagesPerPost, images.length);
                                posts.push({
                                    text: content.text || '',
                                    title: content.title || '',
                                    images: images.slice(i, endIdx),
                                    videos: [],
                                    audios: [],
                                    documents: [],
                                    mediaIndices: {
                                        images: this.range(i, endIdx),
                                        videos: [],
                                        audios: [],
                                        documents: []
                                    }
                                });
                            }
                        }
                        
                        // Posts avec vidéos
                        // Toujours créer des posts vidéos si des vidéos sont disponibles
                        if (maxVideos > 0 && videos.length > 0) {
                            for (let i = 0; i < videos.length; i += maxVideos) {
                                const endIdx = Math.min(i + maxVideos, videos.length);
                                // Pour YouTube, inclure la première image comme thumbnail si disponible
                                const thumbnailImage = (networkName === 'youtube' && images.length > 0 && i === 0) ? [images[0]] : [];
                                posts.push({
                                    text: content.text || '',
                                    title: content.title || '',
                                    images: thumbnailImage,
                                    videos: videos.slice(i, endIdx),
                                    audios: [],
                                    documents: [],
                                    mediaIndices: {
                                        images: thumbnailImage.length > 0 ? [0] : [],
                                        videos: this.range(i, endIdx),
                                        audios: [],
                                        documents: []
                                    }
                                });
                            }
                        }
                    }
                }
            }
            
            // Cas 4 : Audio/Documents (WhatsApp, LinkedIn, Tumblr pour audio uniquement)
            if (audios.length > 0 || documents.length > 0) {
                if (networkName === 'tumblr' && audios.length > 0) {
                    audios.forEach((audio, idx) => {
                        posts.push({
                            text: content.text || '',
                            title: content.title || '',
                            images: [],
                            videos: [],
                            audios: [audio],
                            documents: [],
                            mediaIndices: {
                                images: [],
                                videos: [],
                                audios: [idx],
                                documents: []
                            }
                        });
                    });
                }
                if (networkName === 'whatsapp') {
                    // WhatsApp : 1 audio ou 1 document par post
                    audios.forEach((audio, idx) => {
                        posts.push({
                            text: content.text || '',
                            title: content.title || '',
                            images: [],
                            videos: [],
                            audios: [audio],
                            documents: [],
                            mediaIndices: {
                                images: [],
                                videos: [],
                                audios: [idx],
                                documents: []
                            }
                        });
                    });
                    documents.forEach((doc, idx) => {
                        posts.push({
                            text: content.text || '',
                            title: content.title || '',
                            images: [],
                            videos: [],
                            audios: [],
                            documents: [doc],
                            mediaIndices: {
                                images: [],
                                videos: [],
                                audios: [],
                                documents: [idx]
                            }
                        });
                    });
                }
                // LinkedIn : 1 document par post (décomposition automatique si images/vidéos/docs ensemble)
                if (networkName === 'linkedin' && documents.length > 0 && constraints.documents?.max > 0) {
                    documents.forEach((doc, idx) => {
                        posts.push({
                            text: content.text || '',
                            title: content.title || '',
                            images: [],
                            videos: [],
                            audios: [],
                            documents: [doc],
                            mediaIndices: {
                                images: [],
                                videos: [],
                                audios: [],
                                documents: [idx]
                            }
                        });
                    });
                }
            }
            
            // Cas 5 : Contenu mixte complexe (images + vidéos + audio + documents)
            // Pour l'instant, on traite séparément chaque type de média
            // Peut être amélioré selon les capacités de chaque réseau
            
            // Si aucun post n'a été créé, vérifier si on peut créer un post texte seul
            // IMPORTANT: Ne créer un post texte seul QUE si le réseau le permet
            // (certains réseaux comme YouTube nécessitent une vidéo, Pinterest nécessite une image, etc.)
            if (posts.length === 0 && content.text) {
                // Vérifier les contraintes du réseau
                const requiresVideo = constraints.videos?.required === true;
                const requiresImage = constraints.images?.min && constraints.images.min > 0;
                const allowsTextOnly = !requiresVideo && !requiresImage;
                
                if (allowsTextOnly) {
                    // Le réseau permet les posts texte seul (ex: Telegram, Facebook, LinkedIn)
                    posts.push({
                        text: content.text || '',
                        title: content.title || '',
                        images: [],
                        videos: [],
                        audios: [],
                        documents: [],
                        mediaIndices: {
                            images: [],
                            videos: [],
                            audios: [],
                            documents: []
                        }
                    });
                } else {
                    // Le réseau nécessite des médias spécifiques mais aucun n'a été fourni
                    const missingRequirements = [];
                    if (requiresVideo) missingRequirements.push('vidéo');
                    if (requiresImage) missingRequirements.push('image');
                    console.warn(`[PostPlanning] ${networkName}: Aucun post créé - ${missingRequirements.join(' et ')} requise(s) mais aucune fournie`);
                }
            }
            
            plan[networkName] = posts;
            console.log(`[PostPlanning] ${networkName}: ${posts.length} post(s) planifié(s)`);
            // Log détaillé pour diagnostic
            if (posts.length > 0) {
                const postsWithVideos = posts.filter(p => p.videos && p.videos.length > 0).length;
                const postsWithImagesOnly = posts.filter(p => p.images && p.images.length > 0 && (!p.videos || p.videos.length === 0)).length;
                console.log(`[PostPlanning] ${networkName}: ${postsWithVideos} post(s) avec vidéo(s), ${postsWithImagesOnly} post(s) images seules`);
            }
        }
        
        return plan;
    }
    
    /**
     * Génère un tableau d'indices [start, start+1, ..., end-1]
     * @param {number} start - Index de début (inclus)
     * @param {number} end - Index de fin (exclus)
     * @returns {Array<number>}
     */
    range(start, end) {
        const result = [];
        for (let i = start; i < end; i++) {
            result.push(i);
        }
        return result;
    }
    
    /**
     * Calcule le nombre total de posts qui seront créés
     * @param {Object} plan - Plan retourné par planPosts
     * @returns {number}
     */
    getTotalPostsCount(plan) {
        let total = 0;
        for (const networkName in plan) {
            total += plan[networkName].length;
        }
        return total;
    }
}

module.exports = new PostPlanningService();
