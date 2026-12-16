-- =====================================================================
-- Carnet commun de l'assistant de salle (Supabase / PostgreSQL 15+)
-- Première migration (ancien supabase/schema.sql) : envoyée au projet par
--   npx supabase db push --remote
-- (ou, à défaut, collée dans Supabase > SQL Editor > New query > Run).
-- Le script peut être relancé sans danger (il ne supprime aucune donnée).
-- Les changements suivants vont dans de NOUVELLES migrations (npx supabase migration new <nom>) :
-- ne jamais modifier une migration déjà envoyée.
--
-- Principe :
--   - Le carnet NOTE ; il ne décide rien. Les règles sont dans logique.js,
--     appliquées par la fonction serveur Vercel /api/carnet (le « directeur »).
--   - Les téléphones n'ont AUCUN accès direct à ces tables : toutes les lectures
--     et écritures passent par /api/carnet, qui utilise la clé secrète (jamais
--     envoyée au téléphone). Les règles RLS ci-dessous refusent tout le reste.
--   - Seule exception : « profils » (prénom + rôle), que la page de connexion lit avec la
--     clé publique. Chaque personne connectée ne lit que SA ligne, et ne peut rien y écrire.
--   - Le temps réel n'envoie qu'un numéro de version (« il y a du nouveau ») :
--     aucune donnée du service ne circule sur le canal.
-- =====================================================================

-- ---------- Tables ----------

-- Un restaurant : sa carte et le nom secret de son canal temps réel
create table if not exists restaurants (
  id            text primary key check (id ~ '^[a-z0-9-]{1,40}$'),
  nom           text not null default 'Mon restaurant' check (length(nom) <= 80),
  carte         jsonb not null default '[]'::jsonb check (jsonb_typeof(carte) = 'array'),
  carte_version int  not null default 0,
  -- 122 bits aléatoires : impossible à deviner, donné seulement aux téléphones connectés
  canal         text not null default replace(gen_random_uuid()::text, '-', ''),
  cree_a        timestamptz not null default now()
);

-- Un service (midi, soir…). Un seul ouvert à la fois par restaurant.
-- etat = ce qui vit pendant le service : tables, lignes de commande, bons, épuisés.
-- version augmente à chaque écriture : deux écritures simultanées ne peuvent pas s'écraser.
create table if not exists services (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id text not null references restaurants(id) on delete cascade,
  ouvert_a      timestamptz not null default now(),
  ferme_a       timestamptz,
  etat          jsonb not null default '{"tables":{},"tickets":[],"epuises":[],"compteur":0}'::jsonb
                check (jsonb_typeof(etat) = 'object'),
  version       int  not null default 0
);
create unique index if not exists un_seul_service_ouvert on services(restaurant_id) where ferme_a is null;

-- Journal horodaté (ouverture, envoi, rupture, allergie confirmée…). Jamais modifié, jamais d'audio.
create table if not exists evenements (
  id         bigint generated always as identity primary key,
  service_id uuid not null references services(id) on delete cascade,
  heure      timestamptz not null default now(),
  type       text not null check (length(type) <= 40),
  entree     jsonb not null,
  appareil   text check (length(appareil) <= 40)
);
create index if not exists evenements_service on evenements(service_id, id);

-- Encaissements (addition payée)
create table if not exists encaissements (
  id           bigint generated always as identity primary key,
  service_id   uuid not null references services(id) on delete cascade,
  heure        timestamptz not null default now(),
  table_numero text check (length(table_numero) <= 12),
  montant      numeric(10,2) not null,
  mode         text not null check (length(mode) <= 20),
  entree       jsonb not null
);
create index if not exists encaissements_service on encaissements(service_id, id);

-- Messages pour l'oreillette et l'écran.
-- priorite : 1 critique (allergie), 2 urgent, 3 normal, 4 information (écran seulement, jamais dit)
-- pour     : nom de la personne visée (ex. le serveur de la table), vide = tous les postes concernés
create table if not exists messages (
  id         bigint generated always as identity primary key,
  service_id uuid not null references services(id) on delete cascade,
  heure      timestamptz not null default now(),
  priorite   smallint not null check (priorite between 1 and 4),
  categorie  text not null check (length(categorie) <= 30),
  texte      text not null check (length(texte) <= 500),
  pour       text check (length(pour) <= 60),
  appareil   text check (length(appareil) <= 40)
);
create index if not exists messages_service on messages(service_id, id);

