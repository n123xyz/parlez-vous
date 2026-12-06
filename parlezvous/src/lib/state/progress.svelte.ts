import { playCelebration, playCorrect, setSoundFxEnabled, isSoundFxEnabled } from '$lib/services/sound';

export type ThemeMode = 'dark' | 'light';
export type ActivityType = 'flashcards' | 'journal' | 'conjugator' | 'avatar' | 'dash' | 'canvas' | 'vision' | 'coding';

export interface DailyQuest {
    id: string;
    title: string;
    description: string;
    activity: ActivityType;
    target: number;
    progress: number;
    xpReward: number;
    completed: boolean;
    href: string;
}

export interface Achievement {
    id: string;
    title: string;
    description: string;
    icon: string;
    unlocked: boolean;
    progress: number;
    target: number;
}

export interface XpPopup {
    id: number;
    amount: number;
    label: string;
}

interface PersistedProgress {
    totalXp: number;
    dailyGoal: number;
    streak: number;
    bestStreak: number;
    lastActiveDate: string | null;
    activityByDate: Record<string, number>;
    counts: Record<ActivityType, number>;
    dailyQuestDate: string;
    dailyCounts: Record<ActivityType, number>;
    claimedQuestIds: string[];
    highScores: {
        dash: number;
        coding: number;
        conjugator: number;
    };
}

const PROGRESS_KEY = 'parlezvous_progress_v2';
const THEME_KEY = 'parlezvous_theme';

export function getLocalDateKey(date = new Date()): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function defaultCounts(): Record<ActivityType, number> {
    return {
        flashcards: 0,
        journal: 0,
        conjugator: 0,
        avatar: 0,
        dash: 0,
        canvas: 0,
        vision: 0,
        coding: 0
    };
}

function createInitialPersisted(): PersistedProgress {
    return {
        totalXp: 0,
        dailyGoal: 50,
        streak: 0,
        bestStreak: 0,
        lastActiveDate: null,
        activityByDate: {},
        counts: defaultCounts(),
        dailyQuestDate: getLocalDateKey(),
        dailyCounts: defaultCounts(),
        claimedQuestIds: [],
        highScores: {
            dash: 0,
            coding: 0,
            conjugator: 0
        }
    };
}

export const progressState = $state({
    theme: 'dark' as ThemeMode,
    soundEnabled: true,
    totalXp: 0,
    dailyGoal: 50,
    streak: 0,
    bestStreak: 0,
    lastActiveDate: null as string | null,
    activityByDate: {} as Record<string, number>,
    counts: defaultCounts(),
    dailyQuestDate: getLocalDateKey(),
    dailyCounts: defaultCounts(),
    claimedQuestIds: [] as string[],
    highScores: {
        dash: 0,
        coding: 0,
        conjugator: 0
    },
    popups: [] as XpPopup[],
    initialized: false
});

let nextPopupId = 1;

function persist() {
    if (typeof window === 'undefined') return;
    try {
        const snapshot: PersistedProgress = {
            totalXp: progressState.totalXp,
            dailyGoal: progressState.dailyGoal,
            streak: progressState.streak,
            bestStreak: progressState.bestStreak,
            lastActiveDate: progressState.lastActiveDate,
            activityByDate: { ...progressState.activityByDate },
            counts: { ...progressState.counts },
            dailyQuestDate: progressState.dailyQuestDate,
            dailyCounts: { ...progressState.dailyCounts },
            claimedQuestIds: [...progressState.claimedQuestIds],
            highScores: { ...progressState.highScores }
        };
        localStorage.setItem(PROGRESS_KEY, JSON.stringify(snapshot));
    } catch {
        // ignore storage failures
    }
}

export function initProgress() {
    if (typeof window === 'undefined') return;
    try {
        const savedTheme = localStorage.getItem(THEME_KEY);
        if (savedTheme === 'light' || savedTheme === 'dark') {
            progressState.theme = savedTheme;
            document.documentElement.setAttribute('data-theme', savedTheme);
        }
    } catch {
        // ignore
    }

    progressState.soundEnabled = isSoundFxEnabled();

    try {
        const raw = localStorage.getItem(PROGRESS_KEY);
        if (raw) {
            const parsed = JSON.parse(raw) as Partial<PersistedProgress>;
            const initial = createInitialPersisted();
            progressState.totalXp = parsed.totalXp ?? initial.totalXp;
            progressState.dailyGoal = parsed.dailyGoal ?? initial.dailyGoal;
            progressState.streak = parsed.streak ?? initial.streak;
            progressState.bestStreak = parsed.bestStreak ?? initial.bestStreak;
            progressState.lastActiveDate = parsed.lastActiveDate ?? null;
            progressState.activityByDate = parsed.activityByDate ?? {};
            progressState.counts = { ...defaultCounts(), ...(parsed.counts || {}) };
            progressState.highScores = { ...initial.highScores, ...(parsed.highScores || {}) };

            const today = getLocalDateKey();
            if (parsed.dailyQuestDate === today) {
                progressState.dailyQuestDate = today;
                progressState.dailyCounts = { ...defaultCounts(), ...(parsed.dailyCounts || {}) };
                progressState.claimedQuestIds = parsed.claimedQuestIds ?? [];
            } else {
                progressState.dailyQuestDate = today;
                progressState.dailyCounts = defaultCounts();
                progressState.claimedQuestIds = [];
            }
        }
    } catch {
        // ignore corrupt state
    }

    recomputeStreak();
    progressState.initialized = true;
}

