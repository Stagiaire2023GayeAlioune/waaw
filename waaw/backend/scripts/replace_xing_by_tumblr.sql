-- =============================================
-- Remplacement de XING par Tumblr dans social_networks
-- À exécuter sur SQL Server après avoir remplacé XING par Tumblr dans l'application
-- =============================================

-- 1. Remplacer XING par Tumblr (conserve l'id pour garder les liaisons FK)
IF EXISTS (SELECT 1 FROM [dbo].[social_networks] WHERE [name] = 'xing')
BEGIN
    UPDATE [dbo].[social_networks]
    SET [name] = 'tumblr',
        [display_name] = 'Tumblr'
    WHERE [name] = 'xing';
    PRINT 'Réseau XING remplacé par Tumblr (même id conservé).';
END
ELSE
BEGIN
    PRINT 'Aucune ligne xing trouvée dans social_networks.';
END
GO

-- 2. Ajouter Tumblr s'il n'existe pas (cas où XING n'était pas en base)
IF NOT EXISTS (SELECT 1 FROM [dbo].[social_networks] WHERE [name] = 'tumblr')
BEGIN
    INSERT INTO [dbo].[social_networks] ([name], [display_name], [is_active])
    VALUES ('tumblr', 'Tumblr', 1);
    PRINT 'Réseau Tumblr ajouté.';
END
ELSE
BEGIN
    UPDATE [dbo].[social_networks]
    SET [display_name] = 'Tumblr', [is_active] = 1
    WHERE [name] = 'tumblr';
    PRINT 'Réseau Tumblr déjà présent, mis à jour (actif).';
END
GO
