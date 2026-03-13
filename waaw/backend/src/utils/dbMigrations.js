/**
 * Migrations automatiques au démarrage
 * Applique les modifications de schéma si elles n'existent pas (connexion via .env)
 */
const { query } = require('../config/database');

const migrations = [
    {
        name: 'login_provider',
        description: 'Colonne login_provider (Instagram: instagram|facebook, WhatsApp: whatsapp_web)',
        check: `SELECT 1 AS ok FROM sys.columns 
                WHERE object_id = OBJECT_ID(N'[dbo].[user_social_connections]') AND name = 'login_provider'`,
        apply: `ALTER TABLE [dbo].[user_social_connections] ADD login_provider NVARCHAR(50) NULL`
    },
    {
        name: 'dpop_key_pair_encrypted',
        description: 'Colonne dpop_key_pair_encrypted (Bluesky OAuth DPoP)',
        check: `SELECT 1 AS ok FROM sys.columns 
                WHERE object_id = OBJECT_ID(N'[dbo].[user_social_connections]') AND name = 'dpop_key_pair_encrypted'`,
        apply: `ALTER TABLE [dbo].[user_social_connections] ADD dpop_key_pair_encrypted NVARCHAR(MAX) NULL`
    },
    {
        name: 'slack_default_channel_id',
        description: 'Colonne slack_default_channel_id (canal Slack par défaut)',
        check: `SELECT 1 AS ok FROM sys.columns 
                WHERE object_id = OBJECT_ID(N'[dbo].[user_social_connections]') AND name = 'slack_default_channel_id'`,
        apply: `ALTER TABLE [dbo].[user_social_connections] ADD slack_default_channel_id NVARCHAR(255) NULL`
    },
    {
        name: 'oauth1_access_token_encrypted',
        description: 'Colonne oauth1_access_token_encrypted (Twitter OAuth 1.0a)',
        check: `SELECT 1 AS ok FROM sys.columns 
                WHERE object_id = OBJECT_ID(N'[dbo].[user_social_connections]') AND name = 'oauth1_access_token_encrypted'`,
        apply: `ALTER TABLE [dbo].[user_social_connections] ADD oauth1_access_token_encrypted NVARCHAR(MAX) NULL`
    },
    {
        name: 'oauth1_access_token_secret_encrypted',
        description: 'Colonne oauth1_access_token_secret_encrypted (Twitter OAuth 1.0a)',
        check: `SELECT 1 AS ok FROM sys.columns 
                WHERE object_id = OBJECT_ID(N'[dbo].[user_social_connections]') AND name = 'oauth1_access_token_secret_encrypted'`,
        apply: `ALTER TABLE [dbo].[user_social_connections] ADD oauth1_access_token_secret_encrypted NVARCHAR(MAX) NULL`
    },
    {
        name: 'user_whapi_tokens_table',
        description: 'Table user_whapi_tokens (token Whapi.Cloud par utilisateur pour statuts WhatsApp)',
        check: `SELECT 1 AS ok FROM sys.tables WHERE name = 'user_whapi_tokens'`,
        apply: `CREATE TABLE [dbo].[user_whapi_tokens] (
            [id] INT PRIMARY KEY IDENTITY(1,1),
            [user_id] INT NOT NULL,
            [token_encrypted] NVARCHAR(MAX) NOT NULL,
            [created_at] DATETIME2 DEFAULT GETDATE(),
            [updated_at] DATETIME2 DEFAULT GETDATE()
        );
        CREATE UNIQUE INDEX idx_user_whapi_tokens_user ON [dbo].[user_whapi_tokens]([user_id]);`
    }
];

async function runColumnMigrations() {
    for (const m of migrations) {
        const result = await query(m.check);
        const exists = result.recordset && result.recordset.length > 0;
        if (!exists) {
            await query(m.apply);
            console.log(`[DB Migration] ✓ ${m.name} ajouté`);
        }
    }
}

/** Migration WhatsApp : unifier whatsapp_web → whatsapp (une seule carte) */
async function runWhatsAppUnifyMigration() {
    const hasWeb = await query(
        `SELECT 1 AS ok FROM [dbo].[social_networks] WHERE [name] = 'whatsapp_web'`
    );
    if (!hasWeb.recordset || hasWeb.recordset.length === 0) return;

    await query(`
        UPDATE usc SET usc.social_network_id = sn_wa.id, usc.login_provider = N'whatsapp_web'
        FROM [dbo].[user_social_connections] usc
        INNER JOIN [dbo].[social_networks] sn_web ON sn_web.id = usc.social_network_id AND sn_web.name = 'whatsapp_web'
        INNER JOIN [dbo].[social_networks] sn_wa ON sn_wa.name = 'whatsapp'
        WHERE usc.is_active = 1
    `);
    await query(`DELETE FROM [dbo].[social_networks] WHERE [name] = 'whatsapp_web'`);
    console.log('[DB Migration] ✓ whatsapp_web unifié avec whatsapp');
}

async function runMigrations() {
    try {
        await runColumnMigrations();
        await runWhatsAppUnifyMigration();
    } catch (err) {
        console.error('[DB Migration] Échec:', err.message);
        throw err;
    }
}

module.exports = { runMigrations };
