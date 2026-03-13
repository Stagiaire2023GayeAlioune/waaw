const { query } = require('../config/database');

/**
 * Service de validation des contraintes de publication par réseau social
 * Conforme au cahier des charges Section 6.2
 */
class ConstraintsService {
    constructor() {
        // Contraintes par réseau social (selon cahier des charges et documentation APIs)
        this.constraints = {
            facebook: {
                text: { max: 63206 },
                images: { min: 0, max: 10 },
                videos: { max: 1, maxSize: 4 * 1024 * 1024 * 1024 }, // 4 Go
                canDelete: true,
                canAnalytics: true
            },
            instagram: {
                text: { max: 2200 },
                images: { min: 0, max: 12 }, // Min 0 : vidéos seules autorisées ; max 3 images par post ; jusqu'à 12 images total (= 4 posts de 3)
                videos: { max: 10, maxSize: 100 * 1024 * 1024, maxDuration: 90 }, // 1 post par vidéo, max 10 vidéos
                canDelete: true,
                canAnalytics: false,
                deleteInfo: 'La suppression sur ce site retire uniquement l\'entrée de l\'historique ; le post reste visible sur Instagram. Pour le retirer du réseau, supprimez-le dans l\'application Instagram.'
            },
            tiktok: {
                text: { max: 2200 },
                images: { min: 0, max: 0 }, // Vidéo uniquement pour les posts
                videos: {
                    required: true,
                    max: 1,
                    maxSize: 4 * 1024 * 1024 * 1024, // 4 Go (doc Content Posting API)
                    minDuration: 3,
                    maxDuration: 600 // 10 min max via API
                },
                canDelete: true,
                canAnalytics: true
            },
            telegram: {
                text: { max: 4096 },
                images: { min: 0, max: 10 },
                videos: { max: 1, maxSize: 50 * 1024 * 1024 }, // 50 MB (Bot API)
                canDelete: true,
                canAnalytics: false
            },
            linkedin: {
                text: { max: 3000 },
                images: { min: 0, max: 9 },
                videos: { max: 1, maxSize: 5 * 1024 * 1024 * 1024 }, // 5 Go (Videos API native)
                documents: { max: 10, maxSize: 100 * 1024 * 1024 },  // 1 post par document (PDF, DOC, DOCX, PPT, PPTX — 100 Mo chacun)
                canDelete: true,
                canAnalytics: true
            },
            youtube: {
                text: { max: 5000 },
                title: { max: 100, required: true },
                images: { max: 1, maxSize: 2 * 1024 * 1024 }, // Thumbnail, 2 Mo
                videos: {
                    required: true,
                    max: 1,
                    maxSize: 256 * 1024 * 1024 * 1024 // 256 Go (doc YouTube API)
                },
                canDelete: true,
                canAnalytics: true
            },
            pinterest: {
                text: { max: 500 },
                images: { min: 0, max: 1 }, // 0 si pin vidéo (couverture auto), 1 image par pin image
                videos: { max: 1, maxSize: 2 * 1024 * 1024 * 1024 }, // 1 vidéo par pin (couverture fournie ou auto)
                canDelete: true,
                canAnalytics: true
            },
            snapchat: {
                text: { max: 250 },
                images: { max: 1 },
                videos: {
                    max: 1,
                    maxSize: 32 * 1024 * 1024,
                    minDuration: 5,
                    maxDuration: 300
                },
                canDelete: false,
                canAnalytics: true,
                deleteInfo: 'La suppression de Stories n\'est pas disponible via l\'API Snapchat. Les Stories expirent après 24 h.'
            },
            tumblr: {
                text: { max: 65536 },
                images: { min: 0, max: 1 },       // 1 image par post (plusieurs posts si plusieurs images)
                videos: { max: 1, maxSize: 100 * 1024 * 1024 },  // 1 vidéo par post
                audios: { max: 1, maxSize: 100 * 1024 * 1024 }, // 1 audio par post (external_url)
                canDelete: true,
                canAnalytics: true
            },
            whatsapp: {
                text: { max: 4096 },
                images: { max: 1, maxSize: 5 * 1024 * 1024 },
                videos: { max: 1, maxSize: 16 * 1024 * 1024 },
                audios: { max: 1, maxSize: 16 * 1024 * 1024 },
                documents: { max: 10, maxSize: 100 * 1024 * 1024 },  // 1 message par document (Web ou Facebook)
                canDelete: false,
                canAnalytics: true
            },
            slack: {
                text: { max: 40000 }, // Slack messages
                images: { max: 1, maxSize: 32 * 1024 * 1024 }, // 32 MB max par fichier
                videos: { max: 1, maxSize: 1 * 1024 * 1024 * 1024 }, // 1 Go (Slack limite)
                audios: { max: 1, maxSize: 32 * 1024 * 1024 },
                documents: { max: 1, maxSize: 1 * 1024 * 1024 * 1024 },
                canDelete: true,
                canAnalytics: false
            },
            google: {
                text: { max: 5000 },
                images: { max: 10 },
                videos: { max: 0 }, // Google Business Profile ne supporte pas les vidéos dans les posts
                canDelete: true,
                canAnalytics: true
            },
            bluesky: {
                text: { max: 300 },
                images: { max: 4 },
                videos: { max: 1 }, // 1 vidéo par post, max ~50 Mo / 3 min
                canDelete: true,
                canAnalytics: false
            }
        };
    }
    
