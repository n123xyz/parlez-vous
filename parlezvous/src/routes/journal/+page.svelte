<script lang="ts">
    import { invoke } from '@tauri-apps/api/core';
    import { listen } from '@tauri-apps/api/event';
    import { onMount, onDestroy } from 'svelte';
    import { settingsState } from '$lib/state/settings.svelte.ts';
    import { awardXP } from '$lib/state/progress.svelte.ts';
    import { getLanguageMeta, JOURNAL_IDEA_PROMPTS } from '$lib/data/languageContent';
    import { playTap, playCelebration } from '$lib/services/sound';
    import toast from 'svelte-french-toast';
    import { playSmartTTS } from '$lib/tts';
    import { marked } from 'marked';
    import { timeTracker } from '$lib/state/timeTracker.svelte.ts';
    import {
        BookOpen,
        Sparkles,
        Volume2,
        Eye,
        EyeOff,
        Plus,
        CheckCheck,
        Feather,
        Wand2
    } from 'lucide-svelte';

    let selectedMoods = $state(['Happy']);
    let selectedWeathers = $state(['Sunny']);
    let selectedActivities = $state(['Studying']);

    let isCustomMode = $state(false);
    let customEntry = $state('');
    let isGenerating = $state(false);
    let showTranslation = $state(true);

    let langMeta = $derived(getLanguageMeta(settingsState.targetLanguage));
    let wordCount = $derived(customEntry.trim() ? customEntry.trim().split(/\s+/).length : 0);

    function toggleSelection(currentSelection: string[], item: string) {
        playTap();
        if (currentSelection.includes(item)) {
            return currentSelection.filter((i) => i !== item);
        } else {
            return [...currentSelection, item];
        }
    }

    const moods = [
        { label: 'Happy', icon: '☀️' },
        { label: 'Calm', icon: '🌿' },
        { label: 'Excited', icon: '✨' },
        { label: 'Tired', icon: '🌙' },
        { label: 'Curious', icon: '🧭' },
        { label: 'Sad', icon: '🌧️' }
    ];
    const weathers = [
        { label: 'Sunny', icon: '🌤️' },
        { label: 'Raining', icon: '☔' },
        { label: 'Cloudy', icon: '☁️' },
        { label: 'Snowing', icon: '❄️' },
        { label: 'Windy', icon: '🍃' }
    ];
    const activities = [
        { label: 'Studying', icon: '📚' },
        { label: 'Working', icon: '💻' },
        { label: 'Relaxing', icon: '☕' },
        { label: 'Traveling', icon: '🚆' },
        { label: 'Exercising', icon: '🏃' },
        { label: 'Cooking', icon: '🍳' }
    ];

    let journalResult = $state<{ generated_target_text: string; native_translation: string; feedback?: string } | null>(null);
    let vocabChips = $state<any[]>([]);
    let unlisten: () => void;
    let activeThemeId = $state<string | null>(null);

    onMount(async () => {
        try {
            unlisten = await listen('vocabulary_extracted', (event) => {
                vocabChips = event.payload as any[];
            });
        } catch {
            // web fallback
        }

        try {
            const curr: any = await invoke('get_curriculum', { language: settingsState.targetLanguage });
            activeThemeId = curr.active_theme_id;
        } catch {
            // No curriculum found
        }

        timeTracker.startTracking();
    });

    onDestroy(() => {
        timeTracker.flushTime();
        timeTracker.stopTracking();
        if (unlisten) unlisten();
    });

    async function generateJournal() {
        if (!settingsState.activeModel) {
            toast.error('Please select an AI model in Settings first.');
            return;
        }

        playTap();
        isGenerating = true;
        journalResult = null;
        vocabChips = [];

        try {
            const payload = {
                mood: selectedMoods.length ? selectedMoods.join(', ') : 'Neutral',
                weather: selectedWeathers.length ? selectedWeathers.join(', ') : 'Neutral',
                activity: selectedActivities.length ? selectedActivities.join(', ') : 'Neutral',
                model: settingsState.activeModel,
                language: settingsState.targetLanguage,
                activeTheme: activeThemeId
            };

            const result = await invoke('generate_journal', payload);
            journalResult = result as any;
            awardXP(30, 'journal', 'Journal Created');
            playCelebration();
        } catch (e) {
            console.error('Failed to generate journal:', e);
            toast.error('Failed to generate journal: ' + e);
        } finally {
            isGenerating = false;
        }
    }

    async function gradeJournal() {
        if (!settingsState.activeModel) {
            toast.error('Please select an AI model in Settings first.');
            return;
        }

        playTap();
        isGenerating = true;
        journalResult = null;
        vocabChips = [];

        try {
            const payload = {
                entry: customEntry,
                model: settingsState.activeModel,
                language: settingsState.targetLanguage
            };

            const result = await invoke('grade_journal', payload);
            journalResult = result as any;
            awardXP(35, 'journal', 'Free Write Graded');
            playCelebration();
        } catch (e) {
            console.error('Failed to grade journal:', e);
            toast.error('Failed to grade journal: ' + e);
        } finally {
            isGenerating = false;
        }
    }

    async function addToSrs(vocabId: number) {
        try {
            await invoke('add_to_srs', { vocabId });
            vocabChips = vocabChips.filter((chip) => chip.id !== vocabId);
            awardXP(5, 'flashcards', 'Saved Word');
            toast.success('Added to Flashcards!');
        } catch (e) {
            toast.error('Failed to add to SRS: ' + e);
        }
    }

    async function addAllToSrs() {
        const snapshot = [...vocabChips];
        for (const chip of snapshot) {
            try {
                await invoke('add_to_srs', { vocabId: chip.id });
            } catch {
                // continue
            }
        }
        vocabChips = [];
        awardXP(snapshot.length * 5, 'flashcards', `Saved ${snapshot.length} Words`);
        toast.success(`Saved ${snapshot.length} words to Flashcards!`);
    }

    function insertChar(ch: string) {
        playTap();
        customEntry += ch;
    }
