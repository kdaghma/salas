-- Demandes d'essai gratuit, envoyées par le formulaire de l'accueil (login.html → api/contact.js).
--
-- Qui a le droit de quoi :
--   - la fonction serveur Vercel (clé secrète, rôle service_role) peut seulement AJOUTER une demande,
--     et seulement dans les colonnes du formulaire : ni lire, ni modifier, ni effacer, ni changer
--     la date ou la case « traitée » ;
--   - les clés publiques (anon, authenticated) n'ont aucun droit, et la RLS est activée sans aucune
--     règle pour elles : la table est invisible depuis un navigateur ;
--   - le directeur lit les demandes dans le tableau de bord Supabase (Table Editor → demandes_essai)
--     et coche « traitee » une fois la personne rappelée.
-- Les mêmes limites que contact.js sont vérifiées ici une seconde fois (la base fait foi).
-- Données personnelles (RGPD) : seulement ce que la personne a tapé, avec son accord ; à effacer
-- trois ans au plus après le dernier échange (voir docs/SECURITE.md, « Formulaire d'essai »).
-- Relançable sans danger. Ne jamais modifier ce fichier une fois envoyé : écrire une nouvelle migration.

create table if not exists demandes_essai (
  id          bigint generated always as identity primary key,
  cree_a      timestamptz not null default now(),
  restaurant  text not null check (char_length(restaurant) between 2 and 80),
  nom         text not null check (char_length(nom) between 2 and 80),
  email       text not null check (char_length(email) between 6 and 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  telephone   text check (telephone is null or telephone ~ '^\+?[0-9 ().-]{6,20}$'),
  ville       text check (ville is null or char_length(ville) between 1 and 80),
  couverts    text check (couverts is null or couverts in ('moins-50', '50-100', '100-200', 'plus-200')),
  message     text check (message is null or char_length(message) <= 1000),
  accord      boolean not null check (accord),          -- la case d'accord a été cochée
  traitee     boolean not null default false            -- à cocher par le directeur une fois la personne rappelée
);

alter table demandes_essai enable row level security;

-- Aucun droit hérité : on retire tout, puis on donne exactement ce qu'il faut
revoke all on demandes_essai from public, anon, authenticated, service_role;
grant insert (restaurant, nom, email, telephone, ville, couverts, message, accord) on demandes_essai to service_role;
