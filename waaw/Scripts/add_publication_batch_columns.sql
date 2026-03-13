-- =============================================
-- Script : Ajout des colonnes pour publication_batch
-- Date : 2026-01-26
-- Description : Ajoute publication_batch_id, post_index, total_posts pour gérer les publications multi-posts
-- =============================================

-- Vérifier et ajouter la colonne title si elle n'existe pas
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE object_id = OBJECT_ID(N'[dbo].[publications]') 
    AND name = 'title'
)
BEGIN
    ALTER TABLE [dbo].[publications]
    ADD [title] NVARCHAR(500) NULL;
    
    PRINT 'Colonne title ajoutée à la table publications';
END
ELSE
BEGIN
    PRINT 'Colonne title existe déjà';
END
GO

-- Ajouter publication_batch_id (UUID pour lier les posts d'un même batch)
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE object_id = OBJECT_ID(N'[dbo].[publications]') 
    AND name = 'publication_batch_id'
)
BEGIN
    ALTER TABLE [dbo].[publications]
    ADD [publication_batch_id] NVARCHAR(36) NULL;
    
    PRINT 'Colonne publication_batch_id ajoutée à la table publications';
END
ELSE
BEGIN
    PRINT 'Colonne publication_batch_id existe déjà';
END
GO

-- Ajouter post_index (numéro du post dans le batch : 1, 2, 3...)
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE object_id = OBJECT_ID(N'[dbo].[publications]') 
    AND name = 'post_index'
)
BEGIN
    ALTER TABLE [dbo].[publications]
    ADD [post_index] INT NULL;
    
    PRINT 'Colonne post_index ajoutée à la table publications';
END
ELSE
BEGIN
    PRINT 'Colonne post_index existe déjà';
END
GO

-- Ajouter total_posts (nombre total de posts dans le batch)
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE object_id = OBJECT_ID(N'[dbo].[publications]') 
    AND name = 'total_posts'
)
BEGIN
    ALTER TABLE [dbo].[publications]
    ADD [total_posts] INT NULL;
    
    PRINT 'Colonne total_posts ajoutée à la table publications';
END
ELSE
BEGIN
    PRINT 'Colonne total_posts existe déjà';
END
GO

-- Créer un index pour regrouper les posts d'un batch
IF NOT EXISTS (
    SELECT * FROM sys.indexes 
    WHERE name = 'idx_publications_batch' 
    AND object_id = OBJECT_ID(N'[dbo].[publications]')
)
BEGIN
    CREATE INDEX idx_publications_batch 
    ON [dbo].[publications]([publication_batch_id])
    WHERE [publication_batch_id] IS NOT NULL;
    
    PRINT 'Index idx_publications_batch créé';
END
ELSE
BEGIN
    PRINT 'Index idx_publications_batch existe déjà';
END
GO

-- Note : Les anciennes publications (sans publication_batch_id) restent compatibles
-- publication_batch_id = NULL signifie que c'est une publication unique (ancien format)

PRINT 'Migration terminée avec succès';
GO