    /**
     * Récupère les contraintes pour un ou plusieurs réseaux
     * @param {Array<string>} networkNames - Liste des noms de réseaux
     * @returns {Object} - Contraintes consolidées (intersection des contraintes)
     */
    getConstraintsForNetworks(networkNames) {
        if (!networkNames || networkNames.length === 0) {
            return {
                text: { max: null },
                images: { min: 0, max: null },
                videos: { max: null },
                canDelete: false,
                canAnalytics: false,
                warnings: []
            };
        }
        
        // Récupérer les contraintes de chaque réseau
        const networkConstraints = networkNames
            .map(name => this.constraints[name.toLowerCase()])
            .filter(c => c !== undefined);
        
        if (networkConstraints.length === 0) {
            return {
                text: { max: null },
                images: { min: 0, max: null },
                videos: { max: null },
                canDelete: false,
                canAnalytics: false,
                warnings: ['Aucun réseau valide sélectionné']
            };
        }
        
        // Calculer les contraintes consolidées (intersection = la plus restrictive)
        const consolidated = {
            text: { max: null },
            images: { min: 0, max: null },
            videos: { max: null, required: false },
            canDelete: true,
            canAnalytics: true,
            warnings: [],
            specificConstraints: {}
        };
        
        // Texte : prendre le minimum (le plus restrictif)
        const textMaxes = networkConstraints
            .map(c => c.text?.max)
            .filter(m => m !== undefined);
        if (textMaxes.length > 0) {
            consolidated.text.max = Math.min(...textMaxes);
        }
        
        // Images : prendre le minimum pour max, le maximum pour min
        const imageMaxes = networkConstraints
            .map(c => c.images?.max)
            .filter(m => m !== undefined);
        if (imageMaxes.length > 0) {
            consolidated.images.max = Math.min(...imageMaxes);
        }
        
        const imageMins = networkConstraints
            .map(c => c.images?.min)
            .filter(m => m !== undefined);
        if (imageMins.length > 0) {
            consolidated.images.min = Math.max(...imageMins);
        }
        
        // Vidéos : prendre le minimum pour max
        const videoMaxes = networkConstraints
            .map(c => c.videos?.max)
            .filter(m => m !== undefined);
        if (videoMaxes.length > 0) {
            consolidated.videos.max = Math.min(...videoMaxes);
        }
        
        // Vérifier si vidéo est requise (TikTok, YouTube)
        const videoRequired = networkConstraints.some(c => c.videos?.required === true);
        if (videoRequired) {
            consolidated.videos.required = true;
            const networksRequiringVideo = networkNames.filter(n => {
                const c = this.getNetworkConstraints(n);
                return c?.videos?.required === true;
            });
            consolidated.warnings.push(`Une vidéo est obligatoire pour : ${networksRequiringVideo.join(', ')}`);
        }
        
        // Vérifier si images sont interdites (TikTok)
        const imagesForbidden = networkConstraints.some(c => c.images?.max === 0);
        if (imagesForbidden) {
            consolidated.images.max = 0;
            const networksForbiddingImages = networkNames.filter(n => {
                const c = this.getNetworkConstraints(n);
                return c?.images?.max === 0;
            }).filter(n => n.toLowerCase() !== 'tiktok'); // Ne pas afficher l'avertissement pour TikTok
            if (networksForbiddingImages.length > 0) {
                consolidated.warnings.push(`Les images ne sont pas autorisées pour : ${networksForbiddingImages.join(', ')}`);
            }
        }
        
        // Suppression : tous les réseaux doivent supporter la suppression
        // NOTE: Ces warnings seront ajoutés dans validatePublicationPack pour éviter les doublons
        consolidated.canDelete = networkConstraints.every(c => c.canDelete === true);
        
        // Analytics : tous les réseaux doivent supporter les analytics
        // NOTE: Ces warnings seront ajoutés dans validatePublicationPack pour éviter les doublons
        consolidated.canAnalytics = networkConstraints.every(c => c.canAnalytics === true);
        
        // Stocker les contraintes spécifiques par réseau
        networkNames.forEach(name => {
            const constraint = this.constraints[name.toLowerCase()];
            if (constraint) {
                consolidated.specificConstraints[name] = constraint;
            }
        });
        
        return consolidated;
    }
    
