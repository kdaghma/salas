# Le carnet commun (Supabase)

Le carnet commun permet à **tous les téléphones du restaurant de voir le même service** : une
commande prise par un serveur apparaît en cuisine, la cuisine marque « Prêt » et l'oreillette
du serveur de la table l'annonce.

Sans le carnet, l'appli fonctionne comme avant : chaque téléphone garde ses données pour lui.
La pastille sous « Assistant de salle » indique l'état :

| Pastille | Texte | Sens |
|---|---|---|
| verte | Service partagé | branché sur le carnet commun |
| grise | Sur cet appareil | carnet pas configuré dans Vercel : rien n'est partagé |
| ambre | Hors ligne · N en attente | pas de réseau : les actions sont gardées et partiront au retour du réseau |

## Mettre en place (une seule fois, environ 5 minutes)

1. **Créer le projet** sur [supabase.com](https://supabase.com) → New project.
   - Region : « Need a specific region? » → **Paris (eu-west-3)** (données en Europe, au plus près
     de Vercel `cdg1`). Le projet actuel est à Francfort (eu-central-1) : toujours en Europe.
   - Enable Data API : **coché**. Grant API access to new tables automatically : **décoché**.
     Enable RLS on new tables automatically : **coché**.
   - Le mot de passe de la base n'est pas utilisé par l'appli : le garder dans un gestionnaire de
     mots de passe.
2. **Créer les tables** : `npx supabase db push --remote` envoie les migrations de
   [`supabase/migrations/`](../supabase/migrations/) (voir [MAINTENANCE.md](MAINTENANCE.md), « Base de
   données Supabase »). À défaut : SQL Editor → New query → coller chaque migration, dans l'ordre → Run.
   Les scripts peuvent être relancés sans danger.
3. **Récupérer les clés** : Project Settings → API Keys.
   - l'adresse du projet (`https://xxxx.supabase.co`) ;
   - la clé **publishable** (`sb_publishable_…`) : publique, sert au temps réel et à la page de
     connexion ([CONNEXION.md](CONNEXION.md)) ;
   - la clé **secret** (`sb_secret_…`) : **secrète**. Elle ne va que dans Vercel, jamais dans le
     code, jamais dans une conversation, jamais sur un téléphone.
4. **Vercel** → projet → Settings → Environment Variables :

   | Variable | Valeur |
   |---|---|
   | `SUPABASE_URL` | `https://xxxx.supabase.co` |
   | `SUPABASE_SECRET_KEY` | la clé `sb_secret_…` |
   | `SUPABASE_PUBLISHABLE_KEY` | la clé `sb_publishable_…` |
   | `CARNET_RESTAURANT` | facultatif : nom court du restaurant (`a-z`, `0-9`, `-`), par défaut `principal` |

   Les anciennes clés (`anon` / `service_role`, en `eyJ…`) marchent aussi : mettre la clé
   `service_role` dans `SUPABASE_SECRET_KEY` et la clé `anon` dans `SUPABASE_PUBLISHABLE_KEY`.
5. **Temps réel** : Realtime → Settings → laisser « Allow public access » **activé**. Le canal ne
   transporte qu'un numéro de version, jamais de données (voir plus bas).
6. Redéployer sur Vercel. Sur chaque téléphone, la pastille passe au vert « Service partagé ».

Au premier branchement, la carte du premier téléphone qui se connecte est envoyée dans le carnet
s'il est encore vide. Les tables en cours sur les téléphones ne sont pas reprises : commencer
avec un service vide.

**Effacement automatique (RGPD)** : `carnet_nettoyer()` efface les messages de plus de 7 jours,
les services fermés depuis plus de 90 jours et l'anti-doublon de plus de 2 jours. Elle est lancée
à chaque « Nouveau service ». Pour la lancer aussi chaque nuit : Database → Extensions → activer
`pg_cron`, puis dans le SQL Editor :

```sql
select cron.schedule('nettoyage-carnet', '0 4 * * *', 'select carnet_nettoyer()');
```

## Comment ça marche

```
Téléphone A                       Vercel /api/carnet (le directeur)          Supabase (Paris)
───────────                       ─────────────────────────────────          ────────────────
action (voix ou bouton)
 ├─ appliquée tout de suite ici
 │  (logique.js, réponse immédiate)
 └─ mise en file d'attente ──────► relit le service ◄──────────────────────── carnet_lire
    (identifiant unique)           applique logique.js (les vraies règles)
                                   écrit le résultat ───────────────────────► carnet_appliquer
                                                                              (version + 1, anti-doublon)
Téléphone B ◄──── « version 42 » ─────────────────────────────────────────── temps réel (canal secret)
 └─ relit ce qui est nouveau ────► /api/carnet « lire » ─────────────────────► carnet_lire
```

- **Le carnet note, il ne décide rien.** Les règles (allergies, ruptures, envoi) sont dans
  `logique.js`, appliquées par la fonction serveur. Les téléphones n'ont aucun accès direct à la
  base : la clé secrète reste dans Vercel, et les règles RLS refusent tout le reste.
- **Deux écritures en même temps** : chaque écriture précise la version qu'elle a lue. Si un autre
  téléphone a écrit entre-temps, la base refuse (« conflit ») ; le serveur relit et recalcule avec
  les règles (jusqu'à 8 fois, avec une petite attente au hasard).
- **Anti-doublon** : chaque action a un identifiant unique. Une action renvoyée après une coupure
  n'est appliquée qu'une fois.
- **Hors ligne** : l'action est appliquée sur le téléphone et gardée dans sa file d'attente. Au
  retour du réseau, la file part dans l'ordre. **Le serveur fait foi** : si le résultat diffère
  (par exemple un produit déclaré épuisé par le bar pendant la coupure), l'oreillette dit
  « Correction : … ».
- **Temps réel** : la base envoie « version N » sur un canal dont le nom est un secret de
  122 bits, donné seulement aux téléphones qui ont le code d'accès. Le téléphone relit alors ce qui
  est nouveau par `/api/carnet`. Si le temps réel ne passe pas, le téléphone relit seul toutes les
  15 secondes, et toutes les 60 secondes sinon.

## Qui entend quoi

Les messages sont enregistrés dans le carnet. Un téléphone n'entend que les messages des
**autres** téléphones qui le concernent :

| Message | Qui l'entend |
|---|---|
| Nouveau bon bar / cuisine | les postes qui écoutent « Nouveaux bons » |
| Plat prêt / commande prête | **seulement le serveur de la table** (celui qui l'a ouverte) |
| Rupture | tous les postes qui écoutent « Ruptures » |
| Confirmations (« Table 12 : 2 cafés ») | seulement le téléphone qui a fait l'action |
| Priorité 4 (information) | écran seulement, jamais dite |

## Les tables (supabase/migrations/)

| Table | Contenu |
|---|---|
| `restaurants` | la carte, sa version, le nom secret du canal temps réel |
| `services` | un service (midi, soir) : tables, lignes de commande, bons, épuisés (`etat`), et sa `version` |
| `evenements` | le journal horodaté (ouverture, envoi, allergie confirmée…). Jamais d'audio |
| `encaissements` | les additions payées |
| `messages` | ce qui est dit dans l'oreillette, avec sa priorité (1 à 4) et la personne visée (`pour`) |
| `actions_appliquees` | anti-doublon |
| `profils` | prénom et rôle de chaque compte (`admin`, `serveur`, `barman`, `cuisine`) pour la page de connexion. **Seule table lisible avec la clé publique** : chacun ne lit que sa ligne, personne n'écrit depuis le navigateur. Voir [CONNEXION.md](CONNEXION.md) |

Vues lisibles dans Supabase (Table Editor ou SQL) : `v_tables`, `v_lignes_commande`, `v_epuises`.

## Tester sans Supabase

`node tests/sql.mjs` lance le vrai schéma sur PGlite (un PostgreSQL complet qui tourne dans Node),
puis simule deux téléphones qui passent par le vrai code serveur : commande, bon cuisine, plat prêt
pour le bon serveur, coupure réseau, écritures simultanées.

## Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| Pastille grise « Sur cet appareil » | variables Supabase absentes, ou pas redéployé | vérifier `SUPABASE_URL` et `SUPABASE_SECRET_KEY`, redéployer |
| Pastille ambre « Hors ligne » alors que le réseau marche | code d'accès faux, ou base injoignable | retaper le code (Équipe → Réglages) ; journaux Vercel : « Carnet : Supabase … » |
| « Carnet commun indisponible » | migrations pas envoyées, ou clé secrète fausse | `npx supabase db push --remote` ; vérifier la clé |
| Les autres téléphones voient les changements avec 15 s de retard | temps réel bloqué | `SUPABASE_PUBLISHABLE_KEY` présente ? Realtime « Allow public access » activé ? CSP `wss://*.supabase.co` dans `vercel.json` ? |
| « Trop d'écritures en même temps » | beaucoup de téléphones écrivent à la même seconde | rien à faire : l'action reste en file et repart seule |
| « Nouveau service impossible » | des actions attendent le réseau | attendre le retour du réseau (pastille verte) |
