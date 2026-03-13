-- =============================================
-- Permettre plusieurs posts par (publication_id, réseau) pour TOUS les réseaux
-- Exemples :
--   Instagram : plusieurs carrousels ou vidéos = plusieurs lignes publication_networks
--   Facebook  : plusieurs vidéos + post images = plusieurs lignes
--   Twitter   : vidéo + tweet images = plusieurs lignes
--   YouTube   : plusieurs vidéos = plusieurs lignes
--   WhatsApp  : plusieurs vidéos + images = plusieurs lignes
-- =============================================
-- À exécuter une fois sur la base. Supprime la contrainte UNIQUE (publication_id, social_network_id).
-- =============================================

IF EXISTS (SELECT * FROM sys.key_constraints WHERE name = 'UQ_publication_network' AND parent_object_id = OBJECT_ID('[dbo].[publication_networks]'))
BEGIN
    ALTER TABLE [dbo].[publication_networks] DROP CONSTRAINT UQ_publication_network;
    PRINT 'Contrainte UQ_publication_network supprimée. Plusieurs posts par publication/réseau sont autorisés (ex: Instagram multi-posts).';
END
ELSE
BEGIN
    PRINT 'La contrainte UQ_publication_network est absente ou déjà supprimée.';
END
GO
