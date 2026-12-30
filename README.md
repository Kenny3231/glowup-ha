# GlowUp TV pour Home Assistant

Intégration locale légère pour le launcher Android TV **GlowUp TV** : état de la TV, lancement d'applications, retour à
l'accueil et envoi de notifications (toast). Tout passe par l'API de la TV (port 8765) sur le réseau local, sans cloud.
L'apparence, les fonds d'écran et la disposition du launcher se règlent directement depuis la page web du launcher.

*A lightweight local Home Assistant integration for the GlowUp TV launcher: connectivity, app launching, go home, and
toast notifications over the LAN. Docs are in French.*

## Installation (HACS)

1. HACS, menu des trois points, **Dépôts personnalisés** : `https://github.com/Kenny3231/glowup-ha`, catégorie
   **Intégration**.
2. Installe **GlowUp TV**, puis redémarre Home Assistant.
3. **Paramètres, Appareils et services, Ajouter une intégration, GlowUp TV**. Si le mDNS passe (`_glowup._tcp`), la TV
   est proposée toute seule ; sinon saisis son adresse (ex. `192.168.1.50`, port `8765`).

Sans HACS : copie `custom_components/glowup` dans le dossier `config/custom_components` de Home Assistant.

## Appairage

Sur la TV : **Paramètres, Appairer un appareil**. Laisse la fenêtre ouverte et saisis dans Home Assistant le code à
6 chiffres affiché. Le code ne sert qu'une fois. Le token reste dans la config de HA ; s'il est révoqué sur la TV
(**Paramètres, Appareils appairés**), HA demande un nouvel appairage.

## Entités (une TV = un appareil)

| Entité | Rôle |
|---|---|
| En ligne | la TV répond (`binary_sensor`) |
| Version | version du launcher (`sensor`, diagnostic) |

## Services

Sans cible, tous les GlowUp configurés sont visés ; avec plusieurs TV, ajoute `target: {device_id: …}` ou `data: {device_id: …}`.

| Service | Effet |
|---|---|
| `glowup.toast` | affiche une notification sur l'accueil (`text`, `icon`, `seconds` de 0 à 30) |
| `glowup.launch_app` | ouvre une app installée (`package`, quand l'accueil est affiché) |
| `glowup.go_home` | ramène la TV sur l'accueil |
| `glowup.get_data` | lit les infos et les apps lançables (réponse de service, pour la carte Lovelace) |

```yaml
action: glowup.toast
data:
  text: "Impression 3D terminée"
  icon: "mdi:printer-3d"
  seconds: 8
```

## Exemples

[`examples/automations.yaml`](examples/automations.yaml) : notifications toast pour le garage, le lave-linge et
l'impression 3D.

## Carte Lovelace

[`glowup-card.js`](custom_components/glowup/www/glowup-card.js) est servie et chargée automatiquement par l'intégration.
Dans l'éditeur visuel (« Modifier la carte »), un interrupteur par section permet de choisir ce qui s'affiche :

| Section | Contenu |
|---|---|
| État (`show_status`) | en ligne, version du launcher |
| Applications (`show_apps`) | filtre, lancement en un clic, bouton Accueil |
| Message (`show_toast`) | envoi de toast avec icône et durée |

```yaml
type: custom:glowup-card
title: Salon
show_status: true
show_apps: true
show_toast: true
# device_id: …  # seulement avec plusieurs TV
```

## Script Node

- [`tools/glowup.mjs`](tools/glowup.mjs) : client et CLI Node 18+ minimal (`pair`, `health`, `info`, `apps`, `toast`,
  `launch`, `home`).

## Licence

MIT.
