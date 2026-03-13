-- =============================================
-- Remplacement de Reddit par XING dans social_networks
-- À exécuter sur SQL Server après avoir remplacé Reddit par XING dans l'application
-- =============================================

-- 1. Désactiver Reddit (ne plus l'afficher dans l'app)
IF EXISTS (SELECT 1 FROM [dbo].[social_networks] WHERE [name] = 'reddit')
BEGIN
    UPDATE [dbo].[social_networks]
    SET [is_active] = 0,
        [display_name] = 'Reddit (désactivé)'
    WHERE [name] = 'reddit';
    PRINT 'Réseau Reddit désactivé (is_active=0).';
END
ELSE
BEGIN
    PRINT 'Aucune ligne reddit trouvée dans social_networks.';
END
GO

-- 2. Ajouter XING s'il n'existe pas
IF NOT EXISTS (SELECT 1 FROM [dbo].[social_networks] WHERE [name] = 'xing')
BEGIN
    INSERT INTO [dbo].[social_networks] ([name], [display_name], [is_active])
    VALUES ('xing', 'XING', 1);
    PRINT 'Réseau XING ajouté.';
END
ELSE
BEGIN
    UPDATE [dbo].[social_networks]
    SET [display_name] = 'XING', [is_active] = 1
    WHERE [name] = 'xing';
    PRINT 'Réseau XING déjà présent, mis à jour (actif).';
END
GO
