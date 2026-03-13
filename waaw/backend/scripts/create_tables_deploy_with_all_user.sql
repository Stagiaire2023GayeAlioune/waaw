-- Tables interface réseaux sociaux avec FK vers All_User (déploiement sans table users)
-- À exécuter après create_users_view_from_all_user.sql
-- user_id / admin_user_id / target_user_id en BIGINT pour référencer All_User(idAUt)

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[social_networks]') AND type in (N'U'))
BEGIN
    CREATE TABLE [dbo].[social_networks] (
        [id] INT PRIMARY KEY IDENTITY(1,1),
        [name] NVARCHAR(50) NOT NULL UNIQUE,
        [display_name] NVARCHAR(100) NOT NULL,
        [logo_url] NVARCHAR(500),
        [oauth_endpoint] NVARCHAR(500),
        [api_base_url] NVARCHAR(500),
        [is_active] BIT DEFAULT 1,
        [created_at] DATETIME2 DEFAULT GETDATE()
    );
    CREATE INDEX idx_social_networks_name ON [dbo].[social_networks]([name]);
    CREATE INDEX idx_social_networks_active ON [dbo].[social_networks]([is_active]);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[user_social_connections]') AND type in (N'U'))
BEGIN
    CREATE TABLE [dbo].[user_social_connections] (
        [id] INT PRIMARY KEY IDENTITY(1,1),
        [user_id] BIGINT NOT NULL,
        [social_network_id] INT NOT NULL,
        [access_token_encrypted] NVARCHAR(MAX) NOT NULL,
        [refresh_token_encrypted] NVARCHAR(MAX),
        [token_expires_at] DATETIME2,
        [social_user_id] NVARCHAR(255),
        [social_username] NVARCHAR(255),
        [social_email] NVARCHAR(255),
        [login_provider] NVARCHAR(50) NULL,
        [is_active] BIT DEFAULT 1,
        [connected_at] DATETIME2 DEFAULT GETDATE(),
        [last_refreshed_at] DATETIME2,
        [created_at] DATETIME2 DEFAULT GETDATE(),
        [updated_at] DATETIME2 DEFAULT GETDATE(),
        CONSTRAINT FK_user_social_connections_all_user FOREIGN KEY ([user_id]) REFERENCES [dbo].[All_User]([idAUt]) ON DELETE CASCADE,
        CONSTRAINT FK_user_social_connections_network FOREIGN KEY ([social_network_id]) REFERENCES [dbo].[social_networks]([id]),
        CONSTRAINT UQ_user_social_connection UNIQUE([user_id], [social_network_id])
    );
    CREATE INDEX idx_user_social_connections_user ON [dbo].[user_social_connections]([user_id]);
    CREATE INDEX idx_user_social_connections_network ON [dbo].[user_social_connections]([social_network_id]);
    CREATE INDEX idx_user_social_connections_active ON [dbo].[user_social_connections]([is_active]);
    CREATE INDEX idx_user_social_connections_expires ON [dbo].[user_social_connections]([token_expires_at]);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[publications]') AND type in (N'U'))
BEGIN
    CREATE TABLE [dbo].[publications] (
        [id] INT PRIMARY KEY IDENTITY(1,1),
        [user_id] BIGINT NOT NULL,
        [text_content] NVARCHAR(MAX),
        [title] NVARCHAR(500) NULL,
        [scheduled_at] DATETIME2,
        [published_at] DATETIME2,
        [status] NVARCHAR(50) DEFAULT 'draft',
        [publication_batch_id] NVARCHAR(36) NULL,
        [post_index] INT NULL,
        [total_posts] INT NULL,
        [created_at] DATETIME2 DEFAULT GETDATE(),
        [updated_at] DATETIME2 DEFAULT GETDATE(),
        CONSTRAINT FK_publications_all_user FOREIGN KEY ([user_id]) REFERENCES [dbo].[All_User]([idAUt]) ON DELETE CASCADE
    );
    CREATE INDEX idx_publications_user ON [dbo].[publications]([user_id]);
    CREATE INDEX idx_publications_status ON [dbo].[publications]([status]);
    CREATE INDEX idx_publications_created ON [dbo].[publications]([created_at]);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[publication_media]') AND type in (N'U'))
BEGIN
    CREATE TABLE [dbo].[publication_media] (
        [id] INT PRIMARY KEY IDENTITY(1,1),
        [publication_id] INT NOT NULL,
        [media_type] NVARCHAR(50) NOT NULL,
        [file_path] NVARCHAR(500),
        [file_url] NVARCHAR(1000),
        [file_name] NVARCHAR(255),
        [file_size] BIGINT,
        [mime_type] NVARCHAR(100),
        [width] INT,
        [height] INT,
        [duration] INT,
        [display_order] INT DEFAULT 0,
        [created_at] DATETIME2 DEFAULT GETDATE(),
        CONSTRAINT FK_publication_media_publication FOREIGN KEY ([publication_id]) REFERENCES [dbo].[publications]([id]) ON DELETE CASCADE
    );
    CREATE INDEX idx_publication_media_publication ON [dbo].[publication_media]([publication_id]);
    CREATE INDEX idx_publication_media_type ON [dbo].[publication_media]([media_type]);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[publication_networks]') AND type in (N'U'))
