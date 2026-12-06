export interface LanguageMeta {
    id: string;
    name: string;
    nativeName: string;
    flag: string;
    code: string;
    greetings: { morning: string; afternoon: string; evening: string };
    accentKeys: string[];
    tagline: string;
}

export interface PhraseOfDay {
    target: string;
    romanization?: string;
    native: string;
    note: string;
    category: string;
}

export interface StarterVocab {
    id: number;
    target_text: string;
    native_text: string;
    romanization?: string;
    category: string;
    is_character: boolean;
}

export interface OfflineConjugationDrill {
    verb: string;
    translation: string;
    subject: string;
    tense: string;
    sentence: string;
    answer: string;
}

export interface OfflineDashPuzzle {
    language: string;
    code: string;
    correct_answer: string;
    distractors: string[];
    explanation?: string;
}

export const SUPPORTED_LANGUAGES: LanguageMeta[] = [
    {
        id: 'french',
        name: 'French',
        nativeName: 'Français',
        flag: '🇫🇷',
        code: 'fr',
        greetings: { morning: 'Bonjour', afternoon: 'Bon après-midi', evening: 'Bonsoir' },
        accentKeys: ['é', 'è', 'ê', 'ë', 'à', 'â', 'ç', 'î', 'ï', 'ô', 'ù', 'û', 'œ'],
        tagline: 'Art of conversation & cinema'
    },
    {
        id: 'korean',
        name: 'Korean',
        nativeName: '한국어',
        flag: '🇰🇷',
        code: 'ko',
        greetings: { morning: '좋은 아침이에요', afternoon: '안녕하세요', evening: '좋은 저녁이에요' },
        accentKeys: [],
        tagline: 'Hangul, K-culture & natural flow'
    },
    {
        id: 'spanish',
        name: 'Spanish',
        nativeName: 'Español',
        flag: '🇪🇸',
        code: 'es',
        greetings: { morning: '¡Buenos días!', afternoon: '¡Buenas tardes!', evening: '¡Buenas noches!' },
        accentKeys: ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü', '¿', '¡'],
        tagline: 'Warm rhythms across 20+ countries'
    },
    {
        id: 'japanese',
        name: 'Japanese',
        nativeName: '日本語',
        flag: '🇯🇵',
        code: 'ja',
        greetings: { morning: 'おはようございます', afternoon: 'こんにちは', evening: 'こんばんは' },
        accentKeys: [],
        tagline: 'Nuance, craft & everyday life'
    },
    {
        id: 'german',
        name: 'German',
        nativeName: 'Deutsch',
        flag: '🇩🇪',
        code: 'de',
        greetings: { morning: 'Guten Morgen', afternoon: 'Guten Tag', evening: 'Guten Abend' },
        accentKeys: ['ä', 'ö', 'ü', 'ß'],
        tagline: 'Precision, science & storytelling'
    },
    {
        id: 'russian',
        name: 'Russian',
        nativeName: 'Русский',
        flag: '🇷🇺',
        code: 'ru',
        greetings: { morning: 'Доброе утро', afternoon: 'Добрый день', evening: 'Добрый вечер' },
        accentKeys: ['ё', 'й', 'ъ', 'ы', 'ь', 'э', 'ю', 'я'],
        tagline: 'Cyrillic script & classic literature'
    },
    {
        id: 'ukrainian',
        name: 'Ukrainian',
        nativeName: 'Українська',
        flag: '🇺🇦',
        code: 'uk',
        greetings: { morning: 'Доброго ранку', afternoon: 'Доброго дня', evening: 'Доброго вечора' },
        accentKeys: ['ґ', 'є', 'і', 'ї'],
        tagline: 'Melodic Slavic poetry & warmth'
    },
    {
        id: 'italian',
        name: 'Italian',
        nativeName: 'Italiano',
        flag: '🇮🇹',
        code: 'it',
        greetings: { morning: 'Buongiorno', afternoon: 'Buon pomeriggio', evening: 'Buonasera' },
        accentKeys: ['à', 'è', 'é', 'ì', 'ò', 'ù'],
        tagline: 'Espresso, music & expressive speech'
    }
];

