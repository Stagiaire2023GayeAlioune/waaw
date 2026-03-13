/**
 * Service d'adaptation des médias aux contraintes des réseaux
 * - Images : redimensionnement / recadrage (sharp) pour respecter minWidth, ratio, maxSize
 * - Vidéos : troncature à la durée max (ffmpeg) si disponible
 */

const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);
const { getFfmpegPath, getFfprobePath } = require('../utils/ffmpegPath');

let sharp;
try {
    sharp = require('sharp');
} catch (e) {
    sharp = null;
}

// Contraintes image par réseau pour l'adaptation (alignées avec la doc officielle)
// Instagram Feed/Carousel : proportions entre 4:5 (0.8) et 1.91:1 (1.91), min 600px
const IMAGE_ADAPT_CONSTRAINTS = {
    instagram: { minWidth: 600, aspectRatioMin: 0.8, aspectRatioMax: 1.91, maxSize: 100 * 1024 * 1024 },
    facebook: { minWidth: 200, aspectRatioMin: 0.5, aspectRatioMax: 3, maxSize: 4 * 1024 * 1024 * 1024 },
    linkedin: { minWidth: 1, aspectRatioMin: 0.5, aspectRatioMax: 2, maxSize: 10 * 1024 * 1024 },
    youtube: { minWidth: 640, aspectRatioMin: 1.77, aspectRatioMax: 1.77, maxSize: 2 * 1024 * 1024 },
    snapchat: { minWidth: 1, aspectRatioMin: 0.3, aspectRatioMax: 0.75, maxSize: 32 * 1024 * 1024 },
    whatsapp: { minWidth: 1, aspectRatioMin: 0.5, aspectRatioMax: 2, maxSize: 5 * 1024 * 1024 },
    telegram: { minWidth: 1, aspectRatioMin: 0.5, aspectRatioMax: 2, maxSize: 10 * 1024 * 1024 },
    pinterest: { minWidth: 600, aspectRatioMin: 0.5, aspectRatioMax: 2, maxSize: 32 * 1024 * 1024 },
    tumblr: { minWidth: 1, aspectRatioMin: 0.5, aspectRatioMax: 2, maxSize: 20 * 1024 * 1024 },
    google: { minWidth: 1, aspectRatioMin: 0.5, aspectRatioMax: 2, maxSize: 20 * 1024 * 1024 },
    bluesky: { minWidth: 1, aspectRatioMin: 0.5, aspectRatioMax: 2, maxSize: 1024 * 1024 }
};

/**
 * Vérifie si sharp est disponible
 */
function canAdaptImages() {
    return sharp != null;
}

/**
 * Indique si une image doit être adaptée pour le réseau (dimensions ou taille)
 * @param {Buffer} buffer - Contenu de l'image
 * @param {string} networkName - Nom du réseau
 * @returns {Promise<{ needsAdapt: boolean, reason?: string }>}
 */
async function imageNeedsAdaptation(buffer, networkName) {
    if (!buffer || !Buffer.isBuffer(buffer)) return { needsAdapt: false };
    const c = IMAGE_ADAPT_CONSTRAINTS[networkName.toLowerCase()];
    if (!c) return { needsAdapt: false };
    if (!sharp) return { needsAdapt: false };

    try {
        const meta = await sharp(buffer).metadata();
        const w = meta.width || 0;
        const h = meta.height || 0;
        if (!w || !h) return { needsAdapt: false };

        const ratio = w / h;
        if (c.minWidth && w < c.minWidth) return { needsAdapt: true, reason: `largeur ${w}px < ${c.minWidth}px` };
        if (c.aspectRatioMin != null && ratio < c.aspectRatioMin) return { needsAdapt: true, reason: `ratio ${ratio.toFixed(2)} < ${c.aspectRatioMin}` };
        if (c.aspectRatioMax != null && ratio > c.aspectRatioMax) return { needsAdapt: true, reason: `ratio ${ratio.toFixed(2)} > ${c.aspectRatioMax}` };
        if (c.maxSize && buffer.length > c.maxSize) return { needsAdapt: true, reason: `taille ${(buffer.length / 1024 / 1024).toFixed(2)} Mo > ${(c.maxSize / 1024 / 1024).toFixed(0)} Mo` };
        return { needsAdapt: false };
    } catch (err) {
        console.warn('[mediaAdapt] imageNeedsAdaptation:', err.message);
        return { needsAdapt: false };
    }
}

/**
 * Adapte une image aux contraintes du réseau (recadrage ratio, minWidth, maxSize)
 * @param {Buffer} buffer - Contenu de l'image
 * @param {string} networkName - Nom du réseau
 * @param {string} mimeType - Type MIME (image/jpeg, image/png, ...)
 * @returns {Promise<{ buffer: Buffer, mimetype: string, adapted: boolean }>}
 */
