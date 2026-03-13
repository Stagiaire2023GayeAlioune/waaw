-- Canal Slack par défaut choisi lors de la connexion (pour la publication)
IF NOT EXISTS (
    SELECT * FROM sys.columns
    WHERE object_id = OBJECT_ID(N'[dbo].[user_social_connections]')
    AND name = 'slack_default_channel_id'
)
BEGIN
    ALTER TABLE [dbo].[user_social_connections]
    ADD slack_default_channel_id NVARCHAR(255) NULL;
    PRINT 'Colonne slack_default_channel_id ajoutée.';
END
GO
