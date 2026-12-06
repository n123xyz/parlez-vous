<script lang="ts">
    import { invoke } from '@tauri-apps/api/core';
    import { onMount } from 'svelte';
    import { playSmartTTS } from '$lib/tts';
    import { settingsState } from '$lib/state/settings.svelte.ts';
    import { awardXP } from '$lib/state/progress.svelte.ts';
    import { getLanguageMeta, getStarterVocab } from '$lib/data/languageContent';
    import { playFlip, playTap, playWrong, playCelebration } from '$lib/services/sound';
    import {
        Layers,
        Sparkles,
        Volume2,
        RotateCcw,
        Search,
        Eye,
        EyeOff,
        Shuffle,
        Zap,
        CheckCircle2,
        ArrowRight,
        Flame,
        BookOpen
    } from 'lucide-svelte';

    interface DbVocabItem {
        id: number;
        target_text: string;
        native_text: string;
        romanization?: string;
        category?: string;
        is_character: boolean;
    }

    type ViewMode = 'vault' | 'study' | 'quiz';

    let vocabulary = $state<DbVocabItem[]>([]);
    let isLoading = $state(true);
    let viewMode = $state<ViewMode>('vault');
    let useStarterPack = $state(false);
    let searchQuery = $state('');
    let hideTranslations = $state(false);

    // Study mode state
    let studyQueue = $state<DbVocabItem[]>([]);
    let studyIndex = $state(0);
    let isFlipped = $state(false);
    let sessionReviewed = $state(0);
    let sessionMastered = $state(0);
    let sessionXp = $state(0);
    let studyComplete = $state(false);

    // Quiz mode state
    let quizIndex = $state(0);
    let quizStreak = $state(0);
    let quizScore = $state(0);
    let quizSelected = $state<string | null>(null);
    let quizState = $state<'idle' | 'correct' | 'wrong'>('idle');
    let quizDeck = $state<DbVocabItem[]>([]);

    let langMeta = $derived(getLanguageMeta(settingsState.targetLanguage));
    let starterDeck = $derived<DbVocabItem[]>(getStarterVocab(settingsState.targetLanguage));
    let activeDeck = $derived<DbVocabItem[]>(
        useStarterPack || vocabulary.length === 0 ? starterDeck : vocabulary
    );

    let filteredVault = $derived(
        vocabulary.filter((v) => {
            if (!searchQuery.trim()) return true;
            const q = searchQuery.toLowerCase();
            return (
                v.target_text.toLowerCase().includes(q) ||
                v.native_text.toLowerCase().includes(q)
            );
        })
    );

    let currentStudyCard = $derived(studyQueue[studyIndex] ?? null);
    let currentQuizCard = $derived(quizDeck[quizIndex % Math.max(1, quizDeck.length)] ?? null);

    let quizOptions = $derived.by(() => {
        if (!currentQuizCard) return [];
        const pool = activeDeck.length >= 4 ? activeDeck : [...activeDeck, ...starterDeck];
        const distractors: string[] = [];
        const shuffledPool = [...pool].sort((a, b) => ((a.id * 31 + quizIndex * 17) % 13) - ((b.id * 31 + quizIndex * 17) % 13));
        for (const item of shuffledPool) {
            if (item.native_text !== currentQuizCard.native_text && !distractors.includes(item.native_text)) {
                distractors.push(item.native_text);
            }
            if (distractors.length >= 3) break;
        }
        const all = [currentQuizCard.native_text, ...distractors];
        const rot = (quizIndex * 3 + 1) % all.length;
        return [...all.slice(rot), ...all.slice(0, rot)];
    });

    function startStudySession(fromStarter = false) {
        playTap();
        useStarterPack = fromStarter || vocabulary.length === 0;
        const source = useStarterPack ? starterDeck : vocabulary;
        studyQueue = [...source].sort(() => Math.random() - 0.5);
        studyIndex = 0;
        isFlipped = false;
        sessionReviewed = 0;
        sessionMastered = 0;
        sessionXp = 0;
        studyComplete = false;
        viewMode = 'study';
    }

    function startQuizSession(fromStarter = false) {
        playTap();
        useStarterPack = fromStarter || vocabulary.length === 0;
        const source = useStarterPack ? starterDeck : vocabulary;
        quizDeck = [...source].sort(() => Math.random() - 0.5);
        quizIndex = 0;
        quizStreak = 0;
        quizScore = 0;
        quizSelected = null;
        quizState = 'idle';
        viewMode = 'quiz';
    }

    function flipCard() {
        playFlip();
        isFlipped = !isFlipped;
    }

    function rateCard(rating: 'again' | 'hard' | 'good' | 'easy') {
        if (!currentStudyCard) return;
        sessionReviewed++;

        if (rating === 'again') {
            playWrong();
            // Re-queue card near the end
            studyQueue = [...studyQueue, currentStudyCard];
        } else {
            const xp = rating === 'easy' ? 15 : rating === 'good' ? 10 : 5;
            sessionMastered++;
            sessionXp += xp;
            awardXP(xp, 'flashcards', rating === 'easy' ? 'Mastered Card' : 'Reviewed Card');
        }

        isFlipped = false;
        if (studyIndex + 1 < studyQueue.length) {
            studyIndex++;
        } else {
            studyComplete = true;
            playCelebration();
        }
    }

    function answerQuiz(option: string) {
        if (quizState !== 'idle' || !currentQuizCard) return;
        quizSelected = option;
        if (option === currentQuizCard.native_text) {
            quizState = 'correct';
            quizStreak++;
            const bonus = Math.min(20, 10 + quizStreak * 2);
            quizScore += bonus;
            awardXP(10, 'flashcards', `Quiz Streak ${quizStreak}x`);
            setTimeout(() => {
                quizIndex++;
                quizSelected = null;
                quizState = 'idle';
            }, 700);
        } else {
            quizState = 'wrong';
            quizStreak = 0;
            playWrong();
            setTimeout(() => {
                quizSelected = null;
                quizState = 'idle';
            }, 850);
        }
    }

    function handleKeydown(e: KeyboardEvent) {
        if (viewMode !== 'study' || studyComplete) return;
        if (e.code === 'Space') {
            e.preventDefault();
            flipCard();
        } else if (isFlipped) {
            if (e.key === '1') rateCard('again');
            else if (e.key === '2') rateCard('hard');
            else if (e.key === '3') rateCard('good');
            else if (e.key === '4') rateCard('easy');
        }
    }

    onMount(async () => {
        try {
            const loaded = (await invoke('get_all_vocabulary')) as DbVocabItem[];
            vocabulary = loaded || [];
        } catch (e) {
            console.error('Failed to load vocabulary:', e);
        } finally {
            isLoading = false;
        }
    });