async function adaptImage(buffer, networkName, mimeType = 'image/jpeg') {
    if (!sharp) {
        console.warn('[mediaAdapt] sharp non disponible, image non adaptée');
        return { buffer, mimetype: mimeType || 'image/jpeg', adapted: false };
    }
    const c = IMAGE_ADAPT_CONSTRAINTS[networkName.toLowerCase()];
    if (!c) return { buffer, mimetype: mimeType || 'image/jpeg', adapted: false };

    try {
        let pipeline = sharp(buffer);
        const meta = await pipeline.metadata();
        let w = meta.width || 0;
        let h = meta.height || 0;
        if (!w || !h) return { buffer, mimetype: mimeType || 'image/jpeg', adapted: false };

        let ratio = w / h;
        let targetW = w;
        let targetH = h;

        // Ajuster pour respecter le ratio (recadrage central)
        if (c.aspectRatioMin != null && ratio < c.aspectRatioMin) {
            targetH = Math.round(w / c.aspectRatioMin);
            targetW = w;
        } else if (c.aspectRatioMax != null && ratio > c.aspectRatioMax) {
            targetW = Math.round(h * c.aspectRatioMax);
            targetH = h;
        }

        // Respecter minWidth (agrandir si nécessaire)
        if (c.minWidth && targetW < c.minWidth) {
            const scale = c.minWidth / targetW;
            targetW = c.minWidth;
            targetH = Math.round(targetH * scale);
        }

        // Resize avec recadrage "cover" pour remplir exactement targetW x targetH (crop centre)
        pipeline = sharp(buffer).resize(targetW, targetH, { fit: 'cover', position: 'center' });

        // Réduire la taille fichier si au-dessus de maxSize (qualité JPEG ou resize)
        const format = (mimeType || '').includes('png') ? 'png' : 'jpeg';
        const outMime = format === 'png' ? 'image/png' : 'image/jpeg';
        let outBuffer = await pipeline[format](format === 'jpeg' ? { quality: 90 } : {}).toBuffer();

        if (c.maxSize && outBuffer.length > c.maxSize) {
            let quality = 85;
            while (quality >= 20 && outBuffer.length > c.maxSize) {
                outBuffer = await sharp(buffer)
                    .resize(targetW, targetH, { fit: 'cover', position: 'center' })
                    .jpeg({ quality }).toBuffer();
                quality -= 15;
            }
            if (outBuffer.length > c.maxSize) {
                const scale = Math.sqrt(c.maxSize / outBuffer.length);
                const newW = Math.max(100, Math.round(targetW * scale));
                const newH = Math.max(100, Math.round(targetH * scale));
                outBuffer = await sharp(buffer)
                    .resize(newW, newH, { fit: 'cover', position: 'center' })
                    .jpeg({ quality: 75 }).toBuffer();
            }
            return { buffer: outBuffer, mimetype: 'image/jpeg', adapted: true };
        }

        return { buffer: outBuffer, mimetype: outMime, adapted: true };
    } catch (err) {
        console.warn('[mediaAdapt] adaptImage erreur:', err.message);
        return { buffer, mimetype: mimeType || 'image/jpeg', adapted: false };
    }
}

/**
 * Repli WhatsApp : compresse/redimensionne pour respecter 5 Mo et ratio 0.5-2.
 * Utilisé quand adaptImage échoue pour garantir que l'image passe.
 */
async function adaptImageWhatsAppFallback(buffer) {
    if (!sharp || !buffer || !Buffer.isBuffer(buffer)) return null;
    const maxSize = 5 * 1024 * 1024; // 5 Mo WhatsApp
    try {
        const meta = await sharp(buffer).metadata();
        let w = meta.width || 800;
        let h = meta.height || 600;
        const ratio = w / h;
        let targetW = w, targetH = h;
        if (ratio < 0.5) targetH = Math.round(w / 0.5);
        else if (ratio > 2) targetW = Math.round(h * 2);
        let outBuffer = await sharp(buffer)
            .resize(targetW, targetH, { fit: 'cover', position: 'center' })
            .jpeg({ quality: 85 })
            .toBuffer();
        if (outBuffer.length > maxSize) {
            let quality = 70;
            while (quality >= 30 && outBuffer.length > maxSize) {
                outBuffer = await sharp(buffer)
                    .resize(targetW, targetH, { fit: 'cover', position: 'center' })
                    .jpeg({ quality }).toBuffer();
                quality -= 10;
            }
            if (outBuffer.length > maxSize) {
                const scale = Math.sqrt(maxSize / outBuffer.length);
                targetW = Math.max(200, Math.round(targetW * scale));
                targetH = Math.max(200, Math.round(targetH * scale));
                outBuffer = await sharp(buffer)
                    .resize(targetW, targetH, { fit: 'cover', position: 'center' })
                    .jpeg({ quality: 60 }).toBuffer();
            }
        }
        return { buffer: outBuffer, mimetype: 'image/jpeg' };
    } catch (err) {
        console.warn('[mediaAdapt] adaptImageWhatsAppFallback:', err.message);
        return null;
    }
}

/**
 * Repli Instagram : recadre l'image en 1:1 (1080x1080) pour respecter les proportions acceptées par Instagram.
 * Utilisé quand adaptImage échoue (sharp erreur ou métadonnées manquantes).
 */
async function adaptImageInstagramFallback(buffer) {
    if (!sharp || !buffer || !Buffer.isBuffer(buffer)) return null;
    try {
        const out = await sharp(buffer)
            .resize(1080, 1080, { fit: 'cover', position: 'center' })
            .jpeg({ quality: 90 })
            .toBuffer();
        return { buffer: out, mimetype: 'image/jpeg' };
    } catch (err) {
        console.warn('[mediaAdapt] adaptImageInstagramFallback:', err.message);
        return null;
    }
}

/**
 * Adapte les images du contenu pour un réseau donné (en place sur processedContent.images).
 * Si une image respecte déjà les contraintes du réseau, on ne modifie rien.
 * Pour Instagram : en cas d'échec de l'adaptation, repli en recadrage 1:1 pour ne pas bloquer la publication.
 * @param {Object} processedContent - { images: [{ buffer, path, mimetype, ... }], ... }
 * @param {string} networkName - Nom du réseau
 * @param {boolean} autoAdapt - Si false, ne pas adapter
 * @returns {Promise<{ adaptedCount: number }>}
 */
