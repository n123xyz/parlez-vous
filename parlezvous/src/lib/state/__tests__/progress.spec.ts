import { describe, it, expect, beforeEach } from 'vitest';
import {
    progressState,
    initProgress,
    awardXP,
    getTodayXp,
    getDailyQuests,
    getAchievements,
    getLevelInfo,
    setTheme,
    toggleTheme,
    updateHighScore,
    getLocalDateKey,
    syncJournalDates
} from '../progress.svelte';
import {
    getLanguageMeta,
    getPhraseOfTheDay,
    getStarterVocab,
    getOfflineConjugationDrills,
    getOfflineDashPuzzles
} from '../../data/languageContent';

describe('Progress & Gamification Store', () => {
    beforeEach(() => {
        localStorage.clear();
        progressState.totalXp = 0;
        progressState.dailyGoal = 50;
        progressState.streak = 0;
        progressState.bestStreak = 0;
        progressState.lastActiveDate = null;
        progressState.activityByDate = {};
        progressState.claimedQuestIds = [];
        progressState.counts = {
            flashcards: 0,
            journal: 0,
            conjugator: 0,
            avatar: 0,
            dash: 0,
            canvas: 0,
            vision: 0,
            coding: 0
        };
        progressState.dailyCounts = { ...progressState.counts };
        progressState.highScores = { dash: 0, coding: 0, conjugator: 0 };
        progressState.popups = [];
        initProgress();
    });

    it('awards XP, tracks daily XP, and increments streak', () => {
        awardXP(20, 'flashcards', 'Card Mastered', true);
        expect(progressState.totalXp).toBe(20);
        expect(getTodayXp()).toBe(20);
        expect(progressState.streak).toBe(1);
        expect(progressState.counts.flashcards).toBe(1);
    });

    it('completes daily quest and grants bonus XP once', () => {
        for (let i = 0; i < 5; i++) {
            awardXP(10, 'flashcards', undefined, true);
        }
        const quests = getDailyQuests();
        const flashQuest = quests.find((q) => q.id === 'q_flashcards');
        expect(flashQuest?.completed).toBe(true);
        // 5 * 10 + 25 quest bonus = 75
        expect(progressState.totalXp).toBe(75);
        expect(progressState.claimedQuestIds).toContain('q_flashcards');

        // A 6th flashcard should NOT grant the quest bonus a second time
        awardXP(10, 'flashcards', undefined, true);
        expect(progressState.totalXp).toBe(85);
    });

    it('unlocks achievements as milestones are met', () => {
        expect(getAchievements().find((a) => a.id === 'first_spark')?.unlocked).toBe(false);
        awardXP(25, 'journal', undefined, true);
        expect(getAchievements().find((a) => a.id === 'first_spark')?.unlocked).toBe(true);
    });

    it('computes levels and updates high scores', () => {
        expect(getLevelInfo(0).level).toBe(1);
        expect(getLevelInfo(150).level).toBe(2);
        updateHighScore('dash', 140);
        updateHighScore('dash', 80);
        expect(progressState.highScores.dash).toBe(140);
    });

    it('toggles theme and persists to localStorage', () => {
        setTheme('dark');
        expect(progressState.theme).toBe('dark');
        toggleTheme();
        expect(progressState.theme).toBe('light');
        expect(localStorage.getItem('parlezvous_theme')).toBe('light');
    });

    it('syncs historical journal dates into streak calculation', () => {
        const today = new Date();
        const yesterday = new Date(today);
        yesterday.setDate(today.getDate() - 1);
        syncJournalDates([getLocalDateKey(today), getLocalDateKey(yesterday)]);
        expect(progressState.streak).toBe(2);
    });
});

describe('Multilingual Curated Content', () => {
    it('provides flags, phrases, starter decks, conjugations, and dash puzzles', () => {
        const fr = getLanguageMeta('French');
        expect(fr.flag).toBe('🇫🇷');
        expect(fr.accentKeys.length).toBeGreaterThan(0);

        const ko = getLanguageMeta('Korean');
        expect(ko.flag).toBe('🇰🇷');
        expect(getPhraseOfTheDay('Korean').target.length).toBeGreaterThan(0);
        expect(getStarterVocab('Korean').length).toBeGreaterThanOrEqual(10);
        expect(getOfflineConjugationDrills('French').length).toBeGreaterThan(0);

        const dash = getOfflineDashPuzzles('Spanish');
        expect(dash.length).toBeGreaterThan(0);
        expect(dash[0].distractors.length).toBe(3);
    });
});
