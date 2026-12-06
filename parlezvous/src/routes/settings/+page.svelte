<script lang="ts">
    import { ollamaState, fetchOllamaModels } from '$lib/state/ollama.svelte.ts';
    import { settingsState, loadSettings, saveSettings } from '$lib/state/settings.svelte.ts';
    import {
        progressState,
        setTheme,
        toggleSoundFx,
        setDailyGoal
    } from '$lib/state/progress.svelte.ts';
    import { SUPPORTED_LANGUAGES, getPhraseOfTheDay, getLanguageMeta } from '$lib/data/languageContent';
    import { playSmartTTS } from '$lib/tts';
    import { playTap } from '$lib/services/sound';
    import { onMount } from 'svelte';
    import toast from 'svelte-french-toast';
    import { invoke } from '@tauri-apps/api/core';
    import { getThemes } from '$lib/coding/utils';
    import {
        notificationState,
        loadNotificationSettings,
        saveNotificationSettings,
        requestNotificationPermission,
        sendTestNotification
    } from '$lib/services/notifications.svelte.ts';
    import {
        Bell,
        BellRing,
        Sun,
        Moon,
        Volume2,
        VolumeX,
        Settings as SettingsIcon,
        Globe,
        Cpu,
        Sparkles,
        Check,
        RefreshCw
    } from 'lucide-svelte';
    import { listen } from '@tauri-apps/api/event';

    let isSaving = $state(false);
    let litertModelExists = $state(false);
    let isDownloadingLitert = $state(false);
    let downloadProgress = $state(-1);

    let isAndroidTauri = $state(false);

    let supertonicReady = $state(false);
    let isDownloadingSupertonic = $state(false);
    let supertonicProgress = $state(-1);

    let tokenizerExists = $state(false);
    let isDownloadingTokenizer = $state(false);

    let codingCategories = $state<string[]>([]);
    let showAdvancedMobile = $state(false);

    const vrmGlob = import.meta.glob('../../../static/vrm/*.vrm');
    const availableVrms = Object.keys(vrmGlob).map((path) => path.split('/').pop() || '');

    let isTestingVoice = $state(false);

    const voiceOptions = [
        { value: 'voice_styles/F1.json', label: 'Female 1 — Warm (F1)' },
        { value: 'voice_styles/F2.json', label: 'Female 2 — Bright (F2)' },
        { value: 'voice_styles/F3.json', label: 'Female 3 — Calm (F3)' },
        { value: 'voice_styles/F4.json', label: 'Female 4 — Expressive (F4)' },
        { value: 'voice_styles/F5.json', label: 'Female 5 — Soft (F5)' },
        { value: 'voice_styles/M1.json', label: 'Male 1 — Clear (M1)' },
        { value: 'voice_styles/M2.json', label: 'Male 2 — Warm (M2)' },
        { value: 'voice_styles/M3.json', label: 'Male 3 — Steady (M3)' },
        { value: 'voice_styles/M4.json', label: 'Male 4 — Crisp (M4)' },
        { value: 'voice_styles/M5.json', label: 'Male 5 — Deep (M5)' }
    ];

    async function previewSupertonicVoice() {
        if (isTestingVoice) return;
        isTestingVoice = true;
        try {
            await saveSettings();
            const phrase = getPhraseOfTheDay(settingsState.targetLanguage);
            const meta = getLanguageMeta(settingsState.targetLanguage);
            await playSmartTTS(phrase.target, 'supertonic', undefined, meta.code);
        } catch (e) {
            toast.error('Voice preview failed: ' + e);
        } finally {
            isTestingVoice = false;
        }
    }

    const dailyGoals = [
        { xp: 30, label: 'Casual', sub: '3 min/day' },
        { xp: 50, label: 'Steady', sub: '5 min/day' },
        { xp: 100, label: 'Focused', sub: '10 min/day' },
        { xp: 150, label: 'Intense', sub: '20 min/day' }
    ];

    async function checkLitertModel() {
        try {
            const result: { exists: boolean; isDownloading: boolean } = await invoke('plugin:litert|check_model_exists', {
                payload: { modelPath: 'gemma-4-E2B-it.litertlm' }
            });
            litertModelExists = result.exists;
            if (result.isDownloading) isDownloadingLitert = true;
        } catch {
            // Desktop / web
        }
    }

    async function downloadLitertModel() {
        try {
            await saveSettings();
        } catch {}

        isDownloadingLitert = true;
        downloadProgress = 0;
        try {
            await invoke('plugin:litert|download_model', {
                payload: { modelPath: 'gemma-4-E2B-it.litertlm', token: settingsState.huggingFaceToken }
            });
            toast.success('Download queued in background!');
        } catch (e) {
            isDownloadingLitert = false;
            toast.error('Failed to start LiteRT download: ' + e);
        }
    }

    async function purgeLitertModel() {
        try {
            await invoke('plugin:litert|purge_model', { payload: { modelPath: 'gemma-4-E2B-it.litertlm' } });
            toast.success('Model purged successfully');
            await checkLitertModel();
        } catch (e) {
            toast.error('Failed to purge model: ' + e);
        }
    }

    async function checkSupertonicModel() {
        try {
            const result: { exists: boolean; isDownloading: boolean } = await invoke('plugin:supertonic|is_supertonic_ready');
            supertonicReady = result.exists;
            if (result.isDownloading) isDownloadingSupertonic = true;
        } catch {}
    }

    async function downloadSupertonicModel() {
        isDownloadingSupertonic = true;
        supertonicProgress = 0;
        try {
            await invoke('plugin:supertonic|download_supertonic_models', {
                payload: {
                    modelPath: '',
                    downloadUrl: '',
                    token: settingsState.huggingFaceToken.trim() || null
                }
            });
            toast.success('Supertonic voice models download started!');
        } catch (e) {
            isDownloadingSupertonic = false;
            toast.error('Failed to start Supertonic download: ' + e);
        }
    }

    async function purgeSupertonicModel() {
        try {
            await invoke('plugin:supertonic|purge_supertonic_models');
            toast.success('Supertonic models purged successfully');
            await checkSupertonicModel();
        } catch (e) {
            toast.error('Failed to purge Supertonic models: ' + e);
        }
    }

    async function checkTokenizer() {
        try {
            tokenizerExists = await invoke('check_tokenizer_exists');
        } catch {}
    }

    async function downloadTokenizer() {
        isDownloadingTokenizer = true;
        try {
            await invoke('download_tokenizer');
            toast.success('Tokenizer downloaded successfully!');
            await checkTokenizer();
        } catch (e) {
            toast.error('Failed to download tokenizer: ' + e);
        } finally {
            isDownloadingTokenizer = false;
        }
    }

    async function purgeTokenizer() {
        try {
            await invoke('delete_tokenizer');
            toast.success('Tokenizer purged successfully');
            await checkTokenizer();
        } catch (e) {
            toast.error('Failed to purge tokenizer: ' + e);
        }
    }

    onMount(() => {
        isAndroidTauri = (window as any).__TAURI_INTERNALS__ && navigator.userAgent.toLowerCase().includes('android');

        loadNotificationSettings();
        loadSettings().then(() => {
            fetchOllamaModels();
            checkLitertModel();
            checkSupertonicModel();
            checkTokenizer();
        });

        getThemes()
            .then((themes) => {
                codingCategories = Object.keys(themes);
            })
            .catch(() => {});

        const unlisten = listen<{ downloaded: number; total: number; state?: string }>('download_progress', (event) => {
            const { downloaded, total, state } = event.payload;
            isDownloadingLitert = true;
            if (state) {
                if (state === 'SUCCEEDED') {
                    isDownloadingLitert = false;
                    downloadProgress = -1;
                    checkLitertModel();
                    toast.success('LiteRT model downloaded successfully!');
                } else if (state === 'FAILED' || state === 'CANCELLED') {
                    isDownloadingLitert = false;
                    downloadProgress = -1;
                    toast.error(`Download ${state.toLowerCase()}.`);
                }
            } else {
                downloadProgress = total > 0 ? Math.round((downloaded / total) * 100) : -1;
            }
        });

        const unlistenSupertonic = listen<{ downloaded: number; total: number; state?: string; error?: string }>('supertonic_download_progress', (event) => {
            const { downloaded, total, state, error } = event.payload;
            isDownloadingSupertonic = true;
            if (state) {
                if (state === 'SUCCEEDED') {
                    isDownloadingSupertonic = false;
                    supertonicProgress = -1;
                    checkSupertonicModel();
                    toast.success('Supertonic voice engine & models ready!');
                } else if (state === 'FAILED' || state === 'CANCELLED') {
                    isDownloadingSupertonic = false;
                    supertonicProgress = -1;
                    toast.error(error ? `Download failed: ${error}` : `Download ${state.toLowerCase()}.`);
                }
            } else {
                supertonicProgress = total > 0 ? Math.round((downloaded / total) * 100) : -1;
            }
        });

        return () => {
            unlisten.then((f) => f()).catch(() => {});
            unlistenSupertonic.then((f) => f()).catch(() => {});
        };
    });

    async function handleSave() {
        isSaving = true;
        try {
            await saveSettings();
            toast.success('Preferences saved!');
        } catch (e) {
            toast.error('Failed to save settings: ' + e);
        } finally {
            isSaving = false;
        }
    }

    async function pickLanguage(name: string) {
        playTap();
        settingsState.targetLanguage = name;
        try {
            await saveSettings();
        } catch {}
        toast.success(`Target language set to ${name}`);
    }