-- Anti-doublon : une action renvoyée deux fois (coupure réseau) n'est appliquée qu'une fois
create table if not exists actions_appliquees (
  action_id  text primary key check (action_id ~ '^[A-Za-z0-9-]{8,64}$'),
  service_id uuid not null references services(id) on delete cascade,
  heure      timestamptz not null default now(),
  version    int not null
);

-- ---------- Comptes (Supabase Auth) : prénom et rôle de chaque personne ----------
-- Une ligne par compte créé dans Supabase > Authentication > Users (voir docs/CONNEXION.md).
-- La page de connexion (login.html) la lit avec la clé PUBLIQUE et la session de la personne :
-- la règle RLS plus bas ne laisse lire QUE sa propre ligne, et personne ne peut écrire ici depuis
-- le navigateur (sinon un serveur pourrait se donner le rôle admin). On écrit depuis le SQL Editor.
insert into restaurants(id) values ('principal') on conflict (id) do nothing;

create table if not exists profils (
  id            uuid primary key references auth.users(id) on delete cascade,
  restaurant_id text not null default 'principal' references restaurants(id) on delete cascade,
  prenom        text not null check (char_length(prenom) between 1 and 40),
  role          text not null check (role in ('admin', 'serveur', 'barman', 'cuisine')),
  cree_a        timestamptz not null default now()
);

-- ---------- Vues lisibles (pour le directeur dans Supabase, et plus tard pour l'analyste) ----------

create or replace view v_tables with (security_invoker = true) as
select s.restaurant_id, s.id as service_id, t.key as numero,
       (t.value->>'couverts')::int as couverts,
       t.value->>'serveur'  as serveur,
       t.value->>'ouverteA' as ouverte_a,
       t.value->'allergies' as allergies
from services s, jsonb_each(s.etat->'tables') t
where s.ferme_a is null;

create or replace view v_lignes_commande with (security_invoker = true) as
select s.restaurant_id, s.id as service_id, t.key as table_numero, l.statut,
       l.ligne->>'id' as id, l.ligne->>'produitId' as produit_id, l.ligne->>'nom' as nom,
       (l.ligne->>'quantite')::int as quantite, l.ligne->>'format' as format,
       l.ligne->>'destination' as destination, l.ligne->'alerte' as alerte_allergie
from services s,
     jsonb_each(s.etat->'tables') t,
     lateral (
       select 'en_attente' as statut, x as ligne from jsonb_array_elements(t.value->'enAttente') x
       union all
       select 'envoyee', x from jsonb_array_elements(t.value->'envoyees') x
     ) l
where s.ferme_a is null;

create or replace view v_epuises with (security_invoker = true) as
select s.restaurant_id, e.value as produit_id
from services s, jsonb_array_elements_text(s.etat->'epuises') e
where s.ferme_a is null;

-- ---------- Fonctions (appelées uniquement par /api/carnet) ----------

-- Prévient les téléphones qu'il y a du nouveau. Seul le numéro de version circule.
-- Si le temps réel est indisponible, l'écriture réussit quand même (les téléphones relisent seuls).
create or replace function carnet_signaler(p_restaurant text, p_version int)
returns void language plpgsql as $$
declare c text;
begin
  select canal into c from restaurants where id = p_restaurant;
  if c is not null and to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    execute 'select realtime.send($1, $2, $3, false)' using jsonb_build_object('v', p_version), 'maj', c;
  end if;
exception when others then
  null;
end $$;

-- Renvoie le service ouvert (le crée, avec le restaurant, s'il n'existe pas encore)
create or replace function carnet_service_ouvert(p_restaurant text)
returns services language plpgsql as $$
declare s services;
begin
  insert into restaurants(id) values (p_restaurant) on conflict (id) do nothing;
  select * into s from services where restaurant_id = p_restaurant and ferme_a is null;
  if s.id is null then
    insert into services(restaurant_id) values (p_restaurant) on conflict do nothing returning * into s;
    if s.id is null then
      select * into s from services where restaurant_id = p_restaurant and ferme_a is null;
    end if;
  end if;
  return s;
end $$;

-- Lecture : état du service + ce qui est nouveau depuis la dernière lecture du téléphone
create or replace function carnet_lire(
  p_restaurant   text,
  p_service      uuid   default null,
  p_evenement    bigint default 0,
  p_encaissement bigint default 0,
  p_message      bigint default 0,
  p_carte_version int   default -1
) returns jsonb language plpgsql as $$
declare
  s services;
  r restaurants;
begin
  s := carnet_service_ouvert(p_restaurant);
  select * into r from restaurants where id = p_restaurant;
  -- Le téléphone suivait un ancien service : on lui renvoie tout le nouveau
  -- (p_service vide : première lecture, ou lecture du serveur qui ne veut que l'état)
  if p_service is not null and p_service <> s.id then
    p_evenement := 0; p_encaissement := 0; p_message := 0;
  end if;
  return jsonb_build_object(
    'service', s.id,
    'version', s.version,
    'ouvert_a', s.ouvert_a,
    'etat', s.etat,
    'carte_version', r.carte_version,
    'carte', case when r.carte_version = p_carte_version then null else r.carte end,
    'canal', r.canal,
    'journal', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'entree', e.entree) order by e.id)
      from (select id, entree from evenements where service_id = s.id and id > p_evenement order by id limit 5000) e
    ), '[]'::jsonb),
    'encaissements', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'entree', e.entree) order by e.id)
      from (select id, entree from encaissements where service_id = s.id and id > p_encaissement order by id limit 1000) e
    ), '[]'::jsonb),
    -- Les 50 derniers messages au plus (un téléphone qui se reconnecte n'a pas besoin de plus)
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'heure', m.heure, 'priorite', m.priorite, 'categorie', m.categorie,
                                          'texte', m.texte, 'pour', m.pour, 'appareil', m.appareil) order by m.id)
      from (select * from messages where service_id = s.id and id > p_message order by id desc limit 50) m
    ), '[]'::jsonb)
  );
