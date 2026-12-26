// Cuando se borra un usuario, sus registros de listas quedan apuntando a un id
// que ya no existe: PocketBase vacía la relación (`user` queda en ""). Con
// deleteRule = user = @request.auth.id nadie puede leerlos ni borrarlos
// después, así que quedan huérfanos para siempre e invisibles por API.
// Este hook borra las listas del usuario justo antes de eliminarlo.
//
// Importante: la lista de colecciones va DENTRO del handler. Una `const` de nivel
// superior no está visible en el scope del hook en el JSVM de PocketBase.
onRecordDeleteRequest((e) => {
  const collections = ["wishlist", "blocklist", "watched"];
  const userId = e.record.id;

  for (const name of collections) {
    let records = [];
    try {
      records = $app.findRecordsByFilter(name, "user = {:uid}", "", 0, 0, { uid: userId });
    } catch (err) {
      console.error(`[users_cleanup] no se pudo leer ${name}: ${err}`);
      continue;
    }

    for (const record of records) {
      try {
        $app.delete(record);
      } catch (err) {
        console.error(`[users_cleanup] no se pudo borrar ${name}/${record.id}: ${err}`);
      }
    }
  }

  e.next();
}, "users");
