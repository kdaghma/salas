# Assistant de salle : règles du projet

Assistant vocal pour les serveurs de restaurant : voix → Voxtral → Mistral Small → actions →
`logique.js`. Site statique et fonctions serveur Vercel, sans framework ni compilation. Tout est en
français, y compris les noms de variables et les messages.

## Documentation obligatoire

À **chaque** modification du projet, dans le même travail :
1. ajouter une entrée en haut de `CHANGELOG.md` : version, date, ce qui change pour l'utilisateur,
   fichiers touchés ;
2. mettre à jour le document concerné dans `docs/` (tableau de correspondance dans
   `docs/MAINTENANCE.md`, section « Tenir la documentation à jour ») ;
3. mettre à jour la liste des fonctions du `README.md` si l'appli sait faire quelque chose de
   nouveau.

## Sécurité obligatoire

Le site doit rester viable face aux failles web courantes (injections, XSS, prototype pollution,
force brute, CSRF, fuite d'informations, etc.). À chaque modification :
- appliquer la liste de contrôle de `docs/SECURITE.md` ;
- échapper tout texte affiché (`esc`), valider et borner toute entrée (personne, fichier, IA),
  lire les objets venant de l'extérieur avec `Object.hasOwn` ;
- vérifier le droit du poste pour toute action (`filtrerActions` / `autorise`) ;
- ne jamais renvoyer de détail interne dans une erreur serveur, ne jamais exposer de clé ;
- ne pas ajouter de ressource externe ni de dépendance sans nécessité (la CSP les bloque) ;
- aucun style en ligne (`style="…"`, bloc `<style>`) : la CSP les bloque, tout va dans `styles.css` ;
- tout export de données passe par `celluleCSV` (injection de formule) ;
- noter les événements sensibles dans le journal de sécurité (`noter`), sans jamais y écrire un secret ;
- ajouter un test pour le cas piégé, et mettre à jour `docs/SECURITE.md`.

## Règles techniques

- Les droits et l'équipe sont dans `comptes.js`. Seul un directeur modifie l'équipe. Un nouveau
  droit ou réglage demande d'augmenter `VERSION_EQUIPE` et de compléter `migrerEquipe()`.
- Les règles du service sont dans `logique.js` uniquement. L'IA ne fait que traduire la phrase en
  actions.
- Une nouvelle action suit la liste de `docs/ACTIONS.md` (« Ajouter une nouvelle action »).
- `node tests/test.mjs` doit passer avant de rendre la main. Ajouter un test pour chaque nouvelle
  règle.
- Ne jamais affaiblir la sécurité allergie : pas d'envoi sans confirmation explicite.
- Les actions destructrices demandent un second appui, jamais `confirm()` (bloquant sur iPhone).
- Design (refait en 0.7.0 d'après la maquette du directeur) : cartes arrondies, pilules, boutons
  ronds ; la seule couleur décorative est l'onde du micro en traits fins, sans halo.
- Design : sombre, sobre, haut de gamme, sans les codes « IA générique » (pas de dégradés, émojis,
  halos ou couleurs vives). Voir `docs/INTERFACE.md`.
