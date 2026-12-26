/// <reference path="../pb_data/types.d.ts" />

// La colección `software` tenía las cinco reglas en "" (vacío = público en
// PocketBase), así que cualquier cliente sin autenticar podía crear, modificar
// o borrar el catálogo de software llamando directo a la API de PocketBase.
// La lectura sigue siendo pública porque la app la consume desde el cliente
// (`listSoftwareEntries`/`getSoftwareEntry` en lib/pocketbase.ts). La escritura
// queda restringida a superusuarios: el catálogo se carga por seeding offline,
// no desde la app.
migrate((app) => {
  const collection = app.findCollectionByNameOrId("software");

  collection.listRule = "";
  collection.viewRule = "";
  collection.createRule = null;
  collection.updateRule = null;
  collection.deleteRule = null;

  app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId("software");

  collection.listRule = "";
  collection.viewRule = "";
  collection.createRule = "";
  collection.updateRule = "";
  collection.deleteRule = "";

  app.save(collection);
});