export function getLanguageMeta(language: string | undefined): LanguageMeta {
    const key = (language || 'french').trim().toLowerCase();
    const found = SUPPORTED_LANGUAGES.find(
        (l) => l.id === key || l.name.toLowerCase() === key || key.includes(l.id)
    );
    return (
        found || {
            id: key || 'custom',
            name: language || 'French',
            nativeName: language || 'Language',
            flag: '🌍',
            code: key.slice(0, 2) || 'en',
            greetings: { morning: 'Good morning', afternoon: 'Hello', evening: 'Good evening' },
            accentKeys: ['é', 'è', 'ñ', 'ü'],
            tagline: 'Custom immersion journey'
        }
    );
}

export function getTimeGreeting(language: string | undefined): { target: string; period: string } {
    const meta = getLanguageMeta(language);
    const hour = new Date().getHours();
    if (hour < 12) return { target: meta.greetings.morning, period: 'Morning session' };
    if (hour < 18) return { target: meta.greetings.afternoon, period: 'Afternoon session' };
    return { target: meta.greetings.evening, period: 'Evening session' };
}

const PHRASES_BY_LANG: Record<string, PhraseOfDay[]> = {
    french: [
        {
            target: "Petit à petit, l'oiseau fait son nid.",
            native: 'Little by little, the bird builds its nest.',
            note: 'Classic French proverb for steady daily language progress.',
            category: 'Proverb'
        },
        {
            target: "J'ai hâte de découvrir ce café.",
            native: "I can't wait to discover this café.",
            note: '"Avoir hâte de" is the natural everyday way to say "looking forward to".',
            category: 'Everyday'
        },
        {
            target: 'Ça te dit de prendre un verre ce soir ?',
            native: 'Do you feel like grabbing a drink tonight?',
            note: '"Ça te dit de..." is warm, casual French used among friends.',
            category: 'Social'
        },
        {
            target: 'Coup de cœur',
            native: 'Instant favorite / love at first sight',
            note: 'Used for books, cafés, songs, or places you immediately adore.',
            category: 'Expression'
        },
        {
            target: 'On se tient au courant !',
            native: "Let's keep each other posted!",
            note: 'Literally "we hold ourselves to the current" — heard constantly in France.',
            category: 'Everyday'
        }
    ],
    korean: [
        {
            target: '천 리 길도 한 걸음부터.',
            romanization: 'Cheon ri gildo han georeumbuteo.',
            native: 'Even a thousand-mile journey begins with a single step.',
            note: 'Beloved Korean proverb celebrating small consistent habits.',
            category: 'Proverb'
        },
        {
            target: '오늘 하루 어땠어요?',
            romanization: 'Oneul haru eottaesseoyo?',
            native: 'How was your day today?',
            note: 'Warm polite check-in you can use with friends or coworkers.',
            category: 'Everyday'
        },
        {
            target: '따뜻한 아메리카노 한 잔 주세요.',
            romanization: 'Ttatteutan amerikano han jan juseyo.',
            native: 'One hot Americano, please.',
            note: 'Essential Korean café phrase — swap 따뜻한 (hot) for 아이스 (iced)!',
            category: 'Café'
        },
        {
            target: '덕분에 정말 즐거웠어요.',
            romanization: 'Deokbune jeongmal jeulgeowosseoyo.',
            native: 'Thanks to you, I had a wonderful time.',
            note: '"덕분에" carries genuine warmth and gratitude.',
            category: 'Social'
        },
        {
            target: '천천히 말씀해 주실 수 있어요?',
            romanization: 'Cheoncheonhi malsseumhae jusil su isseoyo?',
            native: 'Could you please speak a little slower?',
            note: 'Super polite survival phrase that natives love hearing from learners.',
            category: 'Survival'
        }
    ],
    spanish: [
        {
            target: 'Poco a poco se llega lejos.',
            native: 'Little by little, one goes far.',
            note: 'Encouraging reminder that five minutes a day compounds fast.',
            category: 'Proverb'
        },
        {
            target: '¿Me recomiendas algo típico de aquí?',
            native: 'Could you recommend something local from here?',
            note: 'Instant conversation starter at restaurants and markets.',
            category: 'Travel'
        },
        {
            target: '¡Qué buena onda!',
            native: 'What a great vibe!',
            note: 'Friendly colloquial expression widely used across Latin America.',
            category: 'Social'
        },
        {
            target: 'Me encantaría practicar un poco más.',
            native: 'I would love to practice a little more.',
            note: '"Me encantaría" is softer and warmer than "Quiero".',
            category: 'Everyday'
        }
    ],
    japanese: [
        {
            target: '継続は力なり。',
            romanization: 'Keizoku wa chikara nari.',
            native: 'Continuity is strength.',
            note: 'Timeless Japanese motto for mastering any craft.',
            category: 'Proverb'
        },
        {
            target: 'おすすめは何ですか？',
            romanization: 'Osusume wa nan desu ka?',
            native: 'What do you recommend?',
            note: 'Polite, natural phrase for cafés, izakayas, and shops.',
            category: 'Dining'
        },
        {
            target: 'もう一度ゆっくり言ってもらえますか？',
            romanization: 'Mou ichido yukkuri itte moraemasu ka?',
            native: 'Could you say that once more slowly?',
            note: 'Helpful everyday sentence when chatting with native speakers.',
            category: 'Survival'
        }
    ],
    german: [
        {
            target: 'Übung macht den Meister.',
            native: 'Practice makes the master.',
            note: 'Classic German saying — literally "practice makes master".',
            category: 'Proverb'
        },
        {
            target: 'Ich hätte gern einen Kaffee zum Mitnehmen.',
            native: 'I would like a coffee to go, please.',
            note: '"Ich hätte gern" is the gold-standard polite ordering phrase.',
            category: 'Café'
        },
        {
            target: 'Das macht Sinn!',
            native: 'That makes sense!',
            note: 'Natural conversational agreement heard everywhere in Germany.',
            category: 'Everyday'
        }
    ],
    russian: [
        {
            target: 'Тише едешь — дальше будешь.',
            romanization: 'Tishe yedesh — dalshe budesh.',
            native: 'The quieter you go, the further you will get.',
            note: 'Russian proverb praising patience and steady progress.',
            category: 'Proverb'
        },
        {
            target: 'Можно мне чашку кофе, пожалуйста?',
            romanization: 'Mozhno mne chashku kofe, pozhaluysta?',
            native: 'May I have a cup of coffee, please?',
            note: '"Можно мне..." is polite and effortless in any café.',
            category: 'Café'
        }
    ],
    ukrainian: [
        {
            target: 'Як ваші справи сьогодні?',
            romanization: 'Yak vashi spravy sohodni?',
            native: 'How are you doing today?',
            note: 'Polite, friendly opening for any conversation.',
            category: 'Everyday'
        },
        {
            target: 'Мені дуже приємно познайомитися.',
            romanization: 'Meni duzhe pryyemno poznayomytysya.',
            native: 'It is very nice to meet you.',
            note: 'Warm introduction phrase for new acquaintances.',
            category: 'Social'
        }
    ],
    italian: [
        {
            target: 'Chi va piano, va sano e va lontano.',
            native: 'He who goes slowly, goes safely and goes far.',
            note: 'Beloved Italian proverb for enjoying the learning journey.',
            category: 'Proverb'
        },
        {
            target: 'Un cappuccino e un cornetto, per favore.',
            native: 'A cappuccino and a croissant, please.',
            note: 'The quintessential Italian morning ritual at the bar.',
            category: 'Café'
        }
    ]
};