async function adaptContentImagesForNetwork(processedContent, networkName, autoAdapt = true) {
    if (!autoAdapt || !processedContent.images || processedContent.images.length === 0) return { adaptedCount: 0 };
    if (!canAdaptImages() && (networkName || '').toLowerCase() !== 'instagram') return { adaptedCount: 0 };

    const net = (networkName || '').toLowerCase();
    const hasConstraints = IMAGE_ADAPT_CONSTRAINTS[net] && (IMAGE_ADAPT_CONSTRAINTS[net].aspectRatioMin != null || IMAGE_ADAPT_CONSTRAINTS[net].aspectRatioMax != null || IMAGE_ADAPT_CONSTRAINTS[net].minWidth || IMAGE_ADAPT_CONSTRAINTS[net].maxSize);
    const forceAdaptAll = !!hasConstraints;
    const isInstagram = net === 'instagram';
    const isWhatsApp = net === 'whatsapp';
    let adaptedCount = 0;
    for (let i = 0; i < processedContent.images.length; i++) {
        const img = processedContent.images[i];
        if (!img.buffer || !Buffer.isBuffer(img.buffer)) continue;
        if (canAdaptImages()) {
            const { needsAdapt } = await imageNeedsAdaptation(img.buffer, networkName);
            if (!needsAdapt && !forceAdaptAll) continue;
            const result = await adaptImage(img.buffer, networkName, img.mimetype || img.file?.type || 'image/jpeg');
            if (result.adapted) {
                img.buffer = result.buffer;
                img.mimetype = result.mimetype;
                adaptedCount++;
            } else if (isInstagram) {
                // Instagram : en cas d'échec d'adaptation, toujours tenter le repli 1:1 (évite proportions refusées par l'API)
                const fallback = await adaptImageInstagramFallback(img.buffer);
                if (fallback) {
                    img.buffer = fallback.buffer;
                    img.mimetype = fallback.mimetype;
                    adaptedCount++;
                    console.log(`[mediaAdapt] Instagram: image ${i + 1} adaptée en repli (1:1)`);
                } else if (forceAdaptAll && result.buffer) {
                    img.buffer = result.buffer;
                    img.mimetype = result.mimetype || img.mimetype;
                    adaptedCount++;
                }
            } else if (isWhatsApp) {
                // WhatsApp : en cas d'échec, repli compression 5 Mo pour garantir livraison
                const fallback = await adaptImageWhatsAppFallback(img.buffer);
                if (fallback) {
                    img.buffer = fallback.buffer;
                    img.mimetype = fallback.mimetype;
                    adaptedCount++;
                    console.log(`[mediaAdapt] WhatsApp: image ${i + 1} adaptée en repli (5 Mo max)`);
                } else if (forceAdaptAll && result.buffer) {
                    img.buffer = result.buffer;
                    img.mimetype = result.mimetype || img.mimetype;
                    adaptedCount++;
                }
            } else if (forceAdaptAll && result.buffer) {
                img.buffer = result.buffer;
                img.mimetype = result.mimetype || img.mimetype;
                adaptedCount++;
            }
        } else if (isInstagram && (forceAdaptAll || (await imageNeedsAdaptation(img.buffer, networkName)).needsAdapt)) {
            // sharp non disponible : repli Instagram uniquement
            const fallback = await adaptImageInstagramFallback(img.buffer);
            if (fallback) {
                img.buffer = fallback.buffer;
                img.mimetype = fallback.mimetype;
                adaptedCount++;
            }
        }
    }
    if (adaptedCount > 0) {
        console.log(`[mediaAdapt] ${adaptedCount} image(s) adaptée(s) pour ${networkName}`);
    }
    return { adaptedCount };
}

// --- Vidéo : troncature à la durée max (ffmpeg) ---
let _ffmpegAvailable = null;
async function checkFfmpegAvailable() {
    if (_ffmpegAvailable !== null) return _ffmpegAvailable;
    try {
        await execFileAsync(getFfmpegPath(), ['-version'], { timeout: 5000 });
        _ffmpegAvailable = true;
    } catch (e) {
        _ffmpegAvailable = false;
    }
    return _ffmpegAvailable;
}

function canTrimVideos() {
    return true; // on vérifie au moment de l'appel avec checkFfmpegAvailable()
}

/**
 * Retourne la durée en secondes d'un fichier vidéo (ffprobe).
 * @param {string} filePath - Chemin absolu vers le fichier
 * @returns {Promise<number|null>}
 */
async function getVideoDurationSeconds(filePath) {
    if (!filePath || !fs.existsSync(filePath)) return null;
    try {
        const { stdout } = await execFileAsync(getFfprobePath(), [
            '-v', 'error', '-show_entries', 'format=duration',
            '-of', 'default=noprint_wrappers=1:nokey=1', filePath
        ], { timeout: 10000 });
        const d = parseFloat(stdout.trim());
        return Number.isFinite(d) ? d : null;
    } catch (e) {
        return null;
    }
}

/**
 * Retourne les dimensions (largeur, hauteur) d'un fichier vidéo via ffprobe.
 * @param {string} filePath - Chemin absolu vers le fichier
 * @returns {Promise<{ width: number, height: number }|null>}
 */
async function getVideoDimensions(filePath) {
    if (!filePath || !fs.existsSync(filePath)) return null;
    try {
        const { stdout } = await execFileAsync('ffprobe', [
            '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
            '-of', 'csv=p=0', filePath
        ], { timeout: 10000 });
        const line = stdout.trim().split('\n')[0];
        if (!line) return null;
        const [w, h] = line.split(',').map((x) => parseInt(x, 10));
        if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
            return { width: w, height: h };
        }
        return null;
    } catch (e) {
        return null;
    }
}

/**
 * Extrait une image (frame) depuis une vidéo via ffmpeg.
 * Utilisé pour Instagram (et autres réseaux) quand la publication a des vidéos mais pas d'images,
 * afin de satisfaire les exigences et éviter les rejets.
 * @param {string|Buffer} videoPathOrBuffer - Chemin du fichier vidéo ou buffer
 * @param {number} timeSeconds - Position en secondes pour extraire la frame (défaut: 0)
 * @returns {Promise<{ path: string, buffer: Buffer, mimetype: string }|null>} - Image générée ou null si échec
 */
