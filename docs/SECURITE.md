# Sécurité

Ce document liste les protections en place et les règles à respecter à chaque modification. Les
numéros renvoient à la liste de référence des 150 failles web (injections, XSS, authentification,
API, etc.). Chaque nouvelle fonction doit être relue avec cette liste.

## Protections en place

### Entrées et affichage (failles 21 à 23, 33, 39)
- Tout texte affiché passe par `esc()` dans `app.js` avant d'aller dans `innerHTML` : noms de
  produits, de comptes, de tables, phrases entendues, messages.
- Aucun `eval`, aucun `new Function`, aucun gestionnaire `onclick="…"` dans le HTML.
- **Politique de sécurité du contenu (CSP)** dans `vercel.json` : seuls les scripts du site lui-même
  peuvent s'exécuter (`script-src 'self'`). Une injection HTML ne pourrait donc pas lancer de
  JavaScript.

### Pollution de prototype (failles 30, 31)
- Les numéros de table sont validés : lettres, chiffres, espace ou tiret, 12 caractères au plus
  (`numeroTableValide` dans `logique.js`). `__proto__` et les valeurs exotiques sont refusés.
- Une table n'est lue que si elle existe vraiment (`Object.hasOwn`, fonction `tableExiste`), et
  jamais à travers une propriété héritée comme `constructor`.
- Les droits et l'écoute d'un poste sont filtrés par liste blanche (`DROITS`, `ECOUTES`) : une
  valeur inconnue est ignorée.

### Comptes et codes PIN (failles 43 à 45, 140, 141, 145)
- Les codes PIN ne sont **jamais stockés en clair**. Ils sont hachés avec PBKDF2-SHA256, 150 000
  itérations et un sel aléatoire de 16 octets tiré par `crypto.getRandomValues`.
- La vérification du code compare les empreintes en temps constant.
- **Anti force brute** : au 5ᵉ échec, le compte est bloqué 30 s. L'attente double à chaque nouvel
  échec, jusqu'à 15 min au plus.
- Les codes trop simples sont refusés : chiffres répétés (`1111`), suites (`1234`, `9876`).
- Il n'y a pas de compte par défaut : au premier lancement, le directeur crée son propre code.
- Les noms sont normalisés (Unicode NFKC) : deux écritures qui se ressemblent ne peuvent pas créer
  deux comptes distincts (faille 127).
- La session n'est jamais gardée après un rechargement : il faut retaper son code.

### Droits (failles 41, 42, 100, 124)
- Chaque action passe par `filtrerActions()` dans `comptes.js`, qu'elle vienne de la voix ou d'un
  bouton. Les gestes faits hors actions (bon prêt, fermer une table, importer la carte) vérifient
  aussi le droit avant d'agir.
- Toute modification de l'équipe passe par une fonction qui vérifie que l'auteur est un
  **directeur réellement présent** dans l'équipe.
- Le type « Directeur » ne peut ni être supprimé ni perdre ses droits. Il reste toujours au moins un
  directeur, et personne ne peut supprimer son propre compte.

### Fonctions serveur (failles 106, 113, 115, 129, 144)
- La clé Mistral reste sur Vercel. Elle n'est jamais envoyée au téléphone.
- Le code d'accès (`APP_CODE`) est comparé en temps constant (`timingSafeEqual`).
- Taille des requêtes limitée avant lecture : 5 Mo pour l'audio, 200 Ko pour la compréhension.
- Seuls les formats audio du micro sont acceptés (`audio/mp4`, `audio/webm`…).
- Les erreurs de Mistral sont écrites dans les journaux Vercel, **jamais renvoyées au téléphone**.
  Le téléphone ne reçoit qu'un message générique.
- Réponses API marquées `Cache-Control: no-store`.

### IA : injection de consignes
- Les textes envoyés à Mistral (carte, tables) sont raccourcis et nettoyés des caractères de
  contrôle (`court()` dans `api/comprendre.js`).
