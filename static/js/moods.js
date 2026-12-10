import {t} from './i18n.js';

// The mood rules of the Tonight chips live here: tune the word lists in MOODS (the chip tips are in templates/partials/tonight.html; TMDB genres as given, keywords lower case).
const SAD = ['depressing', 'tragic', 'dreary', 'suicide', 'disturbed', 'serial killer', 'psychopath', 'dying and death'];
const HEAVY = ['Horror', 'War', 'Thriller', 'Crime'];

// A film has a mood with any of its genres or keywords, and none of the excluded ones.
export const MOODS = {
  light: {
    label: t('Light'),
    genres: ['Comedy', 'Family', 'Animation'],
    keywords: ['amused', 'hilarious', 'lighthearted', 'playful', 'whimsical', 'witty', 'cheerful'],
    notGenres: HEAVY,
    notKeywords: [...SAD, 'dark comedy'],
  },
  dark: {
    label: t('Dark'),
    genres: ['Horror'],
    keywords: ['neo-noir', 'dark comedy', 'psychological thriller', 'serial killer', 'psychopath', 'depressing', 'dreary', 'tragic', 'disturbed', 'suicide', 'dystopia', 'post-apocalyptic future', 'violence'],
    notGenres: ['Family', 'Animation', 'Comedy'],
    notKeywords: [],
  },
  mind: {
    label: t('Mind-bending'),
    genres: [],
    keywords: ['time travel', 'surrealism', 'philosophical', 'amnesia', 'parallel world', 'alternate reality', 'simulated reality', 'nonlinear timeline', 'twist ending', 'existentialism', 'time loop', 'multiverse'],
    notGenres: ['Family', 'Animation'],
    notKeywords: [],
  },
  feelgood: {
    label: t('Feel-good'),
    genres: [],
    keywords: ['inspirational', 'hopeful', 'heartwarming', 'uplifting', 'joyful', 'joyous', 'cheerful', 'compassionate', 'feel-good'],
    notGenres: HEAVY,
    notKeywords: SAD,
  },
};

export function hasMood(film, mood) {
  const rule = MOODS[mood];
  const genres = film.genres || [];
  const keywords = film.keywords || [];
  const any = (own, wanted) => wanted.some(word => own.includes(word));
  return (any(genres, rule.genres) || any(keywords, rule.keywords))
    && !any(genres, rule.notGenres) && !any(keywords, rule.notKeywords);
}

export const moodOf = film => Object.keys(MOODS).filter(mood => hasMood(film, mood));