async function extractFrameFromVideo(videoPathOrBuffer, timeSeconds = 0) {
    const ok = await checkFfmpegAvailable();
    if (!ok) return null;

    const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

    let videoPath = null;
    let tempVideoPath = null;
    if (Buffer.isBuffer(videoPathOrBuffer)) {
        tempVideoPath = path.join(uploadDir, `video_frame_${Date.now()}_${Math.random().toString(36).slice(2)}.mp4`);
        try {
            fs.writeFileSync(tempVideoPath, videoPathOrBuffer);
            videoPath = tempVideoPath;
        } catch (e) {
            console.warn('[mediaAdapt] extractFrameFromVideo: impossible d\'écrire la vidéo en temp:', e.message);
            return null;
        }
    } else {
        videoPath = path.isAbsolute(videoPathOrBuffer) ? videoPathOrBuffer : path.join(uploadDir, videoPathOrBuffer);
        if (!fs.existsSync(videoPath)) {
            console.warn('[mediaAdapt] extractFrameFromVideo: fichier vidéo introuvable:', videoPath);
            return null;
        }
    }

    const framePath = path.join(uploadDir, `frame_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`);
    try {
        await execFileAsync(getFfmpegPath(), [
            '-y', '-i', videoPath,
            '-ss', String(Math.max(0, timeSeconds)),
            '-vframes', '1',
            '-q:v', '2',
            framePath
        ], { timeout: 30000 });
    } catch (e) {
        console.warn('[mediaAdapt] extractFrameFromVideo:', e.message);
        return null;
    } finally {
        if (tempVideoPath && fs.existsSync(tempVideoPath)) {
            try { fs.unlinkSync(tempVideoPath); } catch (_) { /* ignore */ }
        }
    }

    if (!fs.existsSync(framePath)) return null;
    try {
        const buffer = fs.readFileSync(framePath);
        return { path: framePath, buffer, mimetype: 'image/jpeg' };
    } catch (e) {
        console.warn('[mediaAdapt] extractFrameFromVideo: lecture image:', e.message);
        try { fs.unlinkSync(framePath); } catch (_) { /* ignore */ }
        return null;
    }
}

/**
 * Tronque une vidéo à maxDuration secondes. Écrase le fichier source ou écrit dans outputPath.
 * @param {string} inputPath - Chemin du fichier source
 * @param {string} outputPath - Chemin du fichier de sortie (peut être égal à inputPath pour écraser après)
 * @param {number} maxDuration - Durée max en secondes
 * @returns {Promise<boolean>}
 */
async function trimVideoToDuration(inputPath, outputPath, maxDuration) {
    if (!inputPath || !fs.existsSync(inputPath) || !Number.isFinite(maxDuration) || maxDuration <= 0) return false;
    try {
        await execFileAsync(getFfmpegPath(), [
            '-y', '-i', inputPath, '-t', String(maxDuration), '-c', 'copy', outputPath
        ], { timeout: 120000 });
        return fs.existsSync(outputPath);
    } catch (e) {
        console.warn('[mediaAdapt] trimVideoToDuration:', e.message);
        return false;
    }
}

/**
 * Compresse une vidéo pour ne pas dépasser maxSizeBytes (ré-encodage avec bitrate cible).
 * @param {string} inputPath - Chemin source
 * @param {string} outputPath - Chemin sortie (.mp4)
 * @param {number} maxSizeBytes - Taille max en octets (ex. 16 Mo pour WhatsApp)
 * @returns {Promise<boolean>}
 */
async function compressVideoToMaxSize(inputPath, outputPath, maxSizeBytes) {
    if (!inputPath || !fs.existsSync(inputPath) || !Number.isFinite(maxSizeBytes) || maxSizeBytes <= 0) return false;
    try {
        const duration = await getVideoDurationSeconds(inputPath);
        if (!duration || duration <= 0) return false;
        const targetBytes = Math.floor(maxSizeBytes * 0.88);
        const targetBps = Math.floor((targetBytes * 8) / duration);
        const videoBps = Math.min(2 * 1000 * 1000, Math.max(150000, targetBps - 96000));
        await execFileAsync(getFfmpegPath(), [
            '-y', '-i', inputPath,
            '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-b:v', String(videoBps), '-maxrate', String(Math.ceil(videoBps * 1.2)), '-bufsize', String(videoBps * 2),
            '-c:a', 'aac', '-b:a', '96k', '-ac', '1',
            '-movflags', '+faststart',
            outputPath
        ], { timeout: 300000 });
        if (!fs.existsSync(outputPath)) return false;
        const outSize = fs.statSync(outputPath).size;
        if (outSize > maxSizeBytes) {
            const lowerBps = Math.max(100000, Math.floor((videoBps * maxSizeBytes) / outSize));
            await execFileAsync(getFfmpegPath(), [
                '-y', '-i', inputPath,
                '-c:v', 'libx264', '-b:v', String(lowerBps), '-maxrate', String(Math.ceil(lowerBps * 1.2)), '-bufsize', String(lowerBps * 2),
                '-c:a', 'aac', '-b:a', '64k', '-ac', '1',
                outputPath
            ], { timeout: 300000 });
        }
        const finalSize = fs.existsSync(outputPath) ? fs.statSync(outputPath).size : 0;
        return finalSize > 0 && finalSize <= maxSizeBytes;
    } catch (e) {
        console.warn('[mediaAdapt] compressVideoToMaxSize:', e.message);
        return false;
    }
}

/**
 * Compression vidéo agressive : réduction de résolution (480p ou 360p) puis bitrate bas.
 * Utilisé quand compressVideoToMaxSize échoue (vidéo très longue ou difficile à compresser).
 * @param {string} inputPath - Chemin source
 * @param {string} outputPath - Chemin sortie (.mp4)
 * @param {number} maxSizeBytes - Taille max en octets
 * @returns {Promise<boolean>}
 */