    /**
     * Valide un pack de publication contre les contraintes des réseaux sélectionnés
     * @param {Object} pack - Pack de publication (text, images, videos)
     * @param {Array<string>} networkNames - Réseaux sélectionnés
     * @returns {Object} - Résultat de validation { valid: boolean, errors: [], warnings: [], byNetwork: {} }
     */
    validatePublicationPack(pack, networkNames) {
        const constraints = this.getConstraintsForNetworks(networkNames);
        const errors = [];
        const warnings = [...(constraints.warnings || [])];
        const byNetwork = {}; // Validation par réseau
        
        // Valider chaque réseau individuellement
        networkNames.forEach(networkName => {
            const networkConstraint = this.getNetworkConstraints(networkName);
            if (!networkConstraint) {
                byNetwork[networkName] = {
                    valid: false,
                    errors: [`Contraintes non trouvées pour ${networkName}`],
                    warnings: []
                };
                return;
            }
            
            const networkErrors = [];
            const networkWarnings = [];
            
            // Validation du texte pour ce réseau
            if (pack.text) {
                const textLength = pack.text.length;
                if (networkConstraint.text?.max && textLength > networkConstraint.text.max) {
                    networkErrors.push(`Texte trop long (${textLength} caractères). Maximum pour ${networkName}: ${networkConstraint.text.max.toLocaleString()} caractères`);
                }
            }
            
            // Validation des images pour ce réseau
            const imageCount = pack.images ? pack.images.length : 0;
            // NOTE: Dans la nouvelle architecture, on ne bloque plus sur le nombre d'images/vidéos
            // Le système créera automatiquement plusieurs posts si nécessaire
            // On convertit en warning au lieu d'erreur
            if (networkConstraint.images?.max !== null && networkConstraint.images?.max !== undefined && imageCount > networkConstraint.images.max) {
                networkWarnings.push(`Pour ${networkName}, ${imageCount} image(s) seront réparties en plusieurs posts (max ${networkConstraint.images.max} par post).`);
            }
            
            // Validation des vidéos pour ce réseau
            const videoCount = pack.videos ? pack.videos.length : 0;
            // NOTE: Même logique - warning au lieu d'erreur
            if (networkConstraint.videos?.max !== null && networkConstraint.videos?.max !== undefined && networkConstraint.videos.max > 0 && videoCount > networkConstraint.videos.max) {
                networkWarnings.push(`Pour ${networkName}, ${videoCount} vidéo(s) seront réparties en plusieurs posts (max ${networkConstraint.videos.max} par post).`);
            }
            
            // Telegram : vidéo + images publiés en messages séparés (adapter gère)
            if (networkName === 'telegram' && imageCount > 0 && videoCount > 0) {
                networkWarnings.push(`Pour Telegram, la vidéo et les images seront publiés en messages séparés.`);
            }

            // Titre obligatoire (ex. YouTube)
            const hasTitle = pack.title != null && String(pack.title).trim() !== '';
            if (networkConstraint.title?.required && !hasTitle) {
                networkErrors.push(`Un titre est OBLIGATOIRE pour ${networkName}. Saisissez un titre.`);
            }
            if (hasTitle && networkConstraint.title?.max && String(pack.title).length > networkConstraint.title.max) {
                networkErrors.push(`Titre trop long (${String(pack.title).length} caractères). Maximum pour ${networkName}: ${networkConstraint.title.max} caractères.`);
            }
            
            // Validation de la taille des fichiers pour ce réseau
            if (pack.images) {
                pack.images.forEach((image, index) => {
                    if (image.size && networkConstraint.images?.maxSize) {
                        if (image.size > networkConstraint.images.maxSize) {
                            networkErrors.push(`Image ${index + 1} trop volumineuse (${(image.size / 1024 / 1024).toFixed(2)} Mo). Maximum pour ${networkName}: ${(networkConstraint.images.maxSize / 1024 / 1024).toFixed(2)} Mo`);
                        }
                    }
                });
            }
            
            if (pack.videos) {
                pack.videos.forEach((video, index) => {
                    if (video.size && networkConstraint.videos?.maxSize) {
                        if (video.size > networkConstraint.videos.maxSize) {
                            networkErrors.push(`Vidéo ${index + 1} trop volumineuse (${(video.size / 1024 / 1024).toFixed(2)} Mo). Maximum pour ${networkName}: ${(networkConstraint.videos.maxSize / 1024 / 1024).toFixed(2)} Mo`);
                        }
                    }
                });
            }
            // Validation audios et documents pour ce réseau (WhatsApp, Telegram, etc.)
            if (pack.audios) {
                pack.audios.forEach((audio, index) => {
                    if (audio.size && networkConstraint.audios?.maxSize && audio.size > networkConstraint.audios.maxSize) {
                        networkErrors.push(`Audio ${index + 1} trop volumineux (${(audio.size / 1024 / 1024).toFixed(2)} Mo). Maximum pour ${networkName}: ${(networkConstraint.audios.maxSize / 1024 / 1024).toFixed(2)} Mo`);
                    }
                });
            }
            if (pack.documents) {
                pack.documents.forEach((doc, index) => {
                    if (doc.size && networkConstraint.documents?.maxSize && doc.size > networkConstraint.documents.maxSize) {
                        networkErrors.push(`Document ${index + 1} trop volumineux (${(doc.size / 1024 / 1024).toFixed(2)} Mo). Maximum pour ${networkName}: ${(networkConstraint.documents.maxSize / 1024 / 1024).toFixed(2)} Mo`);
                    }
                });
            }
            
            // Calculer si le réseau est valide
            
            // Vérifier les erreurs critiques pour ce réseau
            const titleTooLong = hasTitle && networkConstraint.title?.max && String(pack.title).length > networkConstraint.title.max;
            const hasCriticalErrors = 
                (networkConstraint.images?.min && imageCount < networkConstraint.images.min) ||
                (networkConstraint.videos?.required && videoCount === 0) ||
                (networkConstraint.title?.required && !hasTitle) ||
                titleTooLong ||
                networkErrors.length > 0;

            // Pour byNetwork, on garde les erreurs "requis" pour l'affichage détaillé
            const byNetworkErrors = [];
            if (networkConstraint.images?.min && imageCount < networkConstraint.images.min) {
                byNetworkErrors.push(`Minimum ${networkConstraint.images.min} image(s) requis pour ${networkName}. Vous avez ${imageCount} image(s)`);
            }
            if (networkConstraint.videos?.required && videoCount === 0) {
                byNetworkErrors.push(`Une vidéo est OBLIGATOIRE pour ${networkName}`);
            }
            if (networkConstraint.title?.required && !hasTitle) {
                byNetworkErrors.push(`Un titre est OBLIGATOIRE pour ${networkName}. Saisissez un titre.`);
            }
            // Ajouter les autres erreurs (taille fichier, etc.)
            byNetworkErrors.push(...networkErrors);
            
            // NOTE: Les warnings pour suppression/analytics seront ajoutés dans la section consolidée
            // On ne les ajoute pas ici pour éviter les doublons
            
            byNetwork[networkName] = {
                valid: !hasCriticalErrors,
                errors: byNetworkErrors,
                warnings: networkWarnings
            };
        });
        
        // Consolider les erreurs par réseau dans le tableau global pour bloquer la publication si un réseau est invalide
        Object.keys(byNetwork).forEach(networkName => {
            const net = byNetwork[networkName];
            if (net && net.valid === false && Array.isArray(net.errors) && net.errors.length > 0) {
                errors.push(...net.errors);
            }
        });
        
        // NOTE: Les erreurs/warnings par réseau sont conservées dans byNetwork pour l'affichage détaillé
        
        // Validation consolidée avec détails par réseau
        const imageCount = pack.images ? pack.images.length : 0;
        const videoCount = pack.videos ? pack.videos.length : 0;
        
        // Validation du texte avec détails par réseau
        if (pack.text) {
            const textLength = pack.text.length;
            const networksWithTextLimit = networkNames.filter(n => {
                const c = this.getNetworkConstraints(n);
                return c?.text?.max && textLength > c.text.max;
            });
            
            if (networksWithTextLimit.length > 0) {
                const details = networksWithTextLimit.map(n => {
                    const c = this.getNetworkConstraints(n);
                    return `${n} (max: ${c.text.max.toLocaleString()} caractères)`;
                }).join(', ');
                errors.push(`Le texte est trop long (${textLength} caractères) pour : ${details}`);
            }
        }
        
        // Validation des images avec détails par réseau
        // NOTE: On génère une erreur consolidée pour éviter les doublons avec les erreurs par réseau
        const networksRequiringImages = networkNames.filter(n => {
            const c = this.getNetworkConstraints(n);
            return c?.images?.min && imageCount < c.images.min;
        });
        
        if (networksRequiringImages.length > 0) {
            const details = networksRequiringImages.map(n => {
                const c = this.getNetworkConstraints(n);
                return `${n} (minimum: ${c.images.min} image(s))`;
            }).join(', ');
            // Ajouter l'erreur consolidée (elle remplace les erreurs individuelles par réseau)
            errors.push(`Images requises pour : ${details}. Vous avez ${imageCount} image(s)`);
        }
        
        // NOTE: Dans la nouvelle architecture, on ne bloque plus sur le nombre d'images/vidéos
        // Le système créera automatiquement plusieurs posts si nécessaire
        // On convertit en warnings au lieu d'errors
        const networksWithImageLimit = networkNames.filter(n => {
            const c = this.getNetworkConstraints(n);
            return c?.images?.max !== null && c?.images?.max !== undefined && imageCount > c.images.max;
        });
        
        if (networksWithImageLimit.length > 0) {
            const details = networksWithImageLimit.map(n => {
                const c = this.getNetworkConstraints(n);
                return `${n} (max: ${c.images.max} par post)`;
            }).join(', ');
            warnings.push(`Pour ${details}, ${imageCount} image(s) seront réparties automatiquement en plusieurs posts.`);
        }
        
        // Validation des vidéos avec détails par réseau
        const networksRequiringVideo = networkNames.filter(n => {
            const c = this.getNetworkConstraints(n);
            return c?.videos?.required && videoCount === 0;
        });
        
        if (networksRequiringVideo.length > 0) {
            const details = networksRequiringVideo.map(n => {
                const c = this.getNetworkConstraints(n);
                let detail = n;
                if (c.videos.maxSize) {
                    detail += ` (max: ${(c.videos.maxSize / 1024 / 1024).toFixed(0)} Mo)`;
                }
                return detail;
            }).join(', ');
            errors.push(`Une vidéo est OBLIGATOIRE pour : ${details}`);
        }
        
        // NOTE: Même logique pour les vidéos - warning au lieu d'error
        const networksWithVideoLimit = networkNames.filter(n => {
            const c = this.getNetworkConstraints(n);
            return c?.videos?.max !== null && c?.videos?.max !== undefined && c.videos.max > 0 && videoCount > c.videos.max;
        });
        
        if (networksWithVideoLimit.length > 0) {
            const details = networksWithVideoLimit.map(n => {
                const c = this.getNetworkConstraints(n);
                return `${n} (max: ${c.videos.max} par post)`;
            }).join(', ');
            warnings.push(`Pour ${details}, ${videoCount} vidéo(s) seront réparties automatiquement en plusieurs posts.`);
        }
        
        // Titre obligatoire (ex. YouTube)
        const hasTitle = pack.title != null && String(pack.title).trim() !== '';
        const networksRequiringTitle = networkNames.filter(n => {
            const c = this.getNetworkConstraints(n);
            return c?.title?.required && !hasTitle;
        });
        if (networksRequiringTitle.length > 0) {
            const details = networksRequiringTitle.join(', ');
            errors.push(`Un titre est OBLIGATOIRE pour : ${details}. Saisissez un titre.`);
        }

        // Titre trop long (ex. YouTube max 100)
        if (hasTitle) {
            const titleLength = String(pack.title).length;
            const networksWithTitleLimit = networkNames.filter(n => {
                const c = this.getNetworkConstraints(n);
                return c?.title?.max && titleLength > c.title.max;
            });
            if (networksWithTitleLimit.length > 0) {
                const details = networksWithTitleLimit.map(n => {
                    const c = this.getNetworkConstraints(n);
                    return `${n} (max: ${c.title.max} caractères)`;
                }).join(', ');
                errors.push(`Le titre est trop long (${titleLength} caractères) pour : ${details}`);
            }
        }

        // Validation de la taille des fichiers avec détails par réseau
        if (pack.images) {
            pack.images.forEach((image, index) => {
                if (image.size) {
                    const networksWithSizeLimit = networkNames.filter(n => {
                        const c = this.getNetworkConstraints(n);
                        return c?.images?.maxSize && image.size > c.images.maxSize;
                    });
                    
                    if (networksWithSizeLimit.length > 0) {
                        const details = networksWithSizeLimit.map(n => {
                            const c = this.getNetworkConstraints(n);
                            return `${n} (max: ${(c.images.maxSize / 1024 / 1024).toFixed(2)} Mo)`;
                        }).join(', ');
                        errors.push(`L'image ${index + 1} est trop volumineuse (${(image.size / 1024 / 1024).toFixed(2)} Mo) pour : ${details}`);
                    }
                }
            });
        }
        
        if (pack.videos) {
            pack.videos.forEach((video, index) => {
                if (video.size) {
                    const networksWithSizeLimit = networkNames.filter(n => {
                        const c = this.getNetworkConstraints(n);
                        return c?.videos?.maxSize && video.size > c.videos.maxSize;
                    });
                    
                    if (networksWithSizeLimit.length > 0) {
                        const details = networksWithSizeLimit.map(n => {
                            const c = this.getNetworkConstraints(n);
                            return `${n} (max: ${(c.videos.maxSize / 1024 / 1024).toFixed(2)} Mo)`;
                        }).join(', ');
                        errors.push(`La vidéo ${index + 1} est trop volumineuse (${(video.size / 1024 / 1024).toFixed(2)} Mo) pour : ${details}`);
                    }
                }
            });
        }
        // Validation taille audios et documents avec détails par réseau
        if (pack.audios) {
            pack.audios.forEach((audio, index) => {
                if (audio.size) {
                    const networksWithSizeLimit = networkNames.filter(n => {
                        const c = this.getNetworkConstraints(n);
                        return c?.audios?.maxSize && audio.size > c.audios.maxSize;
                    });
                    if (networksWithSizeLimit.length > 0) {
                        const details = networksWithSizeLimit.map(n => {
                            const c = this.getNetworkConstraints(n);
                            return `${n} (max: ${(c.audios.maxSize / 1024 / 1024).toFixed(2)} Mo)`;
                        }).join(', ');
                        errors.push(`L'audio ${index + 1} est trop volumineux (${(audio.size / 1024 / 1024).toFixed(2)} Mo) pour : ${details}`);
                    }
                }
            });
        }
        if (pack.documents) {
            pack.documents.forEach((doc, index) => {
                if (doc.size) {
                    const networksWithSizeLimit = networkNames.filter(n => {
                        const c = this.getNetworkConstraints(n);
                        return c?.documents?.maxSize && doc.size > c.documents.maxSize;
                    });
                    if (networksWithSizeLimit.length > 0) {
                        const details = networksWithSizeLimit.map(n => {
                            const c = this.getNetworkConstraints(n);
                            return `${n} (max: ${(c.documents.maxSize / 1024 / 1024).toFixed(2)} Mo)`;
                        }).join(', ');
                        errors.push(`Le document ${index + 1} est trop volumineux (${(doc.size / 1024 / 1024).toFixed(2)} Mo) pour : ${details}`);
                    }
                }
            });
        }
        
        // Ajouter les warnings consolidés pour suppression et analytics (une seule fois, à la fin)
        const networksWithoutDelete = networkNames.filter(n => {
            const c = this.getNetworkConstraints(n);
            return !c?.canDelete;
        });
        if (networksWithoutDelete.length > 0) {
            warnings.push(`La suppression ne sera pas possible pour : ${networksWithoutDelete.join(', ')}`);
        }
        
        const networksWithoutAnalytics = networkNames.filter(n => {
            const c = this.getNetworkConstraints(n);
            return !c?.canAnalytics;
        });
        if (networksWithoutAnalytics.length > 0) {
            warnings.push(`Les statistiques seront limitées pour : ${networksWithoutAnalytics.join(', ')}`);
        }

        // Info suppression : pour les réseaux avec deleteInfo (ex. Instagram), expliquer que la suppression sur le site ne retire pas le post du réseau
        networkNames.forEach(networkName => {
            const c = this.getNetworkConstraints(networkName);
            if (c?.deleteInfo && networkName.toLowerCase() !== 'tiktok') {
                const label = networkName.charAt(0).toUpperCase() + networkName.slice(1);
                warnings.push(`${label} – suppression : ${c.deleteInfo}`);
            }
        });
        
        // Si des erreurs sont détectées, la publication doit être BLOQUÉE
        // NOTE: Seules les erreurs critiques bloquent (taille fichier, texte trop long, vidéo requise absente)
        // Les warnings (nombre de fichiers) n'empêchent pas la publication
        const isValid = errors.length === 0;
        const errorCount = errors.length;
        const warningCount = warnings.length;
        
        // Ajouter un message de résumé si des erreurs sont présentes
        if (!isValid && errorCount > 0) {
            // Ajouter un message d'en-tête explicite au début de la liste
            errors.unshift(`⚠️ PUBLICATION BLOQUÉE : ${errorCount} erreur(s) critique(s) détectée(s).`);
        }
        
        // Ajouter un message informatif si des warnings sont présents (mais pas d'erreurs)
        if (isValid && warningCount > 0) {
            // Les warnings sont informatifs, la publication peut continuer
            console.log(`[validatePublicationPack] ${warningCount} avertissement(s) détecté(s) mais publication autorisée`);
        }
        
        return {
            valid: isValid,
            errors: errors,
            warnings: warnings,
            constraints: constraints,
            byNetwork: byNetwork, // Validation détaillée par réseau
            // Ajouter un message de résumé pour faciliter l'affichage
            summary: !isValid ? {
                blocked: true,
                errorCount: errorCount,
                warningCount: warnings.length,
                message: `La publication ne peut pas être effectuée car ${errorCount} erreur(s) de validation ont été détectée(s).`
            } : null
        };
    }
    
