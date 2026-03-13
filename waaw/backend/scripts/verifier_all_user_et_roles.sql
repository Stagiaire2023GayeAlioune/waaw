
SELECT TOP 0 * FROM [dbo].[Role];

SELECT TOP 20 * FROM [dbo].[Role] ORDER BY 1;


SELECT * FROM [dbo].[Role] ORDER BY 1;


SELECT [RoleU], COUNT(*) AS nb_utilisateurs
FROM [dbo].[All_User]
GROUP BY [RoleU]
ORDER BY [RoleU];


SELECT [statutU], COUNT(*) AS nb_utilisateurs
FROM [dbo].[All_User]
GROUP BY [statutU]
ORDER BY [statutU];


SELECT [statutDel], COUNT(*) AS nb_utilisateurs
FROM [dbo].[All_User]
GROUP BY [statutDel]
ORDER BY [statutDel];


SELECT 
    c.name AS colonne,
    t.name AS type_sql,
    c.max_length,
    c.is_nullable
FROM sys.columns c
JOIN sys.types t ON c.user_type_id = t.user_type_id
WHERE c.object_id = OBJECT_ID(N'[dbo].[All_User]')
ORDER BY c.column_id;


SELECT 
    c.name AS colonne,
    t.name AS type_sql,
    c.max_length,
    c.is_nullable
FROM sys.columns c
JOIN sys.types t ON c.user_type_id = t.user_type_id
WHERE c.object_id = OBJECT_ID(N'[dbo].[Role]')
ORDER BY c.column_id;


SELECT 
    u.[RoleU],
    r.[Role] AS libelle_role,
    COUNT(*) AS nb_users
FROM [dbo].[All_User] u
LEFT JOIN [dbo].[Role] r ON r.[idR] = u.[RoleU]
GROUP BY u.[RoleU], r.[Role]
ORDER BY u.[RoleU];


SELECT TOP 1 * FROM [dbo].[All_User];

GO
