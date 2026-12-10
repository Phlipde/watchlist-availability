import {t} from './i18n.js';

export function favoriteLabel(isFavorite) {
  return isFavorite ? t('Remove favorite') : t('Add favorite');
}