async function compressVideoToMaxSizeAggressive(inputPath, outputPath, maxSizeBytes) {
    if (!inputPath || !fs.existsSync(inputPath) || !Number.isFinite(maxSizeBytes) || maxSizeBytes <= 0) return false;
    try {
        const duration = await getVideoDurationSeconds(inputPath);
        if (!duration || duration <= 0) return false;
        const targetBytes = Math.floor(maxSizeBytes * 0.85);
        const targetBps = Math.floor((targetBytes * 8) / duration);
        const videoBps = Math.min(800000, Math.max(80000, targetBps - 64000));
        await execFileAsync(getFfmpegPath(), [
            '-y', '-i', inputPath,
            '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-b:v', String(videoBps), '-maxrate', String(Math.ceil(videoBps * 1.3)), '-bufsize', String(videoBps * 2),
            '-vf', 'scale=480:-2',
            '-c:a', 'aac', '-b:a', '64k', '-ac', '1',
            '-movflags', '+faststart',
            outputPath
        ], { timeout: 300000 });
        if (!fs.existsSync(outputPath)) return false;
        let outSize = fs.statSync(outputPath).size;
        if (outSize > maxSizeBytes) {
            const lowerBps = Math.max(50000, Math.floor((videoBps * maxSizeBytes) / outSize));
            await execFileAsync(getFfmpegPath(), [
                '-y', '-i', inputPath,
                '-c:v', 'libx264', '-b:v', String(lowerBps), '-maxrate', String(Math.ceil(lowerBps * 1.3)), '-bufsize', String(lowerBps * 2),
                '-vf', 'scale=360:-2',
                '-c:a', 'aac', '-b:a', '48k', '-ac', '1',
                outputPath
            ], { timeout: 300000 });
        }
        const finalSize = fs.existsSync(outputPath) ? fs.statSync(outputPath).size : 0;
        return finalSize > 0 && finalSize <= maxSizeBytes;
    } catch (e) {
        console.warn('[mediaAdapt] compressVideoToMaxSizeAggressive:', e.message);
        return false;
    }
}

/**
 * Adapte les vidéos du contenu pour un réseau : troncature à la durée max et/ou compression à la taille max.
 * @param {Object} processedContent - { videos: [{ path, buffer, size, ... }], ... }
 * @param {string} networkName - Nom du réseau
 * @param {number|null} maxDurationSeconds - Durée max en secondes (si null, récupérée via constraintsService)
 * @param {boolean} autoAdapt - Si false, ne pas adapter
 * @returns {Promise<{ adaptedCount: number }>}
 */