</script>

<svelte:window onkeydown={handleKeydown} />

<div class="max-w-6xl w-full mx-auto p-4 md:p-8 flex flex-col gap-6 pb-12">
    <!-- Header & Mode Switcher -->
    <div class="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div>
            <div class="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[var(--accent)] mb-1">
                <span>{langMeta.flag}</span>
                <span>{settingsState.targetLanguage || 'French'} Deck</span>
            </div>
            <h1 class="font-display text-3xl md:text-4xl font-bold text-[var(--text-primary)]">
                Vocabulary & Flashcards
            </h1>
        </div>

        <div class="flex flex-wrap items-center gap-3">
            <!-- Mode Tabs -->
            <div class="inline-flex p-1 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                <button
                    type="button"
                    onclick={() => { playTap(); viewMode = 'vault'; }}
                    class="px-3.5 py-2 rounded-xl text-xs font-bold transition-all {viewMode === 'vault' ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
                >
                    Vault
                </button>
                <button
                    type="button"
                    onclick={() => startStudySession(vocabulary.length === 0)}
                    class="px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 {viewMode === 'study' ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
                >
                    <Layers class="w-3.5 h-3.5" />
                    <span>3D Study</span>
                </button>
                <button
                    type="button"
                    onclick={() => startQuizSession(vocabulary.length === 0)}
                    class="px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 {viewMode === 'quiz' ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
                >
                    <Zap class="w-3.5 h-3.5" />
                    <span>Speed Quiz</span>
                </button>
            </div>

            <div class="pv-card px-4 py-2 rounded-2xl flex items-center gap-2.5">
                <span class="text-[11px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Saved</span>
                <span class="text-xl font-extrabold text-[var(--text-primary)] tabular-nums">{vocabulary.length}</span>
            </div>
        </div>
    </div>

    {#if isLoading}
        <div class="flex-1 flex flex-col items-center justify-center py-24 gap-4">
            <div class="w-10 h-10 border-4 border-[var(--accent)] border-t-transparent rounded-full animate-spin"></div>
            <p class="text-[var(--text-muted)] text-sm font-medium">Loading your cards...</p>
        </div>

    {:else if viewMode === 'study'}
        <!-- 3D FLIP STUDY MODE -->
        <div class="max-w-2xl w-full mx-auto flex flex-col items-center gap-6 py-4">
            {#if studyComplete}
                <div class="pv-card w-full rounded-3xl p-8 md:p-10 text-center space-y-6 pv-pop-in">
                    <div class="w-16 h-16 mx-auto rounded-2xl bg-[var(--mint-soft)] text-[var(--mint)] flex items-center justify-center">
                        <CheckCircle2 class="w-9 h-9" />
                    </div>
                    <div class="space-y-1">
                        <h2 class="font-display text-3xl font-bold text-[var(--text-primary)]">Deck Complete!</h2>
                        <p class="text-sm text-[var(--text-secondary)]">
                            You reviewed {sessionReviewed} cards and earned <strong class="text-[var(--accent)]">+{sessionXp} XP</strong>.
                        </p>
                    </div>
                    <div class="flex flex-wrap items-center justify-center gap-3 pt-2">
                        <button
                            type="button"
                            onclick={() => startStudySession(useStarterPack)}
                            class="pv-btn-primary px-6 py-3 rounded-2xl text-sm inline-flex items-center gap-2"
                        >
                            <Shuffle class="w-4 h-4" />
                            <span>Shuffle & Go Again</span>
                        </button>
                        <button
                            type="button"
                            onclick={() => startQuizSession(useStarterPack)}
                            class="pv-btn-secondary px-5 py-3 rounded-2xl text-sm inline-flex items-center gap-2"
                        >
                            <Zap class="w-4 h-4 text-[var(--accent)]" />
                            <span>Test in Speed Quiz</span>
                        </button>
                    </div>
                </div>
            {:else if currentStudyCard}
                <!-- Session Progress Bar -->
                <div class="w-full space-y-2">
                    <div class="flex items-center justify-between text-xs font-bold text-[var(--text-muted)]">
                        <span>
                            {useStarterPack ? `${settingsState.targetLanguage} Starter Pack` : 'Personal Vault'}
                        </span>
                        <span class="tabular-nums text-[var(--accent)]">
                            Card {studyIndex + 1} / {studyQueue.length}
                        </span>
                    </div>
                    <div class="w-full h-2 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
                        <div
                            class="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-400 transition-all duration-300"
                            style="width: {((studyIndex + 1) / Math.max(1, studyQueue.length)) * 100}%"
                        ></div>
                    </div>
                </div>

                <!-- 3D Flip Card -->
                <div class="w-full pv-perspective">
                    <!-- svelte-ignore a11y_click_events_have_key_events -->
                    <!-- svelte-ignore a11y_no_static_element_interactions -->
                    <div
                        onclick={flipCard}
                        class="relative w-full min-h-[300px] sm:min-h-[340px] cursor-pointer pv-preserve-3d {isFlipped ? 'pv-flipped' : ''}"
                    >
                        <!-- Front Face -->
                        <div class="pv-backface-hidden absolute inset-0 pv-card rounded-3xl p-8 flex flex-col items-center justify-between text-center">
                            <div class="w-full flex items-center justify-between">
                                <span class="px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[var(--accent-soft)] text-[var(--accent)]">
                                    {currentStudyCard.category || settingsState.targetLanguage}
                                </span>
                                <button
                                    type="button"
                                    onclick={(e) => {
                                        e.stopPropagation();
                                        playSmartTTS(currentStudyCard.target_text, settingsState.ttsServerUrl, undefined, langMeta.code);
                                    }}
                                    class="p-2.5 rounded-xl bg-[var(--bg-elevated)] hover:text-[var(--accent)] text-[var(--text-secondary)] border border-[var(--border-subtle)] transition-colors"
                                    title="Play pronunciation"
                                >
                                    <Volume2 class="w-4 h-4" />
                                </button>
                            </div>

                            <div class="space-y-2 my-auto px-4">
                                <div class="font-display text-4xl sm:text-5xl font-bold text-[var(--text-primary)] break-words">
                                    {currentStudyCard.target_text}
                                </div>
                                {#if currentStudyCard.romanization}
                                    <div class="text-sm font-mono-code text-[var(--accent)]">
                                        {currentStudyCard.romanization}
                                    </div>
                                {/if}
                            </div>

                            <div class="text-xs font-semibold text-[var(--text-muted)]">
                                Tap card or press <kbd class="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-code text-[11px]">Space</kbd> to reveal
                            </div>
                        </div>

                        <!-- Back Face -->
                        <div class="pv-backface-hidden pv-rotate-y-180 absolute inset-0 pv-card rounded-3xl p-8 flex flex-col items-center justify-between text-center border-[var(--accent-border)]">
                            <div class="w-full flex items-center justify-between">
                                <span class="px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[var(--mint-soft)] text-[var(--mint)]">
                                    Translation
                                </span>
                                <button
                                    type="button"
                                    onclick={(e) => {
                                        e.stopPropagation();
                                        playSmartTTS(currentStudyCard.target_text, settingsState.ttsServerUrl, undefined, langMeta.code);
                                    }}
                                    class="p-2.5 rounded-xl bg-[var(--bg-elevated)] hover:text-[var(--accent)] text-[var(--text-secondary)] border border-[var(--border-subtle)] transition-colors"
                                    title="Play pronunciation"
                                >
                                    <Volume2 class="w-4 h-4" />
                                </button>
                            </div>

                            <div class="space-y-3 my-auto px-4">
                                <div class="text-lg font-bold text-[var(--text-muted)]">
                                    {currentStudyCard.target_text}
                                </div>
                                <div class="font-display text-3xl sm:text-4xl font-bold text-[var(--accent)] break-words">
                                    {currentStudyCard.native_text}
                                </div>
                            </div>

                            <div class="text-xs font-semibold text-[var(--text-muted)]">
                                How well did you recall this?
                            </div>
                        </div>
                    </div>
                </div>

                <!-- SRS Rating Bar -->
                {#if isFlipped}
                    <div class="w-full grid grid-cols-4 gap-2.5 pv-pop-in">
                        <button
                            type="button"
                            onclick={() => rateCard('again')}
                            class="py-3.5 px-2 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-400 font-bold text-xs sm:text-sm flex flex-col items-center gap-0.5 transition-all"
                        >
                            <span>Again</span>
                            <span class="text-[10px] opacity-70">1 · Re-queue</span>
                        </button>
                        <button
                            type="button"
                            onclick={() => rateCard('hard')}
                            class="py-3.5 px-2 rounded-2xl bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/30 text-orange-400 font-bold text-xs sm:text-sm flex flex-col items-center gap-0.5 transition-all"
                        >
                            <span>Hard</span>
                            <span class="text-[10px] opacity-70">2 · +5 XP</span>
                        </button>
                        <button
                            type="button"
                            onclick={() => rateCard('good')}
                            class="py-3.5 px-2 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 font-bold text-xs sm:text-sm flex flex-col items-center gap-0.5 transition-all"
                        >
                            <span>Good</span>
                            <span class="text-[10px] opacity-70">3 · +10 XP</span>
                        </button>
                        <button
                            type="button"
                            onclick={() => rateCard('easy')}
                            class="py-3.5 px-2 rounded-2xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-400 font-bold text-xs sm:text-sm flex flex-col items-center gap-0.5 transition-all"
                        >
                            <span>Easy</span>
                            <span class="text-[10px] opacity-70">4 · +15 XP</span>
                        </button>
                    </div>
                {:else}
                    <button
                        type="button"
                        onclick={flipCard}
                        class="pv-btn-primary w-full sm:w-auto px-10 py-3.5 rounded-2xl text-sm inline-flex items-center justify-center gap-2"
                    >
                        <RotateCcw class="w-4 h-4" />
                        <span>Flip Card</span>
                    </button>
                {/if}
            {/if}
        </div>

    {:else if viewMode === 'quiz'}
        <!-- SPEED QUIZ MODE -->
        <div class="max-w-2xl w-full mx-auto flex flex-col gap-6 py-4">
            <div class="flex items-center justify-between pv-card rounded-2xl px-5 py-3.5">
                <div class="flex items-center gap-2 text-sm font-extrabold text-[var(--text-primary)]">
                    <Flame class="w-4 h-4 text-orange-400 {quizStreak > 0 ? 'pv-flame' : ''}" />
                    <span>Streak: {quizStreak}</span>
                </div>
                <div class="text-sm font-extrabold text-[var(--accent)] tabular-nums">
                    Score: {quizScore}
                </div>
            </div>

            {#if currentQuizCard}
                <div class="pv-card rounded-3xl p-8 text-center space-y-6">
                    <div class="flex items-center justify-between">
                        <span class="text-xs font-bold uppercase tracking-widest text-[var(--text-muted)]">
                            Pick the translation
                        </span>
                        <button
                            type="button"
                            onclick={() => playSmartTTS(currentQuizCard.target_text, settingsState.ttsServerUrl, undefined, langMeta.code)}
                            class="p-2 rounded-xl bg-[var(--bg-elevated)] hover:text-[var(--accent)] text-[var(--text-secondary)] border border-[var(--border-subtle)]"
                        >
                            <Volume2 class="w-4 h-4" />
                        </button>
                    </div>

                    <div class="py-4">
                        <div class="font-display text-4xl sm:text-5xl font-bold text-[var(--text-primary)]">
                            {currentQuizCard.target_text}
                        </div>
                        {#if currentQuizCard.romanization}
                            <div class="text-sm font-mono-code text-[var(--accent)] mt-2">
                                {currentQuizCard.romanization}
                            </div>
                        {/if}
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {#each quizOptions as opt}
                            {@const selected = quizSelected === opt}
                            {@const right = opt === currentQuizCard.native_text}
                            <button
                                type="button"
                                onclick={() => answerQuiz(opt)}
                                class="p-4 rounded-2xl text-sm font-bold text-left border transition-all {selected && quizState === 'correct'
                                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 success-pulse'
                                    : selected && quizState === 'wrong'
                                        ? 'bg-rose-500/20 border-rose-400 text-rose-300 pv-shake'
                                        : quizState !== 'idle' && right
                                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                            : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-border)]'}"
                            >
                                {opt}
                            </button>
                        {/each}
                    </div>
                </div>
            {/if}
        </div>

    {:else}
        <!-- VAULT VIEW -->
        {#if vocabulary.length === 0}
            <div class="pv-card rounded-3xl p-8 md:p-12 text-center flex flex-col items-center gap-5">
                <div class="w-16 h-16 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] flex items-center justify-center">
                    <Sparkles class="w-8 h-8" />
                </div>
                <div class="space-y-1.5 max-w-md">
                    <h2 class="font-display text-2xl font-bold text-[var(--text-primary)]">No vocabulary yet</h2>
                    <p class="text-sm text-[var(--text-secondary)]">
                        Practice in <a href="/journal" class="text-[var(--accent)] font-bold hover:underline">Journal</a> to save custom words, or jump right in with our curated {settingsState.targetLanguage || 'French'} starter deck!
                    </p>
                </div>

                <div class="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <button
                        type="button"
                        onclick={() => startStudySession(true)}
                        class="pv-btn-primary px-6 py-3 rounded-2xl text-sm inline-flex items-center gap-2"
                    >
                        <Layers class="w-4 h-4" />
                        <span>Study Starter Pack ({starterDeck.length} Cards)</span>
                        <ArrowRight class="w-4 h-4" />
                    </button>

                    <button
                        type="button"
                        onclick={() => startQuizSession(true)}
                        class="pv-btn-secondary px-5 py-3 rounded-2xl text-sm inline-flex items-center gap-2"
                    >
                        <Zap class="w-4 h-4 text-[var(--accent)]" />
                        <span>Play Speed Quiz</span>
                    </button>

                    <a
                        href="/journal"
                        class="pv-btn-secondary px-5 py-3 rounded-2xl text-sm inline-flex items-center gap-2"
                    >
                        <BookOpen class="w-4 h-4" />
                        <span>Open Journal</span>
                    </a>
                </div>
            </div>
        {:else}
            <!-- Action Launch Bar -->
            <div class="pv-card rounded-2xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div class="relative flex-1 max-w-sm">
                    <Search class="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                        type="text"
                        bind:value={searchQuery}
                        placeholder="Search your words..."
                        class="pv-input w-full pl-10 pr-4 py-2.5 rounded-xl text-sm"
                    />
                </div>

                <div class="flex flex-wrap items-center gap-2.5">
                    <button
                        type="button"
                        onclick={() => { playTap(); hideTranslations = !hideTranslations; }}
                        class="pv-btn-secondary px-3.5 py-2.5 rounded-xl text-xs inline-flex items-center gap-1.5"
                    >
                        {#if hideTranslations}
                            <Eye class="w-3.5 h-3.5" />
                            <span>Show Meanings</span>
                        {:else}
                            <EyeOff class="w-3.5 h-3.5" />
                            <span>Hide Meanings</span>
                        {/if}
                    </button>

                    <button
                        type="button"
                        onclick={() => startStudySession(false)}
                        class="pv-btn-primary px-5 py-2.5 rounded-xl text-xs inline-flex items-center gap-1.5"
                    >
                        <Layers class="w-3.5 h-3.5" />
                        <span>Study {vocabulary.length} Cards</span>
                    </button>
                </div>
            </div>

            <!-- Vocabulary Cards Grid -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {#each filteredVault as vocab}
                    <div class="pv-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4 group">
                        <div class="flex items-start justify-between gap-2">
                            <span class="text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">
                                {settingsState.targetLanguage || 'Target'}
                            </span>
                            <button
                                type="button"
                                onclick={() => playSmartTTS(vocab.target_text, settingsState.ttsServerUrl, undefined, langMeta.code)}
                                class="p-2 rounded-xl bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--accent)] border border-[var(--border-subtle)] transition-colors"
                                title="Play Audio"
                            >
                                <Volume2 class="w-3.5 h-3.5" />
                            </button>
                        </div>

                        <div class="text-center py-2">
                            <div class="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)] break-words">
                                {vocab.target_text}
                            </div>
                        </div>

                        <div class="pt-3 border-t border-[var(--border-subtle)] text-center">
                            <span class="text-sm font-bold text-[var(--accent)] transition-all {hideTranslations ? 'blur-sm hover:blur-none select-none cursor-pointer' : ''}">
                                {vocab.native_text}
                            </span>
                        </div>
                    </div>
                {/each}
            </div>
        {/if}
    {/if}
</div>
