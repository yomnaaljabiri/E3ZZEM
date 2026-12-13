// Realistic SAMPLE data used in demo mode (no backend configured).
// Everything here is clearly fictional and is replaced by Supabase data
// once EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY are set.
import type { Challenge, Friend, FriendRequest, Moment } from '../types';

export const SAMPLE_FRIENDS: Friend[] = [
  { id: 'f1', name: 'Layla Haddad', username: 'layla.h', city: 'Amman', hue: 152, streak: 11, day: 11, xp: 412, shareActivity: true },
  { id: 'f2', name: 'Omar Khalil', username: 'omar_k', city: 'Irbid', hue: 38, streak: 6, day: 10, xp: 318, shareActivity: true },
  { id: 'f3', name: 'Sara Nasser', username: 'saranasser', city: 'Zarqa', hue: 200, streak: 11, day: 11, xp: 455, shareActivity: true },
  { id: 'f4', name: 'Yousef Saleh', username: 'yousef.s', city: 'Salt', hue: 12, streak: 3, day: 8, xp: 240, shareActivity: false },
  { id: 'f5', name: 'Noor Abbadi', username: 'noor.abb', city: 'Madaba', hue: 280, streak: 9, day: 11, xp: 389, shareActivity: true },
  { id: 'f6', name: 'Hamza Odeh', username: 'hamza_o', city: 'Aqaba', hue: 95, streak: 2, day: 7, xp: 205, shareActivity: true },
];

// Users discoverable through username search in demo mode.
export const DIRECTORY: Friend[] = [
  { id: 'd1', name: 'Rania Darwish', username: 'rania.d', city: 'Amman', hue: 330, streak: 5, day: 9, xp: 290, shareActivity: true },
  { id: 'd2', name: 'Khaled Mansour', username: 'khaled_m', city: 'Jerash', hue: 175, streak: 10, day: 10, xp: 402, shareActivity: true },
  { id: 'd3', name: 'Mariam Zoubi', username: 'mariam.z', city: 'Ajloun', hue: 55, streak: 4, day: 8, xp: 260, shareActivity: true },
  { id: 'd4', name: 'Tariq Hamdan', username: 'tariq.h', city: 'Karak', hue: 225, streak: 1, day: 5, xp: 120, shareActivity: true },
];

export const SAMPLE_REQUESTS: FriendRequest[] = [
  { id: 'r1', from: { id: 'd5', name: 'Aya Shami', username: 'aya.shami', city: 'Amman', hue: 300, streak: 7, day: 10, xp: 350, shareActivity: true }, at: Date.now() - 3600e3 },
];

export const DAILY_PROMPTS = {
  en: [
    'Share your Quran reading corner.',
    'What made you grateful today?',
    'Share a calm moment from your day.',
    'What did you learn today?',
    'Show us your table tonight.',
    'Where did you pray today?',
    'Capture the sky at Maghrib.',
    'Share something you cooked for someone.',
  ],
  ar: [
    'شاركنا ركن قراءتك للقرآن.',
    'ما الذي جعلك ممتناً اليوم؟',
    'شاركنا لحظة هدوء من يومك.',
    'ماذا تعلمت اليوم؟',
    'ورجينا سفرتك الليلة.',
    'وين صليت اليوم؟',
    'التقط سماء المغرب.',
    'شاركنا طبقاً أعددته لغيرك.',
  ],
};

export const promptForDay = (day: number, lang: 'en' | 'ar') => {
  const list = DAILY_PROMPTS[lang];
  // stable pseudo-random per day
  return list[(day * 7 + 3) % list.length];
};

const h = 3600e3;
export const NAMES_AR: Record<string, string> = {
  f1: 'ليلى حداد', f2: 'عمر خليل', f3: 'سارة ناصر', f4: 'يوسف صالح', f5: 'نور العبادي', f6: 'حمزة عودة',
  d1: 'رانيا درويش', d2: 'خالد منصور', d3: 'مريم الزعبي', d4: 'طارق حمدان', d5: 'آية الشامي',
};
export const localizeFriend = <T extends { id: string; name: string }>(f: T, lang: 'en' | 'ar'): T => (lang === 'ar' && NAMES_AR[f.id] ? { ...f, name: NAMES_AR[f.id] } : f);

