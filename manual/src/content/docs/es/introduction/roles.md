---
title: Roles y permisos
description: Los cinco roles de SF-Manager, qué puede hacer y ver cada uno, y qué secciones aparecen en su menú.
sidebar:
  label: Roles y permisos
---

Cada usuario tiene **un solo rol**, que decide qué secciones ve en el menú y
qué datos puede consultar. El administrador del sistema crea los usuarios, les
da su rol y los asigna a las comunidades.

## Los cinco roles

| Rol                                    | Qué hace                                                             | Qué ve                                                                                                          |
| -------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **Administrador del sistema**          | Prepara y mantiene la aplicación. No hace revisiones.                | El calendario y todas las revisiones terminadas.                                                                |
| **Gestor**                             | Consulta.                                                            | El calendario y todas las revisiones terminadas, solo si el administrador le da ese permiso.                    |
| **Gestor de empresa de mantenimiento** | Consulta.                                                            | Las revisiones terminadas de su empresa, de cualquier técnico y comunidad.                                      |
| **Técnico de mantenimiento**           | Hace y firma revisiones, también las anuales.                        | El calendario y las sesiones de sus comunidades asignadas, y las revisiones que ha hecho.                       |
| **Representante de la comunidad**      | Hace y firma las revisiones de sus comunidades, excepto las anuales. | El calendario y las sesiones de sus comunidades, y las revisiones terminadas de ellas, las haga quien las haga. |

## El menú de cada rol

| Rol                                    | Secciones                                                                                                                                                                                                                                     |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Administrador del sistema**          | Inicio; **Operaciones**: Calendario de revisiones, Historial de revisiones; **Configuración**: Comunidades, Empresas de mantenimiento, Plantillas de revisión, Preguntas de revisión; **Administración**: Usuarios, Perfil de la organización |
| **Gestor**                             | Inicio; **Operaciones**: Calendario de revisiones, Historial de revisiones                                                                                                                                                                    |
| **Gestor de empresa de mantenimiento** | Inicio; **Operaciones**: Historial de revisiones                                                                                                                                                                                              |
| **Técnico de mantenimiento**           | Inicio; **Operaciones**: Calendario de revisiones, Sesiones de revisión, Historial de revisiones; **Configuración**: Mi firma                                                                                                                 |
| **Representante de la comunidad**      | Lo mismo que el técnico de mantenimiento                                                                                                                                                                                                      |

## Reglas importantes

- El permiso del gestor se llama **Puede ver todas las revisiones completadas y
  el calendario de revisiones de la instalación**. Solo lo puede dar el
  administrador, editando el usuario; un gestor nuevo empieza sin él. Si el
  usuario deja de ser gestor, lo pierde, y no lo recupera al volver a serlo.
- Los técnicos de mantenimiento y los gestores de empresa de mantenimiento
  pertenecen a una empresa de mantenimiento.
- Una comunidad tiene un solo representante activo, y puede tener varios
  técnicos. Un técnico puede estar asignado a varias comunidades.
- Al quitar una asignación, el usuario deja de ver esa comunidad en cuanto
  hace la siguiente acción.
- Solo un técnico de mantenimiento puede hacer una revisión anual: a los demás
  roles no se les ofrecen las plantillas anuales.
- Si intentas abrir una sesión o un extintor que no te corresponde, la
  aplicación responde como si no existiera.
- No se puede desactivar ni cambiar de rol al último administrador activo.

## Errores frecuentes

- **Un gestor ve el calendario y el historial vacíos.** Le falta el permiso;
  el administrador se lo puede dar en la edición del usuario.
- **Un representante no encuentra la plantilla anual.** Es intencionado: las
  revisiones anuales son de los técnicos.
- **Aparece «No autorizado».** Esa página no es para tu rol; el menú solo
  muestra las secciones que te corresponden.