end $$;

-- Écriture : enregistre le résultat calculé par logique.js, en une seule transaction.
-- statut 'ok' | 'conflit' (quelqu'un a écrit entre-temps : le serveur relit et recalcule) | 'doublon'
create or replace function carnet_appliquer(
  p_service       uuid,
  p_version       int,
  p_etat          jsonb,
  p_journal       jsonb,
  p_encaissements jsonb,
  p_messages      jsonb,
  p_action_id     text,
  p_appareil      text  default null,
  p_carte         jsonb default null
) returns jsonb language plpgsql as $$
declare
  v int;
  r_id text;
begin
  select version into v from actions_appliquees where action_id = p_action_id;
  if found then
    return jsonb_build_object('statut', 'doublon', 'version', v);
  end if;

  update services set etat = p_etat, version = version + 1
   where id = p_service and version = p_version and ferme_a is null
  returning version, restaurant_id into v, r_id;
  if not found then
    select version into v from services where id = p_service;
    return jsonb_build_object('statut', 'conflit', 'version', v);
  end if;

  if p_carte is not null and jsonb_typeof(p_carte) = 'array' then
    update restaurants set carte = p_carte, carte_version = carte_version + 1 where id = r_id;
  end if;

  insert into evenements(service_id, type, entree, appareil)
  select p_service, left(coalesce(x->>'type', '?'), 40), x, left(p_appareil, 40)
    from jsonb_array_elements(coalesce(p_journal, '[]'::jsonb)) x;

  insert into encaissements(service_id, table_numero, montant, mode, entree)
  select p_service, left(x->>'table', 12), (x->>'montant')::numeric, left(x->>'mode', 20), x
    from jsonb_array_elements(coalesce(p_encaissements, '[]'::jsonb)) x;

  insert into messages(service_id, priorite, categorie, texte, pour, appareil)
  select p_service, (x->>'priorite')::smallint, left(x->>'categorie', 30), left(x->>'texte', 500),
         left(x->>'pour', 60), left(p_appareil, 40)
    from jsonb_array_elements(coalesce(p_messages, '[]'::jsonb)) x;

  insert into actions_appliquees(action_id, service_id, version) values (p_action_id, p_service, v);

  perform carnet_signaler(r_id, v);
  return jsonb_build_object('statut', 'ok', 'version', v);
end $$;

-- Effacement automatique (RGPD) : messages 7 jours, services fermés 90 jours, anti-doublon 2 jours
create or replace function carnet_nettoyer()
returns void language plpgsql as $$
begin
  delete from messages where heure < now() - interval '7 days';
  delete from actions_appliquees where heure < now() - interval '2 days';
  delete from services where ferme_a is not null and ferme_a < now() - interval '90 days';
end $$;

-- Nouveau service : ferme le service en cours (gardé 90 jours pour le débrief) et en ouvre un vide
create or replace function carnet_nouveau_service(p_restaurant text)
returns jsonb language plpgsql as $$
declare s services;
begin
  insert into restaurants(id) values (p_restaurant) on conflict (id) do nothing;
  update services set ferme_a = now() where restaurant_id = p_restaurant and ferme_a is null;
  insert into services(restaurant_id) values (p_restaurant) returning * into s;
  perform carnet_nettoyer();
  perform carnet_signaler(p_restaurant, s.version);
  return jsonb_build_object('service', s.id);
end $$;

-- ---------- Sécurité : personne d'autre que le serveur Vercel ----------
-- RLS activée sans aucune règle = refus total pour les clés publiques (anon, publishable).
-- La clé secrète (service_role), gardée dans Vercel, passe outre : c'est voulu.
alter table restaurants        enable row level security;
alter table services           enable row level security;
alter table evenements         enable row level security;
alter table encaissements      enable row level security;
alter table messages           enable row level security;
alter table actions_appliquees enable row level security;

revoke all on restaurants, services, evenements, encaissements, messages, actions_appliquees from anon, authenticated;
revoke all on v_tables, v_lignes_commande, v_epuises from anon, authenticated;

-- Par défaut, PostgreSQL laisse tout le monde appeler une fonction : on le retire
revoke execute on function carnet_signaler(text, int)      from public, anon, authenticated;
revoke execute on function carnet_service_ouvert(text)     from public, anon, authenticated;
revoke execute on function carnet_lire(text, uuid, bigint, bigint, bigint, int) from public, anon, authenticated;
revoke execute on function carnet_appliquer(uuid, int, jsonb, jsonb, jsonb, jsonb, text, text, jsonb) from public, anon, authenticated;
revoke execute on function carnet_nettoyer()               from public, anon, authenticated;
revoke execute on function carnet_nouveau_service(text)    from public, anon, authenticated;

-- Le serveur Vercel (clé secrète = rôle service_role) a besoin de lire et d'écrire les tables du
-- carnet : les fonctions ci-dessus s'exécutent avec SES droits. Le projet est réglé pour ne donner
-- aucun accès automatique aux nouvelles tables (« Grant API access to new tables automatically »
-- décoché) : on donne donc ces droits ici, explicitement, à service_role seulement.
grant usage on schema public to service_role;
grant select, insert, update, delete on restaurants, services, evenements, encaissements, messages, actions_appliquees to service_role;
grant select on v_tables, v_lignes_commande, v_epuises to service_role;
grant usage, select on all sequences in schema public to service_role;

grant execute on function carnet_lire(text, uuid, bigint, bigint, bigint, int) to service_role;
grant execute on function carnet_appliquer(uuid, int, jsonb, jsonb, jsonb, jsonb, text, text, jsonb) to service_role;
grant execute on function carnet_nouveau_service(text)  to service_role;
grant execute on function carnet_service_ouvert(text)   to service_role;
grant execute on function carnet_signaler(text, int)    to service_role;
grant execute on function carnet_nettoyer()             to service_role;

-- ---------- Profils : chacun lit SA ligne, personne n'écrit depuis le navigateur ----------
-- authenticated = une personne connectée (session Supabase Auth) ; anon = n'importe qui.
-- auth.uid() est l'identifiant contenu dans la session, signée par Supabase : impossible à imiter.
alter table profils enable row level security;
drop policy if exists profils_lire_le_sien on profils;
create policy profils_lire_le_sien on profils
  for select to authenticated
  using (id = (select auth.uid()));

revoke all on profils from anon, authenticated;
grant select on profils to authenticated;   -- lecture seule ; la règle ci-dessus filtre les lignes
