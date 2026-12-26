/// <reference path="../pb_data/types.d.ts" />

// Las reglas de wishlist/blocklist/watched eran `@request.auth.id != ""`, que
// solo verifica que haya una sesión: cualquier usuario autenticado podía leer,
// modificar y borrar las listas de TODOS llamando directo a la API de PocketBase
// (puerto 8090, expuesto en 0.0.0.0). La regla correcta exige que el campo
// `user` del registro sea el del usuario autenticado.
migrate((app) => {
  const OWNER_RULE = "user = @request.auth.id";

  for (const name of ["wishlist", "blocklist", "watched"]) {
    const collection = app.findCollectionByNameOrId(name);

    collection.listRule = OWNER_RULE;
    collection.viewRule = OWNER_RULE;
    collection.createRule = OWNER_RULE;
    collection.updateRule = OWNER_RULE;
    collection.deleteRule = OWNER_RULE;

    app.save(collection);
  }
}, (app) => {
  const ANY_SESSION = '@request.auth.id != ""';

  for (const name of ["wishlist", "blocklist", "watched"]) {
    const collection = app.findCollectionByNameOrId(name);

    collection.listRule = ANY_SESSION;
    collection.viewRule = ANY_SESSION;
    collection.createRule = ANY_SESSION;
    collection.updateRule = ANY_SESSION;
    collection.deleteRule = ANY_SESSION;

    app.save(collection);
  }
});
