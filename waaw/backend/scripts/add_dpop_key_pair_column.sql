-- =============================================
-- Script SQL : colonne DPoP pour Bluesky OAuth
-- Table: user_social_connections
-- Description: Stocke la paire de clés DPoP (chiffrée) pour les tokens Bluesky OAuth (DPoP-bound).
-- Obligatoire pour utiliser la connexion Bluesky en OAuth (BLUESKY_OAUTH=1).
-- =============================================

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID(N'[dbo].[user_social_connections]')
    AND name = 'dpop_key_pair_encrypted'
)
BEGIN
    ALTER TABLE [dbo].[user_social_connections]
    ADD dpop_key_pair_encrypted NVARCHAR(MAX) NULL;
    PRINT 'Colonne dpop_key_pair_encrypted ajoutée.';
END
ELSE
    PRINT 'Colonne dpop_key_pair_encrypted existe déjà.';
GO