async function adaptContentVideosForNetwork(processedContent, networkName, maxDurationSeconds = null, autoAdapt = true) {
    if (!autoAdapt || !processedContent.videos || processedContent.videos.length === 0) return { adaptedCount: 0 };

    let maxDuration = maxDurationSeconds;
    let maxSize = null;
    try {
        const constraintsService = require('./constraintsService');
        const c = constraintsService.getNetworkConstraints(networkName);
        if (maxDuration == null) maxDuration = c?.videos?.maxDuration ?? null;
        maxSize = c?.videos?.maxSize ?? null;
        if (networkName.toLowerCase() === 'whatsapp' && maxSize != null) {
            maxSize = Math.min(maxSize, 15 * 1024 * 1024);
        }
    } catch (e) {
        maxSize = null;
    }

    const ok = await checkFfmpegAvailable();
    const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

    // Si ffmpeg indisponible mais vidéos trop volumineuses : les retirer pour ne pas bloquer la publication
    if (!ok && maxSize != null && Number.isFinite(maxSize)) {
        const toRemove = [];
        processedContent.videos.forEach((vid, i) => {
            const filePath = vid.path && path.isAbsolute(vid.path) ? vid.path : (vid.path ? path.join(uploadDir, vid.path) : null);
            if (filePath && fs.existsSync(filePath)) {
                const sz = vid.size ?? fs.statSync(filePath).size;
                if (sz > maxSize) toRemove.push(i);
            }
        });
        for (let i = toRemove.length - 1; i >= 0; i--) {
            const idx = toRemove[i];
            console.warn(`[mediaAdapt] Vidéo ${idx + 1} trop volumineuse (ffmpeg indisponible): ignorée, publication continue sans ce média`);
            processedContent.videos.splice(idx, 1);
        }
        return { adaptedCount: 0 };
    }
    if (!ok) return { adaptedCount: 0 };

    if ((maxDuration == null || !Number.isFinite(maxDuration)) && (maxSize == null || !Number.isFinite(maxSize))) return { adaptedCount: 0 };

    let adaptedCount = 0;
    // Parcours en inverse pour pouvoir splice sans décalage d'indices
    for (let i = processedContent.videos.length - 1; i >= 0; i--) {
        const vid = processedContent.videos[i];
        let filePath = vid.path && path.isAbsolute(vid.path) ? vid.path : (vid.path ? path.join(uploadDir, vid.path) : null);
        // Si buffer mais pas de fichier sur disque (relance, import boutique) : écrire en fichier temporaire pour ffmpeg
        if ((!filePath || !fs.existsSync(filePath)) && vid.buffer && Buffer.isBuffer(vid.buffer) && vid.buffer.length > 0) {
            const tempExt = (vid.mimetype && vid.mimetype.includes('webm')) ? '.webm' : '.mp4';
            const tempPath = path.join(uploadDir, `video_temp_${Date.now()}_${i}${tempExt}`);
            try {
                fs.writeFileSync(tempPath, vid.buffer);
                vid.path = tempPath;
                filePath = tempPath;
                vid.size = vid.size ?? vid.buffer.length;
                if (networkName.toLowerCase() === 'whatsapp') {
                    console.log(`[mediaAdapt] Vidéo ${i + 1}: buffer écrit en temp pour compression ${networkName}`);
                }
            } catch (e) {
                console.warn(`[mediaAdapt] Impossible d'écrire la vidéo ${i + 1} en temp:`, e.message);
                continue;
            }
        }
        if (!filePath || !fs.existsSync(filePath)) continue;

        let currentPath = filePath;
        const ext = path.extname(filePath) || '.mp4';

        if (maxDuration != null && Number.isFinite(maxDuration)) {
            const duration = await getVideoDurationSeconds(currentPath);
            if (duration != null && duration > maxDuration) {
                const trimmedPath = path.join(uploadDir, `trimmed_${Date.now()}_${i}${ext}`);
                const trimmed = await trimVideoToDuration(currentPath, trimmedPath, maxDuration);
                if (trimmed) {
                    currentPath = trimmedPath;
                    vid.path = trimmedPath;
                    try {
                        vid.buffer = fs.readFileSync(trimmedPath);
                    } catch (e) {
                        delete vid.buffer;
                    }
                    vid.size = fs.statSync(trimmedPath).size;
                    adaptedCount++;
                }
            }
        }

        if (maxSize != null && Number.isFinite(maxSize)) {
            const fileSize = vid.size != null ? vid.size : (fs.existsSync(currentPath) ? fs.statSync(currentPath).size : 0);
            if (fileSize > maxSize) {
                const compressedPath = path.join(uploadDir, `compressed_${Date.now()}_${i}.mp4`);
                const aggressivePath = path.join(uploadDir, `compressed_aggr_${Date.now()}_${i}.mp4`);
                let compressed = await compressVideoToMaxSize(currentPath, compressedPath, maxSize);
                let finalPath = compressedPath;
                if (!compressed) {
                    compressed = await compressVideoToMaxSizeAggressive(currentPath, aggressivePath, maxSize);
                    if (compressed) {
                        try { fs.unlinkSync(compressedPath); } catch (_) {}
                        finalPath = aggressivePath;
                    }
                }
                if (compressed) {
                    vid.path = finalPath;
                    try {
                        vid.buffer = fs.readFileSync(finalPath);
                    } catch (e) {
                        delete vid.buffer;
                    }
                    vid.size = fs.statSync(finalPath).size;
                    adaptedCount++;
                    console.log(`[mediaAdapt] Vidéo ${i + 1} compressée pour ${networkName} (max ${(maxSize / 1024 / 1024).toFixed(0)} Mo)`);
                } else {
                    // Dernière tentative : trim + ultra-compression pour ne jamais ignorer un média
                    console.warn(`[mediaAdapt] Vidéo ${i + 1} trop volumineuse (${(fileSize / 1024 / 1024).toFixed(2)} Mo): tentative trim + ultra-compression pour ${networkName}...`);
                    const duration = await getVideoDurationSeconds(currentPath) || 60;
                    const trimDurations = duration > 30 ? [60, 45, 30] : [Math.min(30, Math.floor(duration))];
                    let lastResortOk = false;
                    for (const trimSec of trimDurations) {
                        if (trimSec > duration) continue;
                        const trimPath = path.join(uploadDir, `trim_lastresort_${Date.now()}_${i}.mp4`);
                        const ultraPath = path.join(uploadDir, `compressed_ultra_${Date.now()}_${i}.mp4`);
                        try {
                            const trimmed = await trimVideoToDuration(currentPath, trimPath, trimSec);
                            if (!trimmed || !fs.existsSync(trimPath)) continue;
                            const ultraBps = Math.max(50000, Math.floor((maxSize * 0.85 * 8) / trimSec));
                            await execFileAsync(getFfmpegPath(), [
                                '-y', '-i', trimPath,
                                '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-b:v', String(ultraBps), '-vf', 'scale=320:-2',
                                '-c:a', 'aac', '-b:a', '32k', '-ac', '1',
                                '-movflags', '+faststart',
                                ultraPath
                            ], { timeout: 300000 });
                            try { fs.unlinkSync(trimPath); } catch (_) {}
                            if (fs.existsSync(ultraPath) && fs.statSync(ultraPath).size <= maxSize) {
                                vid.path = ultraPath;
                                try { vid.buffer = fs.readFileSync(ultraPath); } catch (_) { delete vid.buffer; }
                                vid.size = fs.statSync(ultraPath).size;
                                adaptedCount++;
                                lastResortOk = true;
                                console.log(`[mediaAdapt] Vidéo ${i + 1} : trim ${trimSec}s + compression → livrable pour ${networkName}`);
                                break;
                            }
                            try { fs.unlinkSync(ultraPath); } catch (_) {}
                        } catch (_) {
                            try { fs.unlinkSync(trimPath); } catch (_) {}
                            try { fs.unlinkSync(ultraPath); } catch (_) {}
                        }
                    }
                    if (!lastResortOk) {
                        processedContent.videos.splice(i, 1);
                        console.warn(`[mediaAdapt] Vidéo ${i + 1} : toutes les tentatives de compression ont échoué, retirée`);
                    }
                }
            }
        }
    }
    if (adaptedCount > 0) {
        console.log(`[mediaAdapt] ${adaptedCount} vidéo(s) adaptée(s) (durée/taille) pour ${networkName}`);
    }
    return { adaptedCount };
}

// --- Audio : compression pour respecter maxSize (ffmpeg) ---
async function getAudioDurationSeconds(filePath) {
    if (!filePath || !fs.existsSync(filePath)) return null;
    try {
        const { stdout } = await execFileAsync(getFfprobePath(), [
            '-v', 'error', '-show_entries', 'format=duration',
            '-of', 'default=noprint_wrappers=1:nokey=1', filePath
        ], { timeout: 10000 });
        const d = parseFloat(stdout.trim());
        return Number.isFinite(d) ? d : null;
    } catch (e) {
        return null;
    }
}

/**
 * Ré-encode l'audio pour respecter maxSize (bitrate réduit). Écrase ou écrit dans outputPath.
 * @param {string} inputPath - Chemin source
 * @param {string} outputPath - Chemin sortie
 * @param {number} maxSizeBytes - Taille max en octets
 * @returns {Promise<boolean>}
 */
async function compressAudioToMaxSize(inputPath, outputPath, maxSizeBytes) {
    if (!inputPath || !fs.existsSync(inputPath) || !Number.isFinite(maxSizeBytes) || maxSizeBytes <= 0) return false;
    try {
        const duration = await getAudioDurationSeconds(inputPath);
        // Bitrate cible (bps) pour tenir dans maxSize : maxSize * 8 / duration_sec. Cap 128k max, 32k min.
        const targetBps = duration && duration > 0
            ? Math.min(128000, Math.max(32000, Math.floor((maxSizeBytes * 0.95) * 8 / duration)))
            : 96000;
        await execFileAsync(getFfmpegPath(), [
            '-y', '-i', inputPath, '-b:a', String(targetBps), '-ac', '1', '-ar', '44100', outputPath
        ], { timeout: 120000 });
        return fs.existsSync(outputPath);
    } catch (e) {
        console.warn('[mediaAdapt] compressAudioToMaxSize:', e.message);
        return false;
    }
}