export function getPhraseOfTheDay(language: string | undefined, offset = 0): PhraseOfDay {
    const meta = getLanguageMeta(language);
    const list = PHRASES_BY_LANG[meta.id] || PHRASES_BY_LANG.french;
    const dayIndex = Math.floor(Date.now() / 86400000) + offset;
    return list[((dayIndex % list.length) + list.length) % list.length];
}

const STARTER_DECKS: Record<string, Omit<StarterVocab, 'id' | 'is_character'>[]> = {
    french: [
        { target_text: 'Bonjour', native_text: 'Hello / Good morning', category: 'Greetings' },
        { target_text: 'Merci beaucoup', native_text: 'Thank you very much', category: 'Politeness' },
        { target_text: 'Excusez-moi', native_text: 'Excuse me', category: 'Politeness' },
        { target_text: 'Je voudrais...', native_text: 'I would like...', category: 'Ordering' },
        { target_text: "L'addition, s'il vous plaît", native_text: 'The check, please', category: 'Dining' },
        { target_text: 'Un café crème', native_text: 'Coffee with steamed milk', category: 'Café' },
        { target_text: 'Avec plaisir', native_text: 'With pleasure', category: 'Social' },
        { target_text: 'Où se trouve... ?', native_text: 'Where is... located?', category: 'Travel' },
        { target_text: 'C’est délicieux', native_text: 'It is delicious', category: 'Dining' },
        { target_text: 'À tout à l’heure', native_text: 'See you later today', category: 'Greetings' },
        { target_text: 'Quoi de neuf ?', native_text: "What's new?", category: 'Social' },
        { target_text: 'Bonne journée !', native_text: 'Have a great day!', category: 'Greetings' }
    ],
    korean: [
        { target_text: '안녕하세요', native_text: 'Hello (polite)', romanization: 'annyeonghaseyo', category: 'Greetings' },
        { target_text: '감사합니다', native_text: 'Thank you', romanization: 'gamsahamnida', category: 'Politeness' },
        { target_text: '잠시만요', native_text: 'Just a moment / Excuse me', romanization: 'jamsimanyo', category: 'Survival' },
        { target_text: '이거 얼마예요?', native_text: 'How much is this?', romanization: 'igeo eolmayeyo?', category: 'Shopping' },
        { target_text: '맛있어요', native_text: 'It is delicious', romanization: 'masisseoyo', category: 'Dining' },
        { target_text: '괜찮아요', native_text: "It's okay / No thank you", romanization: 'gwaenchanayo', category: 'Everyday' },
        { target_text: '물 좀 주세요', native_text: 'Some water, please', romanization: 'mul jom juseyo', category: 'Dining' },
        { target_text: '어디에 있어요?', native_text: 'Where is it?', romanization: 'eodie isseoyo?', category: 'Travel' },
        { target_text: '잘 지냈어요?', native_text: 'Have you been well?', romanization: 'jal jinaesseoyo?', category: 'Social' },
        { target_text: '도와주세요', native_text: 'Please help me', romanization: 'dowajuseyo', category: 'Survival' },
        { target_text: '커피 한 잔', native_text: 'One cup of coffee', romanization: 'keopi han jan', category: 'Café' },
        { target_text: '또 만나요', native_text: 'See you again', romanization: 'tto mannayo', category: 'Greetings' }
    ],
    spanish: [
        { target_text: '¿Cómo estás?', native_text: 'How are you?', category: 'Greetings' },
        { target_text: 'Muchas gracias', native_text: 'Thank you very much', category: 'Politeness' },
        { target_text: 'La cuenta, por favor', native_text: 'The bill, please', category: 'Dining' },
        { target_text: '¿Cuánto cuesta?', native_text: 'How much does it cost?', category: 'Shopping' },
        { target_text: 'Me gusta mucho', native_text: 'I like it a lot', category: 'Everyday' },
        { target_text: 'Sin problema', native_text: 'No problem', category: 'Social' },
        { target_text: '¿Dónde está el metro?', native_text: 'Where is the subway?', category: 'Travel' },
        { target_text: 'Qué rico', native_text: 'How delicious', category: 'Dining' },
        { target_text: 'Hasta pronto', native_text: 'See you soon', category: 'Greetings' },
        { target_text: 'Por supuesto', native_text: 'Of course', category: 'Everyday' }
    ],
    japanese: [
        { target_text: 'ありがとうございます', native_text: 'Thank you very much', romanization: 'arigatou gozaimasu', category: 'Politeness' },
        { target_text: 'すみません', native_text: 'Excuse me / Sorry', romanization: 'sumimasen', category: 'Survival' },
        { target_text: 'おいしいです', native_text: 'It is delicious', romanization: 'oishii desu', category: 'Dining' },
        { target_text: 'いくらですか？', native_text: 'How much is it?', romanization: 'ikura desu ka?', category: 'Shopping' },
        { target_text: 'お会計お願いします', native_text: 'Check, please', romanization: 'okaikei onegaishimasu', category: 'Dining' },
        { target_text: 'だいじょうぶです', native_text: "I'm fine / It's okay", romanization: 'daijoubu desu', category: 'Everyday' },
        { target_text: 'またね', native_text: 'See you later', romanization: 'mata ne', category: 'Greetings' },
        { target_text: 'わかりました', native_text: 'I understand', romanization: 'wakarimashita', category: 'Everyday' }
    ],
    german: [
        { target_text: 'Vielen Dank', native_text: 'Many thanks', category: 'Politeness' },
        { target_text: 'Entschuldigung', native_text: 'Excuse me', category: 'Survival' },
        { target_text: 'Die Rechnung, bitte', native_text: 'The check, please', category: 'Dining' },
        { target_text: 'Wie geht es dir?', native_text: 'How are you?', category: 'Greetings' },
        { target_text: 'Das schmeckt gut', native_text: 'That tastes good', category: 'Dining' },
        { target_text: 'Kein Problem', native_text: 'No problem', category: 'Everyday' },
        { target_text: 'Bis bald!', native_text: 'See you soon!', category: 'Greetings' },
        { target_text: 'Was kostet das?', native_text: 'How much is this?', category: 'Shopping' }
    ],
    russian: [
        { target_text: 'Спасибо большое', native_text: 'Thank you very much', romanization: 'spasibo bolshoye', category: 'Politeness' },
        { target_text: 'Извините', native_text: 'Excuse me', romanization: 'izvinite', category: 'Survival' },
        { target_text: 'Сколько это стоит?', native_text: 'How much does it cost?', romanization: 'skolko eto stoit?', category: 'Shopping' },
        { target_text: 'Очень вкусно', native_text: 'Very delicious', romanization: 'ochen vkusno', category: 'Dining' },
        { target_text: 'Как дела?', native_text: 'How are things?', romanization: 'kak dela?', category: 'Greetings' },
        { target_text: 'До встречи', native_text: 'Until we meet again', romanization: 'do vstrechi', category: 'Greetings' }
    ],
    ukrainian: [
        { target_text: 'Дякую вам', native_text: 'Thank you', romanization: 'dyakuyu vam', category: 'Politeness' },
        { target_text: 'Будь ласка', native_text: 'Please / You are welcome', romanization: 'bud laska', category: 'Politeness' },
        { target_text: 'Дуже смачно', native_text: 'Very delicious', romanization: 'duzhe smachno', category: 'Dining' },
        { target_text: 'Скільки це коштує?', native_text: 'How much does it cost?', romanization: 'skilky tse koshtuye?', category: 'Shopping' },
        { target_text: 'До побачення', native_text: 'Goodbye', romanization: 'do pobachennya', category: 'Greetings' }
    ],
    italian: [
        { target_text: 'Grazie mille', native_text: 'Thanks a thousand', category: 'Politeness' },
        { target_text: 'Mi scusi', native_text: 'Excuse me (formal)', category: 'Survival' },
        { target_text: 'Il conto, per favore', native_text: 'The bill, please', category: 'Dining' },
        { target_text: 'Buonissimo!', native_text: 'So delicious!', category: 'Dining' },
        { target_text: 'A presto', native_text: 'See you soon', category: 'Greetings' },
        { target_text: 'Quanto costa?', native_text: 'How much is it?', category: 'Shopping' }
    ]
};