export function sampleMoments(now = Date.now(), lang: 'en' | 'ar' = 'en'): Moment[] {
  const ar = lang === 'ar';
  const mk = (id: string, authorId: string, scene: number, caption: string, ago: number, viewed = false, prompt?: string): Moment => ({
    id, authorId, scene, caption, prompt, createdAt: now - ago * h, expiresAt: now - ago * h + 24 * h,
    audience: 'all', audienceIds: [], viewed, reactions: [],
  });
  return [
    mk('m1', 'f1', 0, ar ? 'عشا مع العيلة الليلة 🌙' : 'Dinner with the family tonight 🌙', 1.2, false, ar ? 'ورجينا سفرتك الليلة.' : 'Show us your table tonight.'),
    mk('m2', 'f3', 1, ar ? 'ركن قراءتي الصغير، خلصت الجزء ١١' : 'My little reading corner, Juz 11 done', 3, false, ar ? 'شاركنا ركن قراءتك للقرآن.' : 'Share your Quran reading corner.'),
    mk('m3', 'f2', 2, ar ? 'المغرب من السطح' : 'Maghrib from the rooftop', 5, true, ar ? 'التقط سماء المغرب.' : 'Capture the sky at Maghrib.'),
    mk('m4', 'f5', 3, ar ? 'علّقنا الفوانيس!' : 'Lanterns are up!', 8, false),
    mk('m5', 'f6', 4, ar ? 'تمر وماء. بسيط وكامل.' : 'Dates + water. Simple and perfect.', 14, true),
    // already expired: removed on load by purgeExpired()
    mk('mx', 'f2', 2, 'old', 30, true),
  ];
}

export function sampleChallenges(currentDay: number, lang: 'en' | 'ar' = 'en'): Challenge[] {
  const ar = lang === 'ar';
  const upTo = (n: number, skip: number[] = []) => Array.from({ length: n }, (_, i) => i + 1).filter((d) => !skip.includes(d));
  const done = Math.max(0, currentDay - 1);
  return [
    {
      id: 'c1', name: ar ? 'حلقة جزء كل يوم' : 'Juz a Day Circle', type: 'juz_daily', goal: ar ? 'قراءة جزء كل يوم' : 'Read one Juz every day', days: 30, startDay: 1,
      members: ['me', 'f1', 'f3', 'f5'],
      completions: { me: upTo(done, [6]), f1: upTo(done + 1), f3: upTo(done), f5: upTo(done, [4, 9]) },
      cheers: [
        { by: 'f1', text: ar ? 'استمروا، قربنا نخلص الثلث الأول 💚' : 'Halfway to the first third, keep going! 💚', at: Date.now() - 2 * h },
        { by: 'f3', text: ar ? 'القراءة سوا بتسهّل كثير' : 'Reading together makes it so much easier', at: Date.now() - 6 * h },
      ],
      createdAt: Date.now() - done * 24 * h,
    },
    {
      id: 'c2', name: ar ? 'كهف الجمعة' : 'Friday Al-Kahf', type: 'kahf', goal: ar ? 'قراءة سورة الكهف كل جمعة' : 'Read Surah Al-Kahf every Friday', days: 28, startDay: 1,
      members: ['me', 'f2', 'f4'],
      completions: { me: [2, 9].filter((d) => d <= done), f2: [2, 9].filter((d) => d <= done), f4: [2].filter((d) => d <= done) },
      cheers: [{ by: 'f2', text: ar ? 'نلتقي الجمعة إن شاء الله' : 'See you Friday inshaAllah', at: Date.now() - 20 * h }],
      createdAt: Date.now() - done * 24 * h,
    },
  ];
}

export const CHALLENGE_TEMPLATES = [
  { type: 'juz_daily', en: 'Read one Juz daily', ar: 'قراءة جزء يومياً', icon: 'book-open' },
  { type: 'memorize_5', en: 'Memorize five verses daily', ar: 'حفظ خمس آيات يومياً', icon: 'layers' },
  { type: 'kahf', en: 'Complete Surah Al-Kahf', ar: 'إتمام سورة الكهف', icon: 'sun' },
  { type: 'adhkar', en: 'Morning & evening Adhkar', ar: 'أذكار الصباح والمساء', icon: 'sunrise' },
  { type: 'custom', en: 'Custom goal', ar: 'هدف مخصص', icon: 'edit-3' },
] as const;