/**
 * Convertit un fichier audio en OGG/Opus (requis pour messages vocaux WhatsApp jouables).
 * @param {string} inputPath - Chemin source
 * @param {string} outputPath - Chemin sortie (.ogg)
 * @returns {Promise<boolean>}
 */
async function convertAudioToOggOpus(inputPath, outputPath) {
    if (!inputPath || !fs.existsSync(inputPath)) return false;
    try {
        await execFileAsync(getFfmpegPath(), [
            '-y', '-i', inputPath,
            '-c:a', 'libopus',
            '-b:a', '64k',
            '-vbr', 'on',
            '-compression_level', '10',
            outputPath
        ], { timeout: 60000 });
        return fs.existsSync(outputPath);
    } catch (e) {
        console.warn('[mediaAdapt] convertAudioToOggOpus:', e.message);
        return false;
    }
}

/**
 * Adapte les audios du contenu pour un réseau : conversion OGG/Opus pour WhatsApp, compression pour maxSize.
 * @param {Object} processedContent - { audios: [{ path, buffer, ... }], ... }
 * @param {string} networkName - Nom du réseau
 * @param {boolean} autoAdapt - Si false, ne pas adapter
 * @returns {Promise<{ adaptedCount: number }>}
 */
async function adaptContentAudiosForNetwork(processedContent, networkName, autoAdapt = true) {
    if (!autoAdapt || !processedContent.audios || processedContent.audios.length === 0) return { adaptedCount: 0 };
    const ok = await checkFfmpegAvailable();
    if (!ok) return { adaptedCount: 0 };

    let maxSize = null;
    try {
        const constraintsService = require('./constraintsService');
        const c = constraintsService.getNetworkConstraints(networkName);
        maxSize = c?.audios?.maxSize ?? null;
    } catch (e) {
        maxSize = null;
    }
    if (maxSize == null || !Number.isFinite(maxSize)) return { adaptedCount: 0 };

    const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

    const isWhatsApp = networkName.toLowerCase() === 'whatsapp';
    let adaptedCount = 0;

    for (let i = 0; i < processedContent.audios.length; i++) {
        const aud = processedContent.audios[i];
        const filePath = aud.path && path.isAbsolute(aud.path) ? aud.path : (aud.path ? path.join(uploadDir, aud.path) : null);
        if (!filePath || !fs.existsSync(filePath)) continue;

        let currentPath = filePath;
        const ext = path.extname(filePath).toLowerCase();

        // WhatsApp : convertir en OGG/Opus pour messages vocaux jouables (sendAudioAsVoice)
        if (isWhatsApp && ext !== '.ogg') {
            const oggPath = path.join(uploadDir, `wa_voice_${Date.now()}_${i}.ogg`);
            if (await convertAudioToOggOpus(currentPath, oggPath)) {
                aud.path = oggPath;
                aud.mimetype = 'audio/ogg';
                try {
                    aud.buffer = fs.readFileSync(oggPath);
                } catch (e) {
                    delete aud.buffer;
                }
                currentPath = oggPath;
                adaptedCount++;
            }
        }

        const currentSize = aud.buffer?.length ?? (fs.existsSync(currentPath) ? fs.statSync(currentPath).size : 0);
        if (currentSize <= maxSize) continue;

        const outExt = isWhatsApp ? '.ogg' : (ext || '.ogg');
        const compressedPath = path.join(uploadDir, `compressed_audio_${Date.now()}_${i}${outExt}`);
        const okCompress = await compressAudioToMaxSize(currentPath, compressedPath, maxSize, { useOpus: isWhatsApp });
        if (okCompress) {
            aud.path = compressedPath;
            if (isWhatsApp) aud.mimetype = 'audio/ogg';
            try {
                aud.buffer = fs.readFileSync(compressedPath);
            } catch (e) {
                delete aud.buffer;
            }
            adaptedCount++;
        }
    }
    if (adaptedCount > 0) {
        console.log(`[mediaAdapt] ${adaptedCount} audio(s) adapté(s) pour ${networkName}${isWhatsApp ? ' (OGG/Opus pour voix)' : ''}`);
    }
    return { adaptedCount };
}

// --- Documents : compression pour respecter maxSize (images uniquement, via sharp) ---
const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);
const IMAGE_MIMES = /^image\/(jpeg|png|gif|webp)$/i;

/**
 * Compresse un document de type image pour respecter maxSize (sharp).
 * @param {Buffer} buffer - Contenu du fichier
 * @param {number} maxSizeBytes - Taille max en octets
 * @param {string} mimeType - Type MIME
 * @returns {Promise<{ buffer: Buffer, mimetype: string }|null>}
 */
async function compressDocumentImageToMaxSize(buffer, maxSizeBytes, mimeType = 'image/jpeg') {
    if (!sharp || !buffer || !Buffer.isBuffer(buffer) || buffer.length <= maxSizeBytes) return null;
    try {
        let outBuffer = await sharp(buffer).jpeg({ quality: 85 }).toBuffer();
        if (outBuffer.length <= maxSizeBytes) return { buffer: outBuffer, mimetype: 'image/jpeg' };
        let quality = 75;
        while (quality >= 20 && outBuffer.length > maxSizeBytes) {
            outBuffer = await sharp(buffer).jpeg({ quality }).toBuffer();
            quality -= 15;
        }
        if (outBuffer.length > maxSizeBytes) {
            const meta = await sharp(buffer).metadata();
            const w = meta.width || 800;
            const h = meta.height || 600;
            const scale = Math.sqrt(maxSizeBytes / outBuffer.length);
            const newW = Math.max(100, Math.round(w * scale));
            const newH = Math.max(100, Math.round(h * scale));
            outBuffer = await sharp(buffer).resize(newW, newH).jpeg({ quality: 70 }).toBuffer();
        }
        return { buffer: outBuffer, mimetype: 'image/jpeg' };
    } catch (e) {
        console.warn('[mediaAdapt] compressDocumentImageToMaxSize:', e.message);
        return null;
    }
}

