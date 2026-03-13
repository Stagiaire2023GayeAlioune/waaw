/**
 * Chemins configurables pour ffmpeg / ffprobe (déploiement).
 * - Chemin relatif (ex: waaw/ffmpeg-8.0.1-essentials_build/bin/ffmpeg.exe) : résolu depuis la racine du projet (parent du backend).
 * - Chemin absolu (ex: C:\ffmpeg\bin\ffmpeg.exe) : utilisé tel quel (pratique en production).
 * - Non défini : utilise "ffmpeg" / "ffprobe" (doivent être dans le PATH).
 */
const path = require('path');

/** Racine du projet (dossier qui contient Projet_Reseaux et waaw/) */
const projectRoot = path.join(__dirname, '..', '..', '..', '..');

function resolveFfmpegPath() {
    const env = process.env.FFMPEG_PATH;
    if (!env || typeof env !== 'string' || !env.trim()) {
        return null;
    }
    const trimmed = env.trim().replace(/\//g, path.sep);
    if (path.isAbsolute(trimmed)) {
        return trimmed;
    }
    return path.join(projectRoot, trimmed);
}

function getFfmpegPath() {
    const resolved = resolveFfmpegPath();
    if (resolved) return resolved;
    return 'ffmpeg';
}

function getFfprobePath() {
    const resolved = resolveFfmpegPath();
    if (resolved) {
        const dir = path.dirname(resolved);
        const name = process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
        return path.join(dir, name);
    }
    return 'ffprobe';
}

module.exports = { getFfmpegPath, getFfprobePath };
