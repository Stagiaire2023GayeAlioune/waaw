
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE object_id = OBJECT_ID(N'[dbo].[user_social_connections]') 
    AND name = 'oauth1_access_token_encrypted'
)
BEGIN
    ALTER TABLE [dbo].[user_social_connections]
    ADD oauth1_access_token_encrypted NVARCHAR(MAX) NULL;
    
    PRINT '✓ Colonne oauth1_access_token_encrypted ajoutée avec succès';
END
ELSE
BEGIN
    PRINT 'ℹ Colonne oauth1_access_token_encrypted existe déjà';
END
GO


IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE object_id = OBJECT_ID(N'[dbo].[user_social_connections]') 
    AND name = 'oauth1_access_token_secret_encrypted'
)
BEGIN
    ALTER TABLE [dbo].[user_social_connections]
    ADD oauth1_access_token_secret_encrypted NVARCHAR(MAX) NULL;
    
    PRINT '✓ Colonne oauth1_access_token_secret_encrypted ajoutée avec succès';
END
ELSE
BEGIN
    PRINT 'ℹ Colonne oauth1_access_token_secret_encrypted existe déjà';
END
GO

PRINT 'Migration OAuth 1.0a terminée avec succès !';
GO



SELECT 
    COLUMN_NAME AS 'Nom de la colonne',
    DATA_TYPE AS 'Type de données',
    IS_NULLABLE AS 'Nullable'
FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_NAME = 'user_social_connections'
AND COLUMN_NAME LIKE '%oauth1%'
ORDER BY COLUMN_NAME;
GO

