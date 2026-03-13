-- =============================================
-- Migration : WeChat → LinkedIn
-- Remplace le réseau WeChat par LinkedIn dans social_networks.
-- Les tables user_social_connections et publication_networks référencent
-- social_network_id ; en mettant à jour name et display_name (sans changer id),
-- les références restent valides.
-- =============================================

UPDATE [dbo].[social_networks]
SET [name] = 'linkedin',
    [display_name] = 'LinkedIn'
WHERE [name] = 'wechat';

IF @@ROWCOUNT > 0
    PRINT 'Réseau wechat remplacé par linkedin dans social_networks.';
ELSE
    PRINT 'Aucune ligne wechat trouvée. Vérifiez que LinkedIn est présent (voir SCRIPTS_SQL.md, insertion des réseaux).';
GO
