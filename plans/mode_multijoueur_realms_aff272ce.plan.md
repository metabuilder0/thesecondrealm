---
name: Mode multijoueur realms
overview: "Activer un mode multijoueur sur les realms explorés sans tour : présence des autres joueurs par sphères interpolées, synchronisées par un serveur WebSocket binaire indépendant, avec nickname de session et couleur de guide."
todos:
  - id: server-project
    content: "Créer le projet Node /home/user/dev/thesecondrealm-multiplayer : protocole binaire, rooms, tick 20 Hz, validation, TLS optionnel, tests"
    status: pending
  - id: session-config
    content: Lire guidemode dans index.js ; lire ou effacer les attributs multijoueur du kiosque ; effacer nickname dans kiosk.js onUserLeft ; constantes par défaut
    status: pending
  - id: nickname-gate
    content: Dialogue nickname après OK, uniquement en explorateur sans tour, puis démarrage de l’immersion
    status: pending
  - id: client-sync
    content: Client WebSocket binaire, realm_id SHA-256 de r, envoi x,y,z après moveTo, interpolation et masquage de sa propre sphère
    status: pending
  - id: avatars
    content: Sphères transparentes rouge/bleu pulsées et nickname sprite, branchées sur la boucle de rendu et dispose
    status: pending
isProject: false
---

# Mode multijoueur des realms sans tour

## Décisions par rapport à la proposition

- **WebSocket, pas WebRTC.** Le serveur est un relais qui valide et rediffuse. WebRTC ajouterait un canal de signalisation sans servir ce rôle.
- **Position `{x, y, z}`.** Le dataship est le rig `camera.parent` ([js/modules/3d/camera.js](js/modules/3d/camera.js)), déplacé en 3D par `FlyController`. Envoyer seulement `{x, y}` superposerait des joueurs qui ne sont pas à la même hauteur. La rotation n’est pas transmise : la sphère n’en a pas besoin.
- **Explorateur uniquement.** Le mode s’active quand `sceneParams.mode` est explorateur et que `sceneParams.tour` est vide (`null` ou `""`), le même test que [pages/world3d/world3d.js](pages/world3d/world3d.js) (`getTourType` / `loadScene`). Le builder reste hors multijoueur. Une URL de tour présente mais en échec de chargement ne bascule pas en multijoueur.
- **L’immersion n’attend pas le serveur.** Si la connexion échoue, le realm reste jouable et aucune sphère distante n’apparaît.
- **Projet serveur séparé**, sibling du dépôt : `/home/user/dev/thesecondrealm-multiplayer` (Node.js, bibliothèque `ws`).

## Parcours joueur

```mermaid
sequenceDiagram
  participant Player
  participant Page as world3d
  participant Session as sessionStorage
  participant Server
  participant Others as AutresClients

  Player->>Page: OK sur confirm-teleport
  alt Pas de tour et pas de nickname
    Page->>Player: Saisie du nickname
    Player->>Session: nickname
  end
  Page->>Page: Demarrage XR
  Page->>Server: HELLO room plus position
  Server->>Page: WELCOME id local
  Server->>Others: PLAYER_JOINED
  loop 20 Hz si deplacement
    Page->>Server: STATE xyz
  end
  loop Tick 20 Hz
    Server->>Others: SNAPSHOT
  end
```

- **`guidemode`** : lu au démarrage dans [index.js](index.js). S’il vaut `true` ou `false`, il est écrit dans `sessionStorage`. S’il est absent, la valeur de session est conservée (ainsi `index.html?k=...&guidemode=true` survit au passage vers `index.html?r=...`). Absent de la session, il vaut `false`. Il n’est pas effacé par `onUserLeft`.
- **Nickname** : après OK, seulement en multijoueur, si `sessionStorage.nickname` est vide. Dialogue DOM du même style que `#confirm-teleport` (le casque n’est pas encore en session immersive). Annuler revient à la confirmation. OK enregistre le nickname trimé (1 à 24 caractères, sans caractères de contrôle) puis lance l’immersion. [pages/kiosk/kiosk.js](pages/kiosk/kiosk.js) `onUserLeft()` supprime `nickname` avant de revenir à `#kiosk-div1`. En mode atlas, le nickname vit le temps de l’onglet. Le listener kiosque est déjà retiré avant la navigation vers un realm, donc le nickname survit à la visite.
- **Couleur** : les autres voient une sphère rouge, ou bleue si le joueur distant a `guidemode=true`. Personne ne rend la sphère dont l’id est celui reçu dans `WELCOME`.