- La réponse de l'IA est filtrée par `nettoyer()` : types d'actions connus, champs typés, longueurs
  et quantités bornées (1 à 99). Même si l'IA était trompée, elle ne pourrait produire que des
  actions ordinaires, qui sont ensuite soumises aux droits du poste.

### En-têtes et publication (failles 35 à 38, 137, 143, 147)
`vercel.json` ajoute à chaque page les en-têtes suivants :

| En-tête | Effet |
|---|---|
| `Content-Security-Policy` | Scripts du site uniquement, aucune ressource externe, la page ne peut pas être affichée dans une iframe (`frame-ancestors 'none'`) |
| `X-Frame-Options: DENY` | Anti clickjacking, pour les anciens navigateurs |
| `X-Content-Type-Options: nosniff` | Le navigateur ne devine pas les types de fichiers |
| `Referrer-Policy: no-referrer` | Aucune adresse transmise aux autres sites |
| `Permissions-Policy` | Micro autorisé pour le site uniquement. Caméra, position, paiement : interdits |
| `Strict-Transport-Security` | HTTPS obligatoire |

`.vercelignore` empêche de publier `docs/`, `tests/`, les fichiers `.md` et tout fichier `.env`.

### Fichiers importés (failles 28, 98, 129)
- Carte CSV : 1 Mo au maximum, lue comme du texte seulement, jamais exécutée. Le CSV n'est jamais
  réexporté, donc pas de risque d'injection de formules.

### Dépendances (failles 149, 150)
- Aucune dépendance npm. Rien à mettre à jour, aucun paquet piégé possible. Avant d'en ajouter une,
  se demander si c'est indispensable, puis verrouiller sa version.

## Limites connues (à traiter au jour 3, avec Supabase)

Ces points ne peuvent pas être réglés tant que tout reste sur un seul appareil :

1. **Les droits sont vérifiés sur l'appareil, pas sur un serveur.** Une personne qui sait ouvrir les
   outils de développement du navigateur pourrait modifier les données locales, et donc son poste.
   La vraie protection viendra d'un serveur qui vérifie chaque action (contrôle côté serveur, faille 42).
2. **Les noms des comptes sont visibles** sur l'écran de connexion. C'est le fonctionnement normal
   d'une caisse partagée, mais cela facilite la faille 45 (énumération des comptes). Le blocage
   après 5 échecs limite le risque.
3. **Un code PIN de 4 chiffres reste court** : 10 000 possibilités. Le hachage et le blocage
   ralentissent une attaque en ligne, pas une copie des données de l'appareil. Conseiller 6 chiffres
   au directeur.
4. **Pas de limite de débit sur l'API** (faille 106) : une personne qui connaît `APP_CODE` peut
   multiplier les appels à Mistral. À ajouter avec le pare-feu Vercel ou un compteur côté serveur.
5. **Code PIN du directeur oublié** : il n'existe pas de procédure de récupération. Il faut effacer
   les données du site sur l'appareil, ce qui supprime l'équipe et le service en cours.
6. **`style-src 'unsafe-inline'`** reste autorisé dans la CSP, car l'écran utilise des styles en
   ligne. Le risque est faible, puisque tout texte est échappé.

## Liste de contrôle à chaque modification

- [ ] Tout texte venant d'une personne, d'un fichier ou de l'IA est-il échappé (`esc`) avant affichage ?
- [ ] Une nouvelle action ou un nouveau geste vérifie-t-il le droit du poste ?
- [ ] Les nombres sont-ils bornés (pas de négatif, pas d'énorme) ? Les textes ont-ils une longueur maximale ?
- [ ] Une nouvelle clé d'objet venant de l'extérieur est-elle validée et lue avec `Object.hasOwn` ?
- [ ] Un nouveau message d'erreur serveur ne révèle-t-il rien d'interne ?
- [ ] Une nouvelle ressource externe (police, script, API) est-elle vraiment nécessaire ? Sinon la CSP la bloquera, et c'est voulu.
- [ ] Un test automatique couvre-t-il le cas piégé ?
