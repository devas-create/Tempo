export type Lang = 'fr' | 'en'

export const messages = {
  fr: {
    'nav.bilan': 'Bilan',
    'nav.games': 'Parties',
    'nav.train': 'Exercices',
    'nav.concepts': 'Concepts',
    'home.h1': 'Comprends pourquoi tu perds tes parties.',
    'home.sub':
      "Entre ton pseudo Chess.com. Stockfish analyse tes parties dans ton navigateur et te dit où tu perds des points.",
    'home.pseudo': 'Ton pseudo Chess.com',
    'home.cta': 'Analyser mes parties',
    'home.b1': 'Sans compte',
    'home.b2': 'Gratuit',
    'home.b3': 'Analyse faite sur ton appareil',
    'import.title': 'On analyse tes parties',
    'import.sub':
      "Garde cet onglet ouvert. L'analyse se fait dans ton navigateur, rien n'est envoyé ailleurs.",
    soon: 'Cet écran arrive à l’étape suivante du build.',
    'concepts.title': 'Concepts',
    'concepts.sub':
      'Les idées derrière tes erreurs. Chaque fiche explique le motif et renvoie vers des exercices.',
    'concepts.all': 'Tous',
    'concepts.soon': 'Fiche bientôt disponible',
    'concepts.read': 'Lire la fiche',
    'settings.title': 'Réglages',
    'settings.lang': 'Langue',
    'settings.theme': 'Apparence',
    'settings.tone': 'Ton du coach',
    'theme.auto': 'Auto',
    'theme.light': 'Clair',
    'theme.dark': 'Sombre',
    'tone.kind': 'Bienveillant',
    'tone.direct': 'Direct',
    'tone.tech': 'Technique',
    'tone.friend': 'Ami',
    'settings.target': 'Classement visé',
    'settings.account': 'Compte',
    'settings.accountSoon': 'Créer un compte (bientôt)',
    'settings.data': 'Données',
    'settings.clear': "Effacer l'historique de cet appareil",
  },
  en: {
    'nav.bilan': 'Overview',
    'nav.games': 'Games',
    'nav.train': 'Training',
    'nav.concepts': 'Concepts',
    'home.h1': 'Understand why you lose your games.',
    'home.sub':
      'Enter your Chess.com username. Stockfish analyzes your games in your browser and shows where you lose points.',
    'home.pseudo': 'Your Chess.com username',
    'home.cta': 'Analyze my games',
    'home.b1': 'No account',
    'home.b2': 'Free',
    'home.b3': 'Analysis runs on your device',
    'import.title': 'Analyzing your games',
    'import.sub':
      'Keep this tab open. Analysis runs in your browser, nothing is sent elsewhere.',
    soon: 'This screen comes in the next build step.',
    'concepts.title': 'Concepts',
    'concepts.sub':
      'The ideas behind your mistakes. Each page explains the pattern and links to exercises.',
    'concepts.all': 'All',
    'concepts.soon': 'Page coming soon',
    'concepts.read': 'Read the page',
    'settings.title': 'Settings',
    'settings.lang': 'Language',
    'settings.theme': 'Appearance',
    'settings.tone': 'Coach tone',
    'theme.auto': 'Auto',
    'theme.light': 'Light',
    'theme.dark': 'Dark',
    'tone.kind': 'Kind',
    'tone.direct': 'Direct',
    'tone.tech': 'Technical',
    'tone.friend': 'Friend',
    'settings.target': 'Target rating',
    'settings.account': 'Account',
    'settings.accountSoon': 'Create an account (soon)',
    'settings.data': 'Data',
    'settings.clear': 'Clear history on this device',
  },
} as const

export type MsgKey = keyof (typeof messages)['fr']

export function translate(lang: Lang, key: MsgKey): string {
  return messages[lang][key] ?? key
}