</script>

<div class="max-w-6xl w-full mx-auto p-4 md:p-8 flex flex-col gap-6 pb-12">
    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div>
            <div class="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[var(--accent)] mb-1">
                <span>{langMeta.flag}</span>
                <span>{settingsState.targetLanguage || 'French'} · {settingsState.skillLevel || 'Beginner'}</span>
            </div>
            <h1 class="font-display text-3xl md:text-4xl font-bold text-[var(--text-primary)]">
                Daily Journal
            </h1>
            <p class="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
                Turn your real day into natural reading practice, grammar feedback, and flashcards.
            </p>
        </div>

        <div class="inline-flex p-1 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] self-start">
            <button
                type="button"
                class="px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 {!isCustomMode ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
                onclick={() => { playTap(); isCustomMode = false; }}
            >
                <Wand2 class="w-3.5 h-3.5" />
                <span>Guided Story</span>
            </button>
            <button
                type="button"
                class="px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 {isCustomMode ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
                onclick={() => { playTap(); isCustomMode = true; }}
            >
                <Feather class="w-3.5 h-3.5" />
                <span>Free Write</span>
            </button>
        </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <!-- Left Column: Composer -->
        <div class="lg:col-span-5 pv-card rounded-3xl p-6 space-y-6">
            {#if isCustomMode}
                <div class="space-y-4">
                    <div class="flex items-center justify-between">
                        <label for="customEntry" class="text-xs font-bold uppercase tracking-widest text-[var(--text-muted)]">
                            Write in {settingsState.targetLanguage || 'Target Language'}
                        </label>
                        <span class="text-xs font-semibold text-[var(--text-muted)] tabular-nums">
                            {wordCount} {wordCount === 1 ? 'word' : 'words'}
                        </span>
                    </div>

                    <textarea
                        id="customEntry"
                        bind:value={customEntry}
                        rows="8"
                        placeholder="Write a few sentences about your day in {settingsState.targetLanguage || 'your target language'}..."
                        class="pv-input w-full rounded-2xl p-4 text-sm sm:text-base leading-relaxed resize-none"
                    ></textarea>

                    {#if langMeta.accentKeys.length > 0}
                        <div class="flex flex-wrap gap-1.5">
                            {#each langMeta.accentKeys as ch}
                                <button
                                    type="button"
                                    onclick={() => insertChar(ch)}
                                    class="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] hover:border-[var(--accent-border)] border border-[var(--border-subtle)] text-xs font-bold text-[var(--text-primary)]"
                                >
                                    {ch}
                                </button>
                            {/each}
                        </div>
                    {/if}

                    <div class="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                        <span class="text-[11px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Need a spark?</span>
                        <div class="grid grid-cols-2 gap-2">
                            {#each JOURNAL_IDEA_PROMPTS as idea}
                                <div class="p-2.5 rounded-xl bg-[var(--bg-elevated)]/70 border border-[var(--border-subtle)] text-left">
                                    <div class="text-xs font-bold text-[var(--text-primary)]">{idea.icon} {idea.label}</div>
                                    <p class="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">{idea.prompt}</p>
                                </div>
                            {/each}
                        </div>
                    </div>
                </div>
            {:else}
                <div class="space-y-5">
                    <div>
                        <h3 class="text-xs font-bold text-[var(--text-muted)] mb-2.5 uppercase tracking-widest">How are you feeling?</h3>
                        <div class="flex flex-wrap gap-2">
                            {#each moods as m}
                                {@const active = selectedMoods.includes(m.label)}
                                <button
                                    type="button"
                                    class="px-3.5 py-2 rounded-xl text-xs font-bold transition-all border {active
                                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)] shadow-sm'
                                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'}"
                                    onclick={() => (selectedMoods = toggleSelection(selectedMoods, m.label))}
                                >
                                    {m.icon} {m.label}
                                </button>
                            {/each}
                        </div>
                    </div>

                    <div>
                        <h3 class="text-xs font-bold text-[var(--text-muted)] mb-2.5 uppercase tracking-widest">Weather Outside</h3>
                        <div class="flex flex-wrap gap-2">
                            {#each weathers as w}
                                {@const active = selectedWeathers.includes(w.label)}
                                <button
                                    type="button"
                                    class="px-3.5 py-2 rounded-xl text-xs font-bold transition-all border {active
                                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)] shadow-sm'
                                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'}"
                                    onclick={() => (selectedWeathers = toggleSelection(selectedWeathers, w.label))}
                                >
                                    {w.icon} {w.label}
                                </button>
                            {/each}
                        </div>
                    </div>

                    <div>
                        <h3 class="text-xs font-bold text-[var(--text-muted)] mb-2.5 uppercase tracking-widest">Today's Activities</h3>
                        <div class="flex flex-wrap gap-2">
                            {#each activities as a}
                                {@const active = selectedActivities.includes(a.label)}
                                <button
                                    type="button"
                                    class="px-3.5 py-2 rounded-xl text-xs font-bold transition-all border {active
                                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)] shadow-sm'
                                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'}"
                                    onclick={() => (selectedActivities = toggleSelection(selectedActivities, a.label))}
                                >
                                    {a.icon} {a.label}
                                </button>
                            {/each}
                        </div>
                    </div>
                </div>
            {/if}

            <button
                type="button"
                class="pv-btn-primary w-full py-3.5 px-6 rounded-2xl text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                onclick={isCustomMode ? gradeJournal : generateJournal}
                disabled={isGenerating ||
                    (isCustomMode && !customEntry.trim()) ||
                    (!isCustomMode && selectedMoods.length === 0 && selectedWeathers.length === 0 && selectedActivities.length === 0)}
            >
                <Sparkles class="w-4 h-4" />
                <span>
                    {isGenerating ? 'Crafting your entry...' : isCustomMode ? 'Grade & Refine (+35 XP)' : 'Generate Daily Entry (+30 XP)'}
                </span>
            </button>
        </div>

        <!-- Right Column: Editorial Paper Output -->
        <div class="lg:col-span-7 flex flex-col gap-5">
            {#if isGenerating}
                <div class="pv-card rounded-3xl p-12 flex flex-col items-center justify-center min-h-[380px] gap-4">
                    <div class="w-12 h-12 border-4 border-[var(--border-subtle)] border-t-[var(--accent)] rounded-full animate-spin"></div>
                    <p class="font-display text-lg font-bold text-[var(--text-primary)]">Composing in {settingsState.targetLanguage || 'your language'}...</p>
                    <p class="text-xs text-[var(--text-muted)]">Extracting useful vocabulary for your flashcards too</p>
                </div>
            {:else if journalResult}
                <article class="pv-card rounded-3xl p-6 md:p-8 space-y-6 pv-pop-in">
                    <div class="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
                        <div class="flex items-center gap-2">
                            <BookOpen class="w-4 h-4 text-[var(--accent)]" />
                            <h3 class="text-sm font-extrabold uppercase tracking-widest text-[var(--accent)]">
                                {settingsState.targetLanguage} Entry
                            </h3>
                        </div>

                        <div class="flex items-center gap-2">
                            <button
                                type="button"
                                onclick={() => { playTap(); showTranslation = !showTranslation; }}
                                class="pv-btn-secondary px-3 py-1.5 rounded-xl text-xs inline-flex items-center gap-1.5"
                            >
                                {#if showTranslation}
                                    <EyeOff class="w-3.5 h-3.5" />
                                    <span>Hide English</span>
                                {:else}
                                    <Eye class="w-3.5 h-3.5" />
                                    <span>Show English</span>
                                {/if}
                            </button>

                            <button
                                type="button"
                                class="pv-btn-primary p-2 rounded-xl"
                                onclick={() => playSmartTTS(journalResult!.generated_target_text, settingsState.ttsServerUrl, undefined, langMeta.code)}
                                title="Listen to Entry"
                            >
                                <Volume2 class="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    <p class="font-display text-xl md:text-2xl text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
                        {journalResult.generated_target_text}
                    </p>

                    {#if showTranslation}
                        <div class="pt-5 border-t border-[var(--border-subtle)] space-y-2">
                            <h4 class="text-xs font-bold uppercase tracking-widest text-[var(--text-muted)]">English Translation</h4>
                            <p class="text-sm sm:text-base text-[var(--text-secondary)] italic leading-relaxed">
                                {journalResult.native_translation}
                            </p>
                        </div>
                    {/if}

                    {#if isCustomMode && journalResult.feedback}
                        <div class="p-5 rounded-2xl bg-[var(--sky-soft)] border border-sky-500/25 space-y-2">
                            <h4 class="text-xs font-extrabold uppercase tracking-widest text-[var(--sky)]">
                                Grammar & Style Notes
                            </h4>
                            <div class="prose prose-sm max-w-none text-[var(--text-primary)] leading-relaxed">
                                {@html marked.parse(journalResult.feedback)}
                            </div>
                        </div>
                    {/if}
                </article>

                {#if vocabChips.length > 0}
                    <div class="pv-card rounded-3xl p-6 space-y-4 pv-pop-in">
                        <div class="flex items-center justify-between gap-2">
                            <div>
                                <h3 class="text-sm font-extrabold text-[var(--text-primary)]">Extracted Vocabulary</h3>
                                <p class="text-xs text-[var(--text-muted)]">Tap any word to add it straight to your 3D Flashcards deck.</p>
                            </div>
                            <button
                                type="button"
                                onclick={addAllToSrs}
                                class="pv-btn-secondary px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 shrink-0"
                            >
                                <CheckCheck class="w-3.5 h-3.5 text-[var(--mint)]" />
                                <span>Save All ({vocabChips.length})</span>
                            </button>
                        </div>

                        <div class="flex flex-wrap gap-2.5">
                            {#each vocabChips as chip}
                                <div class="flex items-center bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] rounded-2xl overflow-hidden transition-all">
                                    <button
                                        type="button"
                                        class="px-3.5 py-2.5 hover:bg-[var(--bg-surface-hover)] flex items-center gap-2 text-xs sm:text-sm"
                                        onclick={() => addToSrs(chip.id)}
                                        title="Add to Flashcards"
                                    >
                                        <Plus class="w-3.5 h-3.5 text-[var(--accent)]" />
                                        <span class="font-bold text-[var(--text-primary)]">{chip.target_text}</span>
                                        <span class="text-[var(--text-muted)]">— {chip.native_text}</span>
                                    </button>
                                    <button
                                        type="button"
                                        class="px-2.5 py-2.5 border-l border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors"
                                        onclick={() => playSmartTTS(chip.target_text, settingsState.ttsServerUrl, undefined, langMeta.code)}
                                        title="Listen"
                                    >
                                        <Volume2 class="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            {/each}
                        </div>
                    </div>
                {/if}
            {:else}
                <div class="pv-card rounded-3xl p-10 flex flex-col items-center justify-center text-center min-h-[380px] gap-4">
                    <div class="w-16 h-16 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] flex items-center justify-center">
                        <BookOpen class="w-8 h-8" />
                    </div>
                    <div class="space-y-1.5 max-w-md">
                        <h3 class="font-display text-2xl font-bold text-[var(--text-primary)]">Your notebook is open</h3>
                        <p class="text-sm text-[var(--text-secondary)] leading-relaxed">
                            Pick your mood, weather, and activities on the left for a personalized reading story — or switch to <strong>Free Write</strong> to get gentle AI grammar coaching.
                        </p>
                    </div>
                </div>
            {/if}
        </div>
    </div>
</div>
