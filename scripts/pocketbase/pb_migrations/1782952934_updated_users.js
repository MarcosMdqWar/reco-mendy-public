/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("_pb_users_auth_")

  // add field
  collection.fields.addAt(9, new Field({
    "help": "Contador de recomendaciones del día",
    "hidden": false,
    "id": "number100148662",
    "max": null,
    "min": null,
    "name": "daily_count",
    "onlyInt": false,
    "presentable": false,
    "required": false,
    "system": false,
    "type": "number"
  }))

  // add field
  collection.fields.addAt(10, new Field({
    "help": "Fecha del último reset del contador \"daily_count\"",
    "hidden": false,
    "id": "date852920662",
    "max": "",
    "min": "",
    "name": "last_reset",
    "presentable": false,
    "required": false,
    "system": false,
    "type": "date"
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("_pb_users_auth_")

  // remove field
  collection.fields.removeById("number100148662")

  // remove field
  collection.fields.removeById("date852920662")

  return app.save(collection)
})
