// The Turkish words of each failure (failureMessages.ts). Turkish adds a case ending to a name after an apostrophe,
// and the ending follows the name's last vowel, so `{wallet}` and `{account}` stand before a separate word such as
// "içinde", "hesabınız" or "hizmetine" and never take an ending themselves: each line reads right for every name.

import type { FailureMessages } from './failureMessages.ts';

export const trFailures: FailureMessages = {
  codes: {
    plan_inactive: 'TensorPass planınız etkin değil. Kullanmaya devam etmek için {wallet} içinde bir plan seçin.',
    plan_budget_spent: 'TensorPass planınız bu ayın bütçesini kullandı. {wallet} içinde daha büyük bir plana geçin '
      + 'veya gelecek ayı bekleyin.',
    plan_level_not_included: 'TensorPass planınız bu zekâ düzeyini içermiyor. {wallet} içinde başka bir düzey seçin '
      + 'veya daha büyük bir plana geçin.',
    free_used: 'Bu sitedeki ücretsiz yanıtları kullandınız. Sormaya devam etmek için giriş yapın.',
    free_busy: 'Bu sitedeki ücretsiz yanıtlar bugünlük duraklatıldı. Sormaya devam etmek için giriş yapın.',
    free_refused: 'Ücretsiz yanıtlar burada kullanılamıyor. Sormaya devam etmek için giriş yapın.',
    free_week_used: 'Bu haftanın ücretsiz yanıtlarını kullandınız. Sormaya devam etmek için bir TensorPass planı '
      + 'seçin.',
    account_signed_out: '{account} oturumunuzu kapattı. {wallet} içinde {account} hesabınıza yeniden giriş yapın, '
      + 'ardından tekrar deneyin.',
    account_key_invalid: '{account} API anahtarınız reddedildi. Anahtarı {wallet} içinde değiştirin, ardından tekrar '
      + 'deneyin.',
    account_no_credit: '{account} hesabınızda kredi kalmadı. {account} hesabınıza kredi ekleyin veya {wallet} içinde '
      + 'başka bir hesap seçin.',
    account_limit: '{account} şimdilik kullanım sınırına ulaştı. Daha sonra tekrar deneyin veya {wallet} içinde başka '
      + 'bir hesap seçin.',
    conversation_too_long: 'Bu sohbet, {account} hizmetinin okuyabileceğinden daha uzun. Yeni bir sohbet başlatın '
      + 'veya daha az dosya gönderin.',
    provider_down: '{account} şu anda yanıt vermiyor. Biraz sonra tekrar deneyin.',
    provider_unreachable: '{account} hizmetine ulaşılamadı. İnternet bağlantınızı kontrol edin, ardından tekrar '
      + 'deneyin.',
    model_unavailable: '{account} bu modeli sunmuyor. {wallet} içinde bu site için başka bir model seçin.',
    provider_refused: '{account} bu soruyu yanıtlayamadı. Tekrar deneyin veya {wallet} içinde başka bir hesap seçin.',
    answer_interrupted: 'Yanıt bitmeden durdu. Yanıtın tamamını almak için yeniden sorun.',
    site_busy: 'Bu site aynı anda çok fazla soru soruyor. Biraz bekleyin, ardından tekrar deneyin.',
    site_daily_limit: 'Bu site bugün kullanabileceği yapay zekâyı kullandı. {wallet} ayarlarından günlük sınırını '
      + 'yükseltin veya yarın tekrar deneyin.',
    site_dictation_limit: 'Bu site bugünkü dikte dakikalarını kullandı. Sorunuzu yazın veya {wallet} ayarlarından '
      + 'sınırı yükseltin.',
    wallet_locked: '{wallet} kilitli. Kilidini açın, ardından tekrar deneyin.',
    wallet_not_set_up: '{wallet} henüz kurulmadı. Kurulumu tamamlamak için açın, ardından tekrar deneyin.',
    no_account: '{wallet} içinde henüz yapay zekâ hesabı yok. {wallet} içine bir hesap ekleyin, ardından tekrar '
      + 'deneyin.',
    account_removed: 'Yanıt veren hesap {wallet} içinden kaldırıldı. Başka bir hesapla yanıt almak için yeniden '
      + 'sorun.',
    site_not_connected: 'Bu site henüz yapay zekânıza bağlı değil. Bağlayın, ardından tekrar deneyin.',
    approval_needed: '{wallet} bu site için onayınızı bekliyor. Onaylamak için Yapay zekânızı bağlayın düğmesine '
      + 'tıklayın.',
    site_declined: 'Bu siteyi {wallet} içinde reddettiniz. Onaylamak için yeniden bağlanın.',
    wallet_window_closed: '{wallet} penceresi bitmeden kapandı. Tamamlamak için yeniden bağlanın.',
    wallet_stopped: '{wallet} bitmeden durdu. Tekrar deneyin.',
    answer_stopped: 'Yanıt {wallet} içinde durduruldu. Hazır olduğunuzda yeniden sorun.',
    wallet_updated: '{wallet} güncellendi. Kullanmaya devam etmek için bu sayfayı yeniden yükleyin.',
    wallet_error: '{wallet} yanıt veremedi. Biraz sonra tekrar deneyin.',
    dictation_unavailable: '{account} dikte desteklemiyor. Sorunuzu yazın veya {wallet} içinde dikte destekleyen bir '
      + 'hesap seçin.',
    site_tools_failed: 'Bu sitenin araçları yanıt vermiyor. Biraz sonra tekrar deneyin.',
    tool_images_unsupported: '{account} bu sitenin araçlarının döndürdüğü görselleri göremiyor. {wallet} içinde '
      + 'görselleri okuyabilen bir model seçin, ardından tekrar deneyin.',
  },
  local: {
    approval_needed: 'TensorPass bu site için onayınızı bekliyor. Onaylamak için TensorPass bildirimine dokunun.',
    wallet_window_closed: 'TensorPass bitmeden kapandı. Tamamlamak için TensorPass\'ı kullan düğmesine yeniden '
      + 'dokunun.',
    wallet_stopped: 'TensorPass bu telefonda yanıt vermeyi bıraktı. TensorPass uygulamasını açın, ardından tekrar '
      + 'deneyin.',
  },
  web: {
    plan_inactive: 'TensorPass planınız etkin değil. Kullanmaya devam etmek için bir plan seçin.',
    plan_budget_spent: 'TensorPass planınız bu ayın bütçesini kullandı. Daha büyük bir plana geçin veya gelecek ayı '
      + 'bekleyin.',
    plan_level_not_included: 'TensorPass planınız bu zekâ düzeyini içermiyor. Kullanmak için daha büyük bir plana '
      + 'geçin.',
    account_signed_out: '{account} oturumunuzu kapattı. Giriş yapmak için yapay zekânızı yeniden bağlayın.',
    account_no_credit: '{account} hesabınızda kredi kalmadı. https://openrouter.ai/settings/credits adresinden kredi '
      + 'ekleyin veya başka bir hesap bağlamak için oturumu kapatın.',
    account_limit: '{account} şimdilik kullanım sınırına ulaştı. Daha sonra tekrar deneyin.',
    model_unavailable: '{account} bu sitenin kullandığı modeli sunmuyor. Başka bir hesap bağlayın veya daha sonra '
      + 'tekrar deneyin.',
    provider_refused: '{account} bu soruyu yanıtlayamadı. Biraz sonra tekrar deneyin.',
    dictation_unavailable: '{account} dikte desteklemiyor. Bunun yerine sorunuzu yazın.',
    tool_images_unsupported: '{account} bu sitenin araçlarının döndürdüğü görselleri göremiyor. Görsel gerektirmeyen '
      + 'bir soru sorun.',
  },
  generic: 'Bir sorun oluştu. Biraz sonra tekrar deneyin.',
};
