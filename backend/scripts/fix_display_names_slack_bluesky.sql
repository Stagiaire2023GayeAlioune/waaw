-- =============================================
-- Correction des noms affichés Slack et Bluesky
-- Remplace "Mou" par "Slack" et "Ciel bleu" par "Bluesky" dans social_networks.
-- L’API normalise déjà ces noms côté backend ; ce script aligne la base.
-- =============================================

UPDATE [dbo].[social_networks] SET [display_name] = N'Slack'   WHERE [name] = 'slack';
UPDATE [dbo].[social_networks] SET [display_name] = N'Bluesky' WHERE [name] = 'bluesky';
GO
