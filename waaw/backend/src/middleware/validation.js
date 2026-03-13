const Joi = require('joi');

/**
 * Middleware de validation avec Joi
 * Conforme au cahier des charges Section 8.1
 */

/**
 * Valide les données de publication
 */
const validatePublication = (req, res, next) => {
    const schema = Joi.object({
        text: Joi.string().max(63206).allow(null, ''),
        title: Joi.string().max(5000).allow(null, ''),
        images: Joi.array().items(
            Joi.object({
                url: Joi.string().uri().optional(),
                path: Joi.string().optional(),
                id: Joi.number().optional()
            })
        ).optional(),
        videos: Joi.array().items(
            Joi.object({
                url: Joi.string().uri().optional(),
                path: Joi.string().optional(),
                id: Joi.number().optional()
            })
        ).optional(),
        networks: Joi.array().items(Joi.string().required()).min(1).required(),
        options: Joi.object().optional()
    });
    
    const { error, value } = schema.validate(req.body);
    
    if (error) {
        return res.status(400).json({
            success: false,
            error: 'Validation échouée',
            details: error.details.map(d => d.message)
        });
    }
    
    req.validatedData = value;
    next();
};

/**
 * Valide les données de modification
 */
const validateModification = (req, res, next) => {
    const schema = Joi.object({
        text: Joi.string().max(63206).allow(null, ''),
        title: Joi.string().max(5000).allow(null, ''),
        images: Joi.array().items(
            Joi.object({
                url: Joi.string().uri().optional(),
                path: Joi.string().optional(),
                id: Joi.number().optional()
            })
        ).optional(),
        videos: Joi.array().items(
            Joi.object({
                url: Joi.string().uri().optional(),
                path: Joi.string().optional(),
                id: Joi.number().optional()
            })
        ).optional(),
        networks: Joi.array().items(Joi.string().required()).min(1).required()
    });
    
    const { error, value } = schema.validate(req.body);
    
    if (error) {
        return res.status(400).json({
            success: false,
            error: 'Validation échouée',
            details: error.details.map(d => d.message)
        });
    }
    
    req.validatedData = value;
    next();
};

/**
 * Valide les paramètres de pagination
 */
const validatePagination = (req, res, next) => {
    const schema = Joi.object({
        limit: Joi.number().integer().min(1).max(100).default(50),
        offset: Joi.number().integer().min(0).default(0)
    });
    
    const { error, value } = schema.validate({
        limit: req.query.limit,
        offset: req.query.offset
    });
    
    if (error) {
        return res.status(400).json({
            success: false,
            error: 'Validation échouée',
            details: error.details.map(d => d.message)
        });
    }
    
    req.pagination = value;
    next();
};

/**
 * Valide les données de synchronisation média
 */
const validateMediaSync = (req, res, next) => {
    const schema = Joi.object({
        tableName: Joi.string().required(),
        idColumn: Joi.string().required(),
        pathColumn: Joi.string().required()
    });
    
    const { error, value } = schema.validate(req.body);
    
    if (error) {
        return res.status(400).json({
            success: false,
            error: 'Validation échouée',
            details: error.details.map(d => d.message)
        });
    }
    
    req.validatedData = value;
    next();
};

/**
 * Valide les données d'activation utilisateur
 */
const validateUserActivation = (req, res, next) => {
    const schema = Joi.object({
        isActive: Joi.boolean().required()
    });
    
    const { error, value } = schema.validate(req.body);
    
    if (error) {
        return res.status(400).json({
            success: false,
            error: 'Validation échouée',
            details: error.details.map(d => d.message)
        });
    }
    
    req.validatedData = value;
    next();
};

/**
 * Valide les paramètres de recherche
 */
const validateSearch = (req, res, next) => {
    const schema = Joi.object({
        search: Joi.string().max(255).allow('').optional(),
        userId: Joi.number().integer().positive().optional(),
        networkName: Joi.string().optional(),
        status: Joi.string().optional(),
        mediaType: Joi.string().valid('image', 'video', 'other').optional(),
        sqlServerTable: Joi.string().optional(),
        actionType: Joi.string().optional(),
        startDate: Joi.date().optional(),
        endDate: Joi.date().optional()
    });
    
    const { error, value } = schema.validate(req.query);
    
    if (error) {
        return res.status(400).json({
            success: false,
            error: 'Validation échouée',
            details: error.details.map(d => d.message)
        });
    }
    
    req.searchParams = value;
    next();
};

module.exports = {
    validatePublication,
    validateModification,
    validatePagination,
    validateMediaSync,
    validateUserActivation,
    validateSearch
};