    /**
     * Récupère la taille maximale d'image pour les réseaux sélectionnés
     */
    getMaxImageSize(networkNames) {
        const sizes = networkNames
            .map(name => {
                const constraint = this.constraints[name.toLowerCase()];
                return constraint?.images?.maxSize;
            })
            .filter(s => s !== undefined);
        
        return sizes.length > 0 ? Math.min(...sizes) : null;
    }
    
    /**
     * Récupère la taille maximale de vidéo pour les réseaux sélectionnés
     */
    getMaxVideoSize(networkNames) {
        const sizes = networkNames
            .map(name => {
                const constraint = this.constraints[name.toLowerCase()];
                return constraint?.videos?.maxSize;
            })
            .filter(s => s !== undefined);
        
        return sizes.length > 0 ? Math.min(...sizes) : null;
    }
    
    /**
     * Récupère les contraintes d'un réseau spécifique
     */
    getNetworkConstraints(networkName) {
        const key = networkName.toLowerCase();
        // whatsapp_web utilise les mêmes contraintes que whatsapp (même réseau, méthode Web)
        if (key === 'whatsapp_web') return this.constraints.whatsapp || null;
        return this.constraints[key] || null;
    }
    
    /**
     * Récupère tous les réseaux avec leurs contraintes
     */
    getAllConstraints() {
        return this.constraints;
    }
    
