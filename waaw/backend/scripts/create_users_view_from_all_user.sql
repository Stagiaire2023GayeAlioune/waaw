

IF OBJECT_ID(N'[dbo].[tr_users_instead_of_update]', 'TR') IS NOT NULL
    DROP TRIGGER [dbo].[tr_users_instead_of_update];
GO
IF OBJECT_ID(N'[dbo].[tr_users_instead_of_insert]', 'TR') IS NOT NULL
    DROP TRIGGER [dbo].[tr_users_instead_of_insert];
GO
IF OBJECT_ID(N'[dbo].[users]', 'V') IS NOT NULL
    DROP VIEW [dbo].[users];
GO


CREATE VIEW [dbo].[users] AS
SELECT
    CAST([idAUt] AS INT) AS [id],
    [emailUt] AS [email],
    [passwordUt] AS [password_hash],
    [nom_completU] AS [full_name],
    CAST(CASE WHEN [statutU] = 1 THEN 1 ELSE 0 END AS BIT) AS [is_active],
    CAST(CASE WHEN [RoleU] = 5 THEN 1 ELSE 0 END AS BIT) AS [is_admin],
    [dateUt] AS [created_at],
    [dateUt] AS [updated_at]
FROM [dbo].[All_User]
WHERE ([statutDel] IS NULL OR [statutDel] = 1);
GO


CREATE TRIGGER [dbo].[tr_users_instead_of_insert]
ON [dbo].[users]
INSTEAD OF INSERT
AS
BEGIN
    SET NOCOUNT ON;
    INSERT INTO [dbo].[All_User] (
        [emailUt],
        [passwordUt],
        [nom_completU],
        [RoleU],
        [statutU],
        [dateUt]
    )
    SELECT
        ISNULL([email], ''),
        ISNULL([password_hash], ''),
        [full_name],
        CASE WHEN [is_admin] = 1 THEN 5 ELSE 3 END,
        CASE WHEN [is_active] = 1 THEN 1 ELSE 0 END,
        ISNULL([created_at], GETDATE())
    FROM [inserted];
END
GO



CREATE TRIGGER [dbo].[tr_users_instead_of_update]
ON [dbo].[users]
INSTEAD OF UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE [u]
    SET
        [u].[emailUt]       = ISNULL([i].[email], [u].[emailUt]),
        [u].[passwordUt]    = ISNULL([i].[password_hash], [u].[passwordUt]),
        [u].[nom_completU]  = [i].[full_name],
        [u].[RoleU]         = CASE WHEN [i].[is_admin] = 1 THEN 5 ELSE 3 END,
        [u].[statutU]       = CASE WHEN [i].[is_active] = 1 THEN 1 ELSE 0 END,
        [u].[dateUt]        = GETDATE()
    FROM [dbo].[All_User] [u]
    INNER JOIN [inserted] [i] ON [i].[id] = [u].[idAUt];
END
GO

PRINT 'Vue [users] et triggers créés. Les données sont lues/écrites dans [All_User].';
GO