export function setTheme(mode: ThemeMode) {
    progressState.theme = mode;
    if (typeof window !== 'undefined') {
        document.documentElement.setAttribute('data-theme', mode);
        try {
            localStorage.setItem(THEME_KEY, mode);
        } catch {
            // ignore
        }
    }
}

export function toggleTheme() {
    setTheme(progressState.theme === 'dark' ? 'light' : 'dark');
}

export function toggleSoundFx() {
    const next = !progressState.soundEnabled;
    progressState.soundEnabled = next;
    setSoundFxEnabled(next);
}

export function setDailyGoal(xp: number) {
    progressState.dailyGoal = Math.max(10, Math.min(500, xp));
    persist();
}

export function getTodayXp(): number {
    return progressState.activityByDate[getLocalDateKey()] || 0;
}

export function recomputeStreak() {
    const today = new Date();
    const todayKey = getLocalDateKey(today);
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const yesterdayKey = getLocalDateKey(yesterday);

    let cursor = new Date(today);
    if ((progressState.activityByDate[todayKey] || 0) > 0) {
        // start from today
    } else if ((progressState.activityByDate[yesterdayKey] || 0) > 0) {
        cursor = yesterday;
    } else {
        progressState.streak = 0;
        return;
    }

    let count = 0;
    while (count < 3650) {
        const key = getLocalDateKey(cursor);
        if ((progressState.activityByDate[key] || 0) > 0) {
            count++;
            cursor.setDate(cursor.getDate() - 1);
        } else {
            break;
        }
    }

    progressState.streak = count;
    if (count > progressState.bestStreak) {
        progressState.bestStreak = count;
    }
}

export function syncJournalDates(dates: string[]) {
    let changed = false;
    for (const raw of dates) {
        const key = raw.slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(key) && !progressState.activityByDate[key]) {
            progressState.activityByDate[key] = 25;
            changed = true;
        }
    }
    if (changed) {
        recomputeStreak();
        persist();
    }
}

export function getDailyQuests(): DailyQuest[] {
    const today = getLocalDateKey();
    if (progressState.dailyQuestDate !== today) {
        progressState.dailyQuestDate = today;
        progressState.dailyCounts = defaultCounts();
        progressState.claimedQuestIds = [];
    }

    const dc = progressState.dailyCounts;
    return [
        {
            id: 'q_flashcards',
            title: 'Memory Spark',
            description: 'Review 5 flashcards or match cards',
            activity: 'flashcards',
            target: 5,
            progress: Math.min(5, dc.flashcards || 0),
            xpReward: 25,
            completed: (dc.flashcards || 0) >= 5,
            href: '/flashcards'
        },
        {
            id: 'q_drills',
            title: 'Sharp Reflexes',
            description: 'Answer 3 Conjugator or Dash prompts',
            activity: 'dash',
            target: 3,
            progress: Math.min(3, (dc.dash || 0) + (dc.conjugator || 0)),
            xpReward: 30,
            completed: (dc.dash || 0) + (dc.conjugator || 0) >= 3,
            href: '/language-game'
        },
        {
            id: 'q_immersion',
            title: 'Active Voice',
            description: 'Write a Journal entry or Roleplay turn',
            activity: 'journal',
            target: 1,
            progress: Math.min(1, (dc.journal || 0) + (dc.avatar || 0)),
            xpReward: 35,
            completed: (dc.journal || 0) + (dc.avatar || 0) >= 1,
            href: '/avatar'
        }
    ];
}

