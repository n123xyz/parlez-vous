<script lang="ts">
    import '../app.css';
    import { onMount } from 'svelte';
    import { checkOllamaHealth, ollamaState } from '$lib/state/ollama.svelte.ts';
    import { loadSettings, saveSettings, settingsState } from '$lib/state/settings.svelte.ts';
    import { startNotificationTicker, loadNotificationSettings } from '$lib/services/notifications.svelte.ts';
    import {
        progressState,
        initProgress,
        toggleTheme,
        toggleSoundFx,
        getTodayXp,
        getLevelInfo
    } from '$lib/state/progress.svelte.ts';
    import { SUPPORTED_LANGUAGES, getLanguageMeta } from '$lib/data/languageContent';
    import { playTap } from '$lib/services/sound';
    import { Toaster } from 'svelte-french-toast';
    import toast from 'svelte-french-toast';
    import { page } from '$app/stores';
    import {
        Sparkles,
        Bot,
        Layers,
        BookOpen,
        Gamepad2,
        Brain,
        PenTool,
        Eye,
        Code2,
        Map,
        Calendar,
        BarChart3,
        Settings,
        Flame,
        Sun,
        Moon,
        Volume2,
        VolumeX,
        ChevronDown,
        Check,
        LayoutGrid,
        X,
        Zap
    } from 'lucide-svelte';

    let { children } = $props();
    let currentPath = $derived($page.url.pathname);
    let langMeta = $derived(getLanguageMeta(settingsState.targetLanguage));
    let todayXp = $derived(getTodayXp());
    let dailyPct = $derived(Math.min(100, Math.round((todayXp / Math.max(1, progressState.dailyGoal)) * 100)));
    let levelInfo = $derived(getLevelInfo(progressState.totalXp));

    let langMenuOpen = $state(false);
    let moreDrawerOpen = $state(false);

    const primaryNav = [
        { label: 'Today', href: '/', icon: Sparkles },
        { label: 'Roleplay & Avatar', href: '/avatar', icon: Bot },
        { label: 'Flashcards', href: '/flashcards', icon: Layers },
        { label: 'Journal', href: '/journal', icon: BookOpen }
    ];

    const practiceNav = [
        { label: 'Speedrun Dash', href: '/language-game', icon: Gamepad2 },
        { label: 'Conjugator', href: '/conjugator', icon: Brain },
        { label: 'Alphabet Studio', href: '/canvas', icon: PenTool },
        { label: 'Visual Vision', href: '/vision', icon: Eye },
        { label: 'Polyglot Code', href: '/coding', icon: Code2 }
    ];

    const journeyNav = [
        { label: 'Skill Map', href: '/map', icon: Map },
        { label: 'Calendar', href: '/calendar', icon: Calendar },
        { label: 'Stats & Trophies', href: '/stats', icon: BarChart3 }
    ];

    async function switchLanguage(langName: string) {
        playTap();
        settingsState.targetLanguage = langName;
        langMenuOpen = false;
        try {
            await saveSettings();
        } catch {
            // Works offline / web preview too
        }
        toast.success(`Switched to ${langName}`);
    }

    onMount(() => {
        initProgress();
        checkOllamaHealth();
        loadSettings();
        loadNotificationSettings();
        startNotificationTicker();
    });
</script>

<Toaster
    position="bottom-right"
    toastOptions={{
        style: 'background: var(--bg-elevated); color: var(--text-primary); border: 1px solid var(--border-strong); border-radius: 14px; font-weight: 600; font-size: 13px;'
    }}
/>

