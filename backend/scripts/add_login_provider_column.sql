-- =============================================
-- Script SQL : colonne login_provider pour Instagram (Instagram Login vs Facebook Login)
-- Table: user_social_connections
-- Description: Permet de distinguer une connexion Instagram via Instagram Login
--              vs Facebook Login (pour activer la suppression de posts via API).
-- =============================================

PRINT 'Début de la migration login_provider...';
GO

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID(N'[dbo].[user_social_connections]')
    AND name = 'login_provider'
)
BEGIN
    ALTER TABLE [dbo].[user_social_connections]
    ADD login_provider NVARCHAR(50) NULL;

    PRINT '✓ Colonne login_provider ajoutée avec succès';
END
ELSE
BEGIN
    PRINT 'ℹ Colonne login_provider existe déjà';
END
GO

PRINT 'Migration login_provider terminée.';
GO