export function getAchievements(): Achievement[] {
    const c = progressState.counts;
    const totalActions = Object.values(c).reduce((a, b) => a + b, 0);
    return [
        {
            id: 'first_spark',
            title: 'First Spark',
            description: 'Earn your first 20 XP',
            icon: '✨',
            unlocked: progressState.totalXp >= 20,
            progress: Math.min(20, progressState.totalXp),
            target: 20
        },
        {
            id: 'streak_3',
            title: 'On Fire',
            description: 'Reach a 3-day study streak',
            icon: '🔥',
            unlocked: progressState.bestStreak >= 3,
            progress: Math.min(3, progressState.bestStreak),
            target: 3
        },
        {
            id: 'card_collector',
            title: 'Deck Master',
            description: 'Complete 25 flashcard reviews',
            icon: '🃏',
            unlocked: c.flashcards >= 25,
            progress: Math.min(25, c.flashcards),
            target: 25
        },
        {
            id: 'grammar_ace',
            title: 'Verb Virtuoso',
            description: 'Nail 15 conjugation drills',
            icon: '⚡',
            unlocked: c.conjugator >= 15,
            progress: Math.min(15, c.conjugator),
            target: 15
        },
        {
            id: 'conversationalist',
            title: 'Café Regular',
            description: 'Complete 10 Avatar & Roleplay turns',
            icon: '☕',
            unlocked: c.avatar >= 10,
            progress: Math.min(10, c.avatar),
            target: 10
        },
        {
            id: 'chronicler',
            title: 'Daily Chronicler',
            description: 'Write or generate 5 journal entries',
            icon: '📖',
            unlocked: c.journal >= 5,
            progress: Math.min(5, c.journal),
            target: 5
        },
        {
            id: 'arcade_star',
            title: 'Speed Demon',
            description: 'Score 100+ in Speedrun Dash',
            icon: '🚀',
            unlocked: progressState.highScores.dash >= 100,
            progress: Math.min(100, progressState.highScores.dash),
            target: 100
        },
        {
            id: 'polyglot_explorer',
            title: 'Studio Regular',
            description: 'Complete 50 total practice actions',
            icon: '🏆',
            unlocked: totalActions >= 50,
            progress: Math.min(50, totalActions),
            target: 50
        }
    ];
}

export function pushXpPopup(amount: number, label: string) {
    const id = nextPopupId++;
    progressState.popups = [...progressState.popups.slice(-3), { id, amount, label }];
    setTimeout(() => {
        progressState.popups = progressState.popups.filter((p) => p.id !== id);
    }, 2300);
}

export function awardXP(amount: number, activity: ActivityType, label?: string, silent = false) {
    const today = getLocalDateKey();
    if (progressState.dailyQuestDate !== today) {
        progressState.dailyQuestDate = today;
        progressState.dailyCounts = defaultCounts();
        progressState.claimedQuestIds = [];
    }

    progressState.totalXp += amount;
    progressState.activityByDate[today] = (progressState.activityByDate[today] || 0) + amount;
    progressState.lastActiveDate = today;
    progressState.counts[activity] = (progressState.counts[activity] || 0) + 1;
    progressState.dailyCounts[activity] = (progressState.dailyCounts[activity] || 0) + 1;

    recomputeStreak();

    // Check daily quest auto-completion bonus
    const quests = getDailyQuests();
    let questBonus = 0;
    for (const q of quests) {
        if (q.completed && !progressState.claimedQuestIds.includes(q.id)) {
            progressState.claimedQuestIds = [...progressState.claimedQuestIds, q.id];
            questBonus += q.xpReward;
            progressState.totalXp += q.xpReward;
            progressState.activityByDate[today] += q.xpReward;
            pushXpPopup(q.xpReward, `Quest Complete: ${q.title}`);
        }
    }

    if (questBonus > 0) {
        if (!silent) playCelebration();
    } else if (!silent) {
        playCorrect(1);
    }

    if (label) {
        pushXpPopup(amount, label);
    }

    persist();
}

export function updateHighScore(mode: 'dash' | 'coding' | 'conjugator', score: number) {
    if (score > progressState.highScores[mode]) {
        progressState.highScores[mode] = score;
        persist();
    }
}

export function getLevelInfo(xp: number): { level: number; currentLevelXp: number; nextLevelXp: number; progressPct: number; title: string } {
    const xpPerLevel = 150;
    const level = Math.floor(xp / xpPerLevel) + 1;
    const currentLevelXp = xp % xpPerLevel;
    const titles = [
        'Curious Traveler',
        'Café Conversationalist',
        'Phrase Collector',
        'Street Navigator',
        'Cultural Explorer',
        'Storyteller',
        'Fluent Voyager',
        'Polyglot Luminary'
    ];
    const title = titles[Math.min(titles.length - 1, Math.floor((level - 1) / 2))];
    return {
        level,
        currentLevelXp,
        nextLevelXp: xpPerLevel,
        progressPct: Math.min(100, Math.round((currentLevelXp / xpPerLevel) * 100)),
        title
    };
}
