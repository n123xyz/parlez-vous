<script lang="ts">
    import { invoke } from '@tauri-apps/api/core';
    import { onMount } from 'svelte';
    import { settingsState } from '$lib/state/settings.svelte.ts';
    import {
        progressState,
        getLevelInfo,
        getAchievements,
        getLocalDateKey,
        getTodayXp
    } from '$lib/state/progress.svelte.ts';
    import { getLanguageMeta } from '$lib/data/languageContent';
    import { Clock, Flame, Trophy, Zap, BarChart3, Award, CheckCircle2, Lock } from 'lucide-svelte';

    interface TenseStat {
        tense: string;
        total: number;
        correct: number;
    }

    interface Curriculum {
        active_seconds: number;
        total_xp?: number;
    }

    let tenseStats = $state<TenseStat[]>([]);
    let activeSeconds = $state(0);
    let vocabCount = $state(0);
    let isLoading = $state(true);

    let langMeta = $derived(getLanguageMeta(settingsState.targetLanguage));
    let activeHours = $derived(Math.floor(activeSeconds / 3600));
    let activeMinutes = $derived(Math.floor((activeSeconds % 3600) / 60));
    let levelInfo = $derived(getLevelInfo(progressState.totalXp));
    let achievements = $derived(getAchievements());
    let unlockedCount = $derived(achievements.filter((a) => a.unlocked).length);
    let todayXp = $derived(getTodayXp());

    // 7-day XP chart data
    let last7Days = $derived.by(() => {
        const days: { label: string; key: string; xp: number }[] = [];
        const base = new Date();
        const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        for (let i = 6; i >= 0; i--) {
            const d = new Date(base);
            d.setDate(base.getDate() - i);
            const key = getLocalDateKey(d);
            days.push({
                label: i === 0 ? 'Today' : names[d.getDay()],
                key,
                xp: progressState.activityByDate[key] || 0
            });
        }
        return days;
    });

    let maxChartXp = $derived(Math.max(progressState.dailyGoal, ...last7Days.map((d) => d.xp), 10));

    onMount(async () => {
        if (!settingsState.isLoaded) {
            await new Promise((r) => setTimeout(r, 250));
        }

        try {
            const lang = settingsState.targetLanguage;
            const curriculum = await invoke<Curriculum>('get_curriculum', { language: lang });
            activeSeconds = curriculum.active_seconds || 0;
            tenseStats = await invoke<TenseStat[]>('get_all_tense_stats', { language: lang });
        } catch {
            // web fallback
        }

        try {
            const vocab = await invoke<any[]>('get_all_vocabulary');
            vocabCount = vocab?.length || 0;
        } catch {
            vocabCount = 0;
        } finally {
            isLoading = false;
        }
    });
</script>