/**
 * Adapte les documents du contenu pour un réseau : compression des documents image pour respecter maxSize.
 * Les autres types (PDF, DOC, etc.) ne sont pas compressés (contraintes déjà appliquées par filtrage).
 * @param {Object} processedContent - { documents: [{ path, buffer, mimetype, name, ... }], ... }
 * @param {string} networkName - Nom du réseau
 * @param {boolean} autoAdapt - Si false, ne pas adapter
 * @returns {Promise<{ adaptedCount: number }>}
 */
async function adaptContentDocumentsForNetwork(processedContent, networkName, autoAdapt = true) {
    if (!autoAdapt || !processedContent.documents || processedContent.documents.length === 0) return { adaptedCount: 0 };
    if (!canAdaptImages()) return { adaptedCount: 0 };

    let maxSize = null;
    try {
        const constraintsService = require('./constraintsService');
        const c = constraintsService.getNetworkConstraints(networkName);
        maxSize = c?.documents?.maxSize ?? null;
    } catch (e) {
        maxSize = null;
    }
    if (maxSize == null || !Number.isFinite(maxSize)) return { adaptedCount: 0 };

    let adaptedCount = 0;
    for (let i = 0; i < processedContent.documents.length; i++) {
        const doc = processedContent.documents[i];
        const buf = doc.buffer && Buffer.isBuffer(doc.buffer) ? doc.buffer : null;
        if (!buf || buf.length <= maxSize) continue;

        const ext = path.extname((doc.name || doc.originalname || '').toLowerCase()) || '';
        const mime = (doc.mimetype || doc.mime_type || '').toLowerCase();
        const isImage = IMAGE_EXTENSIONS.has(ext) || IMAGE_MIMES.test(mime);
        if (!isImage) continue;

        const result = await compressDocumentImageToMaxSize(buf, maxSize, mime);
        if (result) {
            doc.buffer = result.buffer;
            doc.mimetype = doc.mimetype || result.mimetype;
            adaptedCount++;
        }
    }
    if (adaptedCount > 0) {
        console.log(`[mediaAdapt] ${adaptedCount} document(s) image compressé(s) pour ${networkName} (max ${(maxSize / 1024 / 1024).toFixed(1)} Mo)`);
    }
    return { adaptedCount };
}

/**
 * Adapte un seul média pour WhatsApp (retry après échec upload).
 * Utilisé quand l'API WhatsApp rejette le fichier (taille, format).
 */
async function adaptSingleMediaForWhatsAppRetry(media, type) {
    const WHA_MAX = { image: 5 * 1024 * 1024, video: 16 * 1024 * 1024, audio: 16 * 1024 * 1024 };
    const maxSize = WHA_MAX[type];
    if (!maxSize) return null;
    const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
    try {
        if (type === 'image' && (media.buffer || media.path)) {
            let buf = media.buffer;
            if (!buf && media.path) {
                const p = path.isAbsolute(media.path) ? media.path : path.join(uploadDir, media.path);
                if (fs.existsSync(p)) buf = fs.readFileSync(p);
            }
            if (!buf || !Buffer.isBuffer(buf)) return null;
            const fallback = await adaptImageWhatsAppFallback(buf);
            return fallback ? { ...media, buffer: fallback.buffer, mimetype: fallback.mimetype } : null;
        }
        if (type === 'video' && media.path) {
            const inputPath = path.isAbsolute(media.path) ? media.path : path.join(uploadDir, media.path);
            if (!fs.existsSync(inputPath)) return null;
            const outPath = path.join(uploadDir, `wa_retry_${Date.now()}.mp4`);
            const ok = await compressVideoToMaxSize(inputPath, outPath, maxSize)
                || await compressVideoToMaxSizeAggressive(inputPath, outPath, maxSize);
            if (!ok) return null;
            return { ...media, path: outPath, buffer: null, size: fs.statSync(outPath).size };
        }
        if (type === 'audio' && media.path) {
            const inputPath = path.isAbsolute(media.path) ? media.path : path.join(uploadDir, media.path);
            if (!fs.existsSync(inputPath)) return null;
            const ext = path.extname(inputPath) || '.ogg';
            const outPath = path.join(uploadDir, `wa_retry_audio_${Date.now()}${ext}`);
            const ok = await compressAudioToMaxSize(inputPath, outPath, maxSize);
            if (!ok) return null;
            return { ...media, path: outPath, buffer: null };
        }
    } catch (e) {
        console.warn('[mediaAdapt] adaptSingleMediaForWhatsAppRetry:', e.message);
    }
    return null;
}

/**
 * Vérifie qu'un buffer est une image valide (sharp peut en lire les métadonnées).
 * Utile après récupération depuis une URL (relance) pour éviter d'envoyer du HTML à Instagram.
 * @param {Buffer} buffer
 * @returns {Promise<boolean>}
 */
async function validateImageBuffer(buffer) {
    if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) return false;
    if (!sharp) return true; // pas de sharp → on ne peut pas valider, on suppose ok
    try {
        const meta = await sharp(buffer).metadata();
        const w = meta.width || 0;
        const h = meta.height || 0;
        return w > 0 && h > 0;
    } catch (_) {
        return false;
    }
}

module.exports = {
    canAdaptImages,
    imageNeedsAdaptation,
    adaptImage,
    adaptContentImagesForNetwork,
    adaptSingleMediaForWhatsAppRetry,
    validateImageBuffer,
    extractFrameFromVideo,
    canTrimVideos,
    getVideoDurationSeconds,
    getVideoDimensions,
    trimVideoToDuration,
    adaptContentVideosForNetwork,
    adaptContentAudiosForNetwork,
    adaptContentDocumentsForNetwork,
    getAudioDurationSeconds,
    compressAudioToMaxSize,
    convertAudioToOggOpus,
    IMAGE_ADAPT_CONSTRAINTS
};
