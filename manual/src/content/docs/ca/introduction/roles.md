---
title: Rols i permisos
description: Els cinc rols de SF-Manager, què pot fer i veure cadascun i quines seccions apareixen al seu menú.
sidebar:
  label: Rols i permisos
---

Cada usuari té **un sol rol**, que decideix quines seccions veu al menú i
quines dades pot consultar. L'administrador del sistema crea els usuaris, els
dona el seu rol i els assigna a les comunitats.

## Els cinc rols

| Rol                                 | Què fa                                                                | Què veu                                                                                                          |
| ----------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Administrador del sistema**       | Prepara i manté l'aplicació. No fa revisions.                         | El calendari i totes les revisions acabades.                                                                     |
| **Gestor**                          | Consulta.                                                             | El calendari i totes les revisions acabades, només si l'administrador li dona aquest permís.                     |
| **Gestor d'empresa de manteniment** | Consulta.                                                             | Les revisions acabades de la seva empresa, de qualsevol tècnic i comunitat.                                      |
| **Tècnic de manteniment**           | Fa i signa revisions, també les anuals.                               | El calendari i les sessions de les seves comunitats assignades, i les revisions que ha fet.                      |
| **Representant de la comunitat**    | Fa i signa les revisions de les seves comunitats, excepte les anuals. | El calendari i les sessions de les seves comunitats, i les revisions acabades d'aquestes, les faci qui les faci. |

## El menú de cada rol

| Rol                                 | Seccions                                                                                                                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Administrador del sistema**       | Inici; **Operacions**: Calendari de revisions, Historial de revisions; **Configuració**: Comunitats, Empreses de manteniment, Plantilles de revisió, Preguntes de revisió; **Administració**: Usuaris, Perfil de l'organització |
| **Gestor**                          | Inici; **Operacions**: Calendari de revisions, Historial de revisions                                                                                                                                                           |
| **Gestor d'empresa de manteniment** | Inici; **Operacions**: Historial de revisions                                                                                                                                                                                   |
| **Tècnic de manteniment**           | Inici; **Operacions**: Calendari de revisions, Sessions de revisió, Historial de revisions; **Configuració**: La meva signatura                                                                                                 |
| **Representant de la comunitat**    | El mateix que el tècnic de manteniment                                                                                                                                                                                          |

## Regles importants

- El permís del gestor es diu **Pot veure totes les revisions completades i el
  calendari de revisions de la instal·lació**. Només el pot donar
  l'administrador, editant l'usuari; un gestor nou comença sense. Si l'usuari
  deixa de ser gestor, el perd, i no el recupera quan torna a ser-ho.
- Els tècnics de manteniment i els gestors d'empresa de manteniment pertanyen
  a una empresa de manteniment.
- Una comunitat té un sol representant actiu, i pot tenir diversos tècnics.
  Un tècnic pot estar assignat a diverses comunitats.
- En treure una assignació, l'usuari deixa de veure aquella comunitat a la
  següent acció que fa.
- Només un tècnic de manteniment pot fer una revisió anual: als altres rols no
  se'ls ofereixen les plantilles anuals.
- Si intentes obrir una sessió o un extintor que no et correspon, l'aplicació
  respon com si no existís.
- No es pot desactivar ni canviar de rol l'últim administrador actiu.

## Errors freqüents

- **Un gestor veu el calendari i l'historial buits.** Li falta el permís;
  l'administrador l'hi pot donar a l'edició de l'usuari.
- **Un representant no troba la plantilla anual.** És intencionat: les
  revisions anuals són dels tècnics.
- **Apareix «No autoritzat».** Aquella pàgina no és per al teu rol; el menú
  només mostra les seccions que et corresponen.
