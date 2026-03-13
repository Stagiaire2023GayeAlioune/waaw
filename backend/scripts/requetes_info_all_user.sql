SELECT [statutU], COUNT(*) AS nb
FROM [dbo].[All_User]
GROUP BY [statutU]
ORDER BY [statutU];

SELECT [statutDel], COUNT(*) AS nb
FROM [dbo].[All_User]
GROUP BY [statutDel]
ORDER BY [statutDel];

SELECT c.name AS colonne, t.name AS type_sql, c.max_length, c.is_nullable
FROM sys.columns c
JOIN sys.types t ON c.user_type_id = t.user_type_id
WHERE c.object_id = OBJECT_ID(N'[dbo].[All_User]')
ORDER BY c.column_id;

SELECT c.name AS colonne, COLUMNPROPERTY(c.object_id, c.name, 'IsIdentity') AS is_identity
FROM sys.columns c
WHERE c.object_id = OBJECT_ID(N'[dbo].[All_User]')
ORDER BY c.column_id;

SELECT OBJECT_NAME(object_id) AS table_name, name AS column_name, is_identity
FROM sys.identity_columns
WHERE object_id = OBJECT_ID(N'[dbo].[All_User]');
