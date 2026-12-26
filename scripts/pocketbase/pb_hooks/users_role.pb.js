// El rol es un dato de servidor: lo asigna el dueño del proyecto, no el
// usuario. Sin este hook, cualquier usuario autenticado podía hacer
// PATCH /api/collections/users/records/{su_id} con { role: "pro" } y
// desbloquear las features PRO (gym, límites diarios altos).
//
// Nota: daily_count queda escribible por el propio usuario porque
// app/api/auth/usage/route.ts incrementa la cuota usando su token.
// Ese bypass es parte del hallazgo de cuota (H2), no de este hook.

onRecordCreateRequest((e) => {
  if (!e.hasSuperuserAuth()) {
    e.record.set("role", "free");
  }
  e.next();
}, "users");

onRecordUpdateRequest((e) => {
  if (!e.hasSuperuserAuth()) {
    // Restaurar el rol original: el PATCH del usuario puede tocar el resto
    // de sus campos, pero no este.
    e.record.set("role", e.record.original().getString("role"));
  }
  e.next();
}, "users");
