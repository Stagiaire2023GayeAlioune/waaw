-- =============================================
-- Diagnostic : exécuter sur la base qui contient All_User
-- pour adapter la vue [users] et les triggers (RoleU admin, statutU, statutDel).
-- =============================================

-- 1) Structure de la table All_User (colonnes, types)
SELECT 
    c.name AS colonne,
    t.name AS type_sql,
    c.max_length,
    c.is_nullable
FROM sys.columns c
JOIN sys.types t ON c.user_type_id = t.user_type_id
WHERE c.object_id = OBJECT_ID(N'[dbo].[All_User]')
ORDER BY c.column_id;

-- 2) Table Role : tous les rôles (pour identifier l’id du rôle Admin)
IF OBJECT_ID(N'[dbo].[Role]', 'U') IS NOT NULL
BEGIN
    SELECT * FROM [dbo].[Role] ORDER BY 1;
END
ELSE
    PRINT 'Table [dbo].[Role] introuvable.';

-- 4) Valeurs de RoleU présentes dans All_User
SELECT DISTINCT [RoleU] AS role_u, COUNT(*) AS nb_utilisateurs
FROM [dbo].[All_User]
GROUP BY [RoleU]
ORDER BY [RoleU];

-- 5) Valeurs de statutU (actif / inactif)
SELECT DISTINCT [statutU] AS statut_u, COUNT(*) AS nb_utilisateurs
FROM [dbo].[All_User]
GROUP BY [statutU]
ORDER BY [statutU];

-- 6) Valeurs de statutDel (suppression logique)
SELECT DISTINCT [statutDel] AS statut_del, COUNT(*) AS nb_utilisateurs
FROM [dbo].[All_User]
GROUP BY [statutDel]
ORDER BY [statutDel];

-- 6) Exemple : 5 lignes All_User (pour vérifier les libellés des rôles si jointure possible)
SELECT TOP 5
    u.[idAUt],
    u.[emailUt],
    u.[nom_completU],
    u.[RoleU],
    u.[statutU],
    u.[statutDel],
    u.[dateUt]
FROM [dbo].[All_User] u
ORDER BY u.[idAUt];

-- 8) Si Role existe : jointure All_User + Role pour voir le libellé du rôle par utilisateur
IF OBJECT_ID(N'[dbo].[Role]', 'U') IS NOT NULL
BEGIN
    SELECT TOP 10
        u.[idAUt],
        u.[nom_completU],
        u.[RoleU],
        r.*
    FROM [dbo].[All_User] u
    LEFT JOIN [dbo].[Role] r ON r.[Id] = u.[RoleU]
    ORDER BY u.[idAUt];
END

-- 9) Vérifier si idAUt est IDENTITY (pour les INSERT)
SELECT 
    c.name AS colonne,
    COLUMNPROPERTY(c.object_id, c.name, 'IsIdentity') AS is_identity
FROM sys.columns c
WHERE c.object_id = OBJECT_ID(N'[dbo].[All_User]')
  AND c.name = N'idAUt';

GO