export function getStarterVocab(language: string | undefined): StarterVocab[] {
    const meta = getLanguageMeta(language);
    const items = STARTER_DECKS[meta.id] || STARTER_DECKS.french;
    return items.map((item, idx) => ({
        ...item,
        id: -(idx + 1),
        is_character: false
    }));
}

const OFFLINE_CONJUGATIONS: Record<string, OfflineConjugationDrill[]> = {
    french: [
        { verb: 'parler', translation: 'to speak', subject: 'Nous', tense: 'Présent', sentence: 'Nous parlons français tous les jours.', answer: 'parlons' },
        { verb: 'aller', translation: 'to go', subject: 'Je', tense: 'Présent', sentence: 'Je vais au café le matin.', answer: 'vais' },
        { verb: 'avoir', translation: 'to have', subject: 'Ils', tense: 'Présent', sentence: 'Ils ont deux chats curieux.', answer: 'ont' },
        { verb: 'être', translation: 'to be', subject: 'Vous', tense: 'Présent', sentence: 'Vous êtes prêts pour le voyage ?', answer: 'êtes' },
        { verb: 'faire', translation: 'to do / make', subject: 'Elle', tense: 'Passé composé', sentence: 'Elle a fait un gâteau au chocolat.', answer: 'a fait' },
        { verb: 'prendre', translation: 'to take', subject: 'Tu', tense: 'Présent', sentence: 'Tu prends un croissant ?', answer: 'prends' },
        { verb: 'vouloir', translation: 'to want', subject: 'Je', tense: 'Conditionnel', sentence: 'Je voudrais un thé vert.', answer: 'voudrais' }
    ],
    spanish: [
        { verb: 'hablar', translation: 'to speak', subject: 'Nosotros', tense: 'Presente', sentence: 'Nosotros hablamos español cada día.', answer: 'hablamos' },
        { verb: 'ir', translation: 'to go', subject: 'Yo', tense: 'Presente', sentence: 'Yo voy al mercado ahora.', answer: 'voy' },
        { verb: 'tener', translation: 'to have', subject: 'Ella', tense: 'Presente', sentence: 'Ella tiene mucha energía hoy.', answer: 'tiene' },
        { verb: 'comer', translation: 'to eat', subject: 'Tú', tense: 'Pretérito', sentence: 'Ayer tú comiste paella.', answer: 'comiste' },
        { verb: 'poder', translation: 'to be able to', subject: 'Nosotros', tense: 'Presente', sentence: 'Nosotros podemos practicar juntos.', answer: 'podemos' }
    ],
    korean: [
        { verb: '가다', translation: 'to go', subject: '저는', tense: 'Present Polite (-아요/어요)', sentence: '저는 매일 카페에 가요.', answer: '가요' },
        { verb: '먹다', translation: 'to eat', subject: '친구가', tense: 'Past Polite (-았어요/었어요)', sentence: '친구가 비빔밥을 먹었어요.', answer: '먹었어요' },
        { verb: '하다', translation: 'to do', subject: '우리는', tense: 'Present Polite (-해요)', sentence: '우리는 한국어를 공부해요.', answer: '공부해요' },
        { verb: '마시다', translation: 'to drink', subject: '저는', tense: 'Present Polite (-아요/어요)', sentence: '저는 아침에 커피를 마셔요.', answer: '마셔요' },
        { verb: '보다', translation: 'to see / watch', subject: '어제', tense: 'Past Polite (-았어요/었어요)', sentence: '어제 재미있는 영화를 봤어요.', answer: '봤어요' }
    ],
    german: [
        { verb: 'sprechen', translation: 'to speak', subject: 'Du', tense: 'Präsens', sentence: 'Du sprichst schon sehr gut Deutsch.', answer: 'sprichst' },
        { verb: 'gehen', translation: 'to go', subject: 'Wir', tense: 'Präsens', sentence: 'Wir gehen heute ins Kino.', answer: 'gehen' },
        { verb: 'haben', translation: 'to have', subject: 'Er', tense: 'Präsens', sentence: 'Er hat eine gute Idee.', answer: 'hat' },
        { verb: 'sein', translation: 'to be', subject: 'Ich', tense: 'Präsens', sentence: 'Ich bin bereit zu lernen.', answer: 'bin' }
    ]
};

