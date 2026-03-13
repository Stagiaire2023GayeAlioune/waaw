# Analyse code / vue users (All_User)

## 1. Utilisation de la table `users` dans le code

| Fichier | Opération | Colonnes utilisées | Compatible vue |
|---------|-----------|--------------------|----------------|
| **oauth.js** | SELECT id FROM users WHERE id = @userId | id | Oui |
| **oauth.js** | INSERT INTO users (email, password_hash, full_name, is_admin) | email, password_hash, full_name, is_admin | Oui (trigger) |
| **oauth.js** | SCOPE_IDENTITY() après INSERT | id | Oui (retourne idAUt) |
| **admin.js** | SELECT id, email, full_name, is_active, is_admin, created_at + sous-requête publication_count | id, email, full_name, is_active, is_admin, created_at | Oui |
| **admin.js** | UPDATE users SET is_active, updated_at WHERE id = @userId | is_active, updated_at, id | Oui (trigger) |
| **admin.js** | COUNT(*) FROM users, WHERE is_active = 1 | is_active | Oui |
| **admin.js** | JOIN users u (id, email, full_name) | id, email, full_name | Oui |
| **admin.js** | INNER JOIN users u ON p.user_id = u.id | u.id | Oui |
| **dataDeletion.js** | UPDATE users SET is_active = 0, email = ..., updated_at | is_active, email, updated_at, id | Oui (trigger) |
| **auditLogService.js** | LEFT JOIN users u ON aa.admin_user_id = u.id, u.email | u.id, u.email | Oui |

Aucun DELETE sur `users` dans le code → pas besoin de trigger INSTEAD OF DELETE.

## 2. Contraintes à la base

- Les tables **user_social_connections**, **publications**, **media_library**, **admin_actions** ont des clés étrangères vers **users(id)** dans SCRIPTS_SQL.md.
- En SQL Server on ne peut pas créer de FK vers une **vue**.
- Donc en déploiement avec vue `users` sur `All_User`, il faut créer ces tables avec FK vers **All_User(idAUt)** et **user_id** en BIGINT (type d’idAUt).

## 3. Scripts de déploiement (ordre)

1. **create_users_view_from_all_user.sql** : vue `users` + triggers sur All_User.
2. **create_tables_deploy_with_all_user.sql** : tables social_networks, user_social_connections (user_id BIGINT → All_User), publications (user_id BIGINT), publication_media, publication_networks (sans UQ_publication_network), publication_analytics, media_library (user_id BIGINT), admin_actions (admin_user_id / target_user_id BIGINT). Puis insérer les lignes dans social_networks (voir SCRIPTS_SQL.md section 2).
3. Migrations optionnelles selon besoin : add_slack_default_channel_id.sql, add_oauth1_columns.sql, add_dpop_key_pair_column.sql (sur user_social_connections).

## 4. Vérifications faites

- Tous les SELECT/UPDATE/INSERT sur `users` utilisent des noms de colonnes présents dans la vue.
- Les triggers INSTEAD OF INSERT/UPDATE écrivent bien dans All_User avec le bon mapping.
- SCOPE_IDENTITY() après INSERT via la vue renverra l’idAUt généré par All_User (si idAUt est IDENTITY).

## 5. À confirmer côté base

- **All_User.idAUt** : bien en IDENTITY pour que l’INSERT via le trigger et SCOPE_IDENTITY() fonctionne.
