-- =============================================
-- Ajouter Bluesky dans social_networks (si absent)
-- À exécuter sur SQL Server pour activer Bluesky dans l'app
-- =============================================

IF NOT EXISTS (SELECT 1 FROM [dbo].[social_networks] WHERE [name] = 'bluesky')
BEGIN
    INSERT INTO [dbo].[social_networks] ([name], [display_name], [is_active])
    VALUES ('bluesky', 'Bluesky', 1);
    PRINT 'Réseau Bluesky ajouté.';
END
ELSE
BEGIN
    UPDATE [dbo].[social_networks]
    SET [display_name] = 'Bluesky', [is_active] = 1
    WHERE [name] = 'bluesky';
    PRINT 'Réseau Bluesky déjà présent, mis à jour (actif).';
END
GO
