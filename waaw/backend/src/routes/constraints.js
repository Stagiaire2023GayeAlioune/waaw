const express = require('express');
const router = express.Router();
const constraintsService = require('../services/constraintsService');

/**
 * GET /api/constraints/networks
 * Récupère les contraintes pour une liste de réseaux
 * Query params: networks (comma-separated list)
 */
router.get('/networks', (req, res) => {
    try {
        const networksParam = req.query.networks;
        
        if (!networksParam) {
            return res.json({
                success: true,
                constraints: constraintsService.getAllConstraints()
            });
        }
        
        const networkNames = networksParam.split(',').map(n => n.trim());
        
        // Retourner les contraintes par réseau (pas consolidées)
        const constraintsByNetwork = {};
        networkNames.forEach(networkName => {
            const constraint = constraintsService.getNetworkConstraints(networkName);
            if (constraint) {
                constraintsByNetwork[networkName] = constraint;
            }
        });
        
        res.json({
            success: true,
            networks: networkNames,
            constraints: constraintsByNetwork
        });
    } catch (error) {
        console.error('Error getting constraints:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * POST /api/constraints/validate
 * Valide un pack de publication contre les contraintes des réseaux sélectionnés
 * Body: { networks: [], text, title, images: [], videos: [], audios: [], documents: [] }
 */
router.post('/validate', (req, res) => {
    try {
        const { networks, text, title, images = [], videos = [], audios = [], documents = [] } = req.body;
        
        if (!networks || !Array.isArray(networks) || networks.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'Au moins un réseau doit être sélectionné'
            });
        }
        
        // Log pour debug
        console.log('[VALIDATION] Données reçues:', {
            networks,
            textLength: text?.length || 0,
            imageCount: images?.length || 0,
            videoCount: videos?.length || 0,
            audioCount: audios?.length || 0,
            documentCount: documents?.length || 0
        });
        
        const pack = {
            text: text || '',
            title: title || '',
            images: images,
            videos: videos,
            audios: audios,
            documents: documents
        };
        
        let validation = constraintsService.validatePublicationPack(pack, networks);
        
        const isSizeOrDurationError = (e) => typeof e === 'string' && (
            e.includes('trop volumineuse') || e.includes('trop volumineux') ||
            (e.toLowerCase().includes('vidéo') && (e.includes('durée') || e.includes('Durée')))
        );
        const onlySizeOrDuration = validation.errors && validation.errors.length > 0 &&
            validation.errors.every(e => isSizeOrDurationError(e) || e.includes('PUBLICATION BLOQUÉE'));
        if (onlySizeOrDuration) {
            validation = {
                ...validation,
                valid: true,
                errors: [],
                warnings: [...(validation.warnings || []), ...(validation.errors || []).filter(e => !e.includes('PUBLICATION BLOQUÉE'))]
            };
        }
        
        console.log('[VALIDATION] Résultat:', {
            valid: validation.valid,
            errorCount: validation.errors?.length || 0,
            errors: validation.errors,
            byNetwork: Object.keys(validation.byNetwork || {}).map(n => ({
                network: n,
                valid: validation.byNetwork[n].valid,
                errors: validation.byNetwork[n].errors
            }))
        });
        
        res.json({
            success: true,
            validation: {
                valid: validation.valid,
                errors: validation.errors,
                warnings: validation.warnings,
                byNetwork: validation.byNetwork,
                constraints: validation.constraints
            }
        });
    } catch (error) {
        console.error('Error validating publication pack:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/constraints/:networkName
 * Récupère les contraintes d'un réseau spécifique
 */
router.get('/:networkName', (req, res) => {
    try {
        const { networkName } = req.params;
        const constraints = constraintsService.getNetworkConstraints(networkName);
        
        if (!constraints) {
            return res.status(404).json({
                success: false,
                error: `Contraintes non trouvées pour ${networkName}`
            });
        }
        
        res.json({
            success: true,
            network: networkName,
            constraints: constraints
        });
    } catch (error) {
        console.error('Error getting network constraints:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

module.exports = router;