    /**
     * Filtre le contenu selon les contraintes d'un réseau spécifique
     * Ignore les médias non supportés au lieu de bloquer
     * @param {Object} content - { text, title, images: [], videos: [] }
     * @param {string} networkName - Nom du réseau
     * @param {Object} options - { skipOversizedMediaFilter: boolean } Si true, ne pas filtrer les médias trop volumineux (adaptation ultérieure)
     * @returns {Object} - { filteredContent, warnings: [] }
     */
    filterContentForNetwork(content, networkName, options = {}) {
        const skipOversized = options.skipOversizedMediaFilter === true;
        const constraints = this.getNetworkConstraints(networkName);
        if (!constraints) {
            return {
                filteredContent: content,
                warnings: [`Contraintes non trouvées pour ${networkName}`]
            };
        }
        
        const warnings = [];
        const filteredContent = {
            text: content.text || '',
            title: content.title || '',
            images: [],
            videos: [],
            audios: [],
            documents: [],
            accessToken: content.accessToken,
            whatsappTemplate: content.whatsappTemplate,
            whatsappInteractive: content.whatsappInteractive,
            whatsappReaction: content.whatsappReaction,
            whatsappLocation: content.whatsappLocation
        };
        
        // Filtrer les vidéos d'abord (pour vérifier si elles peuvent remplacer les images requises)
        let hasValidVideo = false;
        if (content.videos && content.videos.length > 0) {
            if (constraints.videos?.max === 0 || constraints.videos?.max === null) {
                // Vidéos interdites pour ce réseau
                warnings.push(`${networkName}: Les vidéos ne sont pas supportées et seront ignorées`);
            } else {
                const maxVideos = constraints.videos?.max ?? Infinity;
                filteredContent.videos = content.videos.slice(0, maxVideos);
                hasValidVideo = filteredContent.videos.length > 0;
                if (content.videos.length > maxVideos) {
                    warnings.push(`${networkName}: ${content.videos.length - maxVideos} vidéo(s) ignorée(s) (maximum: ${maxVideos} par publication)`);
                }
            }
        } else if (constraints.videos?.required) {
            // Vidéo requise mais absente
            warnings.push(`${networkName}: Une vidéo est requise mais aucune fournie`);
        }
        
        // Filtrer les images
        if (content.images && content.images.length > 0) {
            if (constraints.images?.max === 0) {
                // Images interdites pour ce réseau
                warnings.push(`${networkName}: Les images ne sont pas supportées et seront ignorées`);
            } else {
                const maxImages = constraints.images?.max || Infinity;
                filteredContent.images = content.images.slice(0, maxImages);
                if (content.images.length > maxImages) {
                    warnings.push(`${networkName}: ${content.images.length - maxImages} image(s) ignorée(s) (maximum: ${maxImages})`);
                }
            }
        } else if (constraints.images?.min && constraints.images.min > 0 && !hasValidVideo) {
            // Images requises mais absentes - seulement si pas de vidéo valide
            // (car certains réseaux comme Instagram acceptent soit images soit vidéos)
            warnings.push(`${networkName}: ${constraints.images.min} image(s) requise(s) mais aucune fournie`);
        }
        
        // Filtrer par taille de fichiers (sauf si skipOversizedMediaFilter: adaptation tentera compression)
        if (filteredContent.images.length > 0 && constraints.images?.maxSize && !skipOversized) {
            const validImages = [];
            filteredContent.images.forEach((image, index) => {
                if (image.size && image.size > constraints.images.maxSize) {
                    warnings.push(`${networkName}: Image ${index + 1} ignorée (trop volumineuse: ${(image.size / 1024 / 1024).toFixed(2)} Mo, max: ${(constraints.images.maxSize / 1024 / 1024).toFixed(2)} Mo)`);
                } else {
                    validImages.push(image);
                }
            });
            filteredContent.images = validImages;
        } else if (filteredContent.images.length > 0 && constraints.images?.maxSize && skipOversized) {
            filteredContent.images.forEach((image, index) => {
                if (image.size && image.size > constraints.images.maxSize) {
                    warnings.push(`${networkName}: Image ${index + 1} à compresser (${(image.size / 1024 / 1024).toFixed(2)} Mo > ${(constraints.images.maxSize / 1024 / 1024).toFixed(2)} Mo)`);
                }
            });
        }
        
        if (filteredContent.videos.length > 0 && constraints.videos?.maxSize && !skipOversized) {
            const validVideos = [];
            filteredContent.videos.forEach((video, index) => {
                if (video.size && video.size > constraints.videos.maxSize) {
                    warnings.push(`${networkName}: Vidéo ${index + 1} ignorée (trop volumineuse: ${(video.size / 1024 / 1024).toFixed(2)} Mo, max: ${(constraints.videos.maxSize / 1024 / 1024).toFixed(2)} Mo)`);
                } else {
                    validVideos.push(video);
                }
            });
            filteredContent.videos = validVideos;
        } else if (filteredContent.videos.length > 0 && constraints.videos?.maxSize && skipOversized) {
            filteredContent.videos.forEach((video, index) => {
                if (video.size && video.size > constraints.videos.maxSize) {
                    warnings.push(`${networkName}: Vidéo ${index + 1} à compresser (${(video.size / 1024 / 1024).toFixed(2)} Mo > ${(constraints.videos.maxSize / 1024 / 1024).toFixed(2)} Mo)`);
                }
            });
        }
        
        // Audios (WhatsApp)
        if (content.audios && content.audios.length > 0 && constraints.audios) {
            const maxAudios = constraints.audios.max ?? 1;
            filteredContent.audios = content.audios.slice(0, maxAudios);
            if (constraints.audios.maxSize && !skipOversized) {
                filteredContent.audios = filteredContent.audios.filter((a, i) => {
                    if (a.size && a.size > constraints.audios.maxSize) {
                        warnings.push(`${networkName}: Audio ${i + 1} ignoré (trop volumineux)`);
                        return false;
                    }
                    return true;
                });
            } else if (constraints.audios.maxSize && skipOversized) {
                filteredContent.audios.forEach((a, i) => {
                    if (a.size && a.size > constraints.audios.maxSize) {
                        warnings.push(`${networkName}: Audio ${i + 1} à compresser (trop volumineux)`);
                    }
                });
            }
        }
        
        // Documents (WhatsApp)
        if (content.documents && content.documents.length > 0 && constraints.documents) {
            const maxDocs = constraints.documents.max ?? 1;
            filteredContent.documents = content.documents.slice(0, maxDocs);
            if (constraints.documents.maxSize && !skipOversized) {
                filteredContent.documents = filteredContent.documents.filter((d, i) => {
                    if (d.size && d.size > constraints.documents.maxSize) {
                        warnings.push(`${networkName}: Document ${i + 1} ignoré (trop volumineux)`);
                        return false;
                    }
                    return true;
                });
            } else if (constraints.documents.maxSize && skipOversized) {
                filteredContent.documents.forEach((d, i) => {
                    if (d.size && d.size > constraints.documents.maxSize) {
                        warnings.push(`${networkName}: Document ${i + 1} à compresser (trop volumineux)`);
                    }
                });
            }
        }
        
        return {
            filteredContent,
            warnings
        };
    }
}

module.exports = new ConstraintsService();

