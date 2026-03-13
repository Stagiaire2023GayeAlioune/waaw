const express = require('express');
const router = express.Router();
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const mediaService = require('../services/mediaService');
const auditLogService = require('../services/auditLogService');
const { validateMediaSync, validateSearch, validatePagination } = require('../middleware/validation');
const { requireWaawUser } = require('../middleware/waawSession');
const { query } = require('../config/database');

function inferMimeType(fileNameOrPath) {
    const ext = (fileNameOrPath && path.extname(fileNameOrPath).toLowerCase()) || '';
    switch (ext) {
        case '.mp4': return 'video/mp4';
        case '.mov': return 'video/quicktime';
        case '.webm': return 'video/webm';
        case '.mkv': return 'video/x-matroska';
        case '.avi': return 'video/x-msvideo';
        case '.mp3': return 'audio/mpeg';
        case '.wav': return 'audio/wav';
        case '.m4a': return 'audio/mp4';
        case '.ogg': return 'audio/ogg';
        case '.jpg':
        case '.jpeg': return 'image/jpeg';
        case '.png': return 'image/png';
        case '.gif': return 'image/gif';
        case '.webp': return 'image/webp';
        default: return null;
    }
}

function findFileByNameRecursive(rootDir, targetFileName, maxDepth = 3) {
    if (!targetFileName) return null;
    const targetLower = targetFileName.toLowerCase();

    function walk(dir, depth) {
        if (depth > maxDepth) return null;
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch (_) {
            return null;
        }
        for (const ent of entries) {
            const full = path.join(dir, ent.name);
            if (ent.isFile() && ent.name.toLowerCase() === targetLower) {
                return full;
            }
            if (ent.isDirectory()) {
                const found = walk(full, depth + 1);
                if (found) return found;
            }
        }
        return null;
    }

    return walk(rootDir, 0);
}

/**
 * Résout le chemin d'un fichier audio/vidéo de la boutique (Produit.audioPath / Produit.videoPath).
 * Le champ peut être : chemin relatif, chemin absolu, ou simple nom de fichier.
 * Essaie plusieurs stratégies pour retrouver le fichier.
 * @returns {string|null} Chemin absolu du fichier trouvé, ou null
 */
function resolveBoutiqueMediaPath(filePathRaw, baseDir) {
    if (!filePathRaw || typeof filePathRaw !== 'string') return null;
    const trimmed = String(filePathRaw).trim();
    if (!trimmed) return null;

    let baseResolved;
    try {
        baseResolved = path.resolve(path.normalize(baseDir));
        if (!fs.existsSync(baseResolved) || !fs.statSync(baseResolved).isDirectory()) return null;
    } catch (_) { return null; }

    // 1) Chemin relatif classique : baseDir + filePathRaw
    let candidate;
    try {
        candidate = path.resolve(baseResolved, trimmed);
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    } catch (_) {}

    // 2) Si filePathRaw ressemble à un chemin absolu (ex. C:\... ou /...), vérifier tel quel
    if (path.isAbsolute(trimmed)) {
        try {
            if (fs.existsSync(trimmed) && fs.statSync(trimmed).isFile()) return trimmed;
        } catch (_) {}
    }

    // 3) Extraire le nom de fichier et chercher récursivement dans baseDir
    const fileName = path.basename(trimmed);
    if (fileName) {
        try {
            const found = findFileByNameRecursive(baseResolved, fileName, 5);
            if (found) return found;
        } catch (_) {}
    }

    // 4) Chercher dans UPLOAD_DIR si différent de baseResolved
    const uploadDir = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads'));
    if (uploadDir !== baseResolved) {
        candidate = path.resolve(uploadDir, trimmed);
        try {
            if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
            const foundUpload = findFileByNameRecursive(uploadDir, fileName, 5);
            if (foundUpload) return foundUpload;
        } catch (_) {}
    }

    // 5) Chercher dans WAAW_MEDIA_BASE si défini et différent
    const waawBase = process.env.WAAW_MEDIA_BASE;
    if (waawBase) {
        const waawResolved = path.resolve(path.normalize(waawBase));
        if (waawResolved !== baseResolved && waawResolved !== uploadDir) {
            try {
                candidate = path.resolve(waawResolved, trimmed);
                if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
                const foundWaaw = findFileByNameRecursive(waawResolved, fileName, 5);
                if (foundWaaw) return foundWaaw;
            } catch (_) {}
        }
    }

    return null;
}