export function getOfflineConjugationDrills(language: string | undefined): OfflineConjugationDrill[] {
    const meta = getLanguageMeta(language);
    return OFFLINE_CONJUGATIONS[meta.id] || OFFLINE_CONJUGATIONS.french;
}

export function getOfflineDashPuzzles(language: string | undefined): OfflineDashPuzzle[] {
    const meta = getLanguageMeta(language);
    const deck = getStarterVocab(meta.name);
    return deck.map((item, idx) => {
        const others = deck.filter((_, i) => i !== idx);
        const shuffledOthers = [...others].sort(() => Math.random() - 0.5).slice(0, 3);
        return {
            language: meta.name,
            code: `Translate into English:\n\n“${item.target_text}”${item.romanization ? `\n(${item.romanization})` : ''}`,
            correct_answer: item.native_text,
            distractors: shuffledOthers.map((o) => o.native_text)
        };
    });
}

export const JOURNAL_IDEA_PROMPTS = [
    { label: 'Morning Ritual', icon: '☕', prompt: 'Describe your morning routine and your first drink of the day.' },
    { label: 'Dream Trip', icon: '✈️', prompt: 'Where would you fly tomorrow if you had a free ticket?' },
    { label: 'Favorite Meal', icon: '🍜', prompt: 'Write about a dish that always puts you in a great mood.' },
    { label: 'Weekend Plan', icon: '🌿', prompt: 'What are you excited to do this weekend?' }
];