</script>

<div class="max-w-4xl w-full mx-auto p-4 md:p-8 flex flex-col gap-6 pb-16">
    <!-- Header -->
    <div class="border-b border-[var(--border-subtle)] pb-5">
        <div class="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[var(--accent)] mb-1">
            <SettingsIcon class="w-3.5 h-3.5" />
            <span>Studio Configuration</span>
        </div>
        <h1 class="font-display text-3xl md:text-4xl font-bold text-[var(--text-primary)]">Settings</h1>
        <p class="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
            Personalize your appearance, study goals, target language, local AI models, and reminders.
        </p>
    </div>

    <!-- 1. Appearance, Sound & Daily Goal -->
    <section class="pv-card rounded-3xl p-6 space-y-6">
        <div class="flex items-center gap-2.5">
            <Sparkles class="w-5 h-5 text-[var(--accent)]" />
            <h2 class="font-display text-xl font-bold text-[var(--text-primary)]">Look, Sound & Daily Goal</h2>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <!-- Theme Selector -->
            <div class="space-y-2">
                <span class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">Studio Theme</span>
                <div class="grid grid-cols-2 gap-2.5">
                    <button
                        type="button"
                        onclick={() => { playTap(); setTheme('dark'); }}
                        class="p-3.5 rounded-2xl border text-left transition-all flex items-center gap-3 {progressState.theme === 'dark'
                            ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent)]'
                            : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'}"
                    >
                        <Moon class="w-4 h-4 shrink-0" />
                        <div>
                            <div class="text-xs font-bold">Midnight</div>
                            <div class="text-[10px] opacity-75">Cozy dark studio</div>
                        </div>
                    </button>

                    <button
                        type="button"
                        onclick={() => { playTap(); setTheme('light'); }}
                        class="p-3.5 rounded-2xl border text-left transition-all flex items-center gap-3 {progressState.theme === 'light'
                            ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent)]'
                            : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'}"
                    >
                        <Sun class="w-4 h-4 shrink-0" />
                        <div>
                            <div class="text-xs font-bold">Daylight</div>
                            <div class="text-[10px] opacity-75">Warm paper café</div>
                        </div>
                    </button>
                </div>
            </div>

            <!-- UI Sound FX -->
            <div class="space-y-2">
                <span class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">Interactive Sound Effects</span>
                <button
                    type="button"
                    onclick={() => toggleSoundFx()}
                    class="w-full p-3.5 rounded-2xl border text-left transition-all flex items-center justify-between {progressState.soundEnabled
                        ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent)]'
                        : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'}"
                >
                    <div class="flex items-center gap-3">
                        {#if progressState.soundEnabled}
                            <Volume2 class="w-4 h-4" />
                        {:else}
                            <VolumeX class="w-4 h-4" />
                        {/if}
                        <div>
                            <div class="text-xs font-bold">Chimes, Flips & Combo Tones</div>
                            <div class="text-[10px] opacity-75">{progressState.soundEnabled ? 'Enabled (Web Audio)' : 'Muted'}</div>
                        </div>
                    </div>
                    <span class="text-xs font-extrabold">{progressState.soundEnabled ? 'ON' : 'OFF'}</span>
                </button>
            </div>
        </div>

        <!-- Daily Goal Picker -->
        <div class="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
            <span class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">Daily XP Target</span>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {#each dailyGoals as g}
                    <button
                        type="button"
                        onclick={() => { playTap(); setDailyGoal(g.xp); toast.success(`Daily goal: ${g.xp} XP`); }}
                        class="p-3 rounded-2xl border text-left transition-all {progressState.dailyGoal === g.xp
                            ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent)]'
                            : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'}"
                    >
                        <div class="text-sm font-extrabold">{g.xp} XP</div>
                        <div class="text-[11px] font-semibold">{g.label} · <span class="opacity-70">{g.sub}</span></div>
                    </button>
                {/each}
            </div>
        </div>
    </section>

    <!-- 2. Target Language & Study Profile -->
    <section class="pv-card rounded-3xl p-6 space-y-6">
        <div class="flex items-center gap-2.5">
            <Globe class="w-5 h-5 text-[var(--accent)]" />
            <h2 class="font-display text-xl font-bold text-[var(--text-primary)]">Language & Learning Profile</h2>
        </div>

        <!-- Visual Language Grid -->
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {#each SUPPORTED_LANGUAGES as lang}
                {@const active = settingsState.targetLanguage?.toLowerCase() === lang.name.toLowerCase()}
                <button
                    type="button"
                    onclick={() => pickLanguage(lang.name)}
                    class="p-3 rounded-2xl border text-left transition-all flex items-center justify-between gap-2 {active
                        ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent)]'
                        : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'}"
                >
                    <div class="flex items-center gap-2.5 min-w-0">
                        <span class="text-xl">{lang.flag}</span>
                        <div class="min-w-0">
                            <div class="text-xs font-extrabold truncate">{lang.name}</div>
                            <div class="text-[10px] text-[var(--text-muted)] truncate">{lang.nativeName}</div>
                        </div>
                    </div>
                    {#if active}
                        <Check class="w-3.5 h-3.5 shrink-0" />
                    {/if}
                </button>
            {/each}
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="space-y-1.5">
                <label for="languageInput" class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">Custom Language Name</label>
                <input
                    id="languageInput"
                    type="text"
                    bind:value={settingsState.targetLanguage}
                    placeholder="e.g. French, Spanish, Korean"
                    class="pv-input w-full rounded-xl px-4 py-2.5 text-sm"
                />
            </div>

            <div class="space-y-1.5">
                <label for="skillLevelSelect" class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">Skill Level</label>
                <select
                    id="skillLevelSelect"
                    bind:value={settingsState.skillLevel}
                    class="pv-input w-full rounded-xl px-4 py-2.5 text-sm cursor-pointer"
                >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                    <option value="Fluent">Fluent</option>
                </select>
            </div>

            <div class="space-y-1.5">
                <label for="vrmSelect" class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">Active VRM Avatar</label>
                <select
                    id="vrmSelect"
                    bind:value={settingsState.activeVrm}
                    onchange={handleSave}
                    class="pv-input w-full rounded-xl px-4 py-2.5 text-sm cursor-pointer"
                >
                    {#each availableVrms as vrmName}
                        <option value={vrmName}>{vrmName}</option>
                    {/each}
                </select>
            </div>

            <div class="space-y-1.5">
                <label for="programmingLanguageInput" class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">Programming Language (Code Mode)</label>
                <input
                    id="programmingLanguageInput"
                    type="text"
                    bind:value={settingsState.targetProgrammingLanguage}
                    placeholder="e.g. Python, Rust, TypeScript"
                    class="pv-input w-full rounded-xl px-4 py-2.5 text-sm"
                />
            </div>

            <div class="space-y-1.5">
                <label for="codingCategorySelect" class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">Coding Puzzle Category</label>
                <select
                    id="codingCategorySelect"
                    bind:value={settingsState.codingThemeCategory}
                    class="pv-input w-full rounded-xl px-4 py-2.5 text-sm cursor-pointer"
                >
                    <option value="All">All Categories</option>
                    {#each codingCategories as category}
                        <option value={category}>{category}</option>
                    {/each}
                </select>
            </div>
        </div>
    </section>

    <!-- 3. AI Engine & Local Servers -->
    <section class="pv-card rounded-3xl p-6 space-y-6">
        <div class="flex items-center justify-between">
            <div class="flex items-center gap-2.5">
                <Cpu class="w-5 h-5 text-[var(--accent)]" />
                <h2 class="font-display text-xl font-bold text-[var(--text-primary)]">Local AI & Voice Engines</h2>
            </div>

            <span class="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold {ollamaState.isHealthy ? 'bg-[var(--mint-soft)] text-[var(--mint)]' : 'bg-[var(--coral-soft)] text-[var(--coral)]'}">
                <span class="w-2 h-2 rounded-full {ollamaState.isHealthy ? 'bg-emerald-400' : 'bg-rose-400'}"></span>
                {ollamaState.isHealthy ? 'Ollama Connected' : 'Ollama Offline'}
            </span>
        </div>

        {#if !isAndroidTauri || showAdvancedMobile}
            <div class="space-y-4">
                {#if ollamaState.models.length === 0}
                    <div class="bg-[var(--bg-elevated)] p-4 rounded-2xl border border-[var(--border-subtle)] flex items-center justify-between gap-3">
                        <span class="text-xs sm:text-sm text-[var(--text-secondary)]">No models detected on local Ollama yet.</span>
                        <button
                            type="button"
                            class="pv-btn-secondary px-3 py-1.5 rounded-xl text-xs inline-flex items-center gap-1.5"
                            onclick={fetchOllamaModels}
                        >
                            <RefreshCw class="w-3.5 h-3.5" />
                            <span>Refresh</span>
                        </button>
                    </div>
                {/if}

                {#if ollamaState.models.length > 0 || isAndroidTauri}
                    <div class="space-y-1.5">
                        <label for="modelSelect" class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">Active LLM Model</label>
                        <select
                            id="modelSelect"
                            bind:value={settingsState.activeModel}
                            onchange={handleSave}
                            class="pv-input w-full rounded-xl px-4 py-2.5 text-sm cursor-pointer"
                        >
                            {#if ollamaState.models.length > 0}
                                <optgroup label="Ollama Models">
                                    {#each ollamaState.models as model}
                                        <option value={model}>{model}</option>
                                    {/each}
                                </optgroup>
                            {/if}
                            {#if isAndroidTauri}
                                <optgroup label="LiteRT (On-Device)">
                                    <option value="gemma-4-E2B-it.litertlm">gemma-4-E2B-it.litertlm</option>
                                </optgroup>
                            {/if}
                        </select>
                    </div>
                {/if}

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div class="space-y-1.5">
                        <label for="ollamaInput" class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">Ollama Server URL</label>
                        <input id="ollamaInput" type="text" bind:value={settingsState.ollamaServerUrl} class="pv-input w-full rounded-xl px-4 py-2.5 text-sm" />
                    </div>
                    <div class="space-y-1.5">
                        <label for="asrInput" class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">ASR (Whisper) Server URL</label>
                        <input id="asrInput" type="text" bind:value={settingsState.asrServerUrl} class="pv-input w-full rounded-xl px-4 py-2.5 text-sm" />
                    </div>
                    <div class="space-y-1.5 sm:col-span-2">
                        <label for="embeddingSelect" class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">Embedding Model (RAG)</label>
                        <select id="embeddingSelect" bind:value={settingsState.embeddingModel} class="pv-input w-full rounded-xl px-4 py-2.5 text-sm cursor-pointer">
                            {#each ollamaState.models as model}
                                <option value={model}>{model}</option>
                            {/each}
                        </select>
                    </div>
                </div>
            </div>
        {/if}

        <!-- Unified On-Device Voice Engine (Desktop + Mobile) -->
        <div class="space-y-3 pt-4 border-t border-[var(--border-subtle)]">
            <div class="flex items-center justify-between">
                <div>
                    <h3 class="text-sm font-extrabold text-[var(--text-primary)]">On-Device Voice Engine (Supertonic TTS)</h3>
                    <p class="text-xs text-[var(--text-muted)]">Shared across Desktop & Mobile — runs locally via ONNX Runtime with zero external TTS server.</p>
                </div>
            </div>

            <div class="bg-[var(--bg-elevated)] p-4 rounded-2xl border border-[var(--border-subtle)] space-y-4">
                <div class="flex items-center justify-between gap-3">
                    <div>
                        <div class="text-sm font-bold text-[var(--text-primary)]">Supertonic-3 Voice Models & Styles</div>
                        <div class="text-xs {supertonicReady ? 'text-[var(--mint)]' : 'text-[var(--text-muted)]'}">
                            {supertonicReady ? 'Downloaded & ready for offline speech' : 'Not downloaded yet'}
                        </div>
                    </div>
                    {#if isDownloadingSupertonic}
                        <span class="text-xs font-bold text-[var(--accent)] animate-pulse">Downloading {supertonicProgress >= 0 ? `${supertonicProgress}%` : '...'}</span>
                    {:else if !supertonicReady}
                        <button type="button" class="pv-btn-primary px-4 py-2 rounded-xl text-xs" onclick={downloadSupertonicModel}>Download Models</button>
                    {:else}
                        <div class="flex gap-3 text-xs font-bold">
                            <button type="button" class="text-[var(--coral)] hover:underline" onclick={purgeSupertonicModel}>Purge</button>
                            <button type="button" class="text-[var(--text-muted)] hover:underline" onclick={checkSupertonicModel}>Verify</button>
                        </div>
                    {/if}
                </div>
                {#if isDownloadingSupertonic && supertonicProgress >= 0}
                    <div class="w-full h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                        <div class="h-full bg-[var(--accent)] rounded-full transition-all duration-300" style="width: {supertonicProgress}%"></div>
                    </div>
                {/if}

                <div class="pt-3 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-end gap-3">
                    <div class="flex-1 space-y-1.5">
                        <label for="voiceStyleSelect" class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">Speaker Voice</label>
                        <select
                            id="voiceStyleSelect"
                            bind:value={settingsState.supertonicVoiceStyle}
                            onchange={handleSave}
                            class="pv-input w-full rounded-xl px-4 py-2.5 text-sm cursor-pointer"
                        >
                            {#each voiceOptions as v}
                                <option value={v.value}>{v.label}</option>
                            {/each}
                        </select>
                    </div>
                    <button
                        type="button"
                        onclick={previewSupertonicVoice}
                        disabled={isTestingVoice || !supertonicReady}
                        class="pv-btn-secondary px-4 py-2.5 rounded-xl text-xs inline-flex items-center justify-center gap-2 disabled:opacity-50 shrink-0"
                    >
                        <Volume2 class="w-4 h-4 text-[var(--accent)]" />
                        <span>{isTestingVoice ? 'Speaking...' : 'Preview Voice'}</span>
                    </button>
                </div>
            </div>
        </div>

        {#if isAndroidTauri}
            <div class="space-y-3 pt-4 border-t border-[var(--border-subtle)]">
                <h3 class="text-sm font-extrabold text-[var(--text-primary)]">On-Device LLM (Android LiteRT)</h3>

                <div class="bg-[var(--bg-elevated)] p-4 rounded-2xl border border-[var(--border-subtle)] space-y-2">
                    <div class="flex items-center justify-between gap-3">
                        <div>
                            <div class="text-sm font-bold text-[var(--text-primary)]">Gemma 4 E2B IT</div>
                            <div class="text-xs {litertModelExists ? 'text-[var(--mint)]' : 'text-[var(--text-muted)]'}">
                                {litertModelExists ? 'Downloaded & ready' : 'Not downloaded'}
                            </div>
                        </div>
                        {#if isDownloadingLitert}
                            <span class="text-xs font-bold text-[var(--accent)] animate-pulse">Downloading {downloadProgress >= 0 ? `${downloadProgress}%` : '...'}</span>
                        {:else if !litertModelExists}
                            <button type="button" class="pv-btn-primary px-4 py-2 rounded-xl text-xs" onclick={downloadLitertModel}>Download</button>
                        {:else}
                            <div class="flex gap-3 text-xs font-bold">
                                <button type="button" class="text-[var(--coral)] hover:underline" onclick={purgeLitertModel}>Purge</button>
                                <button type="button" class="text-[var(--text-muted)] hover:underline" onclick={checkLitertModel}>Verify</button>
                            </div>
                        {/if}
                    </div>
                    {#if isDownloadingLitert && downloadProgress >= 0}
                        <div class="w-full h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                            <div class="h-full bg-[var(--accent)] rounded-full transition-all" style="width: {downloadProgress}%"></div>
                        </div>
                    {/if}
                </div>

                <div class="bg-[var(--bg-elevated)] p-4 rounded-2xl border border-[var(--border-subtle)] flex items-center justify-between gap-3">
                    <div>
                        <div class="text-sm font-bold text-[var(--text-primary)]">Gemma Tokenizer</div>
                        <div class="text-xs {tokenizerExists ? 'text-[var(--mint)]' : 'text-[var(--text-muted)]'}">
                            {tokenizerExists ? 'Downloaded & ready' : 'Not downloaded'}
                        </div>
                    </div>
                    {#if isDownloadingTokenizer}
                        <span class="text-xs font-bold text-[var(--accent)] animate-pulse">Downloading...</span>
                    {:else if !tokenizerExists}
                        <button type="button" class="pv-btn-primary px-4 py-2 rounded-xl text-xs" onclick={downloadTokenizer}>Download</button>
                    {:else}
                        <div class="flex gap-3 text-xs font-bold">
                            <button type="button" class="text-[var(--coral)] hover:underline" onclick={purgeTokenizer}>Purge</button>
                            <button type="button" class="text-[var(--text-muted)] hover:underline" onclick={checkTokenizer}>Verify</button>
                        </div>
                    {/if}
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                    <div class="space-y-1.5">
                        <label for="litertAcceleratorSelect" class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">LiteRT Accelerator</label>
                        <select id="litertAcceleratorSelect" bind:value={settingsState.litertAccelerator} onchange={handleSave} class="pv-input w-full rounded-xl px-4 py-2.5 text-sm">
                            <option value="Auto">Auto (NPU → GPU → CPU)</option>
                            <option value="CPU">CPU</option>
                            <option value="GPU">GPU</option>
                            <option value="NPU">NPU</option>
                        </select>
                    </div>
                    <div class="space-y-1.5">
                        <label for="maxTokensInput" class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">LiteRT Max Tokens</label>
                        <input id="maxTokensInput" type="number" bind:value={settingsState.litertMaxTokens} onchange={handleSave} min="256" max="4096" step="128" class="pv-input w-full rounded-xl px-4 py-2.5 text-sm" />
                    </div>
                </div>

                <label class="flex items-center justify-between p-3.5 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] cursor-pointer">
                    <div>
                        <div class="text-xs font-bold text-[var(--text-primary)]">Show Advanced Off-Device Servers</div>
                        <div class="text-[11px] text-[var(--text-muted)]">Configure Ollama, Whisper, and custom TTS endpoints</div>
                    </div>
                    <input type="checkbox" bind:checked={showAdvancedMobile} class="accent-amber-400 w-4 h-4" />
                </label>
            </div>
        {/if}

        <div class="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
            <label for="hfTokenInput" class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">HuggingFace Token (Optional)</label>
            <input id="hfTokenInput" type="password" bind:value={settingsState.huggingFaceToken} onchange={handleSave} placeholder="hf_..." class="pv-input w-full rounded-xl px-4 py-2.5 text-sm" />
        </div>

        <button
            type="button"
            class="pv-btn-primary px-6 py-3 rounded-2xl text-sm disabled:opacity-50"
            onclick={handleSave}
            disabled={isSaving}
        >
            {isSaving ? 'Saving...' : 'Save Preferences'}
        </button>
    </section>

    <!-- 4. Notifications & Study Reminders -->
    <section class="pv-card rounded-3xl p-6 space-y-5 border-[var(--accent-border)]">
        <div class="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
            <div class="flex items-center gap-3">
                <div class="w-10 h-10 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                    <BellRing class="w-5 h-5" />
                </div>
                <div>
                    <h2 class="font-display text-lg font-bold text-[var(--text-primary)]">Study Reminders</h2>
                    <p class="text-xs text-[var(--text-muted)]">Zero-AI lightweight reminders for streaks, flashcards, and breaks.</p>
                </div>
            </div>

            <input
                type="checkbox"
                bind:checked={notificationState.settings.enabled}
                onchange={() => saveNotificationSettings(notificationState.settings)}
                class="accent-amber-400 w-5 h-5 cursor-pointer"
            />
        </div>

        <div class="bg-[var(--bg-elevated)] rounded-2xl p-4 border border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="text-xs">
                <span class="font-bold text-[var(--text-primary)] block">OS Notification Permission</span>
                <span class="text-[var(--text-muted)]">
                    Status: <strong class="font-mono-code text-[var(--accent)]">{notificationState.permission.toUpperCase()}</strong>
                </span>
            </div>

            <div class="flex flex-wrap gap-2">
                {#if notificationState.permission !== 'granted'}
                    <button type="button" onclick={requestNotificationPermission} class="pv-btn-primary px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">
                        <Bell class="w-3.5 h-3.5" />
                        <span>Enable Permissions</span>
                    </button>
                {/if}
                <button type="button" onclick={sendTestNotification} class="pv-btn-secondary px-3.5 py-2 rounded-xl text-xs">
                    Send Test Alert
                </button>
            </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            <label class="bg-[var(--bg-elevated)]/70 p-3.5 rounded-2xl border border-[var(--border-subtle)] flex items-start justify-between gap-2 cursor-pointer">
                <div>
                    <div class="text-xs font-bold text-[var(--text-primary)]">📚 SRS Flashcards</div>
                    <p class="text-[11px] text-[var(--text-muted)] mt-0.5">Alerts when vocabulary cards are ready.</p>
                </div>
                <input type="checkbox" bind:checked={notificationState.settings.srs_reviews} onchange={() => saveNotificationSettings(notificationState.settings)} class="mt-0.5 accent-amber-400 w-4 h-4" />
            </label>

            <label class="bg-[var(--bg-elevated)]/70 p-3.5 rounded-2xl border border-[var(--border-subtle)] flex items-start justify-between gap-2 cursor-pointer">
                <div>
                    <div class="text-xs font-bold text-[var(--text-primary)]">🔥 Daily Streak</div>
                    <p class="text-[11px] text-[var(--text-muted)] mt-0.5">Afternoon nudge to protect your streak.</p>
                </div>
                <input type="checkbox" bind:checked={notificationState.settings.daily_streak_reminder} onchange={() => saveNotificationSettings(notificationState.settings)} class="mt-0.5 accent-amber-400 w-4 h-4" />
            </label>

            <label class="bg-[var(--bg-elevated)]/70 p-3.5 rounded-2xl border border-[var(--border-subtle)] flex items-start justify-between gap-2 cursor-pointer">
                <div>
                    <div class="text-xs font-bold text-[var(--text-primary)]">☕ Study Breaks</div>
                    <p class="text-[11px] text-[var(--text-muted)] mt-0.5">Eye-rest reminders every 30 minutes.</p>
                </div>
                <input type="checkbox" bind:checked={notificationState.settings.study_break_alerts} onchange={() => saveNotificationSettings(notificationState.settings)} class="mt-0.5 accent-amber-400 w-4 h-4" />
            </label>

            <label class="bg-[var(--bg-elevated)]/70 p-3.5 rounded-2xl border border-[var(--border-subtle)] flex items-start justify-between gap-2 cursor-pointer">
                <div>
                    <div class="text-xs font-bold text-[var(--text-primary)]">🌙 Evening Review</div>
                    <p class="text-[11px] text-[var(--text-muted)] mt-0.5">Pre-sleep vocabulary consolidation.</p>
                </div>
                <input type="checkbox" bind:checked={notificationState.settings.evening_winddown} onchange={() => saveNotificationSettings(notificationState.settings)} class="mt-0.5 accent-amber-400 w-4 h-4" />
            </label>

            <label class="bg-[var(--bg-elevated)]/70 p-3.5 rounded-2xl border border-[var(--border-subtle)] flex items-start justify-between gap-2 cursor-pointer">
                <div>
                    <div class="text-xs font-bold text-[var(--text-primary)]">🏆 Milestones</div>
                    <p class="text-[11px] text-[var(--text-muted)] mt-0.5">Tier unlocks and XP celebrations.</p>
                </div>
                <input type="checkbox" bind:checked={notificationState.settings.milestone_alerts} onchange={() => saveNotificationSettings(notificationState.settings)} class="mt-0.5 accent-amber-400 w-4 h-4" />
            </label>

            <label class="bg-[var(--bg-elevated)]/70 p-3.5 rounded-2xl border border-[var(--border-subtle)] flex items-start justify-between gap-2 cursor-pointer">
                <div>
                    <div class="text-xs font-bold text-[var(--text-primary)]">🔔 Alert Chime</div>
                    <p class="text-[11px] text-[var(--text-muted)] mt-0.5">Soft melodic chime on reminders.</p>
                </div>
                <input type="checkbox" bind:checked={notificationState.settings.sound_enabled} onchange={() => saveNotificationSettings(notificationState.settings)} class="mt-0.5 accent-amber-400 w-4 h-4" />
            </label>
        </div>

        <div class="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
            <label for="frequencySelect" class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">Minimum Alert Cooldown</label>
            <select
                id="frequencySelect"
                bind:value={notificationState.settings.frequency_minutes}
                onchange={() => saveNotificationSettings(notificationState.settings)}
                class="pv-input w-full rounded-xl px-4 py-2.5 text-xs"
            >
                <option value={30}>Every 30 Minutes</option>
                <option value={60}>Every 1 Hour (Recommended)</option>
                <option value={120}>Every 2 Hours</option>
                <option value={240}>Every 4 Hours</option>
            </select>
        </div>
    </section>
</div>
