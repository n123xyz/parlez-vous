<script lang="ts">
    import { onMount } from 'svelte';
    import { invoke } from '@tauri-apps/api/core';
    import { settingsState } from '$lib/state/settings.svelte.ts';
    import { ollamaState } from '$lib/state/ollama.svelte.ts';
    import {
        progressState,
        getTodayXp,
        getDailyQuests,
        getLevelInfo,
        awardXP,
        syncJournalDates
    } from '$lib/state/progress.svelte.ts';
    import {
        getLanguageMeta,
        getTimeGreeting,
        getPhraseOfTheDay,
        getStarterVocab
    } from '$lib/data/languageContent';
    import { ROLEPLAY_SCENARIOS } from '$lib/roleplay';
    import { playSmartTTS } from '$lib/tts';
    import { playTap, playWrong } from '$lib/services/sound';
    import {
        BookOpen,
        Layers,
        Brain,
        Calendar,
        PenTool,
        Code2,
        Gamepad2,
        Bot,
        Map,
        Eye,
        BarChart3,
        ArrowRight,
        Sparkles,
        Flame,
        Volume2,
        RefreshCw,
        CheckCircle2,
        Trophy,
        Zap,
        Clock
    } from 'lucide-svelte';

    let activeSeconds = $state(0);
    let vocabCount = $state(0);
    let phraseOffset = $state(0);

    // Quick Warmup Micro-Quiz state right on Home!
    let quickIndex = $state(0);
    let quickSelected = $state<string | null>(null);
    let quickFeedback = $state<'idle' | 'correct' | 'wrong'>('idle');
    let quickStreak = $state(0);

    let langMeta = $derived(getLanguageMeta(settingsState.targetLanguage));
    let greeting = $derived(getTimeGreeting(settingsState.targetLanguage));
    let phrase = $derived(getPhraseOfTheDay(settingsState.targetLanguage, phraseOffset));
    let todayXp = $derived(getTodayXp());
    let dailyPct = $derived(Math.min(100, Math.round((todayXp / Math.max(1, progressState.dailyGoal)) * 100)));
    let levelInfo = $derived(getLevelInfo(progressState.totalXp));
    let dailyQuests = $derived(getDailyQuests());
    let completedQuests = $derived(dailyQuests.filter((q) => q.completed).length);

    let activeHours = $derived(Math.floor(activeSeconds / 3600));
    let activeMinutes = $derived(Math.floor((activeSeconds % 3600) / 60));

    // SVG Ring Geometry
    const ringRadius = 42;
    const ringCircumference = 2 * Math.PI * ringRadius;
    let ringOffset = $derived(ringCircumference - (dailyPct / 100) * ringCircumference);

    // Quick Micro-Quiz derived card
    let starterDeck = $derived(getStarterVocab(settingsState.targetLanguage));
    let quickCard = $derived(starterDeck[quickIndex % Math.max(1, starterDeck.length)]);
    let quickOptions = $derived.by(() => {
        if (!quickCard || starterDeck.length < 4) return [];
        const idx = quickIndex % starterDeck.length;
        const others: string[] = [];
        for (let step = 1; step < starterDeck.length && others.length < 3; step++) {
            const candidate = starterDeck[(idx + step * 3) % starterDeck.length];
            if (candidate.native_text !== quickCard.native_text && !others.includes(candidate.native_text)) {
                others.push(candidate.native_text);
            }
        }
        const combined = [quickCard.native_text, ...others];
        // Deterministic rotation based on quickIndex so options don't jump during render
        const shift = (quickIndex * 2 + 1) % combined.length;
        return [...combined.slice(shift), ...combined.slice(0, shift)];
    });

    function answerQuickQuiz(option: string) {
        if (quickFeedback !== 'idle' || !quickCard) return;
        quickSelected = option;
        if (option === quickCard.native_text) {
            quickFeedback = 'correct';
            quickStreak++;
            awardXP(10, 'flashcards', 'Quick Warmup');
            setTimeout(() => {
                quickIndex++;
                quickSelected = null;
                quickFeedback = 'idle';
            }, 850);
        } else {
            quickFeedback = 'wrong';
            quickStreak = 0;
            playWrong();
            setTimeout(() => {
                quickSelected = null;
                quickFeedback = 'idle';
            }, 900);
        }
    }

    onMount(async () => {
        try {
            const profile = await invoke<{ active_seconds: number }>('get_profile');
            if (profile?.active_seconds) activeSeconds = profile.active_seconds;
        } catch {
            // web fallback
        }

        try {
            if (settingsState.targetLanguage) {
                const curr = await invoke<{ active_seconds: number }>('get_curriculum', {
                    language: settingsState.targetLanguage
                });
                if (curr?.active_seconds) activeSeconds = curr.active_seconds;
            }
        } catch {
            // web fallback
        }

        try {
            const vocab = await invoke<any[]>('get_all_vocabulary');
            vocabCount = vocab?.length || 0;
        } catch {
            vocabCount = 0;
        }

        try {
            const entries = await invoke<{ date: string }[]>('get_journal_entries');
            if (entries?.length) {
                syncJournalDates(entries.map((e) => e.date));
            }
        } catch {
            // web fallback
        }
    });

    const featuredScenarios = ROLEPLAY_SCENARIOS.slice(0, 4);
