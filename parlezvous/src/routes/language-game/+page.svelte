<script lang="ts">
    import SpeedrunGame from '$lib/components/SpeedrunGame.svelte';
    import { languageSpeedrunState, initLanguageQueue, popLanguagePuzzle, stopLanguageQueue } from '$lib/state/languageSpeedrun.svelte';
</script>

<SpeedrunGame
    title="Speedrun Dash"
    subtitle="Build combos, beat the speed bonus bar, and sharpen instant recall."
    store={languageSpeedrunState}
    initQueue={initLanguageQueue}
    popPuzzle={popLanguagePuzzle}
    stopQueue={stopLanguageQueue}
    isLanguageGame={true}
/>
