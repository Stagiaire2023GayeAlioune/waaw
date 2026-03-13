const { query } = require('../config/database');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');

/**
 * Service de gestion des médias
 * Conforme au cahier des charges Section 5.3
 * - Upload depuis device
 * - Sélection depuis SQL Server
 */
class MediaService {
    constructor() {
        this.uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads');
        this.ensureUploadDir();
    }
    
    /**
     * Crée le répertoire d'upload s'il n'existe pas
     */
    ensureUploadDir() {
        if (!fs.existsSync(this.uploadDir)) {
            fs.mkdirSync(this.uploadDir, { recursive: true });
        }
    }
    
    /**
     * Upload un fichier depuis le device
     * @param {Object} file - Fichier uploadé (multer ou similaire)
     * @param {number} userId - ID de l'utilisateur
     * @returns {Promise<Object>} - Informations du fichier sauvegardé
     */
    async uploadFile(file, userId) {
        try {
            const fileExtension = path.extname(file.originalname);
            const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}${fileExtension}`;
            const filePath = path.join(this.uploadDir, fileName);
            
            // Sauvegarder le fichier
            if (file.buffer) {
                fs.writeFileSync(filePath, file.buffer);
            } else if (file.path) {
                fs.copyFileSync(file.path, filePath);
            } else {
                throw new Error('Format de fichier non supporté');
            }
            
            // Obtenir les métadonnées
            const stats = fs.statSync(filePath);
            const mediaType = this.detectMediaType(fileExtension);
            
            // Sauvegarder dans la base de données
            const result = await query(
                `INSERT INTO media_library 
                 (user_id, file_name, file_path, file_size, file_type, media_type, source, created_at, updated_at)
                 OUTPUT INSERTED.id
                 VALUES (@userId, @fileName, @filePath, @fileSize, @fileType, @mediaType, 'upload', GETDATE(), GETDATE())`,
                {
                    userId: userId,
                    fileName: file.originalname,
                    filePath: filePath,
                    fileSize: stats.size,
                    fileType: file.mimetype || this.getMimeType(fileExtension),
                    mediaType: mediaType
                }
            );
            
            const mediaId = result.recordset[0].id;
            
            return {
                id: mediaId,
                fileName: file.originalname,
                filePath: filePath,
                fileSize: stats.size,
                fileType: file.mimetype || this.getMimeType(fileExtension),
                mediaType: mediaType,
                url: `/api/media/${mediaId}` // URL pour accéder au fichier
            };
            
        } catch (error) {
            console.error('Erreur lors de l\'upload:', error);
            throw error;
        }
    }
    
    /**
     * Récupère les médias depuis SQL Server (table existante)
     * Conforme au cahier des charges Section 5.3
     * @param {number} userId - ID de l'utilisateur
     * @param {Object} filters - Filtres (type, date, etc.)
     * @returns {Promise<Array>} - Liste des médias
     */
    async getMediaFromSQLServer(userId, filters = {}) {
        try {
            let sqlQuery = `
                SELECT 
                    id,
                    file_name,
                    file_path,
                    file_size,
                    file_type,
                    media_type,
                    source,
                    sql_server_id,
                    sql_server_table,
                    created_at
                FROM media_library
                WHERE source = 'sql_server'
            `;
            
            const params = {};
            
            // Filtres optionnels
            if (filters.mediaType) {
                sqlQuery += ' AND media_type = @mediaType';
                params.mediaType = filters.mediaType;
            }
            
            if (filters.sqlServerTable) {
                sqlQuery += ' AND sql_server_table = @sqlServerTable';
                params.sqlServerTable = filters.sqlServerTable;
            }
            
            sqlQuery += ' ORDER BY created_at DESC';
            
            if (filters.limit) {
                sqlQuery += ` OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`;
                params.offset = filters.offset || 0;
                params.limit = filters.limit;
            }
            
            const result = await query(sqlQuery, params);
            
            return result.recordset.map(row => ({
                id: row.id,
                fileName: row.file_name,
                filePath: row.file_path,
                fileSize: row.file_size,
                fileType: row.file_type,
                mediaType: row.media_type,
                source: row.source,
                sqlServerId: row.sql_server_id,
                sqlServerTable: row.sql_server_table,
                createdAt: row.created_at,
                url: `/api/media/${row.id}`
            }));
            
        } catch (error) {
            console.error('Erreur lors de la récupération des médias SQL:', error);
            throw error;
        }
    }
    
    /**
     * Synchronise les médias depuis une table SQL Server existante
     * @param {string} tableName - Nom de la table SQL Server
     * @param {string} idColumn - Colonne ID
     * @param {string} pathColumn - Colonne chemin fichier
     * @param {number} userId - ID de l'utilisateur
     */
    async syncMediaFromSQLTable(tableName, idColumn, pathColumn, userId) {
        try {
            // Récupérer les médias depuis la table SQL Server
            const sqlQuery = `
                SELECT ${idColumn} as id, ${pathColumn} as file_path
                FROM ${tableName}
                WHERE ${pathColumn} IS NOT NULL
            `;
            
            const result = await query(sqlQuery);
            
            // Insérer dans media_library
            for (const row of result.recordset) {
                const filePath = row.file_path;
                const fileName = path.basename(filePath);
                const fileExtension = path.extname(fileName);
                const mediaType = this.detectMediaType(fileExtension);
                
                // Vérifier si déjà synchronisé
                const existing = await query(
                    `SELECT id FROM media_library 
                     WHERE sql_server_id = @sqlServerId AND sql_server_table = @tableName`,
                    {
                        sqlServerId: row.id,
                        tableName: tableName
                    }
                );
                
                if (existing.recordset.length === 0) {
                    await query(
                        `INSERT INTO media_library 
                         (user_id, file_name, file_path, file_type, media_type, source, sql_server_id, sql_server_table, created_at, updated_at)
                         VALUES (@userId, @fileName, @filePath, @fileType, @mediaType, 'sql_server', @sqlServerId, @tableName, GETDATE(), GETDATE())`,
                        {
                            userId: userId,
                            fileName: fileName,
                            filePath: filePath,
                            fileType: this.getMimeType(fileExtension),
                            mediaType: mediaType,
                            sqlServerId: row.id,
                            tableName: tableName
                        }
                    );
                }
            }
            
            return { synced: result.recordset.length };
            
        } catch (error) {
            console.error('Erreur lors de la synchronisation:', error);
            throw error;
        }
    }
    
    /**
     * Détecte le type de média selon l'extension
     */
    detectMediaType(extension) {
        const ext = extension.toLowerCase();
        const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp'];
        const videoExtensions = ['.mp4', '.mov', '.avi', '.mkv', '.webm', '.flv'];
        
        if (imageExtensions.includes(ext)) {
            return 'image';
        } else if (videoExtensions.includes(ext)) {
            return 'video';
        }
        return 'other';
    }
    
    /**
     * Obtient le MIME type selon l'extension
     */
    getMimeType(extension) {
        const mimeTypes = {
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.png': 'image/png',
            '.gif': 'image/gif',
            '.webp': 'image/webp',
            '.mp4': 'video/mp4',
            '.mov': 'video/quicktime',
            '.avi': 'video/x-msvideo',
            '.mkv': 'video/x-matroska',
            '.webm': 'video/webm'
        };
        
        return mimeTypes[extension.toLowerCase()] || 'application/octet-stream';
    }
    
    /**
     * Récupère un média par ID
     */
    async getMediaById(mediaId) {
        try {
            const result = await query(
                `SELECT * FROM media_library WHERE id = @mediaId`,
                { mediaId: mediaId }
            );
            
            if (result.recordset.length === 0) {
                return null;
            }
            
            const row = result.recordset[0];
            return {
                id: row.id,
                fileName: row.file_name,
                filePath: row.file_path,
                fileSize: row.file_size,
                fileType: row.file_type,
                mediaType: row.media_type,
                source: row.source,
                url: `/api/media/${row.id}`
            };
            
        } catch (error) {
            console.error('Erreur lors de la récupération du média:', error);
            throw error;
        }
    }
}

module.exports = new MediaService();

