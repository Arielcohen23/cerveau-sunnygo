# Cerveau SunnyGo

Outil de pilotage opérationnel de SunnyGo : carnet de chantiers, stocks prévisionnels (MRP), alertes, poseurs, commandes, trésorerie.
Source des dossiers clients : base Airtable « SunnyGo CEE » (table Client), en lecture.

## Architecture

- **Next.js** (App Router) hébergé sur **Vercel**.
- **Supabase** : base PostgreSQL + connexion des utilisateurs (identifiant / mot de passe).
- La base n'est jamais exposée au navigateur : toutes les requêtes passent par le serveur (`DATABASE_URL`).
  La Row Level Security est activée sur toutes les tables, sans politique : l'API publique Supabase ne donne accès à rien.
- Synchro Airtable → Cerveau chaque matin (tâche planifiée Vercel → `/api/synchro`), puis géolocalisation et recalcul des alertes.
- Aucune commande, aucun paiement, aucune modification de masse sans validation humaine.

## Arborescence

| Dossier | Rôle |
| --- | --- |
| `supabase/migrations` | Schéma de la base et données de départ, appliqués dans l'ordre |
| `src/lib/airtable` | Champs lus dans Airtable (par identifiant) et conversion en dossiers |
| `src/lib/mrp` | Moteur de projection de stock (testé) |
| `src/lib/alertes` | Règles d'alertes (testées) |
| `src/app/(app)` | Pages de l'interface |
| `scripts` | Migrations, imports ponctuels |

## Mise en ligne

1. **Supabase** : créer le projet, puis dans *SQL Editor* exécuter les fichiers de `supabase/migrations` dans l'ordre
   (ou `DATABASE_URL=… npm run db:migrate`).
2. **Airtable** : créer un token personnel limité à la base SunnyGo CEE, scopes `data.records:read`, `data.records:write`, `schema.bases:read`. Le code n'écrit que dans les champs listés dans `CHAMPS_ECRITURE` (`src/lib/airtable/champs.ts`).
3. **Vercel** : importer ce dépôt, renseigner les variables de `.env.example`, déployer.
4. **Utilisateurs** : créer chaque compte dans Supabase (*Authentication → Add user*, adresse `identifiant@cerveau.sunnygo.fr`),
   puis l'ajouter dans la table `utilisateurs` avec son rôle.

## Développement local

```bash
npm install
DATABASE_URL=postgres://… npm run db:migrate
npm run sync:snapshot -- data/snapshot_clients.json   # copie locale d'Airtable
AUTH_DESACTIVEE=1 npm run dev                          # connexion désactivée, local uniquement
npm test
```

Les fichiers de `data/` contiennent des données clients : ils ne sont jamais versionnés.
