// Las palabras en español de cada fallo (failureMessages.ts).

import type { FailureMessages } from './failureMessages.ts';

export const esFailures: FailureMessages = {
  codes: {
    plan_inactive: 'Su plan de TensorPass no está activo. Elija un plan en {wallet} para seguir usándolo.',
    plan_budget_spent: 'Su plan de TensorPass ha agotado su presupuesto de este mes. Pase a un plan superior en '
      + '{wallet} o espere al mes que viene.',
    plan_level_not_included: 'Su plan de TensorPass no incluye este nivel de inteligencia. Elija otro nivel en '
      + '{wallet} o pase a un plan superior.',
    free_used: 'Ha usado las respuestas gratuitas de este sitio. Inicie sesión para seguir preguntando.',
    free_busy: 'Las respuestas gratuitas de este sitio están en pausa por hoy. Inicie sesión para seguir '
      + 'preguntando.',
    free_refused: 'Las respuestas gratuitas no están disponibles aquí. Inicie sesión para seguir preguntando.',
    free_week_used: 'Ha usado las respuestas gratuitas de esta semana. Elija un plan de TensorPass para seguir '
      + 'preguntando.',
    account_signed_out: '{account} ha cerrado su sesión. Vuelva a iniciar sesión en {account} desde {wallet} e '
      + 'inténtelo de nuevo.',
    account_key_invalid: 'Su clave de API de {account} fue rechazada. Reemplácela en {wallet} e inténtelo de nuevo.',
    account_no_credit: 'Su cuenta de {account} no tiene saldo disponible. Añada saldo en {account} o elija otra '
      + 'cuenta en {wallet}.',
    account_limit: '{account} ha alcanzado su límite de uso por ahora. Inténtelo más tarde o elija otra cuenta en '
      + '{wallet}.',
    conversation_too_long: 'Esta conversación es demasiado larga para {account}. Inicie una nueva conversación o '
      + 'envíe menos archivos.',
    provider_down: '{account} no responde en este momento. Inténtelo de nuevo en un momento.',
    provider_unreachable: 'No se pudo contactar con {account}. Compruebe su conexión a internet e inténtelo de '
      + 'nuevo.',
    model_unavailable: '{account} no ofrece este modelo. Elija otro modelo para este sitio en {wallet}.',
    provider_refused: '{account} no pudo responder a esta pregunta. Inténtelo de nuevo o elija otra cuenta en '
      + '{wallet}.',
    answer_interrupted: 'La respuesta se detuvo antes de terminar. Vuelva a preguntar para obtener la respuesta '
      + 'completa.',
    site_busy: 'Este sitio está haciendo demasiadas preguntas a la vez. Espere un momento e inténtelo de nuevo.',
    site_daily_limit: 'Este sitio ha agotado el uso de IA permitido para hoy. Aumente su límite diario en los ajustes '
      + 'de {wallet} o inténtelo mañana.',
    site_dictation_limit: 'Este sitio ha agotado sus minutos de dictado de hoy. Escriba su pregunta o aumente el '
      + 'límite en los ajustes de {wallet}.',
    wallet_locked: '{wallet} está bloqueado. Desbloquéelo e inténtelo de nuevo.',
    wallet_not_set_up: '{wallet} aún no está configurado. Abra {wallet} para configurarlo e inténtelo de nuevo.',
    no_account: '{wallet} aún no tiene ninguna cuenta de IA. Añada una en {wallet} e inténtelo de nuevo.',
    account_removed: 'La cuenta que respondía se eliminó de {wallet}. Vuelva a preguntar para responder con otra '
      + 'cuenta.',
    site_not_connected: 'Este sitio aún no está conectado a su IA. Conéctelo e inténtelo de nuevo.',
    approval_needed: '{wallet} necesita su aprobación para este sitio. Haga clic en Conectar su IA para aprobarlo.',
    site_declined: 'Ha rechazado este sitio en {wallet}. Vuelva a conectarlo para aprobarlo.',
    wallet_window_closed: 'La ventana de {wallet} se cerró antes de terminar. Vuelva a conectar para finalizar.',
    wallet_stopped: '{wallet} se detuvo antes de terminar. Inténtelo de nuevo.',
    answer_stopped: 'La respuesta se detuvo en {wallet}. Vuelva a preguntar cuando esté listo.',
    wallet_updated: '{wallet} se ha actualizado. Recargue esta página para seguir usándolo.',
    wallet_error: '{wallet} no pudo responder. Inténtelo de nuevo en un momento.',
    dictation_unavailable: '{account} no admite dictado. Escriba su pregunta o elija una cuenta con dictado en '
      + '{wallet}.',
    site_tools_failed: 'Las herramientas de este sitio no responden. Inténtelo de nuevo en un momento.',
    tool_images_unsupported: '{account} no puede ver las imágenes que devolvieron las herramientas de este sitio. En '
      + '{wallet}, elija un modelo que lea imágenes e inténtelo de nuevo.',
  },
  local: {
    approval_needed: 'TensorPass necesita su aprobación para este sitio. Toque la notificación de TensorPass para '
      + 'aprobarlo.',
    wallet_window_closed: 'TensorPass se cerró antes de terminar. Toque Usar TensorPass de nuevo para finalizar.',
    wallet_stopped: 'TensorPass dejó de responder en este teléfono. Abra TensorPass e inténtelo de nuevo.',
  },
  web: {
    plan_inactive: 'Su plan de TensorPass no está activo. Elija un plan para seguir usándolo.',
    plan_budget_spent: 'Su plan de TensorPass ha agotado su presupuesto de este mes. Pase a un plan superior o espere '
      + 'al mes que viene.',
    plan_level_not_included: 'Su plan de TensorPass no incluye este nivel de inteligencia. Pase a un plan superior '
      + 'para usarlo.',
    account_signed_out: '{account} ha cerrado su sesión. Vuelva a conectar su IA para iniciar sesión.',
    account_no_credit: 'Su cuenta de {account} no tiene saldo disponible. Añada saldo en '
      + 'https://openrouter.ai/settings/credits o cierre sesión para conectar otra cuenta.',
    account_limit: '{account} ha alcanzado su límite de uso por ahora. Inténtelo más tarde.',
    model_unavailable: '{account} no ofrece el modelo que usa este sitio. Conecte otra cuenta o inténtelo más tarde.',
    provider_refused: '{account} no pudo responder a esta pregunta. Inténtelo de nuevo en un momento.',
    dictation_unavailable: '{account} no admite dictado. Escriba su pregunta en su lugar.',
    tool_images_unsupported: '{account} no puede ver las imágenes que devolvieron las herramientas de este sitio. '
      + 'Haga una pregunta que no necesite imágenes.',
  },
  generic: 'Algo salió mal. Inténtelo de nuevo en un momento.',
};