BEGIN
    CREATE TABLE [dbo].[publication_networks] (
        [id] INT PRIMARY KEY IDENTITY(1,1),
        [publication_id] INT NOT NULL,
        [social_network_id] INT NOT NULL,
        [social_post_id] NVARCHAR(255),
        [social_post_url] NVARCHAR(1000),
        [status] NVARCHAR(50) DEFAULT 'pending',
        [error_message] NVARCHAR(MAX),
        [error_code] NVARCHAR(100),
        [published_at] DATETIME2,
        [deleted_at] DATETIME2,
        [created_at] DATETIME2 DEFAULT GETDATE(),
        [updated_at] DATETIME2 DEFAULT GETDATE(),
        CONSTRAINT FK_publication_networks_publication FOREIGN KEY ([publication_id]) REFERENCES [dbo].[publications]([id]) ON DELETE CASCADE,
        CONSTRAINT FK_publication_networks_network FOREIGN KEY ([social_network_id]) REFERENCES [dbo].[social_networks]([id])
    );
    CREATE INDEX idx_publication_networks_publication ON [dbo].[publication_networks]([publication_id]);
    CREATE INDEX idx_publication_networks_network ON [dbo].[publication_networks]([social_network_id]);
    CREATE INDEX idx_publication_networks_status ON [dbo].[publication_networks]([status]);
    CREATE INDEX idx_publication_networks_social_post ON [dbo].[publication_networks]([social_post_id]);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[publication_analytics]') AND type in (N'U'))
BEGIN
    CREATE TABLE [dbo].[publication_analytics] (
        [id] INT PRIMARY KEY IDENTITY(1,1),
        [publication_network_id] INT NOT NULL,
        [likes_count] INT DEFAULT 0,
        [comments_count] INT DEFAULT 0,
        [shares_count] INT DEFAULT 0,
        [views_count] INT DEFAULT 0,
        [impressions] INT DEFAULT 0,
        [clicks] INT DEFAULT 0,
        [engagement_rate] DECIMAL(5,2),
        [fetched_at] DATETIME2 DEFAULT GETDATE(),
        [created_at] DATETIME2 DEFAULT GETDATE(),
        [updated_at] DATETIME2 DEFAULT GETDATE(),
        CONSTRAINT FK_publication_analytics_network FOREIGN KEY ([publication_network_id]) REFERENCES [dbo].[publication_networks]([id]) ON DELETE CASCADE
    );
    CREATE INDEX idx_publication_analytics_network ON [dbo].[publication_analytics]([publication_network_id]);
    CREATE INDEX idx_publication_analytics_fetched ON [dbo].[publication_analytics]([fetched_at]);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[media_library]') AND type in (N'U'))
BEGIN
    CREATE TABLE [dbo].[media_library] (
        [id] INT PRIMARY KEY IDENTITY(1,1),
        [user_id] BIGINT NOT NULL,
        [media_type] NVARCHAR(50) NOT NULL,
        [file_path] NVARCHAR(500),
        [file_url] NVARCHAR(1000),
        [file_name] NVARCHAR(255),
        [file_size] BIGINT,
        [mime_type] NVARCHAR(100),
        [width] INT,
        [height] INT,
        [duration] INT,
        [source] NVARCHAR(50) DEFAULT 'upload',
        [sql_server_id] INT,
        [sql_server_table] NVARCHAR(100),
        [created_at] DATETIME2 DEFAULT GETDATE(),
        CONSTRAINT FK_media_library_all_user FOREIGN KEY ([user_id]) REFERENCES [dbo].[All_User]([idAUt]) ON DELETE CASCADE
    );
    CREATE INDEX idx_media_library_user ON [dbo].[media_library]([user_id]);
    CREATE INDEX idx_media_library_type ON [dbo].[media_library]([media_type]);
    CREATE INDEX idx_media_library_source ON [dbo].[media_library]([source]);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[admin_actions]') AND type in (N'U'))
BEGIN
    CREATE TABLE [dbo].[admin_actions] (
        [id] INT PRIMARY KEY IDENTITY(1,1),
        [admin_user_id] BIGINT NOT NULL,
        [action_type] NVARCHAR(50) NOT NULL,
        [target_user_id] BIGINT NULL,
        [target_publication_id] INT NULL,
        [details] NVARCHAR(MAX),
        [created_at] DATETIME2 DEFAULT GETDATE(),
        CONSTRAINT FK_admin_actions_admin FOREIGN KEY ([admin_user_id]) REFERENCES [dbo].[All_User]([idAUt]),
        CONSTRAINT FK_admin_actions_target_user FOREIGN KEY ([target_user_id]) REFERENCES [dbo].[All_User]([idAUt])
    );
    CREATE INDEX idx_admin_actions_admin ON [dbo].[admin_actions]([admin_user_id]);
    CREATE INDEX idx_admin_actions_type ON [dbo].[admin_actions]([action_type]);
    CREATE INDEX idx_admin_actions_created ON [dbo].[admin_actions]([created_at]);
END
GO

PRINT 'Tables créées avec FK vers All_User(idAUt).';
GO
