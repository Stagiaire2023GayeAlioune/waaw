-- =============================================
-- Migration déploiement : ajouter updated_at à All_User
-- À exécuter sur la base du site si l'Interface Réseaux Sociaux
-- utilise la table All_User (option A du document DEPLOIEMENT_TABLE_USER_COMPARAISON.md).
-- =============================================

IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID(N'[dbo].[All_User]')
    AND name = 'updated_at'
)
BEGIN
    ALTER TABLE [dbo].[All_User]
    ADD updated_at DATETIME2 NULL;
    PRINT 'Colonne updated_at ajoutée à All_User.';
END
ELSE
BEGIN
    PRINT 'La colonne updated_at existe déjà dans All_User.';
END
GO