<div class="w-full max-w-6xl mx-auto p-4 md:p-8 flex flex-col gap-7 pb-12">
    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div>
            <div class="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[var(--accent)] mb-1">
                <BarChart3 class="w-3.5 h-3.5" />
                <span>{langMeta.flag} {settingsState.targetLanguage || 'French'} Analytics</span>
            </div>
            <h1 class="font-display text-3xl md:text-4xl font-bold text-[var(--text-primary)]">
                Stats & Trophies
            </h1>
            <p class="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
                Watch your fluency compound one day at a time.
            </p>
        </div>

        <div class="pv-card px-5 py-3 rounded-2xl flex items-center gap-3">
            <Trophy class="w-5 h-5 text-[var(--accent)]" />
            <div>
                <div class="text-xs font-extrabold text-[var(--text-primary)]">Level {levelInfo.level} · {levelInfo.title}</div>
                <div class="text-[11px] text-[var(--text-muted)]">{levelInfo.currentLevelXp} / {levelInfo.nextLevelXp} XP to next level</div>
            </div>
        </div>
    </div>

    <!-- KPI Row -->
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="pv-card rounded-2xl p-5 space-y-2">
            <div class="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <span>Study Time</span>
                <Clock class="w-4 h-4 text-[var(--sky)]" />
            </div>
            <div class="font-display text-3xl font-bold text-[var(--text-primary)] tabular-nums">
                {activeHours}h {activeMinutes}m
            </div>
            <p class="text-[11px] text-[var(--text-muted)]">Active immersion logged</p>
        </div>

        <div class="pv-card rounded-2xl p-5 space-y-2">
            <div class="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <span>Current Streak</span>
                <Flame class="w-4 h-4 text-orange-400 {progressState.streak > 0 ? 'pv-flame' : ''}" />
            </div>
            <div class="font-display text-3xl font-bold text-[var(--text-primary)] tabular-nums">
                {progressState.streak} <span class="text-base font-semibold text-[var(--text-muted)]">days</span>
            </div>
            <p class="text-[11px] text-[var(--text-muted)]">Best streak: {progressState.bestStreak} days</p>
        </div>

        <div class="pv-card rounded-2xl p-5 space-y-2">
            <div class="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <span>Total XP</span>
                <Zap class="w-4 h-4 text-[var(--accent)] fill-current" />
            </div>
            <div class="font-display text-3xl font-bold text-[var(--accent)] tabular-nums">
                {progressState.totalXp.toLocaleString()}
            </div>
            <p class="text-[11px] text-[var(--text-muted)]">+{todayXp} XP earned today</p>
        </div>

        <div class="pv-card rounded-2xl p-5 space-y-2">
            <div class="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <span>Trophies</span>
                <Award class="w-4 h-4 text-[var(--mint)]" />
            </div>
            <div class="font-display text-3xl font-bold text-[var(--text-primary)] tabular-nums">
                {unlockedCount}<span class="text-base font-semibold text-[var(--text-muted)]">/{achievements.length}</span>
            </div>
            <p class="text-[11px] text-[var(--text-muted)]">{vocabCount} words saved in vault</p>
        </div>
    </div>

    <!-- 7-Day Activity Bar Chart -->
    <section class="pv-card rounded-3xl p-6 space-y-5">
        <div class="flex items-center justify-between">
            <div>
                <h2 class="font-display text-xl font-bold text-[var(--text-primary)]">Last 7 Days</h2>
                <p class="text-xs text-[var(--text-muted)]">Daily XP earned vs your {progressState.dailyGoal} XP goal</p>
            </div>
            <span class="px-3 py-1 rounded-full text-xs font-bold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]">
                Goal: {progressState.dailyGoal} XP/day
            </span>
        </div>

        <div class="grid grid-cols-7 gap-3 items-end h-44 pt-4">
            {#each last7Days as day}
                {@const heightPct = Math.max(6, Math.round((day.xp / maxChartXp) * 100))}
                {@const hitGoal = day.xp >= progressState.dailyGoal}
                <div class="flex flex-col items-center gap-2 h-full justify-end">
                    <span class="text-[11px] font-bold tabular-nums {day.xp > 0 ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}">
                        {day.xp}
                    </span>
                    <div class="w-full max-w-[44px] flex-1 flex items-end bg-[var(--bg-subtle)] rounded-xl overflow-hidden p-1">
                        <div
                            class="w-full rounded-lg transition-all duration-500 {hitGoal
                                ? 'bg-gradient-to-t from-emerald-500 to-teal-300'
                                : day.xp > 0
                                    ? 'bg-gradient-to-t from-amber-500 to-yellow-300'
                                    : 'bg-[var(--border-subtle)]'}"
                            style="height: {heightPct}%"
                        ></div>
                    </div>
                    <span class="text-[11px] font-semibold {day.label === 'Today' ? 'text-[var(--accent)] font-bold' : 'text-[var(--text-muted)]'}">
                        {day.label}
                    </span>
                </div>
            {/each}
        </div>
    </section>

    <!-- Achievements & Trophy Shelf -->
    <section class="space-y-4">
        <div class="flex items-center justify-between">
            <div>
                <h2 class="font-display text-2xl font-bold text-[var(--text-primary)]">Achievements</h2>
                <p class="text-xs text-[var(--text-muted)]">Unlock milestones across flashcards, roleplay, journals, and speedruns.</p>
            </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {#each achievements as badge}
                {@const pct = Math.min(100, Math.round((badge.progress / badge.target) * 100))}
                <div class="pv-card rounded-2xl p-5 flex flex-col justify-between gap-3 {badge.unlocked ? 'border-[var(--accent-border)]' : 'opacity-75'}">
                    <div class="flex items-start justify-between">
                        <span class="w-11 h-11 rounded-2xl flex items-center justify-center text-2xl {badge.unlocked ? 'bg-[var(--accent-soft)]' : 'bg-[var(--bg-elevated)] grayscale'}">
                            {badge.icon}
                        </span>
                        {#if badge.unlocked}
                            <CheckCircle2 class="w-4 h-4 text-[var(--mint)]" />
                        {:else}
                            <Lock class="w-4 h-4 text-[var(--text-muted)]" />
                        {/if}
                    </div>

                    <div>
                        <h3 class="text-sm font-extrabold text-[var(--text-primary)]">{badge.title}</h3>
                        <p class="text-xs text-[var(--text-muted)] mt-0.5">{badge.description}</p>
                    </div>

                    <div class="space-y-1">
                        <div class="w-full h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                            <div
                                class="h-full rounded-full transition-all duration-500 {badge.unlocked ? 'bg-emerald-400' : 'bg-[var(--accent)]'}"
                                style="width: {pct}%"
                            ></div>
                        </div>
                        <div class="text-[10px] font-bold text-[var(--text-muted)] text-right tabular-nums">
                            {badge.progress} / {badge.target}
                        </div>
                    </div>
                </div>
            {/each}
        </div>
    </section>

    <!-- Tense Accuracy Section -->
    <section class="space-y-4">
        <h2 class="font-display text-2xl font-bold text-[var(--text-primary)]">Verb Tense Accuracy</h2>

        {#if isLoading}
            <div class="py-12 flex justify-center">
                <div class="w-10 h-10 border-4 border-[var(--accent)] border-t-transparent rounded-full animate-spin"></div>
            </div>
        {:else if tenseStats.length === 0}
            <div class="pv-card rounded-3xl p-8 text-center space-y-2">
                <p class="text-sm font-semibold text-[var(--text-secondary)]">No conjugation history recorded yet.</p>
                <a href="/conjugator" class="inline-block text-xs font-bold text-[var(--accent)] hover:underline">
                    Start a Conjugator session →
                </a>
            </div>
        {:else}
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                {#each tenseStats as stat}
                    {@const pct = stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0}
                    <div class="pv-card rounded-2xl p-5 space-y-3">
                        <div class="flex items-center justify-between">
                            <h3 class="text-base font-bold text-[var(--text-primary)] capitalize">{stat.tense}</h3>
                            <span class="text-sm font-extrabold tabular-nums {pct >= 80 ? 'text-[var(--mint)]' : pct >= 50 ? 'text-[var(--accent)]' : 'text-[var(--coral)]'}">
                                {pct}%
                            </span>
                        </div>
                        <div class="w-full bg-[var(--bg-subtle)] rounded-full h-2.5 overflow-hidden">
                            <div
                                class="h-2.5 rounded-full transition-all duration-500 {pct >= 80 ? 'bg-emerald-400' : pct >= 50 ? 'bg-amber-400' : 'bg-rose-400'}"
                                style="width: {pct}%"
                            ></div>
                        </div>
                        <div class="text-xs text-[var(--text-muted)] font-medium text-right">
                            {stat.correct} / {stat.total} correct
                        </div>
                    </div>
                {/each}
            </div>
        {/if}
    </section>
</div>