## Configuration kiosque et room

Attributs optionnels du JSON kiosque, lus dans `loadKiosk` :

- `multiplayer_server_url`
- `multiplayer_universe_name`

S’ils sont présents, ils sont écrits en session. S’ils sont absents, les clés de session sont retirées pour ne pas réutiliser le kiosque précédent. Le monde ne les utilise que si `appMode` est kiosque ; l’atlas, un lien direct et un kiosque incomplet tombent sur les constantes de [js/modules/multiplayer/defaults.js](js/modules/multiplayer/defaults.js) :

- serveur : `wss://localhost:8787`
- univers : `default`

La page Five Server est en HTTPS ([fiveserver.config.js](fiveserver.config.js)) : un `ws://` serait bloqué. Le serveur accepte un TLS optionnel (`MULTIPLAYER_TLS_CERT` / `MULTIPLAYER_TLS_KEY`) pour servir du `wss://`.

Room côté serveur : `universe_name` + `realm_id`. Le `realm_id` est les 8 premiers octets du SHA-256 de la chaîne `r` encore dans l’URL, en hexadécimal (16 caractères). `crypto.subtle` est disponible dans ce contexte HTTPS.

## Protocole binaire (version 1)

Préfixe commun : `uint8 version`, `uint8 type`.

- **HELLO** (client) : nickname, `guidemode`, universe, realm id, puis `float32 x,y,z`.
- **STATE** (client, au plus 20 fois/s) : `float32 x,y,z`, seulement si le déplacement depuis le dernier envoi dépasse environ 50 unités. Premier envoi dès que `immersionModeActivated` est vrai, donc après `camera.moveTo`, jamais depuis `POS_FAR_AWAY` (`1e13`).
- **WELCOME** : `uint16` id local.
- **PLAYER_JOINED** / **PLAYER_LEFT** : id, et pour un join le guide flag, le nickname et la position.
- **SNAPSHOT** (tick 50 ms, seulement si la room a changé) : `uint16 count`, puis id + `x,y,z` pour chaque joueur.

Le serveur rejette un message invalide et ferme la socket : version inconnue, nickname hors limites, universe ou realm id mal formés, coordonnée non finie ou au-delà de 5 000 000 (le cube fait 210 000, les spawns connus restent sous ce plafond), plus de 64 joueurs par room, ou plus de 30 STATE/s. La déconnexion retire le joueur et émet `PLAYER_LEFT`. Le client retente la connexion avec un délai croissant tant que le monde existe ; un nouvel id remplace l’ancien et les sphères sont reconstruites depuis le roster.

## Rendu

Nouveaux modules client, sans dépendance npm :

- `js/modules/multiplayer/protocol.js` — encodage / décodage `ArrayBuffer`
- `js/modules/multiplayer/multiplayer-client.js` — socket, envoi, état distant `positionActuelle` / `positionCible`
- `js/modules/multiplayer/remote-players.js` — meshes sur `world3d.scene`

Chaque joueur distant : `SphereGeometry` de rayon 2000 (le repère visuel existant est le cube de tour de 1000), `MeshBasicMaterial` transparent (`opacity` 0,4, `depthWrite: false`), rouge `#ff2a2a` ou bleu `#3d7eff`. Pulsation locale `scale = 1 + 0.08 * sin(t * 3)`. Nickname au-dessus via `THREE.Sprite` (texture canvas) : pas de CSS2D dans ce projet, et un overlay DOM ne suit pas la vue immersive. À la création, la sphère est posée sur la cible ; ensuite, dans `Renderer.processRendering` après `controller.update` :

`position.lerp(cible, min(1, dt / 0.1))`

`World3D.dispose()` ferme la socket et retire les meshes. Les constantes de rayon, opacité et lissage restent regroupées pour être ajustées en conditions réelles sur le Quest.

## Serveur

`/home/user/dev/thesecondrealm-multiplayer` : `package.json`, `src/server.js`, `src/protocol.js`, `src/rooms.js`, `README.md` (lancement, TLS, variables). Tests Node du codec et du filtrage (message tronqué, coordonnée infinie, room isolée par universe). Le codec est dupliqué volontairement : les deux projets ne partagent pas de paquet. Un vecteur hexadécimal commun dans le README et les tests fixe le contrat.