// Configuration multer pour l'upload
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024 * 1024 // 5 Go max
    }
});

/**
 * Vérifie que l'activité (act) appartient à l'utilisateur (userId).
 * Retourne { ok: true } ou { ok: false, status, error }.
 */
async function assertActBelongsToUser(userId, act) {
    if (userId == null || act == null) return { ok: false, status: 401, error: 'Utilisateur ou boutique non identifiés' };
    try {
        const r = await query(
            'SELECT idAct FROM Activite_Part WHERE idAUt = @userId AND idAct = @act',
            { userId: parseInt(userId, 10), act: parseInt(act, 10) }
        );
        if (!r.recordset || r.recordset.length === 0) {
            return { ok: false, status: 403, error: 'Boutique non trouvée ou accès refusé' };
        }
        return { ok: true };
    } catch (e) {
        if (e.message && e.message.includes('Invalid object name')) {
            return { ok: false, status: 503, error: 'Table Activite_Part indisponible' };
        }
        throw e;
    }
}

/**
 * GET /api/media/waaw?act=...
 * Liste des médias de la boutique (logo + images produits) pour l'utilisateur connecté depuis waaw.
 * Session WAAW requise (X-User-Id, X-Act-Id).
 */
router.get('/waaw', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const act = req.query.act != null ? req.query.act : req.waawAct;
        const actNum = act != null ? parseInt(act, 10) : null;
        if (Number.isNaN(actNum)) {
            return res.status(400).json({ success: false, error: 'Paramètre act requis et doit être un nombre' });
        }
        const check = await assertActBelongsToUser(userId, actNum);
        if (!check.ok) {
            return res.status(check.status).json({ success: false, error: check.error });
        }
        const items = [];
        const basePath = req.baseUrl || '/api/media';
        // Logo de l'activité
        let logoResult;
        try {
            logoResult = await query(
                'SELECT idAct, Denomination FROM Activite_Part WHERE idAUt = @userId AND idAct = @act',
                { userId: parseInt(userId, 10), act: actNum }
            );
        } catch (_) {
            logoResult = { recordset: [] };
        }
        if (logoResult.recordset && logoResult.recordset.length > 0) {
            const row = logoResult.recordset[0];
            items.push({
                id: 'logo',
                type: 'logo',
                url: `${basePath}/waaw/file/logo?act=${actNum}`,
                label: row.Denomination ? `Logo - ${row.Denomination}` : 'Logo boutique'
            });
        }
        // Produits (images 1 à 4)
        let prodResult;
        try {
            prodResult = await query(
                `SELECT IdP, NomMarch, imageFile, imageFile2, imageFile3, imageFile4
                 FROM Produit WHERE idAct = @act`,
                { act: actNum }
            );
        } catch (e) {
            if (e.message && e.message.includes('Invalid object name')) {
                return res.json({ success: true, data: items });
            }
            throw e;
        }
        if (prodResult.recordset) {
            for (const p of prodResult.recordset) {
                const idP = p.IdP;
                const name = p.NomMarch || `Produit ${idP}`;
                for (let idx = 1; idx <= 4; idx++) {
                    const col = idx === 1 ? 'imageFile' : `imageFile${idx}`;
                    if (p[col] != null && Buffer.isBuffer(p[col]) && p[col].length > 0) {
                        items.push({
                            id: `product-${idP}-${idx}`,
                            type: 'product',
                            productId: idP,
                            imageIndex: idx,
                            url: `${basePath}/waaw/file/product/${idP}/${idx}?act=${actNum}`,
                            label: name
                        });
                    }
                }
            }
        }
        res.json({ success: true, data: items });
    } catch (error) {
        console.error('Erreur GET /api/media/waaw:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

/**
 * GET /api/media/waaw/file/logo?act=...
 * Sert le logo de la boutique (BLOB Activite_Part.logo). Session WAAW requise.
 */
router.get('/waaw/file/logo', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const act = req.query.act != null ? req.query.act : req.waawAct;
        const actNum = act != null ? parseInt(act, 10) : null;
        if (Number.isNaN(actNum)) {
            return res.status(400).json({ success: false, error: 'Paramètre act requis' });
        }
        const check = await assertActBelongsToUser(userId, actNum);
        if (!check.ok) {
            return res.status(check.status).json({ success: false, error: check.error });
        }
        const r = await query(
            'SELECT logo FROM Activite_Part WHERE idAUt = @userId AND idAct = @act',
            { userId: parseInt(userId, 10), act: actNum }
        );
        if (!r.recordset || r.recordset.length === 0 || !r.recordset[0].logo) {
            return res.status(404).json({ success: false, error: 'Logo non trouvé' });
        }
        const buf = r.recordset[0].logo;
        if (!Buffer.isBuffer(buf)) {
            return res.status(500).json({ success: false, error: 'Format logo invalide' });
        }
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.send(buf);
    } catch (error) {
        console.error('Erreur GET /api/media/waaw/file/logo:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

/**
 * GET /api/media/waaw/file/product/:idP/audio?act=...
 * Sert le fichier audio du produit (colonne audioPath). Session WAAW requise.
 */
router.get('/waaw/file/product/:idP/audio', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const act = req.query.act != null ? req.query.act : req.waawAct;
        const actNum = act != null ? parseInt(act, 10) : null;
        const idP = parseInt(req.params.idP, 10);
        if (Number.isNaN(actNum) || Number.isNaN(idP)) {
            return res.status(400).json({ success: false, error: 'Paramètres invalides' });
        }
        const check = await assertActBelongsToUser(userId, actNum);
        if (!check.ok) {
            return res.status(check.status).json({ success: false, error: check.error });
        }
        const r = await query(
            'SELECT audioPath FROM Produit WHERE IdP = @idP AND idAct = @act',
            { idP, act: actNum }
        );
        if (!r.recordset || r.recordset.length === 0 || !r.recordset[0].audioPath) {
            return res.status(404).json({ success: false, error: 'Audio produit non trouvé' });
        }
        const filePathRaw = String(r.recordset[0].audioPath).trim();
        const baseDir = process.env.WAAW_MEDIA_BASE || process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
        const filePath = resolveBoutiqueMediaPath(filePathRaw, baseDir);
        if (!filePath) {
            console.warn('[media/waaw/audio] Fichier introuvable', { idP, act: actNum, audioPath: filePathRaw, baseDir });
            return res.status(404).json({ success: false, error: 'Fichier audio introuvable. Vérifiez Produit.audioPath et WAAW_MEDIA_BASE.' });
        }
        const stat = fs.statSync(filePath);
        if (stat.size < 50) {
            console.warn('[media/waaw/audio] Fichier suspect (< 50 octets)', { idP, size: stat.size, filePath });
        }
        const mime = inferMimeType(filePath) || 'audio/mpeg';
        res.setHeader('Content-Type', mime);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.sendFile(filePath);
    } catch (error) {
        console.error('Erreur GET /api/media/waaw/file/product/audio:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

/**
 * GET /api/media/waaw/file/product/:idP/video?act=...
 * Sert le fichier vidéo du produit (colonne videoPath). Session WAAW requise.
 */
router.get('/waaw/file/product/:idP/video', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const act = req.query.act != null ? req.query.act : req.waawAct;
        const actNum = act != null ? parseInt(act, 10) : null;
        const idP = parseInt(req.params.idP, 10);
        if (Number.isNaN(actNum) || Number.isNaN(idP)) {
            return res.status(400).json({ success: false, error: 'Paramètres invalides' });
        }
        const check = await assertActBelongsToUser(userId, actNum);
        if (!check.ok) {
            return res.status(check.status).json({ success: false, error: check.error });
        }
        const r = await query(
            'SELECT videoPath FROM Produit WHERE IdP = @idP AND idAct = @act',
            { idP, act: actNum }
        );
        if (!r.recordset || r.recordset.length === 0 || !r.recordset[0].videoPath) {
            return res.status(404).json({ success: false, error: 'Vidéo produit non trouvée' });
        }
        const filePathRaw = String(r.recordset[0].videoPath).trim();
        const baseDir = process.env.WAAW_MEDIA_BASE || process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
        const filePath = resolveBoutiqueMediaPath(filePathRaw, baseDir);
        if (!filePath) {
            console.warn('[media/waaw/video] Fichier introuvable', { idP, act: actNum, videoPath: filePathRaw, baseDir });
            return res.status(404).json({ success: false, error: 'Fichier vidéo introuvable. Vérifiez Produit.videoPath et WAAW_MEDIA_BASE.' });
        }
        const stat = fs.statSync(filePath);
        if (stat.size < 1024) {
            console.warn('[media/waaw/video] Fichier suspect (< 1 Ko)', { idP, size: stat.size, filePath });
        }
        const mime = inferMimeType(filePath) || 'video/mp4';
        res.setHeader('Content-Type', mime);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.sendFile(filePath);
    } catch (error) {
        console.error('Erreur GET /api/media/waaw/file/product/video:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

/**
 * GET /api/media/waaw/file/product/:idP/:index?act=...
 * Sert une image produit (1-4) pour la boutique. Session WAAW requise.
 */
router.get('/waaw/file/product/:idP/:index', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const act = req.query.act != null ? req.query.act : req.waawAct;
        const actNum = act != null ? parseInt(act, 10) : null;
        const idP = parseInt(req.params.idP, 10);
        const index = parseInt(req.params.index, 10);
        if (Number.isNaN(actNum) || Number.isNaN(idP) || index < 1 || index > 4) {
            return res.status(400).json({ success: false, error: 'Paramètres invalides' });
        }
        const check = await assertActBelongsToUser(userId, actNum);
        if (!check.ok) {
            return res.status(check.status).json({ success: false, error: check.error });
        }
        const col = index === 1 ? 'imageFile' : `imageFile${index}`;
        const r = await query(
            `SELECT ${col} AS img FROM Produit WHERE IdP = @idP AND idAct = @act`,
            { idP, act: actNum }
        );
        if (!r.recordset || r.recordset.length === 0 || !r.recordset[0].img) {
            return res.status(404).json({ success: false, error: 'Image produit non trouvée' });
        }
        const buf = r.recordset[0].img;
        if (!Buffer.isBuffer(buf)) {
            return res.status(500).json({ success: false, error: 'Format image invalide' });
        }
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.send(buf);
    } catch (error) {
        console.error('Erreur GET /api/media/waaw/file/product:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

/**
 * POST /api/media/upload
 * Upload un fichier depuis le device. Session WAAW requise (X-User-Id).
 */
router.post('/upload', requireWaawUser, upload.single('file'), async (req, res) => {
    try {
        const effectiveUserId = req.waawUserId;
        
        if (!req.file) {
            return res.status(400).json({
                success: false,
                error: 'Aucun fichier fourni'
            });
        }
        
        const result = await mediaService.uploadFile(req.file, effectiveUserId);
        
        // Log d'audit
        await auditLogService.logAction(effectiveUserId, 'upload_media', 'media', result.id, {
            fileName: result.fileName,
            fileSize: result.fileSize,
            mediaType: result.mediaType
        });
        
        res.json({
            success: true,
            data: result
        });
        
    } catch (error) {
        console.error('Erreur lors de l\'upload:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/media/sql
 * Récupère les médias depuis SQL Server
 * Conforme au cahier des charges Section 5.3
 */
router.get('/sql', requireWaawUser, validateSearch, validatePagination, async (req, res) => {
    try {
        const effectiveUserId = req.waawUserId;
        const { mediaType, sqlServerTable } = req.searchParams;
        const { limit, offset } = req.pagination;
        
        const filters = {
            mediaType: mediaType || null,
            sqlServerTable: sqlServerTable || null,
            limit: limit ? parseInt(limit) : 50,
            offset: offset ? parseInt(offset) : 0
        };
        
        const media = await mediaService.getMediaFromSQLServer(effectiveUserId, filters);
        
        res.json({
            success: true,
            data: media,
            pagination: {
                limit: filters.limit,
                offset: filters.offset,
                total: media.length
            }
        });
        
    } catch (error) {
        console.error('Erreur lors de la récupération des médias SQL:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * POST /api/media/sync
 * Synchronise les médias depuis une table SQL Server. Session WAAW requise.
 */
router.post('/sync', requireWaawUser, validateMediaSync, async (req, res) => {
    try {
        const effectiveUserId = req.waawUserId;
        const { tableName, idColumn, pathColumn } = req.validatedData;
        
        if (!tableName || !idColumn || !pathColumn) {
            return res.status(400).json({
                success: false,
                error: 'tableName, idColumn et pathColumn sont requis'
            });
        }
        
        const result = await mediaService.syncMediaFromSQLTable(tableName, idColumn, pathColumn, effectiveUserId);
        
        // Log d'audit
        await auditLogService.logAction(effectiveUserId, 'sync_media', 'media', null, {
            tableName,
            synced: result.synced
        });
        
        res.json({
            success: true,
            data: result
        });
        
    } catch (error) {
        console.error('Erreur lors de la synchronisation:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/media/file/:publicationMediaId
 * Sert un fichier média depuis publication_media par son ID
 * Utilisé pour les vidéos/images qui n'ont que file_path (pas file_url)
 */
router.get('/file/:publicationMediaId', async (req, res) => {
    try {
        // Log immédiat (même si l'ID est invalide)
        console.log('[media/file] incoming', {
            param: req.params.publicationMediaId,
            range: req.headers.range,
            origin: req.headers.origin
        });

        const publicationMediaId = parseInt(req.params.publicationMediaId);
        if (Number.isNaN(publicationMediaId)) {
            return res.status(400).json({
                success: false,
                error: 'ID média invalide'
            });
        }
        
        // Récupérer les informations du média depuis publication_media
        const result = await query(
            `SELECT file_path, file_url, mime_type, file_name, media_type
             FROM publication_media
             WHERE id = @id`,
            { id: publicationMediaId }
        );
        
        if (result.recordset.length === 0) {
            return res.status(404).json({
                success: false,
                error: 'Média non trouvé'
            });
        }
        
        const media = result.recordset[0];
        const range = req.headers.range;
        console.log('[media/file] request', {
            id: publicationMediaId,
            hasUrl: !!media.file_url,
            hasPath: !!media.file_path,
            mime: media.mime_type,
            range
        });
        
        // Ne pas rediriger si file_url pointe vers notre propre API (ex. /api/media/waaw/...)
        // car une requête directe <video src> n'envoie pas les headers de session WAAW.
        const fileUrl = (media.file_url || '').trim();
        const isInternalUrl = fileUrl && (
            fileUrl.startsWith('/api/media/waaw') ||
            fileUrl.includes('/waaw/file/product') ||
            (fileUrl.startsWith('/') && !fileUrl.startsWith('//'))
        );
        if (fileUrl && !isInternalUrl) {
            return res.redirect(media.file_url);
        }
        
        // Servir le fichier depuis file_path (ou tenter une résolution via file_name)
        const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
        const uploadDirResolved = path.resolve(path.normalize(uploadDir));

        let effectivePath = media.file_path || null;
        if (!effectivePath && media.file_name) {
            let found = findFileByNameRecursive(uploadDirResolved, media.file_name, 4);
            if (!found && process.env.WAAW_MEDIA_BASE) {
                const waawResolved = path.resolve(path.normalize(process.env.WAAW_MEDIA_BASE));
                found = findFileByNameRecursive(waawResolved, media.file_name, 4);
                if (found) {
                    console.warn('[media/file] backfill: resolved by file_name in WAAW_MEDIA_BASE', {
                        id: publicationMediaId,
                        fileName: media.file_name,
                        resolvedPath: found
                    });
                }
            }
            if (found) {
                if (!effectivePath) {
                    console.warn('[media/file] backfill: file_path missing, resolved by file_name', {
                        id: publicationMediaId,
                        fileName: media.file_name,
                        resolvedPath: found
                    });
                }
                effectivePath = found;
            }
        }

        if (!effectivePath) {
            return res.status(404).json({
                success: false,
                error: 'Chemin du fichier non disponible'
            });
        }

        // Construire le chemin du fichier (supporte chemins relatifs)
        const candidatePath = path.isAbsolute(effectivePath)
            ? effectivePath
            : path.join(uploadDirResolved, effectivePath);

        // Normaliser / résoudre (Windows friendly)
        const filePath = path.resolve(path.normalize(candidatePath));
        
        // Sécurité : vérifier que le fichier est dans un répertoire autorisé (uploads ou WAAW_MEDIA_BASE)
        const allowedDirs = [uploadDirResolved];
        if (process.env.WAAW_MEDIA_BASE) {
            allowedDirs.push(path.resolve(path.normalize(process.env.WAAW_MEDIA_BASE)));
        }
        const filePathCmp = process.platform === 'win32' ? filePath.toLowerCase() : filePath;
        const isInAllowedDir = allowedDirs.some((allowedDir) => {
            const allowedCmp = process.platform === 'win32' ? allowedDir.toLowerCase() : allowedDir;
            return filePathCmp.startsWith(allowedCmp);
        });
        if (!isInAllowedDir) {
            console.warn('[media/file] forbidden path', { id: publicationMediaId, filePath, allowedDirs });
            return res.status(403).json({
                success: false,
                error: 'Accès non autorisé'
            });
        }
        
        if (!fs.existsSync(filePath)) {
            console.warn('[media/file] file not found', { id: publicationMediaId, filePath });
            return res.status(404).json({
                success: false,
                error: 'Fichier non trouvé sur le serveur'
            });
        }
        
        const stat = fs.statSync(filePath);
        const fileSize = stat.size;

        // Définir le type MIME (important pour le lecteur vidéo)
        const inferred = inferMimeType(media.file_name || filePath);
        const mimeType = media.mime_type || inferred || 'application/octet-stream';
        res.setHeader('Content-Type', mimeType);
        res.setHeader('Content-Disposition', `inline; filename="${media.file_name || 'file'}"`);
        res.setHeader('Accept-Ranges', 'bytes');
        // CORS (au cas où le navigateur applique des contraintes cross-origin sur les médias)
        if (req.headers.origin) {
            res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
            res.setHeader('Vary', 'Origin');
        }

        // Support Range (important pour lecture vidéo HTML5)
        if (range) {
            const match = /^bytes=(\d+)-(\d*)$/.exec(range);
            if (!match) {
                return res.status(416).end();
            }

            const start = parseInt(match[1], 10);
            const end = match[2] ? parseInt(match[2], 10) : fileSize - 1;

            if (start >= fileSize || end >= fileSize) {
                res.setHeader('Content-Range', `bytes */${fileSize}`);
                return res.status(416).end();
            }

            const chunkSize = end - start + 1;
            res.status(206);
            res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
            res.setHeader('Content-Length', chunkSize);

            const stream = fs.createReadStream(filePath, { start, end });
            return stream.pipe(res);
        }

        // Sinon, servir le fichier complet
        res.setHeader('Content-Length', fileSize);
        const fileStream = fs.createReadStream(filePath);
        return fileStream.pipe(res);
        
    } catch (error) {
        console.error('Erreur lors du service du fichier média:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/media/temp/:hash
 * Sert un fichier temporaire depuis uploads/ par hash du path
 * Utilisé pour Instagram qui nécessite une URL publique accessible
 * Sécurité: le hash est basé sur le path + un secret pour éviter l'accès direct
 */
router.get('/temp/:hash', async (req, res) => {
    try {
        const crypto = require('crypto');
        const hash = req.params.hash;
        const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
        const uploadDirResolved = path.resolve(path.normalize(uploadDir));
        
        // Parcourir les fichiers dans uploads pour trouver celui qui correspond au hash
        // Note: En production, on pourrait stocker le mapping hash->path dans Redis ou DB
        function findFileByHash(dir, targetHash, maxDepth = 2) {
            let found = null;
            function walk(currentDir, depth) {
                if (depth > maxDepth || found) return;
                try {
                    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
                    for (const entry of entries) {
                        const fullPath = path.join(currentDir, entry.name);
                        if (entry.isFile()) {
                            const relativePath = path.relative(uploadDirResolved, fullPath).replace(/\\/g, '/');
                            const fileHash = crypto.createHash('md5')
                                .update(relativePath + (process.env.MEDIA_HASH_SECRET || 'default-secret'))
                                .digest('hex');
                            if (fileHash === targetHash) {
                                found = fullPath;
                                return;
                            }
                        } else if (entry.isDirectory()) {
                            walk(fullPath, depth + 1);
                        }
                    }
                } catch (err) {
                    // Ignorer les erreurs de lecture
                }
            }
            walk(dir, 0);
            return found;
        }
        
        const filePath = findFileByHash(uploadDirResolved, hash);
        
        if (!filePath || !fs.existsSync(filePath)) {
            return res.status(404).json({
                success: false,
                error: 'Fichier non trouvé'
            });
        }
        
        // Vérifier que le fichier est dans le répertoire autorisé
        const filePathResolved = path.resolve(path.normalize(filePath));
        const filePathCmp = process.platform === 'win32' ? filePathResolved.toLowerCase() : filePathResolved;
        const allowedDirCmp = process.platform === 'win32' ? uploadDirResolved.toLowerCase() : uploadDirResolved;
        
        if (!filePathCmp.startsWith(allowedDirCmp)) {
            return res.status(403).json({
                success: false,
                error: 'Accès non autorisé'
            });
        }
        
        const stat = fs.statSync(filePath);
        let mimeType = inferMimeType(filePath) || 'application/octet-stream';
        // Forcer image/jpeg pour les images servies à Instagram (évite "proportions ()" si type mal détecté)
        if (mimeType === 'application/octet-stream' && /\.(jpe?g|png|gif|webp)$/i.test(filePath)) {
            mimeType = filePath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
        }
        
        res.setHeader('Content-Type', mimeType);
        res.setHeader('Content-Disposition', `inline; filename="${path.basename(filePath)}"`);
        res.setHeader('Content-Length', stat.size);
        res.setHeader('Cache-Control', 'public, max-age=3600'); // Cache 1h pour Instagram
        res.setHeader('Accept-Ranges', 'bytes');
        
        const fileStream = fs.createReadStream(filePath);
        return fileStream.pipe(res);
        
    } catch (error) {
        console.error('Erreur lors du service du fichier temporaire:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /api/media/waaw/file?act=...&type=logo|product&idP=...&index=...
 * Sert le BLOB (logo ou image produit) après vérification d'accès. Session WAAW requise.
 */
router.get('/waaw/file', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const act = req.query.act != null ? parseInt(req.query.act, 10) : (req.waawAct != null ? parseInt(req.waawAct, 10) : null);
        const type = req.query.type; // 'logo' | 'product'
        const idP = req.query.idP != null ? parseInt(req.query.idP, 10) : null;
        const index = req.query.index != null ? parseInt(req.query.index, 10) : null;

        if (!userId || act == null || Number.isNaN(act)) {
            return res.status(400).json({ success: false, error: 'act requis et session WAAW' });
        }
        const userIdNum = parseInt(userId, 10);

        let check;
        try {
            check = await query(
                'SELECT idAct FROM Activite_Part WHERE idAUt = @userId AND idAct = @act',
                { userId: userIdNum, act }
            );
        } catch (e) {
            if (e.message && (e.message.includes('Invalid object name') || e.message.includes('Activite_Part'))) {
                return res.status(404).json({ success: false, error: 'Non disponible' });
            }
            throw e;
        }
        if (!check.recordset || check.recordset.length === 0) {
            return res.status(403).json({ success: false, error: 'Accès non autorisé' });
        }

        if (type === 'logo') {
            const row = await query(
                'SELECT logo FROM Activite_Part WHERE idAUt = @userId AND idAct = @act',
                { userId: userIdNum, act }
            );
            if (!row.recordset || row.recordset.length === 0 || !row.recordset[0].logo) {
                return res.status(404).json({ success: false, error: 'Logo non trouvé' });
            }
            const buf = row.recordset[0].logo;
            const buffer = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
            res.setHeader('Content-Type', 'image/png');
            res.setHeader('Cache-Control', 'public, max-age=3600');
            return res.send(buffer);
        }

        if (type === 'product' && idP != null && !Number.isNaN(idP) && index >= 1 && index <= 4) {
            const col = ['imageFile', 'imageFile2', 'imageFile3', 'imageFile4'][index - 1];
            const row = await query(
                `SELECT ${col} FROM Produit WHERE idAct = @act AND IdP = @idP`,
                { act, idP }
            );
            if (!row.recordset || row.recordset.length === 0) {
                return res.status(404).json({ success: false, error: 'Image non trouvée' });
            }
            const buf = row.recordset[0][col];
            if (buf == null || (Buffer.isBuffer(buf) && buf.length === 0)) {
                return res.status(404).json({ success: false, error: 'Image vide' });
            }
            const buffer = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
            res.setHeader('Content-Type', 'image/png');
            res.setHeader('Cache-Control', 'public, max-age=3600');
            return res.send(buffer);
        }

        return res.status(400).json({ success: false, error: 'Paramètres type, idP, index invalides' });
    } catch (error) {
        console.error('Erreur GET /media/waaw/file:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// ---------- Médias WAAW (boutique : logo Activite_Part + images Produit) ----------
/**
 * GET /api/media/waaw/products?act=...
 * Liste des articles (produits) de la boutique : IdP, nom, description, prix, URLs des images.
 * Session WAAW requise. Vérifie que Activite_Part.idAUt = userId et idAct = act.
 */
router.get('/waaw/products', requireWaawUser, async (req, res) => {
    try {
        const userId = req.waawUserId;
        const userIdNum = typeof userId === 'number' ? userId : parseInt(userId, 10);
        if (Number.isNaN(userIdNum)) {
            return res.status(400).json({ success: false, error: 'X-User-Id invalide' });
        }
        const actParam = req.query.act;
        if (actParam == null || actParam === '') {
            return res.status(400).json({ success: false, error: 'Paramètre act requis' });
        }
        const act = parseInt(actParam, 10);
        if (Number.isNaN(act)) {
            return res.status(400).json({ success: false, error: 'act doit être un nombre' });
        }

        const apResult = await query(
            'SELECT idAct FROM Activite_Part WHERE idAUt = @userId AND idAct = @act',
            { userId: userIdNum, act }
        );
        if (!apResult.recordset || apResult.recordset.length === 0) {
            return res.status(404).json({ success: false, error: 'Boutique non trouvée ou accès refusé' });
        }

        const basePath = '/api/media/waaw/file';
        const imageCols = ['imageFile', 'imageFile2', 'imageFile3', 'imageFile4'];
        const baseDir = process.env.WAAW_MEDIA_BASE || process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');

        const prodResult = await query(
            `SELECT IdP, NomMarch, Prix_Vente, Date, ConditionnementMarch, imageFile, imageFile2, imageFile3, imageFile4, audioPath, videoPath
             FROM Produit
             WHERE idAct = @act
             ORDER BY Date DESC`,
            { act }
        );

        const products = [];
        if (prodResult.recordset) {
            for (const row of prodResult.recordset) {
                const idP = row.IdP;
                const imageUrls = [];
                for (let i = 0; i < 4; i++) {
                    const buf = row[imageCols[i]];
                    if (buf != null && Buffer.isBuffer(buf) && buf.length > 0) {
                        imageUrls.push(`${basePath}/product/${idP}/${i + 1}?act=${act}`);
                    }
                }
                const audioPathRaw = row.audioPath != null && String(row.audioPath).trim() !== '' ? String(row.audioPath).trim() : null;
                const videoPathRaw = row.videoPath != null && String(row.videoPath).trim() !== '' ? String(row.videoPath).trim() : null;
                // N'exposer audioUrl/videoUrl que si le fichier est résolvable (évite 404 à l'import)
                const audioResolved = audioPathRaw ? resolveBoutiqueMediaPath(audioPathRaw, baseDir) : null;
                const videoResolved = videoPathRaw ? resolveBoutiqueMediaPath(videoPathRaw, baseDir) : null;
                products.push({
                    idP,
                    nomMarch: row.NomMarch || `Produit ${idP}`,
                    prixVente: row.Prix_Vente != null ? Number(row.Prix_Vente) : null,
                    date: row.Date,
                    conditionnementMarch: row.ConditionnementMarch != null ? String(row.ConditionnementMarch) : '',
                    imageUrls,
                    audioPath: audioPathRaw,
                    videoPath: videoPathRaw,
                    audioUrl: audioResolved ? `${basePath}/product/${idP}/audio?act=${act}` : null,
                    videoUrl: videoResolved ? `${basePath}/product/${idP}/video?act=${act}` : null
                });
            }
        }

        res.json({ success: true, data: products });
    } catch (error) {
        if (error.message && error.message.includes('Invalid object name')) {
            return res.status(404).json({ success: false, error: 'Table Produit ou Activite_Part non disponible' });
        }
        console.error('Erreur GET /api/media/waaw/products:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

/**
 * GET /api/media/:id
 * Récupère un média par ID (media_library)
 *
 * Important: cette route générique doit rester APRÈS les routes plus spécifiques (ex: /file/:id, /temp/:hash)
 */
router.get('/:id', async (req, res) => {
    try {
        const mediaId = parseInt(req.params.id);
        if (Number.isNaN(mediaId)) {
            return res.status(400).json({
                success: false,
                error: 'ID média invalide'
            });
        }

        const media = await mediaService.getMediaById(mediaId);
        
        if (!media) {
            return res.status(404).json({
                success: false,
                error: 'Média non trouvé'
            });
        }
        
        res.json({
            success: true,
            data: media
        });
        
    } catch (error) {
        console.error('Erreur lors de la récupération du média:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

module.exports = router;

