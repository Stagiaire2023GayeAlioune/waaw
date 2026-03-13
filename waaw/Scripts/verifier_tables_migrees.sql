-- Vérification des tables et de la vue créées pour l'interface réseaux sociaux

SELECT 
    o.name AS nom_objet,
    CASE o.type 
        WHEN 'U' THEN 'Table'
        WHEN 'V' THEN 'Vue'
    END AS type_objet,
    'Présent' AS statut
FROM sys.objects o
WHERE o.type IN ('U', 'V')
  AND o.name IN (
    'users',
    'All_User',
    'social_networks',
    'user_social_connections',
    'publications',
    'publication_media',
    'publication_networks',
    'publication_analytics',
    'media_library',
    'admin_actions'
  )
ORDER BY 
  CASE WHEN o.name = 'users' THEN 0 WHEN o.name = 'All_User' THEN 1 ELSE 2 END,
  o.name;

GO

-- =============================================
-- Vérification de l'insertion initiale des réseaux (social_networks)
-- =============================================

SELECT 
    [id],
    [name],
    [display_name],
    [is_active],
    [created_at]
FROM [dbo].[social_networks]
ORDER BY [id];
