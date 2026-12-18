<!--
  KTG's mark in the brand gradient (the strokes of KTG's logo as a mask, as in KTG Bot), with the
  wordmark «Web CMS» beside it unless `markOnly`. Decorative next to text; with `label` it names
  itself.
-->
<script lang="ts">
  import mark from "./assets/ktg-mark.png";

  let { size = 28, markOnly = false, label }: { size?: number; markOnly?: boolean; label?: string } = $props();
</script>

<span class="brand" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : "true"}>
  <span class="mark" style:--size="{size}px" style:--mark="url({mark})"></span>
  {#if !markOnly}
    <span class="word"><b>KTG</b> Web CMS</span>
  {/if}
</span>

<style>
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
  }
  .mark {
    flex: none;
    width: var(--size);
    height: var(--size);
    background: var(--c-brand);
    -webkit-mask: var(--mark) center / contain no-repeat;
    mask: var(--mark) center / contain no-repeat;
  }
  .word {
    font-family: var(--c-display);
    font-size: 0.9375rem;
    font-weight: 500;
    white-space: nowrap;
    color: rgb(var(--ta-text));
  }
  .word b {
    font-weight: 700;
  }
</style>