<!-- Floating XP Reward Popups -->
{#if progressState.popups.length > 0}
    <div class="fixed top-4 right-4 z-[90] flex flex-col gap-2 pointer-events-none">
        {#each progressState.popups as popup (popup.id)}
            <div class="pv-xp-float flex items-center gap-2 px-4 py-2 rounded-2xl border border-[var(--accent-border)] bg-[var(--bg-elevated)] shadow-2xl">
                <span class="w-6 h-6 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                    <Zap class="w-3.5 h-3.5 fill-current" />
                </span>
                <span class="text-sm font-extrabold text-[var(--accent)]">+{popup.amount} XP</span>
                <span class="text-xs font-semibold text-[var(--text-secondary)]">{popup.label}</span>
            </div>
        {/each}
    </div>
{/if}

<div class="h-[100dvh] w-screen overflow-hidden pv-app-bg flex flex-col md:flex-row selection:bg-[var(--accent-soft)]">
    <!-- Desktop Left Sidebar Rail -->
    <aside class="hidden md:flex w-64 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/95 backdrop-blur-xl z-40 select-none">
        <!-- Brand Header -->
        <div class="px-5 pt-5 pb-4 flex items-center justify-between">
            <a href="/" class="flex items-center gap-3 group" onclick={() => playTap()}>
                <div class="w-10 h-10 rounded-2xl pv-btn-primary flex items-center justify-center font-display text-xl leading-none">
                    P
                </div>
                <div class="flex flex-col">
                    <span class="font-display text-xl font-bold tracking-tight text-[var(--text-primary)] leading-none">
                        Parlez<span class="text-[var(--accent)]">Vous</span>
                    </span>
                    <span class="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)] mt-1">
                        Language Studio
                    </span>
                </div>
            </a>
        </div>

        <!-- Quick Language Switcher -->
        <div class="px-4 pb-3 relative">
            <button
                type="button"
                onclick={() => { playTap(); langMenuOpen = !langMenuOpen; }}
                class="w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] transition-all text-left"
            >
                <div class="flex items-center gap-2.5 min-w-0">
                    <span class="text-xl leading-none shrink-0">{langMeta.flag}</span>
                    <div class="min-w-0">
                        <div class="text-sm font-bold text-[var(--text-primary)] truncate leading-tight">
                            {settingsState.targetLanguage || 'French'}
                        </div>
                        <div class="text-[11px] text-[var(--text-muted)] truncate">
                            {settingsState.skillLevel || 'Beginner'} · Lvl {levelInfo.level}
                        </div>
                    </div>
                </div>
                <ChevronDown class="w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform {langMenuOpen ? 'rotate-180' : ''}" />
            </button>

            {#if langMenuOpen}
                <div class="absolute left-4 right-4 top-full mt-1.5 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-2xl p-1.5 z-50 pv-pop-in">
                    <div class="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">
                        Switch Target Language
                    </div>
                    <div class="max-h-64 overflow-y-auto space-y-0.5">
                        {#each SUPPORTED_LANGUAGES as lang}
                            {@const active = settingsState.targetLanguage?.toLowerCase() === lang.name.toLowerCase()}
                            <button
                                type="button"
                                onclick={() => switchLanguage(lang.name)}
                                class="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-sm transition-colors {active ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'}"
                            >
                                <span class="flex items-center gap-2.5">
                                    <span class="text-base">{lang.flag}</span>
                                    <span>{lang.name}</span>
                                    <span class="text-[11px] opacity-60">{lang.nativeName}</span>
                                </span>
                                {#if active}
                                    <Check class="w-3.5 h-3.5" />
                                {/if}
                            </button>
                        {/each}
                    </div>
                </div>
            {/if}
        </div>

        <!-- Daily Momentum Strip -->
        <div class="px-4 pb-4">
            <a
                href="/stats"
                class="block rounded-2xl p-3 bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] transition-colors"
            >
                <div class="flex items-center justify-between mb-2">
                    <span class="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                        <Flame class="w-4 h-4 text-orange-400 {progressState.streak > 0 ? 'pv-flame fill-orange-400/30' : ''}" />
                        {progressState.streak} day{progressState.streak === 1 ? '' : 's'}
                    </span>
                    <span class="text-xs font-bold text-[var(--accent)] tabular-nums">
                        {todayXp}/{progressState.dailyGoal} XP
                    </span>
                </div>
                <div class="w-full h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div
                        class="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-400 transition-all duration-500"
                        style="width: {dailyPct}%"
                    ></div>
                </div>
            </a>
        </div>

        <!-- Scrollable Navigation Groups -->
        <nav class="flex-1 overflow-y-auto px-3 pb-4 space-y-5">
            <div>
                <div class="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--text-muted)]">
                    Daily Studio
                </div>
                <div class="space-y-1">
                    {#each primaryNav as item}
                        {@const Icon = item.icon}
                        {@const active = currentPath === item.href}
                        <a
                            href={item.href}
                            onclick={() => playTap()}
                            class="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all {active
                                ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] shadow-sm'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-transparent'}"
                        >
                            <Icon class="w-4 h-4 shrink-0" />
                            <span class="truncate">{item.label}</span>
                        </a>
                    {/each}
                </div>
            </div>

            <div>
                <div class="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--text-muted)]">
                    Practice & Play
                </div>
                <div class="space-y-1">
                    {#each practiceNav as item}
                        {@const Icon = item.icon}
                        {@const active = currentPath === item.href}
                        <a
                            href={item.href}
                            onclick={() => playTap()}
                            class="flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all {active
                                ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] font-semibold'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-transparent'}"
                        >
                            <Icon class="w-4 h-4 shrink-0" />
                            <span class="truncate">{item.label}</span>
                        </a>
                    {/each}
                </div>
            </div>

            <div>
                <div class="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--text-muted)]">
                    Journey
                </div>
                <div class="space-y-1">
                    {#each journeyNav as item}
                        {@const Icon = item.icon}
                        {@const active = currentPath === item.href}
                        <a
                            href={item.href}
                            onclick={() => playTap()}
                            class="flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all {active
                                ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] font-semibold'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-transparent'}"
                        >
                            <Icon class="w-4 h-4 shrink-0" />
                            <span class="truncate">{item.label}</span>
                        </a>
                    {/each}
                </div>
            </div>
        </nav>

        <!-- Sidebar Footer Controls -->
        <div class="p-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
            <a
                href="/settings"
                onclick={() => playTap()}
                class="flex-1 flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors {currentPath === '/settings'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'}"
            >
                <span class="relative flex h-2 w-2 shrink-0">
                    <span class="relative inline-flex rounded-full h-2 w-2 {ollamaState.isHealthy ? 'bg-emerald-400' : 'bg-zinc-500'}"></span>
                </span>
                <Settings class="w-3.5 h-3.5 shrink-0" />
                <span class="truncate">Settings</span>
            </a>

            <button
                type="button"
                onclick={() => { playTap(); toggleSoundFx(); }}
                class="p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--bg-subtle)] transition-colors"
                title={progressState.soundEnabled ? 'Mute UI Sounds' : 'Enable UI Sounds'}
                aria-label="Toggle Sound Effects"
            >
                {#if progressState.soundEnabled}
                    <Volume2 class="w-4 h-4" />
                {:else}
                    <VolumeX class="w-4 h-4 opacity-60" />
                {/if}
            </button>

            <button
                type="button"
                onclick={() => { playTap(); toggleTheme(); }}
                class="p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--bg-subtle)] transition-colors"
                title={progressState.theme === 'dark' ? 'Switch to Sunlit Daylight' : 'Switch to Midnight Atelier'}
                aria-label="Toggle Color Theme"
            >
                {#if progressState.theme === 'dark'}
                    <Sun class="w-4 h-4" />
                {:else}
                    <Moon class="w-4 h-4" />
                {/if}
            </button>
        </div>
    </aside>

    <!-- Mobile Top Header -->
    <header class="md:hidden h-14 shrink-0 px-4 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/95 backdrop-blur-xl flex items-center justify-between z-40">
        <a href="/" class="flex items-center gap-2">
            <div class="w-8 h-8 rounded-xl pv-btn-primary flex items-center justify-center font-display text-base leading-none">
                P
            </div>
            <span class="font-display text-lg font-bold text-[var(--text-primary)]">
                Parlez<span class="text-[var(--accent)]">Vous</span>
            </span>
        </a>

        <div class="flex items-center gap-2">
            <a
                href="/settings"
                class="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-bold text-[var(--text-primary)]"
            >
                <span>{langMeta.flag}</span>
                <span>{settingsState.targetLanguage || 'French'}</span>
            </a>

            <a
                href="/stats"
                class="flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--accent-soft)] border border-[var(--accent-border)] text-xs font-extrabold text-[var(--accent)]"
            >
                <Flame class="w-3.5 h-3.5 text-orange-400" />
                <span>{progressState.streak}</span>
            </a>

            <button
                type="button"
                onclick={() => { playTap(); toggleTheme(); }}
                class="p-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                aria-label="Toggle theme"
            >
                {#if progressState.theme === 'dark'}
                    <Sun class="w-4 h-4" />
                {:else}
                    <Moon class="w-4 h-4" />
                {/if}
            </button>
        </div>
    </header>

    <!-- Main Content Viewport -->
    <main class="flex-1 min-w-0 overflow-y-auto relative flex flex-col">
        {@render children()}
    </main>

    <!-- Mobile Bottom Tab Bar -->
    <nav class="md:hidden h-16 shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/95 backdrop-blur-xl flex items-center justify-around px-2 z-40">
        <a
            href="/"
            onclick={() => { playTap(); moreDrawerOpen = false; }}
            class="flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-colors {currentPath === '/' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}"
        >
            <Sparkles class="w-5 h-5" />
            <span>Today</span>
        </a>

        <a
            href="/avatar"
            onclick={() => { playTap(); moreDrawerOpen = false; }}
            class="flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-colors {currentPath === '/avatar' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}"
        >
            <Bot class="w-5 h-5" />
            <span>Speak</span>
        </a>

        <a
            href="/flashcards"
            onclick={() => { playTap(); moreDrawerOpen = false; }}
            class="flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-colors {currentPath === '/flashcards' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}"
        >
            <Layers class="w-5 h-5" />
            <span>Cards</span>
        </a>

        <a
            href="/language-game"
            onclick={() => { playTap(); moreDrawerOpen = false; }}
            class="flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-colors {currentPath === '/language-game' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}"
        >
            <Gamepad2 class="w-5 h-5" />
            <span>Dash</span>
        </a>

        <button
            type="button"
            onclick={() => { playTap(); moreDrawerOpen = !moreDrawerOpen; }}
            class="flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-colors {moreDrawerOpen ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}"
        >
            <LayoutGrid class="w-5 h-5" />
            <span>More</span>
        </button>
    </nav>
</div>

<!-- Mobile "More" Drawer -->
{#if moreDrawerOpen}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
        class="md:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end"
        onclick={() => (moreDrawerOpen = false)}
    >
        <div
            class="w-full rounded-t-3xl bg-[var(--bg-sidebar)] border-t border-[var(--border-strong)] p-5 pb-8 space-y-5 max-h-[80vh] overflow-y-auto pv-pop-in"
            onclick={(e) => e.stopPropagation()}
        >
            <div class="flex items-center justify-between">
                <h3 class="font-display text-lg font-bold text-[var(--text-primary)]">All Studio Tools</h3>
                <button
                    type="button"
                    onclick={() => (moreDrawerOpen = false)}
                    class="p-2 rounded-xl bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                >
                    <X class="w-4 h-4" />
                </button>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
                {#each [...primaryNav, ...practiceNav, ...journeyNav, { label: 'Settings', href: '/settings', icon: Settings }] as item}
                    {@const Icon = item.icon}
                    {@const active = currentPath === item.href}
                    <a
                        href={item.href}
                        onclick={() => { playTap(); moreDrawerOpen = false; }}
                        class="flex items-center gap-2.5 p-3 rounded-2xl border text-sm font-semibold {active
                            ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent)]'
                            : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)]'}"
                    >
                        <Icon class="w-4 h-4 shrink-0" />
                        <span class="truncate">{item.label}</span>
                    </a>
                {/each}
            </div>
        </div>
    </div>
{/if}