</script>

<div class="min-h-full w-full p-4 md:p-8 lg:p-10">
    <div class="w-full max-w-6xl mx-auto flex flex-col gap-7 pb-10">

        <!-- HERO STUDIO HEADER -->
        <section class="pv-card relative overflow-hidden rounded-3xl p-6 md:p-8">
            <div class="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-[var(--accent)]/10 blur-3xl pointer-events-none"></div>
            <div class="absolute -left-20 -bottom-24 w-64 h-64 rounded-full bg-violet-500/10 blur-3xl pointer-events-none"></div>

            <div class="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div class="space-y-3 max-w-2xl">
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]">
                            <span>{langMeta.flag}</span>
                            <span>{settingsState.targetLanguage || 'French'} · {settingsState.skillLevel || 'Beginner'}</span>
                        </span>

                        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                            <Trophy class="w-3.5 h-3.5 text-[var(--accent)]" />
                            Lvl {levelInfo.level} · {levelInfo.title}
                        </span>

                        {#if ollamaState.isHealthy}
                            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--mint-soft)] text-[var(--mint)]">
                                <span class="w-1.5 h-1.5 rounded-full bg-[var(--mint)] animate-pulse"></span>
                                AI Ready
                            </span>
                        {:else}
                            <a
                                href="/settings"
                                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--accent)] border border-[var(--border-subtle)] transition-colors"
                            >
                                <span class="w-1.5 h-1.5 rounded-full bg-zinc-500"></span>
                                Offline Mode · Configure AI
                            </a>
                        {/if}
                    </div>

                    <h1 class="font-display text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-[var(--text-primary)] leading-[1.1]">
                        {greeting.target}
                    </h1>
                    <p class="text-[var(--text-secondary)] text-sm sm:text-base max-w-xl leading-relaxed">
                        {greeting.period}. Pick up a 2-minute flashcard warmup, step into a live café roleplay, or keep your streak glowing.
                    </p>

                    <div class="flex flex-wrap items-center gap-3 pt-2">
                        <a
                            href="/flashcards"
                            onclick={() => playTap()}
                            class="pv-btn-primary inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-sm"
                        >
                            <Sparkles class="w-4 h-4" />
                            <span>Start 2-Min Warmup</span>
                            <ArrowRight class="w-4 h-4" />
                        </a>

                        <a
                            href="/avatar"
                            onclick={() => playTap()}
                            class="pv-btn-secondary inline-flex items-center gap-2 px-4 py-3 rounded-2xl text-sm"
                        >
                            <Bot class="w-4 h-4 text-[var(--violet)]" />
                            <span>Live Roleplay</span>
                        </a>

                        <a
                            href="/journal"
                            onclick={() => playTap()}
                            class="pv-btn-secondary inline-flex items-center gap-2 px-4 py-3 rounded-2xl text-sm"
                        >
                            <BookOpen class="w-4 h-4 text-[var(--accent)]" />
                            <span>Daily Journal</span>
                        </a>
                    </div>
                </div>

                <!-- Circular Daily XP & Streak Widget -->
                <div class="flex items-center gap-5 bg-[var(--bg-elevated)]/80 border border-[var(--border-subtle)] rounded-3xl p-5 shrink-0 self-start lg:self-center">
                    <div class="relative w-24 h-24 flex items-center justify-center shrink-0">
                        <svg class="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                            <circle
                                cx="50"
                                cy="50"
                                r={ringRadius}
                                fill="none"
                                stroke="var(--border-subtle)"
                                stroke-width="8"
                            />
                            <circle
                                cx="50"
                                cy="50"
                                r={ringRadius}
                                fill="none"
                                stroke="var(--accent)"
                                stroke-width="8"
                                stroke-linecap="round"
                                stroke-dasharray={ringCircumference}
                                stroke-dashoffset={ringOffset}
                                class="transition-all duration-700"
                            />
                        </svg>
                        <div class="absolute inset-0 flex flex-col items-center justify-center text-center">
                            <span class="text-xl font-extrabold text-[var(--text-primary)] tabular-nums leading-none">
                                {dailyPct}%
                            </span>
                            <span class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] mt-1">
                                Goal
                            </span>
                        </div>
                    </div>

                    <div class="space-y-2.5 min-w-[130px]">
                        <div>
                            <div class="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Today's XP</div>
                            <div class="text-2xl font-extrabold text-[var(--accent)] tabular-nums leading-tight">
                                {todayXp} <span class="text-xs font-semibold text-[var(--text-muted)]">/ {progressState.dailyGoal}</span>
                            </div>
                        </div>

                        <div class="flex items-center gap-3 pt-1 border-t border-[var(--border-subtle)]">
                            <div class="flex items-center gap-1.5">
                                <Flame class="w-4 h-4 text-orange-400 {progressState.streak > 0 ? 'pv-flame fill-orange-400/30' : ''}" />
                                <span class="text-sm font-extrabold text-[var(--text-primary)]">{progressState.streak}d</span>
                            </div>
                            <span class="text-[var(--border-strong)]">·</span>
                            <div class="flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)]">
                                <Clock class="w-3.5 h-3.5 text-[var(--sky)]" />
                                <span>{activeHours}h {activeMinutes}m</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <!-- ROW 2: INSTANT WARMUP + PHRASE OF THE DAY + DAILY QUESTS -->
        <section class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <!-- Instant 10-Second Micro-Quiz -->
            <div class="lg:col-span-5 pv-card rounded-3xl p-6 flex flex-col justify-between gap-4">
                <div class="flex items-center justify-between">
                    <div class="flex items-center gap-2">
                        <span class="w-8 h-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                            <Zap class="w-4 h-4 fill-current" />
                        </span>
                        <div>
                            <h2 class="text-sm font-extrabold text-[var(--text-primary)]">Instant Warmup</h2>
                            <p class="text-[11px] text-[var(--text-muted)]">Tap the meaning · +10 XP each</p>
                        </div>
                    </div>
                    {#if quickStreak > 0}
                        <span class="px-2.5 py-1 rounded-full text-xs font-extrabold bg-orange-500/15 text-orange-400">
                            🔥 {quickStreak}x
                        </span>
                    {/if}
                </div>

                {#if quickCard}
                    <div class="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-5 text-center relative">
                        <button
                            type="button"
                            onclick={() => playSmartTTS(quickCard.target_text, settingsState.ttsServerUrl, undefined, langMeta.code)}
                            class="absolute top-3 right-3 p-2 rounded-xl bg-[var(--bg-surface)] hover:text-[var(--accent)] text-[var(--text-secondary)] border border-[var(--border-subtle)] transition-colors"
                            title="Listen"
                        >
                            <Volume2 class="w-4 h-4" />
                        </button>
                        <div class="text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)] mb-1">
                            {quickCard.category}
                        </div>
                        <div class="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
                            {quickCard.target_text}
                        </div>
                        {#if quickCard.romanization}
                            <div class="text-xs font-mono-code text-[var(--accent)] mt-1">
                                {quickCard.romanization}
                            </div>
                        {/if}
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {#each quickOptions as opt}
                            {@const isSelected = quickSelected === opt}
                            {@const isRight = opt === quickCard.native_text}
                            <button
                                type="button"
                                onclick={() => answerQuickQuiz(opt)}
                                class="px-3.5 py-3 rounded-2xl text-xs sm:text-sm font-semibold text-left border transition-all {isSelected && quickFeedback === 'correct'
                                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 success-pulse'
                                    : isSelected && quickFeedback === 'wrong'
                                        ? 'bg-rose-500/20 border-rose-400 text-rose-300 pv-shake'
                                        : quickFeedback !== 'idle' && isRight
                                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                            : 'bg-[var(--bg-elevated)]/60 border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-border)] hover:bg-[var(--bg-surface-hover)]'}"
                            >
                                {opt}
                            </button>
                        {/each}
                    </div>
                {/if}
            </div>

            <!-- Phrase of the Day -->
            <div class="lg:col-span-4 pv-card rounded-3xl p-6 flex flex-col justify-between gap-4 relative overflow-hidden">
                <div class="absolute right-0 bottom-0 w-40 h-40 rounded-full bg-[var(--accent)]/6 blur-2xl pointer-events-none"></div>
                <div class="flex items-center justify-between">
                    <span class="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">
                        Phrase of the Day · {phrase.category}
                    </span>
                    <div class="flex items-center gap-1.5">
                        <button
                            type="button"
                            onclick={() => playSmartTTS(phrase.target, settingsState.ttsServerUrl, undefined, langMeta.code)}
                            class="p-2 rounded-xl bg-[var(--bg-elevated)] hover:text-[var(--accent)] text-[var(--text-secondary)] border border-[var(--border-subtle)] transition-colors"
                            title="Listen to phrase"
                        >
                            <Volume2 class="w-4 h-4" />
                        </button>
                        <button
                            type="button"
                            onclick={() => { playTap(); phraseOffset++; }}
                            class="p-2 rounded-xl bg-[var(--bg-elevated)] hover:text-[var(--accent)] text-[var(--text-secondary)] border border-[var(--border-subtle)] transition-colors"
                            title="Another phrase"
                        >
                            <RefreshCw class="w-4 h-4" />
                        </button>
                    </div>
                </div>

                <div class="space-y-2.5 my-1">
                    <p class="font-display text-2xl font-bold text-[var(--text-primary)] leading-snug">
                        “{phrase.target}”
                    </p>
                    {#if phrase.romanization}
                        <p class="text-xs font-mono-code text-[var(--accent)]">{phrase.romanization}</p>
                    {/if}
                    <p class="text-sm font-semibold text-[var(--text-secondary)]">
                        {phrase.native}
                    </p>
                </div>

                <div class="p-3.5 rounded-2xl bg-[var(--bg-elevated)]/80 border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] leading-relaxed">
                    <strong class="text-[var(--text-primary)]">Cultural note:</strong> {phrase.note}
                </div>
            </div>

            <!-- Daily Quests -->
            <div class="lg:col-span-3 pv-card rounded-3xl p-6 flex flex-col justify-between gap-4">
                <div class="flex items-center justify-between">
                    <h2 class="text-sm font-extrabold text-[var(--text-primary)]">Daily Quests</h2>
                    <span class="text-xs font-bold text-[var(--accent)]">{completedQuests}/{dailyQuests.length}</span>
                </div>

                <div class="space-y-3 flex-1">
                    {#each dailyQuests as quest}
                        {@const pct = Math.min(100, Math.round((quest.progress / quest.target) * 100))}
                        <a
                            href={quest.href}
                            onclick={() => playTap()}
                            class="block p-3 rounded-2xl border transition-all {quest.completed
                                ? 'bg-[var(--mint-soft)] border-emerald-500/30'
                                : 'bg-[var(--bg-elevated)]/60 border-[var(--border-subtle)] hover:border-[var(--accent-border)]'}"
                        >
                            <div class="flex items-center justify-between gap-2 mb-1">
                                <span class="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                                    {#if quest.completed}
                                        <CheckCircle2 class="w-3.5 h-3.5 text-[var(--mint)] shrink-0" />
                                    {/if}
                                    {quest.title}
                                </span>
                                <span class="text-[11px] font-extrabold text-[var(--accent)] shrink-0">+{quest.xpReward} XP</span>
                            </div>
                            <p class="text-[11px] text-[var(--text-muted)] mb-2">{quest.description}</p>
                            <div class="w-full h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                                <div
                                    class="h-full rounded-full transition-all duration-500 {quest.completed ? 'bg-emerald-400' : 'bg-[var(--accent)]'}"
                                    style="width: {pct}%"
                                ></div>
                            </div>
                        </a>
                    {/each}
                </div>
            </div>
        </section>

        <!-- ROW 3: LIVE ROLEPLAY SCENARIOS -->
        <section class="space-y-3.5">
            <div class="flex items-center justify-between">
                <div>
                    <h2 class="font-display text-2xl font-bold text-[var(--text-primary)]">Step into a Scene</h2>
                    <p class="text-xs sm:text-sm text-[var(--text-muted)]">Real-world conversations with 3D voiced personas and live grammar tips.</p>
                </div>
                <a
                    href="/avatar"
                    onclick={() => playTap()}
                    class="text-xs font-bold text-[var(--accent)] hover:underline inline-flex items-center gap-1"
                >
                    <span>All Scenarios</span>
                    <ArrowRight class="w-3.5 h-3.5" />
                </a>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {#each featuredScenarios as scenario}
                    <a
                        href="/avatar?scenario={scenario.id}"
                        onclick={() => playTap()}
                        class="pv-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4 group"
                    >
                        <div class="space-y-3">
                            <div class="flex items-center justify-between">
                                <span class="w-11 h-11 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-2xl">
                                    {scenario.icon}
                                </span>
                                <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]">
                                    {scenario.difficulty}
                                </span>
                            </div>
                            <div>
                                <h3 class="font-bold text-base text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                                    {scenario.title}
                                </h3>
                                <p class="text-xs text-[var(--text-muted)] mt-0.5">{scenario.personaName} · {scenario.role}</p>
                            </div>
                            <p class="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                                {scenario.summary}
                            </p>
                        </div>

                        <div class="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs font-bold text-[var(--text-muted)] group-hover:text-[var(--accent)] transition-colors">
                            <span>Enter Scene</span>
                            <ArrowRight class="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                        </div>
                    </a>
                {/each}
            </div>
        </section>

        <!-- ROW 4: COMPACT STUDIO BENTO -->
        <section class="space-y-3.5">
            <div>
                <h2 class="font-display text-2xl font-bold text-[var(--text-primary)]">Your Learning Studio</h2>
                <p class="text-xs sm:text-sm text-[var(--text-muted)]">Every drill, script, and insight in one calm workspace.</p>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                <a href="/flashcards" onclick={() => playTap()} class="pv-card-interactive rounded-2xl p-4 flex flex-col gap-3 group">
                    <div class="flex items-center justify-between">
                        <span class="w-10 h-10 rounded-xl bg-[var(--mint-soft)] text-[var(--mint)] flex items-center justify-center">
                            <Layers class="w-5 h-5" />
                        </span>
                        <span class="text-xs font-bold text-[var(--text-muted)]">{vocabCount || starterDeck.length} cards</span>
                    </div>
                    <div>
                        <h3 class="font-bold text-sm text-[var(--text-primary)] group-hover:text-[var(--accent)]">3D Flashcards</h3>
                        <p class="text-xs text-[var(--text-muted)] mt-0.5">Flip deck, SRS ratings & speed quiz</p>
                    </div>
                </a>

                <a href="/language-game" onclick={() => playTap()} class="pv-card-interactive rounded-2xl p-4 flex flex-col gap-3 group">
                    <div class="flex items-center justify-between">
                        <span class="w-10 h-10 rounded-xl bg-[var(--coral-soft)] text-[var(--coral)] flex items-center justify-center">
                            <Gamepad2 class="w-5 h-5" />
                        </span>
                        <span class="text-xs font-bold text-[var(--text-muted)]">Best {progressState.highScores.dash}</span>
                    </div>
                    <div>
                        <h3 class="font-bold text-sm text-[var(--text-primary)] group-hover:text-[var(--accent)]">Speedrun Dash</h3>
                        <p class="text-xs text-[var(--text-muted)] mt-0.5">Combo multipliers & rapid recall</p>
                    </div>
                </a>

                <a href="/conjugator" onclick={() => playTap()} class="pv-card-interactive rounded-2xl p-4 flex flex-col gap-3 group">
                    <div class="flex items-center justify-between">
                        <span class="w-10 h-10 rounded-xl bg-[var(--sky-soft)] text-[var(--sky)] flex items-center justify-center">
                            <Brain class="w-5 h-5" />
                        </span>
                        <span class="text-xs font-bold text-[var(--text-muted)]">Dojo</span>
                    </div>
                    <div>
                        <h3 class="font-bold text-sm text-[var(--text-primary)] group-hover:text-[var(--accent)]">Verb Conjugator</h3>
                        <p class="text-xs text-[var(--text-muted)] mt-0.5">Timed tense drills + accent bar</p>
                    </div>
                </a>

                <a href="/journal" onclick={() => playTap()} class="pv-card-interactive rounded-2xl p-4 flex flex-col gap-3 group">
                    <div class="flex items-center justify-between">
                        <span class="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                            <BookOpen class="w-5 h-5" />
                        </span>
                        <span class="text-xs font-bold text-[var(--text-muted)]">AI Editor</span>
                    </div>
                    <div>
                        <h3 class="font-bold text-sm text-[var(--text-primary)] group-hover:text-[var(--accent)]">Daily Journal</h3>
                        <p class="text-xs text-[var(--text-muted)] mt-0.5">Write stories & extract vocab</p>
                    </div>
                </a>

                <a href="/canvas" onclick={() => playTap()} class="pv-card-interactive rounded-2xl p-4 flex flex-col gap-3 group">
                    <div class="flex items-center justify-between">
                        <span class="w-10 h-10 rounded-xl bg-[var(--mint-soft)] text-[var(--mint)] flex items-center justify-center">
                            <PenTool class="w-5 h-5" />
                        </span>
                        <span class="text-xs font-bold text-[var(--text-muted)]">Draw AI</span>
                    </div>
                    <div>
                        <h3 class="font-bold text-sm text-[var(--text-primary)] group-hover:text-[var(--accent)]">Alphabet Studio</h3>
                        <p class="text-xs text-[var(--text-muted)] mt-0.5">Hangul & Cyrillic handwriting</p>
                    </div>
                </a>

                <a href="/vision" onclick={() => playTap()} class="pv-card-interactive rounded-2xl p-4 flex flex-col gap-3 group">
                    <div class="flex items-center justify-between">
                        <span class="w-10 h-10 rounded-xl bg-[var(--violet-soft)] text-[var(--violet)] flex items-center justify-center">
                            <Eye class="w-5 h-5" />
                        </span>
                        <span class="text-xs font-bold text-[var(--text-muted)]">Photo</span>
                    </div>
                    <div>
                        <h3 class="font-bold text-sm text-[var(--text-primary)] group-hover:text-[var(--accent)]">Visual Vision</h3>
                        <p class="text-xs text-[var(--text-muted)] mt-0.5">Describe real photos with AI</p>
                    </div>
                </a>

                <a href="/map" onclick={() => playTap()} class="pv-card-interactive rounded-2xl p-4 flex flex-col gap-3 group">
                    <div class="flex items-center justify-between">
                        <span class="w-10 h-10 rounded-xl bg-[var(--sky-soft)] text-[var(--sky)] flex items-center justify-center">
                            <Map class="w-5 h-5" />
                        </span>
                        <span class="text-xs font-bold text-[var(--text-muted)]">CEFR A1–C2</span>
                    </div>
                    <div>
                        <h3 class="font-bold text-sm text-[var(--text-primary)] group-hover:text-[var(--accent)]">Skill Map</h3>
                        <p class="text-xs text-[var(--text-muted)] mt-0.5">Thematic curriculum path</p>
                    </div>
                </a>

                <a href="/calendar" onclick={() => playTap()} class="pv-card-interactive rounded-2xl p-4 flex flex-col gap-3 group">
                    <div class="flex items-center justify-between">
                        <span class="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                            <Calendar class="w-5 h-5" />
                        </span>
                        <span class="text-xs font-bold text-[var(--text-muted)]">Heatmap</span>
                    </div>
                    <div>
                        <h3 class="font-bold text-sm text-[var(--text-primary)] group-hover:text-[var(--accent)]">Calendar & Log</h3>
                        <p class="text-xs text-[var(--text-muted)] mt-0.5">Monthly streaks & entries</p>
                    </div>
                </a>

                <a href="/coding" onclick={() => playTap()} class="pv-card-interactive rounded-2xl p-4 flex flex-col gap-3 group">
                    <div class="flex items-center justify-between">
                        <span class="w-10 h-10 rounded-xl bg-[var(--violet-soft)] text-[var(--violet)] flex items-center justify-center">
                            <Code2 class="w-5 h-5" />
                        </span>
                        <span class="text-xs font-bold text-[var(--text-muted)]">Polyglot</span>
                    </div>
                    <div>
                        <h3 class="font-bold text-sm text-[var(--text-primary)] group-hover:text-[var(--accent)]">Polyglot Code</h3>
                        <p class="text-xs text-[var(--text-muted)] mt-0.5">Code drills in {settingsState.targetProgrammingLanguage || 'Python'}</p>
                    </div>
                </a>

                <a href="/stats" onclick={() => playTap()} class="pv-card-interactive rounded-2xl p-4 flex flex-col gap-3 group">
                    <div class="flex items-center justify-between">
                        <span class="w-10 h-10 rounded-xl bg-[var(--coral-soft)] text-[var(--coral)] flex items-center justify-center">
                            <BarChart3 class="w-5 h-5" />
                        </span>
                        <span class="text-xs font-bold text-[var(--text-muted)]">{progressState.totalXp} XP</span>
                    </div>
                    <div>
                        <h3 class="font-bold text-sm text-[var(--text-primary)] group-hover:text-[var(--accent)]">Stats & Trophies</h3>
                        <p class="text-xs text-[var(--text-muted)] mt-0.5">Charts, accuracy & badges</p>
                    </div>
                </a>
            </div>
        </section>
    </div>
</div>
